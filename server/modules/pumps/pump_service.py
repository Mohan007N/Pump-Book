# server/modules/pumps/pump_service.py
from typing import Any, Optional
from server.database.repositories.pump_repository import pump_repository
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
        return pump_repository.find_nearby(
            lat=lat,
            lng=lng,
            radius_km=radius_km,
            fuel_type=fuel_type,
            is_open=is_open,
            limit=limit,
        )


pump_service = PumpService()
