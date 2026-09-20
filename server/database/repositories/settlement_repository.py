# server/database/repositories/settlement_repository.py
from typing import Any, Optional
from server.database.connection import get_db


class SettlementRepository:
    @staticmethod
    def find_all(pump_id: Optional[str] = None) -> list[dict[str, Any]]:
        if pump_id:
            cursor = get_db().execute(
                "SELECT * FROM settlements WHERE pumpId = ? ORDER BY date DESC",
                (pump_id,)
            )
        else:
            cursor = get_db().execute("SELECT * FROM settlements ORDER BY date DESC")
        return [dict(row) for row in cursor.fetchall()]

    @staticmethod
    def find_by_id(settlement_id: str) -> Optional[dict[str, Any]]:
        cursor = get_db().execute("SELECT * FROM settlements WHERE id = ?", (settlement_id,))
        row = cursor.fetchone()
        return dict(row) if row else None

    @staticmethod
    def create(settlement: dict[str, Any]) -> Optional[dict[str, Any]]:
        db = get_db()
        db.execute("""
            INSERT INTO settlements (id, date, pumpName, pumpId, totalOrders, grossAmount, platformFee, netPayout, status, payoutUtr)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            settlement["id"], settlement["date"], settlement["pumpName"],
            settlement.get("pumpId"), settlement["totalOrders"],
            settlement["grossAmount"], settlement["platformFee"],
            settlement["netPayout"], settlement.get("status", "PENDING"),
            settlement.get("payoutUtr")
        ))
        db.commit()
        return SettlementRepository.find_by_id(settlement["id"])

    @staticmethod
    def total_platform_revenue() -> float:
        cursor = get_db().execute("SELECT COALESCE(SUM(platformFee), 0) as total FROM settlements")
        return float(cursor.fetchone()["total"])

    @staticmethod
    def count() -> int:
        cursor = get_db().execute("SELECT COUNT(*) as count FROM settlements")
        return cursor.fetchone()["count"]


settlement_repository = SettlementRepository()
