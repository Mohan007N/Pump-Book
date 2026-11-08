# server/database/repositories/pump_repository.py
import json
import time
from typing import Any, Optional
from server.database.connection import get_db


def deserialize_pump(row: Any) -> dict[str, Any]:
    data = dict(row)
    data["isOpen"] = bool(data.get("isOpen", 1))
    fuels = data.get("fuels")
    data["fuels"] = json.loads(fuels) if isinstance(fuels, str) else (fuels or [])
    prices = data.get("prices")
    data["prices"] = json.loads(prices) if isinstance(prices, str) else (prices or {})
    amenities = data.get("amenities")
    data["amenities"] = json.loads(amenities) if isinstance(amenities, str) else (amenities or [])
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
    def create(p: dict[str, Any]) -> dict[str, Any]:
        db = get_db()
        pump_id = p.get("id") or f"pump-{int(time.time() * 1000)}"
        fuels = p.get("fuels", ["petrol", "diesel"])
        prices = p.get("prices", {})
        amenities = p.get("amenities", [])

        # Check if ownerId column exists
        cursor = db.execute("PRAGMA table_info(pumps)")
        columns = [row["name"] if isinstance(row, dict) else row[1] for row in cursor.fetchall()]
        has_owner_col = "ownerId" in columns

        if has_owner_col:
            db.execute("""
                INSERT INTO pumps (
                  id, name, brand, area, address, city, distanceKm, rating, totalReviews,
                  isOpen, openHours, availableSlotsCount, approxServiceTime, fuels, prices,
                  amenities, imageUrl, phone, approvalStatus, latitude, longitude, state, country, timezone, ownerId
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                pump_id, p.get("name", "New Station"), p.get("brand", "HP"),
                p.get("area", "City Center"), p.get("address", ""),
                p.get("city", "Chennai"), p.get("distanceKm", 3.5),
                p.get("rating", 5.0), p.get("totalReviews", 0),
                1 if p.get("isOpen") is not False else 0,
                p.get("openHours", "24 Hours Open"),
                p.get("availableSlotsCount", 16),
                p.get("approxServiceTime", "6-8 mins"),
                json.dumps(fuels) if not isinstance(fuels, str) else fuels,
                json.dumps(prices) if not isinstance(prices, str) else prices,
                json.dumps(amenities) if not isinstance(amenities, str) else amenities,
                p.get("imageUrl", ""), p.get("phone", ""),
                p.get("approvalStatus", "PENDING"),
                p.get("latitude"), p.get("longitude"),
                p.get("state", "Tamil Nadu"), p.get("country", "India"),
                p.get("timezone", "Asia/Kolkata"),
                p.get("ownerId")
            ))
        else:
            db.execute("""
                INSERT INTO pumps (
                  id, name, brand, area, address, city, distanceKm, rating, totalReviews,
                  isOpen, openHours, availableSlotsCount, approxServiceTime, fuels, prices,
                  amenities, imageUrl, phone, approvalStatus, latitude, longitude, state, country, timezone
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                pump_id, p.get("name", "New Station"), p.get("brand", "HP"),
                p.get("area", "City Center"), p.get("address", ""),
                p.get("city", "Chennai"), p.get("distanceKm", 3.5),
                p.get("rating", 5.0), p.get("totalReviews", 0),
                1 if p.get("isOpen") is not False else 0,
                p.get("openHours", "24 Hours Open"),
                p.get("availableSlotsCount", 16),
                p.get("approxServiceTime", "6-8 mins"),
                json.dumps(fuels) if not isinstance(fuels, str) else fuels,
                json.dumps(prices) if not isinstance(prices, str) else prices,
                json.dumps(amenities) if not isinstance(amenities, str) else amenities,
                p.get("imageUrl", ""), p.get("phone", ""),
                p.get("approvalStatus", "PENDING"),
                p.get("latitude"), p.get("longitude"),
                p.get("state", "Tamil Nadu"), p.get("country", "India"),
                p.get("timezone", "Asia/Kolkata")
            ))
        db.commit()
        return PumpRepository.find_by_id(pump_id)  # type: ignore

    @staticmethod
    def update_status(pump_id: str, status: str) -> bool:
        db = get_db()
        cursor = db.execute(
            "UPDATE pumps SET approvalStatus = ?, updatedAt = datetime('now') WHERE id = ?",
            (status, pump_id)
        )
        db.commit()
        return cursor.rowcount > 0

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
