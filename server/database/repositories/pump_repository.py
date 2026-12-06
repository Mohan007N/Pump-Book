# server/database/repositories/pump_repository.py
import json
import time
from typing import Any, Optional
from server.database.connection import get_db, now_utc_iso


def deserialize_pump(row: Any) -> dict[str, Any]:
    data = dict(row)
    data["isOpen"] = bool(data.get("isOpen", 1))
    fuels = data.get("fuels")
    data["fuels"] = json.loads(fuels) if isinstance(fuels, str) else (fuels or [])
    prices = data.get("prices")
    data["prices"] = json.loads(prices) if isinstance(prices, str) else (prices or {})
    amenities = data.get("amenities")
    data["amenities"] = json.loads(amenities) if isinstance(amenities, str) else (amenities or [])
    bd = data.get("businessDetails")
    if isinstance(bd, str):
        try:
            data["businessDetails"] = json.loads(bd)
        except Exception:
            pass
    status = (data.get("approvalStatus") or "PENDING").upper()
    is_verified = bool(data.get("isVerifiedPartner", 1)) and status == "APPROVED"
    data["isPartner"] = is_verified
    data["bookingAvailable"] = status == "APPROVED"
    data["sourceType"] = "PARTNER"
    return data


import math

def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Calculates real great-circle distance between two GPS coordinates in kilometers."""
    R = 6371.0  # Earth's radius in km
    dlat = math.radians(lat2 - lat1)
    dlon = math.radians(lon2 - lon1)
    a = (
        math.sin(dlat / 2.0) ** 2
        + math.cos(math.radians(lat1))
        * math.cos(math.radians(lat2))
        * (math.sin(dlon / 2.0) ** 2)
    )
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(max(0.0, 1.0 - a)))
    return round(R * c, 2)


class PumpRepository:
    @staticmethod
    def find_all(status: Optional[str] = None) -> list[dict[str, Any]]:
        sql = "SELECT * FROM pumps"
        params: list[Any] = []
        if status:
            sql += " WHERE approvalStatus = ?"
            params.append(status)
        sql += " ORDER BY name ASC"
        cursor = get_db().execute(sql, tuple(params))
        return [deserialize_pump(row) for row in cursor.fetchall()]

    @staticmethod
    def find_by_id(pump_id: str) -> Optional[dict[str, Any]]:
        cursor = get_db().execute("SELECT * FROM pumps WHERE id = ?", (pump_id,))
        row = cursor.fetchone()
        return deserialize_pump(row) if row else None

    @staticmethod
    def find_nearby(
        lat: float,
        lng: float,
        radius_km: float = 5.0,
        fuel_type: Optional[str] = None,
        is_open: Optional[bool] = None,
        limit: Optional[int] = None,
    ) -> list[dict[str, Any]]:
        """
        Finds partner stations filtered by real geographic distance.
        Authoritative source: Only returns APPROVED FuelSlot partner stations.
        """
        from server.database.repositories.fuel_price_repository import fuel_price_repository

        sql = "SELECT * FROM pumps WHERE approvalStatus = 'APPROVED'"
        params: list[Any] = []
        if is_open is not None:
            sql += " AND isOpen = ?"
            params.append(1 if is_open else 0)

        cursor = get_db().execute(sql, tuple(params))
        all_approved = [deserialize_pump(row) for row in cursor.fetchall()]

        nearby: list[dict[str, Any]] = []
        for p in all_approved:
            plat = p.get("latitude")
            plng = p.get("longitude")
            if plat is None or plng is None:
                continue

            dist = haversine_km(lat, lng, float(plat), float(plng))
            p["distanceKm"] = dist

            # Fuel type filter if requested
            if fuel_type and fuel_type.lower() != "all":
                fuels = [str(f).lower() for f in p.get("fuels", [])]
                if fuel_type.lower() not in fuels:
                    continue

            # Radius filter (only if radius_km > 0)
            if radius_km > 0 and dist > radius_km:
                continue

            # Attach verified fuel prices
            try:
                prices_list = fuel_price_repository.get_prices_for_pump(p["id"])
                p["fuelPrices"] = prices_list
                # Merge into prices dict for backward compatibility
                if prices_list:
                    price_dict = dict(p.get("prices") or {})
                    for pr in prices_list:
                        cat = pr.get("fuelCategory", "").lower()
                        if cat:
                            price_dict[cat] = pr.get("pricePerUnit")
                    p["prices"] = price_dict
            except Exception:
                p["fuelPrices"] = []

            nearby.append(p)

        # Sort by exact geographic distance ascending
        nearby.sort(key=lambda x: x["distanceKm"])

        if limit and limit > 0:
            return nearby[:limit]
        return nearby

    @staticmethod
    def find_by_owner_id(owner_id: str) -> list[dict[str, Any]]:
        cursor = get_db().execute("SELECT * FROM pumps WHERE ownerId = ? ORDER BY name ASC", (owner_id,))
        return [deserialize_pump(row) for row in cursor.fetchall()]

    @staticmethod
    def find_by_google_place_id(place_id: str) -> Optional[dict[str, Any]]:
        clean = (place_id or "").strip()
        if clean.startswith("place-"):
            clean = clean[6:]
        if not clean:
            return None
        cursor = get_db().execute(
            "SELECT * FROM pumps WHERE googlePlaceId = ? OR googlePlaceId = ?",
            (clean, f"place-{clean}"),
        )
        row = cursor.fetchone()
        return deserialize_pump(row) if row else None

    @staticmethod
    def create(p: dict[str, Any]) -> dict[str, Any]:
        db = get_db()
        pump_id = p.get("id") or f"pump-{int(time.time() * 1000)}"
        fuels = p.get("fuels", ["petrol", "diesel"])
        prices = p.get("prices", {})
        amenities = p.get("amenities", [])
        business_details = p.get("businessDetails")
        now = now_utc_iso()

        cursor = db.execute("PRAGMA table_info(pumps)")
        columns = {row["name"] if isinstance(row, dict) else row[1] for row in cursor.fetchall()}

        col_values: list[tuple[str, Any]] = [
            ("id", pump_id),
            ("name", p.get("name", "New Station")),
            ("brand", p.get("brand", "HP")),
            ("area", p.get("area", "")),
            ("address", p.get("address", "")),
            ("city", p.get("city", "")),
            ("distanceKm", p.get("distanceKm")),
            ("rating", p.get("rating", 0.0)),
            ("totalReviews", p.get("totalReviews", 0)),
            ("isOpen", 1 if p.get("isOpen") is not False else 0),
            ("openHours", p.get("openHours", "06:00 AM - 11:00 PM")),
            ("availableSlotsCount", p.get("availableSlotsCount", p.get("slotCapacity", 4))),
            ("approxServiceTime", p.get("approxServiceTime", "6-8 mins")),
            ("fuels", json.dumps(fuels) if not isinstance(fuels, str) else fuels),
            ("prices", json.dumps(prices) if not isinstance(prices, str) else prices),
            ("amenities", json.dumps(amenities) if not isinstance(amenities, str) else amenities),
            ("imageUrl", p.get("imageUrl", "")),
            ("phone", p.get("phone", "")),
            ("approvalStatus", p.get("approvalStatus", "PENDING")),
            ("latitude", p.get("latitude")),
            ("longitude", p.get("longitude")),
            ("state", p.get("state", "")),
            ("country", p.get("country", "India")),
            ("timezone", p.get("timezone", "Asia/Kolkata")),
        ]
        if "ownerId" in columns:
            col_values.append(("ownerId", p.get("ownerId")))
        if "businessDetails" in columns and business_details is not None:
            col_values.append(("businessDetails", json.dumps(business_details) if not isinstance(business_details, str) else business_details))
        if "submittedAt" in columns:
            col_values.append(("submittedAt", now))
        if "slotCapacity" in columns:
            col_values.append(("slotCapacity", int(p.get("slotCapacity") or 4)))
        if "googlePlaceId" in columns and p.get("googlePlaceId") is not None:
            col_values.append(("googlePlaceId", p.get("googlePlaceId")))
        if "district" in columns and p.get("district") is not None:
            col_values.append(("district", p.get("district")))
        if "pincode" in columns and p.get("pincode") is not None:
            col_values.append(("pincode", p.get("pincode")))
        if "contactEmail" in columns and p.get("contactEmail") is not None:
            col_values.append(("contactEmail", p.get("contactEmail")))
        if "ownerName" in columns and p.get("ownerName") is not None:
            col_values.append(("ownerName", p.get("ownerName")))
        if "ownerPhone" in columns and p.get("ownerPhone") is not None:
            col_values.append(("ownerPhone", p.get("ownerPhone")))
        if "applicationId" in columns and p.get("applicationId") is not None:
            col_values.append(("applicationId", p.get("applicationId")))
        if "isVerifiedPartner" in columns:
            status_val = str(p.get("approvalStatus") or "PENDING").upper()
            col_values.append(("isVerifiedPartner", 1 if status_val == "APPROVED" else 0))

        cols_sql = ", ".join(c for c, _ in col_values)
        placeholders = ", ".join("?" for _ in col_values)
        vals = tuple(v for _, v in col_values)
        db.execute(f"INSERT INTO pumps ({cols_sql}) VALUES ({placeholders})", vals)
        db.commit()
        return PumpRepository.find_by_id(pump_id)  # type: ignore

    @staticmethod
    def update_status(pump_id: str, status: str, reason: Optional[str] = None) -> bool:
        db = get_db()
        now = now_utc_iso()
        cursor = db.execute("PRAGMA table_info(pumps)")
        columns = {row["name"] if isinstance(row, dict) else row[1] for row in cursor.fetchall()}

        set_parts = ["approvalStatus = ?", "updatedAt = ?"]
        params: list[Any] = [status, now]
        if "isVerifiedPartner" in columns:
            set_parts.append("isVerifiedPartner = ?")
            params.append(1 if str(status).upper() == "APPROVED" else 0)
        if "reviewedAt" in columns:
            set_parts.append("reviewedAt = ?")
            params.append(now)
        if "rejectionReason" in columns and reason is not None:
            set_parts.append("rejectionReason = ?")
            params.append(reason)
        if "suspendedAt" in columns:
            if str(status).upper() == "SUSPENDED":
                set_parts.append("suspendedAt = ?")
                params.append(now)
            elif str(status).upper() == "APPROVED":
                set_parts.append("suspendedAt = ?")
                params.append(None)
        if "suspensionReason" in columns:
            if str(status).upper() == "SUSPENDED":
                set_parts.append("suspensionReason = ?")
                params.append(reason or "Suspended by Super Admin")
            elif str(status).upper() == "APPROVED":
                set_parts.append("suspensionReason = ?")
                params.append(None)
        params.append(pump_id)

        cur = db.execute(f"UPDATE pumps SET {', '.join(set_parts)} WHERE id = ?", tuple(params))
        db.commit()
        return cur.rowcount > 0

    @staticmethod
    def search(filters: dict[str, Any]) -> list[dict[str, Any]]:
        sql = "SELECT * FROM pumps WHERE approvalStatus = ?"
        params: list[Any] = ["APPROVED"]

        if filters.get("brand"):
            sql += " AND brand = ?"
            params.append(filters["brand"])
        if filters.get("isOpen") is not None:
            sql += " AND isOpen = ?"
            params.append(1 if filters["isOpen"] else 0)
        if filters.get("city"):
            sql += " AND city = ?"
            params.append(filters["city"])

        sql += " ORDER BY rating DESC"
        cursor = get_db().execute(sql, tuple(params))
        results = [deserialize_pump(row) for row in cursor.fetchall()]

        if filters.get("fuelType"):
            results = [p for p in results if filters["fuelType"] in p["fuels"]]

        return results

    @staticmethod
    def count() -> int:
        cursor = get_db().execute("SELECT COUNT(*) as count FROM pumps")
        return cursor.fetchone()["count"]

    @staticmethod
    def count_by_status() -> dict[str, int]:
        cursor = get_db().execute("SELECT approvalStatus, COUNT(*) as count FROM pumps GROUP BY approvalStatus")
        return {row["approvalStatus"]: row["count"] for row in cursor.fetchall()}


pump_repository = PumpRepository()
