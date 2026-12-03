# server/modules/slots/slot_service.py
from datetime import datetime
from typing import Any, Optional
from server.config import config
from server.database.repositories.pump_repository import pump_repository
from server.database.repositories.slot_repository import slot_repository
from server.utils.helpers import (
    is_slot_bookable,
    normalize_date_iso,
    now_in_timezone,
)


class SlotService:
    @staticmethod
    def get_available_slots(
        pump_id: str,
        date: str,
        now_override: Optional[datetime] = None,
    ) -> list[dict[str, Any]]:
        pump = pump_repository.find_by_id(pump_id)
        if not pump:
            return []

        try:
            norm_date = normalize_date_iso(date)
        except ValueError:
            return []

        pump_tz = pump.get("timezone") or config.DEFAULT_TIMEZONE
        now_local = now_in_timezone(pump_tz, now_override)
        today_local = now_local.strftime("%Y-%m-%d")

        # Never return slots for past dates
        if norm_date < today_local:
            return []

        open_hours = pump.get("openHours")
        rows = slot_repository.get_for_pump_date(pump_id, norm_date)

        valid_slots: list[dict[str, Any]] = []
        for row in rows:
            time_window = row.get("timeWindow", "")
            bookable, _ = is_slot_bookable(
                slot_time=time_window,
                slot_date=norm_date,
                tz_name=pump_tz,
                open_hours=open_hours,
                cutoff_minutes=config.BOOKING_CUTOFF_MINUTES,
                now_override=now_override,
            )
            if not bookable:
                continue

            capacity = max(1, int(row.get("capacity") or pump.get("slotCapacity") or 4))
            booked = max(0, int(row.get("bookedCount") or 0))
            remaining = max(0, capacity - booked)
            if remaining <= 0:
                status = "BOOKED"
            elif remaining == 1 and capacity > 1:
                status = "ALMOST_FULL"
            else:
                status = "AVAILABLE"

            enriched = dict(row)
            enriched["capacity"] = capacity
            enriched["bookedCount"] = booked
            enriched["remainingCapacity"] = remaining
            enriched["status"] = status
            enriched["timezone"] = pump_tz
            valid_slots.append(enriched)

        return valid_slots

    @staticmethod
    def lock_slot(
        pump_id: str,
        date: str,
        time_window: str,
        now_override: Optional[datetime] = None,
    ) -> dict[str, Any]:
        pump = pump_repository.find_by_id(pump_id)
        if not pump:
            return {"locked": False, "reason": "Station not found"}

        try:
            norm_date = normalize_date_iso(date)
        except ValueError as exc:
            return {"locked": False, "reason": str(exc)}

        pump_tz = pump.get("timezone") or config.DEFAULT_TIMEZONE
        bookable, reason = is_slot_bookable(
            slot_time=time_window,
            slot_date=norm_date,
            tz_name=pump_tz,
            open_hours=pump.get("openHours"),
            cutoff_minutes=config.BOOKING_CUTOFF_MINUTES,
            now_override=now_override,
        )
        if not bookable:
            return {"locked": False, "reason": reason or "Slot is not bookable"}

        slot = slot_repository.find_slot(pump_id, norm_date, time_window)
        if not slot:
            slot_repository.generate_slots(
                pump_id,
                norm_date,
                capacity=int(pump.get("slotCapacity") or 4),
                open_hours=pump.get("openHours"),
            )
            new_slot = slot_repository.find_slot(pump_id, norm_date, time_window)
            if not new_slot:
                return {"locked": False, "reason": "Invalid time window"}
            locked = slot_repository.lock_slot(pump_id, norm_date, time_window, new_slot["version"])
            return {"locked": locked, "slot": new_slot}

        if slot["bookedCount"] >= slot["capacity"]:
            return {"locked": False, "reason": "Slot is fully booked"}

        locked = slot_repository.lock_slot(pump_id, norm_date, time_window, slot["version"])
        return {"locked": locked, "slot": slot}


slot_service = SlotService()
