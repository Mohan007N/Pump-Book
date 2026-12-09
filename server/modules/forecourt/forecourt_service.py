# server/modules/forecourt/forecourt_service.py — Live Bay Dispatcher & Forecourt Telemetry Engine
from datetime import datetime, timezone
import time
from typing import Any, Optional

from server.database.repositories.booking_repository import booking_repository
from server.database.repositories.fuel_price_repository import fuel_price_repository
from server.database.repositories.pump_repository import pump_repository
from server.database.repositories.staff_repository import staff_repository
from server.modules.bookings.booking_service import booking_service
from server.websocket.channels import ws_broadcast
from server.utils.logger import create_logger

log = create_logger("ForecourtService")

TARGET_SLA_SECONDS = 360


def _resolve_station_products(pump_id: str, pump: Optional[dict[str, Any]]) -> list[str]:
    """Resolve fuel product display labels from DB fuel prices or station fuel types."""
    try:
        prices = fuel_price_repository.get_pump_prices(pump_id)
        names = [p.get("productName") for p in prices if p.get("productName")]
        if names:
            return names
    except Exception:
        pass
    fuels = (pump or {}).get("fuels") or []
    return [str(f).replace("_", " ").title() for f in fuels if f]


def _resolve_bay_attendant(staff_rows: list[dict[str, Any]], bay_number: int) -> dict[str, str]:
    """Find an assigned attendant from the real station staff roster, or return unassigned."""
    for st in staff_rows:
        dispenser = str(st.get("assignedDispenser") or "").lower()
        if f"bay {bay_number}" in dispenser or f"bay-{bay_number}" in dispenser:
            return {
                "name": st.get("name") or "Unassigned",
                "role": st.get("role") or "—",
                "phone": st.get("phone") or "—",
            }
    if staff_rows and bay_number <= len(staff_rows):
        st = staff_rows[bay_number - 1]
        return {
            "name": st.get("name") or "Unassigned",
            "role": st.get("role") or "—",
            "phone": st.get("phone") or "—",
        }
    return {"name": "Unassigned", "role": "—", "phone": "—"}


class ForecourtService:
    def __init__(self):
        # In-memory station bays state cache: station_id -> dict of bay_id -> bay_data
        self._stations_state: dict[str, dict[str, dict[str, Any]]] = {}

    def _ensure_station_initialized(self, pump_id: str) -> dict[str, dict[str, Any]]:
        pump = pump_repository.find_by_id(pump_id)
        bay_count = max(1, int((pump or {}).get("slotCapacity") or 4))
        products = _resolve_station_products(pump_id, pump)
        staff_rows = staff_repository.find_all(pump_id)

        if pump_id not in self._stations_state:
            bays: dict[str, dict[str, Any]] = {}
            for idx in range(1, bay_count + 1):
                bay_id = f"bay-{idx}"
                category = "EXPRESS" if idx == 1 else "REGULAR"
                if any("cng" in p.lower() or "ev" in p.lower() for p in products) and idx == bay_count and bay_count >= 3:
                    category = "SPECIALTY"
                bays[bay_id] = {
                    "id": bay_id,
                    "pumpId": pump_id,
                    "bayNumber": idx,
                    "name": f"Bay {idx}",
                    "category": category,
                    "products": products,
                    "nozzleCount": max(1, len(products)),
                    "status": "AVAILABLE",  # AVAILABLE | RESERVED | OCCUPIED | DISPENSING | MAINTENANCE | EMERGENCY_STOP
                    "currentBooking": None,
                    "assignedAttendant": _resolve_bay_attendant(staff_rows, idx),
                    "telemetry": {
                        "flowRate": 0.0,
                        "dispensedLitres": 0.0,
                        "targetLitres": 0.0,
                        "dispensedAmount": 0.0,
                        "targetAmount": 0.0,
                        "nozzleStatus": "DOCKED",  # DOCKED | LIFTED | DISPENSING
                        "pressureBar": 0.0,
                    },
                    "turnaround": {
                        "occupiedAt": None,
                        "dispenseStartedAt": None,
                        "targetDurationSeconds": TARGET_SLA_SECONDS,
                        "elapsedSeconds": 0,
                        "slaStatus": "ON_TRACK",  # ON_TRACK | WARNING | BREACHED
                    },
                    "updatedAt": datetime.now(timezone.utc).isoformat(),
                }
            self._stations_state[pump_id] = bays
        else:
            # Refresh dynamic staff assignments and fuel products on existing state
            for idx, bay in enumerate(self._stations_state[pump_id].values(), start=1):
                bay["products"] = products
                bay["nozzleCount"] = max(1, len(products))
                bay["assignedAttendant"] = _resolve_bay_attendant(staff_rows, bay.get("bayNumber", idx))
        return self._stations_state[pump_id]

    def get_station_bays(self, pump_id: str) -> list[dict[str, Any]]:
        """Returns the real-time bay state synchronized with active database bookings."""
        station_bays = self._ensure_station_initialized(pump_id)

        # Synchronize with active bookings from the authoritative database
        active_bookings = booking_repository.find_active_by_pump(pump_id)
        now_ts = time.time()

        # Map active bookings to bays by slotBay or round-robin if unassigned
        matched_booking_ids = set()

        for bay_id, bay in station_bays.items():
            # If bay is under maintenance or emergency stop, do not override
            if bay["status"] in ("MAINTENANCE", "EMERGENCY_STOP"):
                continue

            # Look for an active booking assigned to this bay
            bay_name_lower = bay["name"].lower()
            bay_num = str(bay["bayNumber"])

            assigned_booking = None
            for b in active_bookings:
                if b["id"] in matched_booking_ids:
                    continue
                slot_bay = str(b.get("slotBay") or "").lower()
                if f"bay {bay_num}" in slot_bay or f"bay-{bay_num}" in slot_bay or slot_bay == f"bay {bay_num}":
                    assigned_booking = b
                    matched_booking_ids.add(b["id"])
                    break

            # If no direct slotBay match and this is Bay 1, pick first arriving/fueling booking
            if not assigned_booking and bay["bayNumber"] == 1 and active_bookings:
                for b in active_bookings:
                    if b["id"] not in matched_booking_ids:
                        assigned_booking = b
                        matched_booking_ids.add(b["id"])
                        break

            if assigned_booking:
                b_status = assigned_booking.get("bookingStatus")
                bay["currentBooking"] = {
                    "id": assigned_booking["id"],
                    "customerName": assigned_booking.get("customerName") or "—",
                    "vehicleNumber": assigned_booking.get("vehicleNumber") or "—",
                    "vehicleType": assigned_booking.get("vehicleType") or "—",
                    "fuelType": assigned_booking.get("fuelType") or "—",
                    "litres": float(assigned_booking.get("litres") or 0.0),
                    "estimatedAmount": float(assigned_booking.get("estimatedAmount") or 0.0),
                    "actualAmount": assigned_booking.get("actualAmount"),
                    "timeSlot": assigned_booking.get("timeSlot") or "—",
                    "bookingStatus": b_status,
                }

                # Update operational status & telemetry based on booking state
                target_litres = float(assigned_booking.get("litres") or 0.0)
                target_amount = float(assigned_booking.get("actualAmount") or assigned_booking.get("estimatedAmount") or 0.0)

                if b_status == "FUELING":
                    bay["status"] = "DISPENSING"
                    bay["telemetry"]["flowRate"] = bay["telemetry"]["flowRate"] or 0.0
                    bay["telemetry"]["nozzleStatus"] = "DISPENSING"
                    bay["telemetry"]["targetLitres"] = target_litres
                    bay["telemetry"]["targetAmount"] = target_amount
                elif b_status in ("ARRIVING", "CONFIRMED"):
                    bay["status"] = "OCCUPIED" if b_status == "ARRIVING" else "RESERVED"
                    bay["telemetry"]["flowRate"] = 0.0
                    bay["telemetry"]["nozzleStatus"] = "LIFTED" if b_status == "ARRIVING" else "DOCKED"
                    bay["telemetry"]["targetLitres"] = target_litres
                    bay["telemetry"]["targetAmount"] = target_amount
                else:
                    bay["status"] = "AVAILABLE"

                # Calculate turnaround SLA
                if not bay["turnaround"]["occupiedAt"]:
                    bay["turnaround"]["occupiedAt"] = assigned_booking.get("createdAt") or datetime.now(timezone.utc).isoformat()

                try:
                    # Parse occupancy timestamp to calculate elapsed seconds
                    occ_dt = datetime.fromisoformat(bay["turnaround"]["occupiedAt"].replace("Z", "+00:00"))
                    elapsed = max(0, int(now_ts - occ_dt.timestamp()))
                except Exception:
                    elapsed = 0

                bay["turnaround"]["elapsedSeconds"] = elapsed
                target_sla = bay["turnaround"]["targetDurationSeconds"]
                if elapsed > target_sla * 1.2:
                    bay["turnaround"]["slaStatus"] = "BREACHED"
                elif elapsed > target_sla * 0.8:
                    bay["turnaround"]["slaStatus"] = "WARNING"
                else:
                    bay["turnaround"]["slaStatus"] = "ON_TRACK"
            else:
                # No active car parked at this bay
                if bay["status"] not in ("MAINTENANCE", "EMERGENCY_STOP"):
                    bay["status"] = "AVAILABLE"
                    bay["currentBooking"] = None
                    bay["telemetry"]["flowRate"] = 0.0
                    bay["telemetry"]["dispensedLitres"] = 0.0
                    bay["telemetry"]["dispensedAmount"] = 0.0
                    bay["telemetry"]["nozzleStatus"] = "DOCKED"
                    bay["turnaround"]["occupiedAt"] = None
                    bay["turnaround"]["elapsedSeconds"] = 0
                    bay["turnaround"]["slaStatus"] = "ON_TRACK"

        return list(station_bays.values())

    def update_bay_telemetry(
        self,
        pump_id: str,
        bay_id: str,
        flow_rate: Optional[float] = None,
        dispensed_litres: Optional[float] = None,
        dispensed_amount: Optional[float] = None,
        nozzle_status: Optional[str] = None
    ) -> dict[str, Any]:
        """Updates live sensor telemetry (meter flow, nozzle sensor) and broadcasts via WebSocket."""
        station_bays = self._ensure_station_initialized(pump_id)
        if bay_id not in station_bays:
            bay_id = "bay-1"

        bay = station_bays[bay_id]
        if flow_rate is not None:
            bay["telemetry"]["flowRate"] = round(float(flow_rate), 2)
        if dispensed_litres is not None:
            bay["telemetry"]["dispensedLitres"] = round(float(dispensed_litres), 2)
        if dispensed_amount is not None:
            bay["telemetry"]["dispensedAmount"] = round(float(dispensed_amount), 2)
        if nozzle_status:
            bay["telemetry"]["nozzleStatus"] = nozzle_status

        if bay["telemetry"]["flowRate"] > 0:
            bay["status"] = "DISPENSING"
            bay["telemetry"]["nozzleStatus"] = "DISPENSING"

        bay["updatedAt"] = datetime.now(timezone.utc).isoformat()

        # Real-time WebSocket broadcast to forecourt dispatcher
        ws_broadcast(f"forecourt:{pump_id}", {
            "type": "FORECOURT_BAY_UPDATE",
            "pumpId": pump_id,
            "bayId": bay_id,
            "bay": bay,
            "telemetry": bay["telemetry"],
            "timestamp": bay["updatedAt"]
        })
        ws_broadcast("forecourt:all", {
            "type": "FORECOURT_BAY_UPDATE",
            "pumpId": pump_id,
            "bayId": bay_id,
            "bay": bay,
            "telemetry": bay["telemetry"],
            "timestamp": bay["updatedAt"]
        })

        return bay

    def dispatch_bay_action(
        self,
        pump_id: str,
        bay_id: str,
        action: str,
        payload: Optional[dict[str, Any]] = None
    ) -> dict[str, Any]:
        """Executes operational actions like Vehicle Assignment, Flow Simulation, Maintenance Lock, or Emergency Stop."""
        station_bays = self._ensure_station_initialized(pump_id)
        if bay_id not in station_bays:
            bay_id = "bay-1"

        bay = station_bays[bay_id]
        payload = payload or {}

        if action == "MAINTENANCE":
            bay["status"] = "MAINTENANCE"
            bay["telemetry"]["flowRate"] = 0.0
            bay["telemetry"]["nozzleStatus"] = "DOCKED"
            log.info(f"Bay {bay_id} at {pump_id} placed under MAINTENANCE lock")

        elif action == "EMERGENCY_STOP":
            bay["status"] = "EMERGENCY_STOP"
            bay["telemetry"]["flowRate"] = 0.0
            bay["telemetry"]["nozzleStatus"] = "DOCKED"
            log.warn(f"EMERGENCY STOP engaged on Bay {bay_id} at {pump_id}")

        elif action in ("RELEASE", "AVAILABLE"):
            bay["status"] = "AVAILABLE"
            bay["currentBooking"] = None
            bay["telemetry"]["flowRate"] = 0.0
            bay["telemetry"]["dispensedLitres"] = 0.0
            bay["telemetry"]["dispensedAmount"] = 0.0
            bay["telemetry"]["nozzleStatus"] = "DOCKED"
            bay["turnaround"]["occupiedAt"] = None
            bay["turnaround"]["elapsedSeconds"] = 0
            bay["turnaround"]["slaStatus"] = "ON_TRACK"
            log.info(f"Bay {bay_id} at {pump_id} released and reset to AVAILABLE")

        elif action == "START_FUELING":
            bay["status"] = "DISPENSING"
            bay["telemetry"]["flowRate"] = bay["telemetry"].get("flowRate") or 0.0
            bay["telemetry"]["nozzleStatus"] = "DISPENSING"
            bay["turnaround"]["dispenseStartedAt"] = datetime.now(timezone.utc).isoformat()
            if not bay["turnaround"]["occupiedAt"]:
                bay["turnaround"]["occupiedAt"] = datetime.now(timezone.utc).isoformat()

        elif action == "COMPLETE_FUELING":
            # If there's an active booking, complete it
            if bay["currentBooking"] and bay["currentBooking"].get("id"):
                b_id = bay["currentBooking"]["id"]
                try:
                    dispensed_vol = bay["telemetry"]["dispensedLitres"] or float(bay["currentBooking"].get("litres") or 0.0)
                    dispensed_val = bay["telemetry"]["dispensedAmount"] or float(bay["currentBooking"].get("estimatedAmount") or 0.0)
                    booking_service.complete_fueling(
                        booking_id=b_id,
                        actual_litres=dispensed_vol,
                        actual_amount=dispensed_val,
                        attendant_notes="Completed via Station Manager Forecourt Dispatcher"
                    )
                except Exception as e:
                    log.error(f"Error completing fueling for {b_id}: {e}")

            bay["status"] = "AVAILABLE"
            bay["currentBooking"] = None
            bay["telemetry"]["flowRate"] = 0.0
            bay["telemetry"]["dispensedLitres"] = 0.0
            bay["telemetry"]["dispensedAmount"] = 0.0
            bay["telemetry"]["nozzleStatus"] = "DOCKED"
            bay["turnaround"]["occupiedAt"] = None
            bay["turnaround"]["elapsedSeconds"] = 0

        elif action == "ASSIGN_BOOKING":
            booking_id = payload.get("bookingId")
            if booking_id:
                b = booking_repository.find_by_id(booking_id)
                if b:
                    bay["currentBooking"] = {
                        "id": b["id"],
                        "customerName": b.get("customerName") or "—",
                        "vehicleNumber": b.get("vehicleNumber") or "—",
                        "vehicleType": b.get("vehicleType") or "—",
                        "fuelType": b.get("fuelType") or "—",
                        "litres": float(b.get("litres") or 0.0),
                        "estimatedAmount": float(b.get("estimatedAmount") or 0.0),
                        "actualAmount": b.get("actualAmount"),
                        "timeSlot": b.get("timeSlot") or "—",
                        "bookingStatus": "ARRIVING",
                    }
                    bay["status"] = "OCCUPIED"
                    bay["telemetry"]["nozzleStatus"] = "LIFTED"
                    bay["turnaround"]["occupiedAt"] = datetime.now(timezone.utc).isoformat()
                    bay["turnaround"]["elapsedSeconds"] = 0

        bay["updatedAt"] = datetime.now(timezone.utc).isoformat()

        # Immediate WebSocket broadcast
        ws_broadcast(f"forecourt:{pump_id}", {
            "type": "FORECOURT_BAY_UPDATE",
            "action": action,
            "pumpId": pump_id,
            "bayId": bay_id,
            "bay": bay,
            "timestamp": bay["updatedAt"]
        })
        ws_broadcast("forecourt:all", {
            "type": "FORECOURT_BAY_UPDATE",
            "action": action,
            "pumpId": pump_id,
            "bayId": bay_id,
            "bay": bay,
            "timestamp": bay["updatedAt"]
        })

        return bay

    def get_forecourt_kpis(self, pump_id: str) -> dict[str, Any]:
        """Calculates live forecourt performance indicators."""
        bays = self.get_station_bays(pump_id)
        active_bookings = booking_repository.find_active_by_pump(pump_id)

        occupied_bays = [b for b in bays if b["status"] in ("OCCUPIED", "DISPENSING", "RESERVED")]
        dispensing_bays = [b for b in bays if b["status"] == "DISPENSING"]

        total_flow = sum(b["telemetry"].get("flowRate", 0.0) for b in dispensing_bays)
        avg_turnaround_sec = (
            sum(b["turnaround"].get("elapsedSeconds", 0) for b in occupied_bays) / len(occupied_bays)
            if occupied_bays
            else 0.0
        )
        within_sla = sum(1 for b in occupied_bays if b["turnaround"].get("slaStatus") != "BREACHED")
        sla_compliance_pct = round((within_sla / len(occupied_bays)) * 100.0, 1) if occupied_bays else 100.0

        return {
            "pumpId": pump_id,
            "totalBays": len(bays),
            "occupiedBays": len(occupied_bays),
            "dispensingBays": len(dispensing_bays),
            "availableBays": sum(1 for b in bays if b["status"] == "AVAILABLE"),
            "currentFlowRateLitresPerMin": round(total_flow, 1),
            "avgTurnaroundMinutes": round(avg_turnaround_sec / 60.0, 1),
            "slaCompliancePercent": sla_compliance_pct,
            "targetSlaMinutes": round(TARGET_SLA_SECONDS / 60.0, 1),
            "queueWaitingCount": max(0, len(active_bookings) - len(occupied_bays)),
            "timestamp": datetime.now(timezone.utc).isoformat()
        }


forecourt_service = ForecourtService()
