# server/modules/pumps/pump_service.py
import json
from typing import Any, Optional
from server.database.connection import get_db, now_utc_iso
from server.database.repositories.pump_repository import pump_repository
from server.modules.geolocation.station_discovery_service import station_discovery_service, haversine_km
from server.utils.errors import ForbiddenError, NotFoundError, ValidationError
from server.utils.helpers import generate_id
from server.events.event_bus import event_bus

ALLOWED_APPROVAL_STATUSES = {"PENDING", "APPROVED", "REJECTED", "SUSPENDED"}


class PumpService:
    @staticmethod
    def list_pumps(status: Optional[str] = None, user: Optional[dict[str, Any]] = None) -> list[dict[str, Any]]:
        role = ((user or {}).get("role") or "").lower()
        is_operator = role in ("super_admin", "platform_operator", "admin")

        # Public/customer/attendant callers ONLY ever see APPROVED stations
        if not is_operator:
            return pump_repository.find_all("APPROVED")
        return pump_repository.find_all(status.upper() if status else None)

    @staticmethod
    def list_owner_pumps(owner_id: str) -> list[dict[str, Any]]:
        return pump_repository.find_by_owner_id(owner_id)

    @staticmethod
    def get_pump_by_id(pump_id: str, user: Optional[dict[str, Any]] = None) -> dict[str, Any]:
        pump = pump_repository.find_by_id(pump_id)
        if not pump:
            raise NotFoundError("Pump station", pump_id)

        if (pump.get("approvalStatus") or "").upper() != "APPROVED":
            role = ((user or {}).get("role") or "").lower()
            uid = (user or {}).get("userId") or (user or {}).get("id")
            is_operator = role in ("super_admin", "platform_operator", "admin")
            is_owner = role == "owner" and uid and (pump.get("ownerId") == uid or (user or {}).get("pumpId") == pump_id)
            if not (is_operator or is_owner):
                raise ForbiddenError("Station is not approved for public listing yet.")

        return pump

    @staticmethod
    def register_pump(data: dict[str, Any]) -> dict[str, Any]:
        lat = data.get("latitude")
        lng = data.get("longitude")
        if lat is not None and not (-90.0 <= float(lat) <= 90.0):
            raise ValidationError("Invalid latitude coordinate (-90 to 90 required)")
        if lng is not None and not (-180.0 <= float(lng) <= 180.0):
            raise ValidationError("Invalid longitude coordinate (-180 to 180 required)")

        business_details = {
            "businessName": data.get("businessName") or data.get("name"),
            "gstin": data.get("gstin") or "",
            "licenseNumber": data.get("licenseNumber") or "",
            "documents": data.get("documents") or [],
        }

        pump = pump_repository.create({
            **data,
            "businessDetails": business_details,
            "approvalStatus": "PENDING",
        })

        # Persist formal application record in pump_applications
        try:
            db = get_db()
            now_iso = now_utc_iso()
            db.execute(
                """
                INSERT INTO pump_applications (
                    id, owner_user_id, pump_id, business_name, gst_number, license_number,
                    documents_json, status, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, 'PENDING', ?, ?)
                """,
                (
                    generate_id("app"),
                    data.get("ownerId") or "",
                    pump["id"],
                    business_details["businessName"],
                    business_details["gstin"],
                    business_details["licenseNumber"],
                    json.dumps(business_details["documents"]),
                    now_iso,
                    now_iso,
                ),
            )
            db.commit()
        except Exception:
            pass

        return pump

    @staticmethod
    def update_status(
        pump_id: str,
        status: str,
        reason: Optional[str] = None,
        reviewer_id: Optional[str] = None,
    ) -> dict[str, Any]:
        clean_status = (status or "").strip().upper()
        if clean_status not in ALLOWED_APPROVAL_STATUSES:
            raise ValidationError(
                f"Invalid approval status '{status}'. Allowed: {', '.join(sorted(ALLOWED_APPROVAL_STATUSES))}"
            )

        success = pump_repository.update_status(pump_id, clean_status, reason=reason)
        if not success:
            raise NotFoundError("Pump station", pump_id)

        try:
            db = get_db()
            db.execute(
                """
                UPDATE pump_applications
                SET status = ?, updated_at = ?, review_notes = ?
                WHERE pump_id = ?
                """,
                (clean_status, now_utc_iso(), reason, pump_id),
            )
            db.commit()
        except Exception:
            pass

        pump = pump_repository.find_by_id(pump_id)
        if clean_status == "APPROVED":
            event_bus.emit("pump.approved", {"pump": pump})
        return pump  # type: ignore

    @staticmethod
    def search(filters: dict[str, Any]) -> list[dict[str, Any]]:
        return pump_repository.search(filters)

    @staticmethod
    def get_nearby_with_meta(
        lat: float,
        lng: float,
        radius_km: float = 5.0,
        fuel_type: Optional[str] = None,
        is_open: Optional[bool] = None,
        limit: Optional[int] = None,
        include_external: bool = True,
    ) -> dict[str, Any]:
        from server.modules.geolocation.station_discovery_service import is_duplicate_station

        # 1. Fetch APPROVED partner pumps within radius
        db_pumps = pump_repository.find_nearby(
            lat=lat,
            lng=lng,
            radius_km=radius_km,
            fuel_type=fuel_type,
            is_open=is_open,
            limit=limit,
        )

        for p in db_pumps:
            p["isPartner"] = True
            p["bookingAvailable"] = True
            p["sourceType"] = "PARTNER"

        merged: list[dict[str, Any]] = list(db_pumps)
        diagnostics: dict[str, Any] = {
            "googlePlaces": {"status": "SKIPPED", "count": 0, "message": "External discovery disabled."},
            "openStreetMap": {"status": "SKIPPED", "count": 0, "message": "External discovery disabled."},
            "degraded": False,
            "cached": False,
            "summary": "",
        }

        # 2. Discover genuine external petrol pumps if enabled (marked bookingAvailable=False)
        if include_external:
            if hasattr(station_discovery_service, "discover_nearby_with_diagnostics"):
                disc_res = station_discovery_service.discover_nearby_with_diagnostics(
                    lat=lat,
                    lng=lng,
                    radius_km=radius_km,
                    fuel_type=fuel_type,
                    is_open_filter=is_open,
                )
                discovered = disc_res.get("stations", [])
                diagnostics = disc_res.get("diagnostics", diagnostics)
            else:
                discovered = station_discovery_service.discover_nearby_stations(
                    lat=lat,
                    lng=lng,
                    radius_km=radius_km,
                    fuel_type=fuel_type,
                    is_open_filter=is_open,
                )

            db = get_db()
            approved_place_ids: set[str] = set()
            for p in db_pumps:
                gpid = (p.get("googlePlaceId") or "").strip()
                if gpid:
                    approved_place_ids.add(gpid.replace("place-", ""))

            claim_status_by_place: dict[str, str] = {}
            try:
                claim_rows = db.execute(
                    """
                    SELECT google_place_id, status
                    FROM station_applications
                    WHERE google_place_id IS NOT NULL AND google_place_id != ''
                      AND status IN ('PENDING_REVIEW', 'UNDER_REVIEW', 'ADDITIONAL_INFORMATION_REQUIRED', 'APPROVED')
                    """
                ).fetchall()
                for crow in claim_rows:
                    gp = str(crow["google_place_id"] or "").replace("place-", "").strip()
                    if gp:
                        claim_status_by_place[gp] = str(crow["status"] or "")
            except Exception:
                pass

            for d in discovered:
                raw_place = str(d.get("googlePlaceId") or d.get("id") or "").replace("place-", "").strip()
                if raw_place and raw_place in approved_place_ids:
                    continue
                if not is_duplicate_station(d, db_pumps, proximity_km=0.25):
                    d["isPartner"] = False
                    d["bookingAvailable"] = False
                    d["approvalStatus"] = "EXTERNAL"
                    if raw_place and d.get("sourceType") == "GOOGLE_PLACES" and not d.get("googlePlaceId"):
                        d["googlePlaceId"] = raw_place
                    active_claim = claim_status_by_place.get(raw_place) if raw_place else None
                    d["claimStatus"] = active_claim or "UNCLAIMED"
                    merged.append(d)

        merged.sort(key=lambda x: x.get("distanceKm", 999.0))
        if limit and limit > 0:
            merged = merged[:limit]

        partner_count = sum(1 for s in merged if s.get("isPartner"))
        external_count = len(merged) - partner_count
        return {
            "stations": merged,
            "count": len(merged),
            "partnerCount": partner_count,
            "externalCount": external_count,
            "radiusKm": radius_km,
            "center": {"latitude": lat, "longitude": lng},
            "diagnostics": diagnostics,
        }

    @staticmethod
    def get_nearby(
        lat: float,
        lng: float,
        radius_km: float = 5.0,
        fuel_type: Optional[str] = None,
        is_open: Optional[bool] = None,
        limit: Optional[int] = None,
        include_external: bool = True,
    ) -> list[dict[str, Any]]:
        result = PumpService.get_nearby_with_meta(
            lat=lat,
            lng=lng,
            radius_km=radius_km,
            fuel_type=fuel_type,
            is_open=is_open,
            limit=limit,
            include_external=include_external,
        )
        return result["stations"]


pump_service = PumpService()
