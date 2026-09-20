# server/database/repositories/slot_repository.py
from typing import Any, Optional
from server.database.connection import get_db
from server.utils.helpers import generate_id, generate_slot_windows, get_slot_group


class SlotRepository:
    @staticmethod
    def get_for_pump_date(pump_id: str, date: str) -> list[dict[str, Any]]:
        db = get_db()
        pump = db.execute("SELECT id FROM pumps WHERE id = ?", (pump_id,)).fetchone()
        if not pump:
            return []

        cursor = db.execute(
            "SELECT * FROM slots WHERE pumpId = ? AND date = ? ORDER BY timeWindow ASC",
            (pump_id, date)
        )
        rows = [dict(r) for r in cursor.fetchall()]

        if not rows:
            SlotRepository.generate_slots(pump_id, date)
            cursor = db.execute(
                "SELECT * FROM slots WHERE pumpId = ? AND date = ? ORDER BY timeWindow ASC",
                (pump_id, date)
            )
            rows = [dict(r) for r in cursor.fetchall()]

        return rows

    @staticmethod
    def generate_slots(pump_id: str, date: str, capacity: int = 4) -> None:
        db = get_db()
        pump = db.execute("SELECT id FROM pumps WHERE id = ?", (pump_id,)).fetchone()
        if not pump:
            return

        windows = generate_slot_windows(6, 22)
        records = []
        for w in windows:
            group = get_slot_group(w)
            records.append((generate_id("slot"), pump_id, date, w, group, capacity, 0, "AVAILABLE", 0))

        db.executemany("""
            INSERT OR IGNORE INTO slots (id, pumpId, date, timeWindow, slotGroup, capacity, bookedCount, status, version)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, records)
        db.commit()

    @staticmethod
    def lock_slot(pump_id: str, date: str, time_window: str, expected_version: int) -> bool:
        """
        Optimistic lock: increment bookedCount only if version matches and capacity is not exceeded.
        Returns True if the lock was successfully acquired.
        """
        db = get_db()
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
        db.commit()
        return cursor.rowcount > 0

    @staticmethod
    def release_slot(pump_id: str, date: str, time_window: str) -> bool:
        """Release a slot reservation on cancellation or expiration"""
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
