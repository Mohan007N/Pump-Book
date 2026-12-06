from contextlib import nullcontext
import threading
from typing import Any, Optional
import uuid
from server.config import config
from server.database.connection import get_db
from server.utils.helpers import generate_slot_windows, get_slot_group, normalize_date_iso


class SlotRepository:
    @staticmethod
    def _get_pump_schedule_config(pump_id: str) -> Optional[dict[str, Any]]:
        db = get_db()
        row = db.execute(
            "SELECT id, openHours, slotCapacity, timezone, approvalStatus, isOpen FROM pumps WHERE id = ?",
            (pump_id,),
        ).fetchone()
        return dict(row) if row else None

    @staticmethod
    def get_for_pump_date(pump_id: str, date: str) -> list[dict[str, Any]]:
        db = get_db()
        pump = SlotRepository._get_pump_schedule_config(pump_id)
        if not pump:
            return []

        try:
            norm_date = normalize_date_iso(date)
        except ValueError:
            return []

        cursor = db.execute(
            "SELECT * FROM slots WHERE pumpId = ? AND date = ? ORDER BY timeWindow ASC",
            (pump_id, norm_date),
        )
        rows = [dict(r) for r in cursor.fetchall()]

        expected_windows = generate_slot_windows(open_hours=pump.get("openHours"))
        existing_windows = {r.get("timeWindow") for r in rows}
        if not rows or any(w not in existing_windows for w in expected_windows):
            SlotRepository.generate_slots(
                pump_id,
                norm_date,
                capacity=int(pump.get("slotCapacity") or 4),
                open_hours=pump.get("openHours"),
            )
            cursor = db.execute(
                "SELECT * FROM slots WHERE pumpId = ? AND date = ? ORDER BY timeWindow ASC",
                (pump_id, norm_date),
            )
            rows = [dict(r) for r in cursor.fetchall()]

        return rows

    @staticmethod
    def generate_slots(
        pump_id: str,
        date: str,
        capacity: Optional[int] = None,
        open_hours: Optional[str] = None,
    ) -> None:
        db = get_db()
        pump = SlotRepository._get_pump_schedule_config(pump_id)
        if not pump:
            return

        try:
            norm_date = normalize_date_iso(date)
        except ValueError:
            return

        effective_capacity = max(1, int(capacity if capacity is not None else (pump.get("slotCapacity") or 4)))
        effective_hours = open_hours if open_hours is not None else pump.get("openHours")
        windows = generate_slot_windows(open_hours=effective_hours)
        records = []
        for w in windows:
            group = get_slot_group(w)
            records.append((
                f"slot-{uuid.uuid4().hex[:12]}",
                pump_id,
                norm_date,
                w,
                group,
                effective_capacity,
                0,
                "AVAILABLE",
                0,
            ))

        db.executemany("""
            INSERT INTO slots (id, pumpId, date, timeWindow, slotGroup, capacity, bookedCount, status, version)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT DO NOTHING
        """, records)
        db.commit()

    _slot_lock = threading.Lock()

    @classmethod
    def lock_slot(
        cls,
        pump_id: str,
        date: str,
        time_window: str,
        expected_version: Optional[int] = None,
    ) -> bool:
        """
        Atomically increment bookedCount only if bookedCount < capacity.
        If expected_version is supplied, also enforces optimistic concurrency version match.
        Thread-safe across simultaneous booking attempts.
        """
        lock_ctx = nullcontext() if config.is_postgres else cls._slot_lock
        with lock_ctx:
            db = get_db()
            if expected_version is not None:
                cursor = db.execute("""
                    UPDATE slots
                    SET bookedCount = bookedCount + 1,
                        version = version + 1,
                        status = CASE
                          WHEN bookedCount + 1 >= capacity THEN 'BOOKED'
                          WHEN bookedCount + 1 >= capacity - 1 THEN 'ALMOST_FULL'
                          ELSE 'AVAILABLE'
                        END
                    WHERE pumpId = ? AND date = ? AND timeWindow = ? AND version = ? AND bookedCount < capacity
                """, (pump_id, date, time_window, expected_version))
            else:
                cursor = db.execute("""
                    UPDATE slots
                    SET bookedCount = bookedCount + 1,
                        version = version + 1,
                        status = CASE
                          WHEN bookedCount + 1 >= capacity THEN 'BOOKED'
                          WHEN bookedCount + 1 >= capacity - 1 THEN 'ALMOST_FULL'
                          ELSE 'AVAILABLE'
                        END
                    WHERE pumpId = ? AND date = ? AND timeWindow = ? AND bookedCount < capacity
                """, (pump_id, date, time_window))
            db.commit()
            return cursor.rowcount > 0


    @classmethod
    def release_slot(cls, pump_id: str, date: str, time_window: str) -> bool:
        """Release a slot reservation on cancellation or expiration."""
        lock_ctx = nullcontext() if config.is_postgres else cls._slot_lock
        with lock_ctx:
            db = get_db()
            cursor = db.execute("""
                UPDATE slots
                SET bookedCount = MAX(0, bookedCount - 1),
                    version = version + 1,
                    status = CASE
                      WHEN MAX(0, bookedCount - 1) >= capacity THEN 'BOOKED'
                      WHEN MAX(0, bookedCount - 1) >= capacity - 1 THEN 'ALMOST_FULL'
                      ELSE 'AVAILABLE'
                    END
                WHERE pumpId = ? AND date = ? AND timeWindow = ?
            """, (pump_id, date, time_window))
            db.commit()
            return cursor.rowcount > 0


    @staticmethod
    def find_slot(pump_id: str, date: str, time_window: str) -> Optional[dict[str, Any]]:
        cursor = get_db().execute(
            "SELECT * FROM slots WHERE pumpId = ? AND date = ? AND timeWindow = ?",
            (pump_id, date, time_window)
        )
        row = cursor.fetchone()
        return dict(row) if row else None


slot_repository = SlotRepository()
