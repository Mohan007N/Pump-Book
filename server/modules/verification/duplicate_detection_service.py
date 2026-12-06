# server/modules/verification/duplicate_detection_service.py
# Duplicate station detection across partner pumps, active registrations/claims, and Google Place IDs
from difflib import SequenceMatcher
import re
from typing import Any, Optional

from server.database.connection import get_db
from server.modules.geolocation.station_discovery_service import haversine_km


def normalize_place_id(raw_place_id: Optional[str]) -> str:
    clean = (raw_place_id or "").strip()
    if clean.startswith("place-"):
        return clean[6:]
    return clean


def _normalize_text(val: Optional[str]) -> str:
    clean = re.sub(r"\b(petrol|pump|bunk|fuel|station|filling|service|hub|center|centre|express)\b", " ", (val or "").lower())
    clean = re.sub(r"[^a-z0-9\s]", " ", clean)
    return re.sub(r"\s+", " ", clean).strip()


def _text_similarity(a: Optional[str], b: Optional[str]) -> float:
    na = _normalize_text(a)
    nb = _normalize_text(b)
    if not na or not nb:
        return 0.0
    if na == nb:
        return 1.0
    return SequenceMatcher(None, na, nb).ratio()


class DuplicateDetectionService:
    @staticmethod
    def check_duplicates(
        station_name: str,
        address: str,
        latitude: float,
        longitude: float,
        google_place_id: Optional[str] = None,
        exclude_application_id: Optional[str] = None,
        exclude_station_id: Optional[str] = None,
    ) -> dict[str, Any]:
        """
        Evaluate whether a registration or claim matches an existing approved partner station,
        an active application/claim, or shares a Google Place ID / close name+address+coordinates.
        Never automatically blocks solely because a distinct petrol bunk happens to be nearby.
        """
        db = get_db()
        norm_place_id = normalize_place_id(google_place_id)
        warnings: list[dict[str, Any]] = []
        has_blocking_duplicate = False
        blocking_reason: Optional[str] = None

        # 1. Inspect existing pumps table (all statuses except permanently excluded)
        pump_rows = db.execute(
            "SELECT id, name, brand, address, area, city, latitude, longitude, approvalStatus, googlePlaceId FROM pumps"
        ).fetchall()

        for row in pump_rows:
            p = dict(row)
            if exclude_station_id and p["id"] == exclude_station_id:
                continue

            p_place = normalize_place_id(p.get("googlePlaceId"))
            p_status = (p.get("approvalStatus") or "PENDING").upper()
            plat = p.get("latitude")
            plng = p.get("longitude")
            dist_km: Optional[float] = None
            if plat is not None and plng is not None:
                dist_km = haversine_km(float(latitude), float(longitude), float(plat), float(plng))

            name_sim = _text_similarity(station_name, p.get("name"))
            addr_sim = _text_similarity(address, p.get("address"))

            if norm_place_id and p_place and norm_place_id == p_place:
                has_blocking_duplicate = True
                blocking_reason = (
                    f"This station is already registered on FuelSlot (status: {p_status}). "
                    "Multiple active partner registrations are not allowed for the same Google Place."
                )
                warnings.append({
                    "severity": "BLOCKING",
                    "matchType": "GOOGLE_PLACE_ID_EXACT",
                    "source": "PARTNER_PUMP",
                    "stationId": p["id"],
                    "googlePlaceId": p_place,
                    "name": p["name"],
                    "brand": p["brand"],
                    "address": p["address"],
                    "distanceKm": dist_km,
                    "status": p_status,
                    "canClaimExisting": False,
                    "message": blocking_reason,
                })
                continue

            # High-confidence match on same station without Place ID: very close coords (<0.08 km) AND strong name/address match
            is_exact_same_spot = dist_km is not None and dist_km <= 0.08 and (name_sim >= 0.72 or addr_sim >= 0.75)
            is_likely_match = dist_km is not None and dist_km <= 0.25 and (name_sim >= 0.58 and addr_sim >= 0.55)

            if is_exact_same_spot and p_status in ("APPROVED", "PENDING", "SUSPENDED"):
                has_blocking_duplicate = True
                blocking_reason = (
                    f"A matching station '{p['name']}' already exists at this exact location (status: {p_status})."
                )
                warnings.append({
                    "severity": "BLOCKING",
                    "matchType": "COORDINATE_AND_NAME_MATCH",
                    "source": "PARTNER_PUMP",
                    "stationId": p["id"],
                    "googlePlaceId": p_place or None,
                    "name": p["name"],
                    "brand": p["brand"],
                    "address": p["address"],
                    "distanceKm": dist_km,
                    "status": p_status,
                    "canClaimExisting": False,
                    "message": blocking_reason,
                })
            elif is_likely_match:
                warnings.append({
                    "severity": "WARNING",
                    "matchType": "POSSIBLE_MATCH",
                    "source": "PARTNER_PUMP",
                    "stationId": p["id"],
                    "googlePlaceId": p_place or None,
                    "name": p["name"],
                    "brand": p["brand"],
                    "address": p["address"],
                    "distanceKm": dist_km,
                    "status": p_status,
                    "canClaimExisting": False,
                    "message": f"Nearby FuelSlot station '{p['name']}' ({dist_km} km away) has a similar name/address.",
                })

        # 2. Inspect active station_applications (PENDING_REVIEW, UNDER_REVIEW, ADDITIONAL_INFORMATION_REQUIRED, APPROVED)
        app_rows = db.execute(
            """
            SELECT id, application_type, station_id, google_place_id, station_name, brand, address,
                   latitude, longitude, status
            FROM station_applications
            WHERE status IN ('PENDING_REVIEW', 'UNDER_REVIEW', 'ADDITIONAL_INFORMATION_REQUIRED', 'APPROVED')
            """
        ).fetchall()

        for row in app_rows:
            a = dict(row)
            if exclude_application_id and a["id"] == exclude_application_id:
                continue

            a_place = normalize_place_id(a.get("google_place_id"))
            a_status = (a.get("status") or "").upper()
            dist_km = haversine_km(float(latitude), float(longitude), float(a["latitude"]), float(a["longitude"]))
            name_sim = _text_similarity(station_name, a.get("station_name"))
            addr_sim = _text_similarity(address, a.get("address"))

            if norm_place_id and a_place and norm_place_id == a_place:
                has_blocking_duplicate = True
                blocking_reason = (
                    f"This station already has an active application or claim ({a_status}). "
                    "Only one active claim is permitted per station."
                )
                warnings.append({
                    "severity": "BLOCKING",
                    "matchType": "ACTIVE_CLAIM_PLACE_ID",
                    "source": "STATION_APPLICATION",
                    "applicationId": a["id"],
                    "stationId": a.get("station_id"),
                    "googlePlaceId": a_place,
                    "name": a["station_name"],
                    "brand": a["brand"],
                    "address": a["address"],
                    "distanceKm": dist_km,
                    "status": a_status,
                    "canClaimExisting": False,
                    "message": blocking_reason,
                })
                continue

            if dist_km <= 0.08 and (name_sim >= 0.72 or addr_sim >= 0.75):
                has_blocking_duplicate = True
                blocking_reason = (
                    f"An active application ({a['id']}, status: {a_status}) already exists for '{a['station_name']}' at this location."
                )
                warnings.append({
                    "severity": "BLOCKING",
                    "matchType": "ACTIVE_APPLICATION_MATCH",
                    "source": "STATION_APPLICATION",
                    "applicationId": a["id"],
                    "stationId": a.get("station_id"),
                    "googlePlaceId": a_place or None,
                    "name": a["station_name"],
                    "brand": a["brand"],
                    "address": a["address"],
                    "distanceKm": dist_km,
                    "status": a_status,
                    "canClaimExisting": False,
                    "message": blocking_reason,
                })
            elif dist_km <= 0.25 and name_sim >= 0.58 and addr_sim >= 0.55:
                warnings.append({
                    "severity": "WARNING",
                    "matchType": "SIMILAR_ACTIVE_APPLICATION",
                    "source": "STATION_APPLICATION",
                    "applicationId": a["id"],
                    "stationId": a.get("station_id"),
                    "googlePlaceId": a_place or None,
                    "name": a["station_name"],
                    "brand": a["brand"],
                    "address": a["address"],
                    "distanceKm": dist_km,
                    "status": a_status,
                    "canClaimExisting": False,
                    "message": f"Possible duplicate active application for '{a['station_name']}' ({dist_km} km away, {a_status}).",
                })

        return {
            "hasBlockingDuplicate": has_blocking_duplicate,
            "blockingReason": blocking_reason,
            "warnings": warnings,
        }


duplicate_detection_service = DuplicateDetectionService()

