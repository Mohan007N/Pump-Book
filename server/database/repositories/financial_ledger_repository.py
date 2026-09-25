# server/database/repositories/financial_ledger_repository.py — Immutable Double-Entry Ledger
from datetime import datetime, timezone
import json
from typing import Any, Optional
import uuid
from server.database.connection import get_db
from server.utils.currency import rupees_to_paise
from server.utils.logger import create_logger

log = create_logger("FinancialLedger")


class FinancialLedgerRepository:
    @staticmethod
    def record_entry(
        transaction_id: str,
        entry_type: str,
        account_from: str,
        account_to: str,
        amount_rupees: float,
        booking_id: Optional[str] = None,
        pump_id: Optional[str] = None,
        description: Optional[str] = None,
        metadata: Optional[dict[str, Any]] = None,
        db: Optional[Any] = None
    ) -> dict[str, Any]:
        """Records an immutable financial ledger entry."""
        db_conn = db or get_db()
        entry_id = f"ldg-{uuid.uuid4().hex[:12]}"
        now = datetime.now(timezone.utc).isoformat()
        paise = rupees_to_paise(amount_rupees)
        meta_str = json.dumps(metadata or {})

        try:
            db_conn.execute(
                """
                INSERT INTO financial_ledger (
                    id, transactionId, bookingId, pumpId, entryType,
                    accountFrom, accountTo, amount, amountPaise, currency,
                    description, metadata, createdAt
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'INR', ?, ?, ?)
                """,
                (
                    entry_id, transaction_id, booking_id, pump_id, entry_type,
                    account_from, account_to, amount_rupees, paise,
                    description or "", meta_str, now
                )
            )
            if hasattr(db_conn, "commit"):
                db_conn.commit()
            log.info(
                f"Ledger Entry [{entry_type}]: {account_from} -> {account_to} Rs.{amount_rupees} (paise: {paise})"
            )
        except Exception as e:
            log.warn(f"Financial ledger entry recording deferred/failed ({e})")
        return {
            "id": entry_id,
            "transactionId": transaction_id,
            "entryType": entry_type,
            "accountFrom": account_from,
            "accountTo": account_to,
            "amount": amount_rupees,
            "amountPaise": paise,
            "createdAt": now,
        }

    @staticmethod
    def get_entries_for_booking(booking_id: str) -> list[dict[str, Any]]:
        db = get_db()
        cursor = db.execute(
            "SELECT * FROM financial_ledger WHERE bookingId = ? ORDER BY createdAt ASC",
            (booking_id,)
        )
        return [dict(r) for r in cursor.fetchall()]

    @staticmethod
    def get_entries_for_pump(pump_id: str, limit: int = 100) -> list[dict[str, Any]]:
        db = get_db()
        cursor = db.execute(
            "SELECT * FROM financial_ledger WHERE pumpId = ? ORDER BY createdAt DESC LIMIT ?",
            (pump_id, limit)
        )
        return [dict(r) for r in cursor.fetchall()]


financial_ledger_repository = FinancialLedgerRepository()
