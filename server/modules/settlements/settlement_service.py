# server/modules/settlements/settlement_service.py
from typing import Any, Optional
from server.database.repositories.settlement_repository import settlement_repository


class SettlementService:
    @staticmethod
    def list_settlements(pump_id: Optional[str] = None) -> list[dict[str, Any]]:
        return settlement_repository.find_all(pump_id)


settlement_service = SettlementService()
