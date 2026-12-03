# server/tests/test_realtime_slots.py — Timezone-aware real-time slot availability, cutoff & concurrency tests
import concurrent.futures
from datetime import datetime, timedelta, timezone
import os
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "../..")))

from fastapi.testclient import TestClient

from server.database.connection import get_db
from server.database.migrations import run_all_migrations
from server.database.repositories.slot_repository import slot_repository
from server.main import app
from server.modules.auth.auth_service import (
    create_active_session,
    generate_access_token,
    hash_password,
)
from server.modules.bookings.booking_service import booking_service
from server.modules.slots.slot_service import slot_service
from server.utils.errors import ConflictError, ValidationError
from server.utils.helpers import generate_id

IST = timezone(timedelta(hours=5, minutes=30))


class TestRealtimeSlotScheduling(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        db = get_db()
        run_all_migrations(db)
        cls.client = TestClient(app)

    def _setup_test_pump(
        self,
        pump_id: str,
        open_hours: str = "06:00 AM – 10:00 PM",
        slot_capacity: int = 4,
    ) -> None:
        db = get_db()
        db.execute("DELETE FROM bookings WHERE pumpId = ?", (pump_id,))
        db.execute("DELETE FROM slots WHERE pumpId = ?", (pump_id,))
        db.execute(
            """
            INSERT INTO pumps (
                id, name, brand, area, address, city, fuels, prices,
                approvalStatus, isOpen, openHours, slotCapacity, timezone
            )
            VALUES (?, ?, 'HP', 'Test Area', 'Test Addr', 'Chennai', '["petrol","diesel"]',
                    '{"petrol": 100.75, "diesel": 92.34}', 'APPROVED', 1, ?, ?, 'Asia/Kolkata')
            ON CONFLICT(id) DO UPDATE SET
                approvalStatus = 'APPROVED',
                isOpen = 1,
                openHours = excluded.openHours,
                slotCapacity = excluded.slotCapacity,
                timezone = 'Asia/Kolkata',
                prices = '{"petrol": 100.75, "diesel": 92.34}'
            """,
            (pump_id, f"Test Station {pump_id}", open_hours, slot_capacity),
        )
        db.commit()

    def _create_customer_token(self, phone: str) -> tuple[str, str]:
        db = get_db()
        db.execute("DELETE FROM refresh_tokens WHERE userId IN (SELECT id FROM users WHERE phone = ?)", (phone,))
        db.execute("DELETE FROM user_sessions WHERE user_id IN (SELECT id FROM users WHERE phone = ?)", (phone,))
        db.execute("DELETE FROM users WHERE phone = ?", (phone,))
        uid = generate_id("usr")
        db.execute(
            "INSERT INTO users (id, name, phone, passwordHash, role, isActive) VALUES (?, 'Slot Tester', ?, ?, 'customer', 1)",
            (uid, phone, hash_password("StrongPass123!")),
        )
        db.commit()
        sid = create_active_session(uid, "TestSuite", "127.0.0.1")
        token = generate_access_token({
            "userId": uid,
            "name": "Slot Tester",
            "role": "customer",
            "sessionId": sid,
        })
        return uid, token

    def test_today_at_0900_1200_1700_1707_2155_and_after_closing(self):
        pump_id = "pump-slot-clock-test"
        self._setup_test_pump(pump_id, open_hours="06:00 AM – 10:00 PM", slot_capacity=4)
        base_date = datetime.now(IST).date()
        today_str = base_date.strftime("%Y-%m-%d")

        # 1. At 09:00 IST -> 09:00-09:15 has started, starts at 09:15 - 09:30 up to 21:45 - 22:00
        dt_0900 = datetime(base_date.year, base_date.month, base_date.day, 9, 0, 0, tzinfo=IST)
        slots_0900 = slot_service.get_available_slots(pump_id, today_str, now_override=dt_0900)
        self.assertTrue(len(slots_0900) > 0)
        self.assertEqual(slots_0900[0]["timeWindow"], "09:15 – 09:30")
        self.assertEqual(slots_0900[-1]["timeWindow"], "21:45 – 22:00")

        # 2. At 12:00 IST -> hides morning slots, starts at 12:15 - 12:30
        dt_1200 = datetime(base_date.year, base_date.month, base_date.day, 12, 0, 0, tzinfo=IST)
        slots_1200 = slot_service.get_available_slots(pump_id, today_str, now_override=dt_1200)
        self.assertEqual(slots_1200[0]["timeWindow"], "12:15 – 12:30")
        self.assertFalse(any(s["slotGroup"] == "morning" for s in slots_1200))

        # 3a. At 16:59 IST -> 17:00 slot has not started yet (cutoff=0), so 17:00 is first
        dt_1659 = datetime(base_date.year, base_date.month, base_date.day, 16, 59, 0, tzinfo=IST)
        with patch("server.config.config.BOOKING_CUTOFF_MINUTES", 0):
            slots_1659 = slot_service.get_available_slots(pump_id, today_str, now_override=dt_1659)
            self.assertEqual(slots_1659[0]["timeWindow"], "17:00 – 17:15")

        # 3b. At 17:00:00 IST -> 17:00 slot has started -> hidden, starts at 17:15
        dt_1700 = datetime(base_date.year, base_date.month, base_date.day, 17, 0, 0, tzinfo=IST)
        slots_1700 = slot_service.get_available_slots(pump_id, today_str, now_override=dt_1700)
        self.assertEqual(slots_1700[0]["timeWindow"], "17:15 – 17:30")

        # 4. At 17:07 IST -> 17:00 hidden, starts at 17:15
        dt_1707 = datetime(base_date.year, base_date.month, base_date.day, 17, 7, 0, tzinfo=IST)
        slots_1707 = slot_service.get_available_slots(pump_id, today_str, now_override=dt_1707)
        self.assertEqual(slots_1707[0]["timeWindow"], "17:15 – 17:30")

        # 5. At 21:55 IST -> 21:45-22:00 already started and pump closes at 22:00 -> empty
        dt_2155 = datetime(base_date.year, base_date.month, base_date.day, 21, 55, 0, tzinfo=IST)
        slots_2155 = slot_service.get_available_slots(pump_id, today_str, now_override=dt_2155)
        self.assertEqual(slots_2155, [])

        # 6. At 22:15 IST (after closing) -> empty for today
        dt_2215 = datetime(base_date.year, base_date.month, base_date.day, 22, 15, 0, tzinfo=IST)
        slots_2215 = slot_service.get_available_slots(pump_id, today_str, now_override=dt_2215)
        self.assertEqual(slots_2215, [])

    def test_stale_available_db_row_hidden_for_today(self):
        pump_id = "pump-slot-stale-db"
        self._setup_test_pump(pump_id, open_hours="06:00 AM – 10:00 PM", slot_capacity=5)
        base_date = datetime.now(IST).date()
        today_str = base_date.strftime("%Y-%m-%d")

        # Populate DB slots; ensure 08:00-08:15 has status='AVAILABLE' in DB
        slot_repository.generate_slots(pump_id, today_str, capacity=5, open_hours="06:00 AM – 10:00 PM")
        dt_1400 = datetime(base_date.year, base_date.month, base_date.day, 14, 0, 0, tzinfo=IST)
        visible = slot_service.get_available_slots(pump_id, today_str, now_override=dt_1400)
        self.assertFalse(any(s["timeWindow"] == "08:00 – 08:15" for s in visible))

    def test_tomorrow_and_future_date_full_schedule_and_custom_hours(self):
        pump_id = "pump-slot-future"
        # Station open 08:00 AM - 08:00 PM with slotCapacity=6
        self._setup_test_pump(pump_id, open_hours="08:00 AM – 08:00 PM", slot_capacity=6)
        base_date = datetime.now(IST).date()
        tomorrow_str = (base_date + timedelta(days=1)).strftime("%Y-%m-%d")
        future_str = (base_date + timedelta(days=4)).strftime("%Y-%m-%d")
        late_today = datetime(base_date.year, base_date.month, base_date.day, 22, 15, 0, tzinfo=IST)

        # Even at 22:15 today, tomorrow returns full 12-hour schedule (48 slots)
        tomorrow_slots = slot_service.get_available_slots(pump_id, tomorrow_str, now_override=late_today)
        self.assertEqual(len(tomorrow_slots), 48)
        self.assertEqual(tomorrow_slots[0]["timeWindow"], "08:00 – 08:15")
        self.assertEqual(tomorrow_slots[-1]["timeWindow"], "19:45 – 20:00")
        self.assertEqual(tomorrow_slots[0]["capacity"], 6)

        future_slots = slot_service.get_available_slots(pump_id, future_str, now_override=late_today)
        self.assertEqual(len(future_slots), 48)
        self.assertEqual(future_slots[0]["remainingCapacity"], 6)

        # Past date returns empty
        yesterday_str = (base_date - timedelta(days=1)).strftime("%Y-%m-%d")
        self.assertEqual(slot_service.get_available_slots(pump_id, yesterday_str, now_override=late_today), [])

    def test_fully_booked_and_concurrent_final_slot_competition(self):
        pump_id = "pump-slot-conc-final"
        self._setup_test_pump(pump_id, open_hours="06:00 AM – 10:00 PM", slot_capacity=2)
        tomorrow_str = (datetime.now(IST).date() + timedelta(days=1)).strftime("%Y-%m-%d")
        target_window = "15:00 – 15:15"

        # Pre-book 1 of 2 seats so 1 remaining spot exists
        booking_service.create_booking({
            "pump": {"id": pump_id},
            "customerId": "cust-prebooked-1",
            "customerName": "First Driver",
            "date": tomorrow_str,
            "timeSlot": target_window,
            "fuelType": "petrol",
            "estimatedAmount": 500,
            "paymentMethod": "RAZORPAY",
        })

        # 2 concurrent threads race for the single remaining seat
        def try_book(idx: int) -> str:
            try:
                booking_service.create_booking({
                    "pump": {"id": pump_id},
                    "customerId": f"cust-racer-{idx}",
                    "customerName": f"Racer {idx}",
                    "date": tomorrow_str,
                    "timeSlot": target_window,
                    "fuelType": "petrol",
                    "estimatedAmount": 600,
                    "paymentMethod": "RAZORPAY",
                })
                return "BOOKED"
            except ConflictError:
                return "CONFLICT"

        with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
            outcomes = list(pool.map(try_book, range(2)))

        self.assertEqual(outcomes.count("BOOKED"), 1)
        self.assertEqual(outcomes.count("CONFLICT"), 1)

        # Slot is now reflected as BOOKED with remainingCapacity=0
        slots = slot_service.get_available_slots(pump_id, tomorrow_str)
        target_slot = next(s for s in slots if s["timeWindow"] == target_window)
        self.assertEqual(target_slot["status"], "BOOKED")
        self.assertEqual(target_slot["bookedCount"], 2)
        self.assertEqual(target_slot["remainingCapacity"], 0)

    def test_api_rejects_elapsed_and_past_date_booking(self):
        pump_id = "pump-slot-api-reject"
        self._setup_test_pump(pump_id, open_hours="06:00 AM – 10:00 PM", slot_capacity=4)
        _, token = self._create_customer_token("9399900011")

        today_dt = datetime.now(IST)
        yesterday_str = (today_dt.date() - timedelta(days=1)).strftime("%Y-%m-%d")

        # 1. Past date rejected via API
        res_past = self.client.post(
            "/api/bookings",
            json={
                "pump": {"id": pump_id},
                "date": yesterday_str,
                "timeSlot": "10:00 – 10:15",
                "fuelType": "petrol",
                "estimatedAmount": 500,
                "paymentMethod": "RAZORPAY",
            },
            headers={"Authorization": f"Bearer {token}"},
        )
        self.assertEqual(res_past.status_code, 400)

        # 2. Elapsed slot on today's date rejected (mock now=17:07 IST -> 17:00-17:15 elapsed)
        today_str = today_dt.date().strftime("%Y-%m-%d")
        fixed_now = datetime(today_dt.year, today_dt.month, today_dt.day, 17, 7, 0, tzinfo=IST)
        with patch("server.utils.helpers.now_in_timezone", return_value=fixed_now):
            with self.assertRaises(ValidationError):
                booking_service.create_booking({
                    "pump": {"id": pump_id},
                    "customerId": "cust-elapsed-test",
                    "customerName": "Late Driver",
                    "date": today_str,
                    "timeSlot": "17:00 – 17:15",
                    "fuelType": "petrol",
                    "estimatedAmount": 500,
                    "paymentMethod": "RAZORPAY",
                })

            # Outside operating hours (05:00-05:15 for 06:00 AM - 10:00 PM station) rejected tomorrow too
            tomorrow_str = (today_dt.date() + timedelta(days=1)).strftime("%Y-%m-%d")
            with self.assertRaises(ValidationError):
                booking_service.create_booking({
                    "pump": {"id": pump_id},
                    "customerId": "cust-hours-test",
                    "customerName": "Early Driver",
                    "date": tomorrow_str,
                    "timeSlot": "05:00 – 05:15",
                    "fuelType": "petrol",
                    "estimatedAmount": 500,
                    "paymentMethod": "RAZORPAY",
                })


if __name__ == "__main__":
    unittest.main()

