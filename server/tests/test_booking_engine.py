# server/tests/test_booking_engine.py — Phase 5 Station Pricing & Booking Concurrency Tests
import concurrent.futures
from datetime import timedelta
import os
import sys
import unittest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "../..")))

from fastapi.testclient import TestClient

from server.database.connection import get_db
from server.database.migrations import run_all_migrations
from server.database.repositories.fuel_price_repository import fuel_price_repository
from server.jobs.expire_bookings_job import expire_bookings_handler
from server.main import app
from server.modules.auth.auth_service import (
    create_active_session,
    generate_access_token,
    hash_password,
)
from server.modules.bookings.booking_service import booking_service
from server.modules.fuel_prices.fuel_price_sync_service import fuel_price_sync_service
from server.utils.errors import ConflictError, ValidationError
from server.utils.helpers import generate_id, now_in_timezone


class TestPhase5PricingAndBookingEngine(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        db = get_db()
        run_all_migrations(db)
        cls.client = TestClient(app)

    def _create_user_token(self, role: str, phone: str, pump_id: str | None = None) -> tuple[str, str]:
        db = get_db()
        db.execute("DELETE FROM refresh_tokens WHERE userId IN (SELECT id FROM users WHERE phone = ?)", (phone,))
        db.execute("DELETE FROM user_sessions WHERE user_id IN (SELECT id FROM users WHERE phone = ?)", (phone,))
        db.execute("DELETE FROM users WHERE phone = ?", (phone,))
        uid = generate_id("usr")
        db.execute(
            "INSERT INTO users (id, name, phone, passwordHash, role, pumpId, isActive) VALUES (?, ?, ?, ?, ?, ?, 1)",
            (uid, f"Test {role}", phone, hash_password("StrongPass123!"), role, pump_id),
        )
        db.commit()
        sid = create_active_session(uid, "TestSuite", "127.0.0.1")
        token = generate_access_token({
            "userId": uid,
            "name": f"Test {role}",
            "role": role,
            "pumpId": pump_id,
            "sessionId": sid,
        })
        return uid, token

    def test_sync_service_never_overwrites_without_configured_provider(self):
        result = fuel_price_sync_service.run_daily_sync()
        self.assertEqual(result["status"], "SKIPPED_NO_PROVIDER")
        self.assertEqual(result["syncedPrices"], 0)

    def test_unapproved_pump_and_missing_price_rejected_and_tampering_ignored(self):
        db = get_db()
        pending_pump = "pump-phase5-pending"
        approved_pump = "pump-phase5-approved"
        booking_date = (now_in_timezone("Asia/Kolkata") + timedelta(days=1)).strftime("%Y-%m-%d")
        cust_id, cust_token = self._create_user_token("customer", "9300000011")

        db.execute("DELETE FROM bookings WHERE pumpId IN (?, ?)", (pending_pump, approved_pump))
        db.execute("DELETE FROM slots WHERE pumpId IN (?, ?)", (pending_pump, approved_pump))
        db.execute("DELETE FROM fuel_prices WHERE pumpId IN (?, ?)", (pending_pump, approved_pump))
        db.execute(
            """
            INSERT INTO pumps (id, name, brand, area, address, city, fuels, prices, approvalStatus, isOpen, slotCapacity)
            VALUES (?, 'Pending Station', 'HP', 'Area', 'Addr', 'City', '["petrol"]', '{"petrol": 100}', 'PENDING', 1, 2)
            ON CONFLICT(id) DO UPDATE SET approvalStatus = 'PENDING'
            """,
            (pending_pump,),
        )
        db.execute(
            """
            INSERT INTO pumps (id, name, brand, area, address, city, fuels, prices, approvalStatus, isOpen, slotCapacity)
            VALUES (?, 'Approved Station', 'HP', 'Area', 'Addr', 'City', '["petrol","diesel"]', '{}', 'APPROVED', 1, 2)
            ON CONFLICT(id) DO UPDATE SET approvalStatus = 'APPROVED', prices = '{}'
            """,
            (approved_pump,),
        )
        db.commit()

        # 1. Pending pump MUST be rejected
        res_pending = self.client.post(
            "/api/bookings",
            json={
                "pump": {"id": pending_pump, "approvalStatus": "APPROVED", "prices": {"petrol": 1.0}},
                "date": booking_date,
                "timeSlot": "09:00 AM - 09:30 AM",
                "fuelType": "petrol",
                "estimatedAmount": 500,
                "paymentMethod": "RAZORPAY",
            },
            headers={"Authorization": f"Bearer {cust_token}"},
        )
        self.assertEqual(res_pending.status_code, 400)

        # 2. Approved pump with NO DB price configured MUST NOT fabricate default price or trust frontend pump.prices
        res_no_price = self.client.post(
            "/api/bookings",
            json={
                "pump": {"id": approved_pump, "prices": {"petrol": 50.0}},
                "date": booking_date,
                "timeSlot": "09:00 AM - 09:30 AM",
                "fuelType": "petrol",
                "estimatedAmount": 500,
                "paymentMethod": "RAZORPAY",
            },
            headers={"Authorization": f"Bearer {cust_token}"},
        )
        self.assertEqual(res_no_price.status_code, 400)

        # 3. Set station-specific DB price for petrol -> booking succeeds with authoritative price snapshot
        fuel_price_repository.upsert_price(
            pump_id=approved_pump,
            fuel_product_id="prod-petrol",
            price_per_unit=104.75,
            changed_by="owner-test",
        )
        res_ok = self.client.post(
            "/api/bookings",
            json={
                "pump": {"id": approved_pump, "prices": {"petrol": 10.0}},  # frontend attempts tamper
                "date": booking_date,
                "timeSlot": "09:00 AM - 09:30 AM",
                "fuelType": "petrol",
                "estimatedAmount": 1047.50,
                "paymentMethod": "RAZORPAY",
            },
            headers={"Authorization": f"Bearer {cust_token}"},
        )
        self.assertEqual(res_ok.status_code, 201)
        b = res_ok.json()
        self.assertEqual(b["fuelRate"], 104.75)
        self.assertEqual(b["bookingStatus"], "AWAITING_PAYMENT")
        self.assertEqual(b["qrPayload"], "")
        self.assertIsNotNone(b.get("expiresAt"))

        # 4. Duplicate booking by same customer for same pump/date/slot returns 409 Conflict
        res_dup = self.client.post(
            "/api/bookings",
            json={
                "pump": {"id": approved_pump},
                "date": booking_date,
                "timeSlot": "09:00 AM - 09:30 AM",
                "fuelType": "petrol",
                "estimatedAmount": 500,
                "paymentMethod": "RAZORPAY",
            },
            headers={"Authorization": f"Bearer {cust_token}"},
        )
        self.assertEqual(res_dup.status_code, 409)

        # 5. Expire unpaid hold via background handler -> frees slot cleanly
        db.execute("UPDATE bookings SET expiresAt = '2020-01-01T00:00:00Z' WHERE id = ?", (b["id"],))
        db.commit()
        expire_bookings_handler()
        expired_row = booking_service.get_booking_by_id(b["id"])
        self.assertEqual(expired_row["bookingStatus"], "EXPIRED")

    def test_concurrent_slot_booking_never_overbooks(self):
        db = get_db()
        conc_pump = "pump-phase5-conc"
        conc_date = (now_in_timezone("Asia/Kolkata") + timedelta(days=2)).strftime("%Y-%m-%d")
        db.execute("DELETE FROM bookings WHERE pumpId = ?", (conc_pump,))
        db.execute("DELETE FROM slots WHERE pumpId = ?", (conc_pump,))
        db.execute(
            """
            INSERT INTO pumps (id, name, brand, area, address, city, fuels, prices, approvalStatus, isOpen, slotCapacity)
            VALUES (?, 'Conc Station', 'Shell', 'Area', 'Addr', 'City', '["petrol"]', '{"petrol": 105.0}', 'APPROVED', 1, 2)
            ON CONFLICT(id) DO UPDATE SET approvalStatus = 'APPROVED', slotCapacity = 2
            """,
            (conc_pump,),
        )
        db.commit()

        def book_one(idx: int):
            try:
                booking_service.create_booking({
                    "pump": {"id": conc_pump},
                    "customerId": f"conc-cust-{idx}",
                    "customerName": f"Driver {idx}",
                    "date": conc_date,
                    "timeSlot": "10:00 AM - 10:30 AM",
                    "fuelType": "petrol",
                    "estimatedAmount": 500,
                    "paymentMethod": "RAZORPAY",
                })
                return "BOOKED"
            except ConflictError:
                return "FULL"

        with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
            outcomes = list(pool.map(book_one, range(6)))

        self.assertEqual(outcomes.count("BOOKED"), 2)
        self.assertEqual(outcomes.count("FULL"), 4)


if __name__ == "__main__":
    unittest.main()
