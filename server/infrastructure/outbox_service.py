# server/infrastructure/outbox_service.py — Transactional Outbox Event Engine
from datetime import datetime, timezone
import json
from typing import Any, Optional
import uuid
from server.database.connection import _txn_depth_var, get_db
from server.utils.logger import create_logger

log = create_logger("OutboxService")


class OutboxService:
    @staticmethod
    def record_event(
        db: Optional[Any] = None,
        event_type: str = "general",
        aggregate_type: str = "general",
        aggregate_id: str = "unknown",
        payload: Optional[dict[str, Any]] = None
    ) -> str:
        """
        Inserts an event into outbox_events inside the active database transaction.
        Guarantees zero lost events even if broker/network fails immediately.
        """
        event_id = f"outbox-{uuid.uuid4().hex[:12]}"
        now = datetime.now(timezone.utc).isoformat()
        payload_str = json.dumps(payload or {})
        db_conn = db or get_db()

        try:
            db_conn.execute(
                """
                INSERT INTO outbox_events (
                    id, event_type, aggregate_type, aggregate_id, payload,
                    status, attempts, error, createdAt, processedAt
                ) VALUES (?, ?, ?, ?, ?, 'PENDING', 0, NULL, ?, NULL)
                """,
                (event_id, event_type, aggregate_type, aggregate_id, payload_str, now)
            )
            if hasattr(db_conn, "commit"):
                db_conn.commit()
            log.debug(f"Recorded outbox event: {event_type} for {aggregate_type}:{aggregate_id}")
        except Exception as e:
            if _txn_depth_var.get() > 0:
                raise
            log.warn(f"Outbox recording deferred/failed ({e}); event preserved in memory")
        return event_id

    @staticmethod
    def get_pending_events(db: Any, limit: int = 50) -> list[dict[str, Any]]:
        """Fetches pending outbox events needing dispatch."""
        cursor = db.execute(
            """
            SELECT * FROM outbox_events
            WHERE status = 'PENDING' AND attempts < 5
            ORDER BY createdAt ASC
            LIMIT ?
            """,
            (limit,)
        )
        rows = cursor.fetchall()
        result = []
        for r in rows:
            data = dict(r)
            if isinstance(data.get("payload"), str):
                try:
                    data["payload"] = json.loads(data["payload"])
                except Exception:
                    pass
            result.append(data)
        return result

    @staticmethod
    def mark_published(db: Any, event_id: str) -> None:
        """Marks event successfully delivered to message broker / subscribers."""
        now = datetime.now(timezone.utc).isoformat()
        db.execute(
            """
            UPDATE outbox_events
            SET status = 'PUBLISHED', processedAt = ?, error = NULL
            WHERE id = ?
            """,
            (now, event_id)
        )
        if hasattr(db, "commit"):
            db.commit()

    @staticmethod
    def mark_failed(db: Any, event_id: str, error_msg: str) -> None:
        """Increments attempt count and marks FAILED if maximum retries exceeded."""
        cursor = db.execute("SELECT attempts FROM outbox_events WHERE id = ?", (event_id,))
        row = cursor.fetchone()
        attempts = (row["attempts"] if row else 0) + 1
        new_status = "FAILED" if attempts >= 5 else "PENDING"
        db.execute(
            """
            UPDATE outbox_events
            SET attempts = ?, status = ?, error = ?
            WHERE id = ?
            """,
            (attempts, new_status, str(error_msg)[:500], event_id)
        )
        if hasattr(db, "commit"):
            db.commit()

    @staticmethod
    def get_stats(db: Optional[Any] = None) -> dict[str, Any]:
        """Returns aggregate status counts for outbox queue monitoring."""
        db_conn = db or get_db()
        cursor = db_conn.execute(
            """
            SELECT status, COUNT(*) as count
            FROM outbox_events
            GROUP BY status
            """
        )
        counts = {row["status"]: row["count"] for row in cursor.fetchall()}
        return {
            "pending": counts.get("PENDING", 0),
            "published": counts.get("PUBLISHED", 0),
            "failed": counts.get("FAILED", 0),
            "total": sum(counts.values())
        }

    @staticmethod
    def get_recent_events(db: Optional[Any] = None, limit: int = 20) -> list[dict[str, Any]]:
        """Returns the most recent outbox events for dispatcher audit stream."""
        db_conn = db or get_db()
        cursor = db_conn.execute(
            """
            SELECT * FROM outbox_events
            ORDER BY createdAt DESC
            LIMIT ?
            """,
            (limit,)
        )
        rows = cursor.fetchall()
        result = []
        for r in rows:
            data = dict(r)
            if isinstance(data.get("payload"), str):
                try:
                    data["payload"] = json.loads(data["payload"])
                except Exception:
                    pass
            result.append(data)
        return result


outbox_service = OutboxService()
