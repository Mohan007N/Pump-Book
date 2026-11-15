# server/modules/pumps/pump_service.py
from typing import Any, Optional
from server.database.repositories.pump_repository import pump_repository
from server.modules.geolocation.station_discovery_service import station_discovery_service, haversine_km
from server.utils.errors import NotFoundError
from server.events.event_bus import event_bus


class PumpService:
    @staticmethod
    def list_pumps(status: Optional[str] = None) -> list[dict[str, Any]]:
        return pump_repository.find_all(status)

    @staticmethod
    def get_pump_by_id(pump_id: str) -> dict[str, Any]:
        pump = pump_repository.find_by_id(pump_id)
        if not pump:
            raise NotFoundError("Pump station", pump_id)
        return pump

    @staticmethod
    def register_pump(data: dict[str, Any]) -> dict[str, Any]:
        return pump_repository.create({**data, "approvalStatus": "PENDING"})

    @staticmethod
    def update_status(pump_id: str, status: str) -> dict[str, Any]:
        success = pump_repository.update_status(pump_id, status)
        if not success:
            raise NotFoundError("Pump station", pump_id)
        pump = pump_repository.find_by_id(pump_id)
        if status == "APPROVED":
            event_bus.emit("pump.approved", {"pump": pump})
        return pump  # type: ignore

    @staticmethod
    def search(filters: dict[str, Any]) -> list[dict[str, Any]]:
        return pump_repository.search(filters)

    @staticmethod
    def get_nearby(
        lat: float,
        lng: float,
        radius_km: float = 5.0,
        fuel_type: Optional[str] = None,
        is_open: Optional[bool] = None,
        limit: Optional[int] = None,
    ) -> list[dict[str, Any]]:
        # 1. Fetch registered database partner pumps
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

        # 2. Discover real-world surrounding petrol pumps dynamically
        try:
            discovered = station_discovery_service.discover_nearby_stations(
                lat=lat,
                lng=lng,
                radius_km=radius_km,
                fuel_type=fuel_type,
                is_open_filter=is_open,
            )
        except Exception:
            discovered = []

        # 3. Merge: exclude discovered stations that duplicate database stations (within 200m)
        merged: list[dict[str, Any]] = list(db_pumps)
        for d in discovered:
            if not any(
                haversine_km(d["latitude"], d["longitude"], p["latitude"], p["longitude"]) < 0.25
                for p in db_pumps
                if p.get("latitude") and p.get("longitude")
            ):
                merged.append(d)

        # Sort by distance
        merged.sort(key=lambda x: x.get("distanceKm", 999.0))
        if limit and limit > 0:
            return merged[:limit]
        return merged


pump_service = PumpService()
