# server/tests/test_payment_integrity_audit.py — Rigorous Security & Payment Integrity Audit Tests
import concurrent.futures
import json
import threading
import unittest
from fastapi.testclient import TestClient

from server.config import config
from server.main import app
from server.database.connection import get_db
from server.database.repositories.booking_repository import booking_repository
from server.database.repositories.payment_repository import payment_repository
from server.database.repositories.slot_repository import slot_repository
from server.modules.bookings.booking_service import booking_service
from server.modules.payments.payment_service import payment_service
from server.modules.payments.razorpay_client import razorpay_client
from server.utils.currency import rupees_to_paise, paise_to_rupees, calculate_refund_paise
from server.utils.errors import ConflictError, ValidationError, PaymentConfigurationError
from server.utils.logger import sanitize_log_data


class TestPaymentSecurityAndIntegrityAudit(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        db = get_db()
        from server.database.migrations.migration_001_initial_schema import up as mig1
        from server.database.migrations.migration_002_users_auth import up as mig2
        from server.database.migrations.migration_003_slots_table import up as mig3
        from server.database.migrations.migration_004_fuel_prices import up as mig4
        from server.database.migrations.migration_005_payments import up as mig5
        from server.database.migrations.migration_006_cloud_ready import up as mig6
        mig1(db)
        mig2(db)
        mig3(db)
        mig4(db)
        mig5(db)
        mig6(db)
        cls.client = TestClient(app)
        # Log in customer
        login_res = cls.client.post("/api/auth/demo-login", json={"role": "customer"})
        assert login_res.status_code == 200
        cls.token = login_res.json()["accessToken"]
        cls.headers = {"Authorization": f"Bearer {cls.token}"}

    def setUp(self):
        # Clean all audit test dates once before each test in the main thread
        db = get_db()
        db.execute("DELETE FROM slots WHERE date LIKE '2026-11-%'")
        db.commit()

    def _sample_booking_data(self, pump_id: str, date_str: str, slot_str: str, amount: float = 500.0) -> dict:
        return {
            "pump": {
                "id": pump_id,
                "name": "Audit Test Station",
                "brand": "HP",
                "address": "Audit Square, Chennai",
                "prices": {"petrol": 100.0},
            },
            "date": date_str,
            "timeSlot": slot_str,
            "fuelType": "petrol",
            "estimatedAmount": amount,
            "customerName": "Audit User",
            "customerPhone": "+91 91234 56789",
            "vehicleNumber": "TN 01 AUDIT",
            "paymentMethod": "UPI",  # In test mode UPI creates CONFIRMED directly
        }



    # ────────────────────────────────────────────────────────────
    # 6. Concurrency Testing
    # ────────────────────────────────────────────────────────────

    def test_concurrency_100_attempts_capacity_1(self):
        """100 simultaneous booking attempts for capacity 1 must yield exactly 1 booking."""
        pump_id = "pump-hp-annanagar"
        date_str = "2026-11-01"
        slot_str = "08:00 – 08:15"

        db = get_db()
        db.execute("DELETE FROM slots WHERE pumpId = ? AND date = ? AND timeWindow = ?", (pump_id, date_str, slot_str))
        db.execute("""
            INSERT INTO slots (id, pumpId, date, timeWindow, slotGroup, capacity, bookedCount, status, version)
            VALUES (?, ?, ?, ?, 'Morning', 1, 0, 'AVAILABLE', 0)
        """, (f"slot-cap1-{date_str}", pump_id, date_str, slot_str))
        db.commit()

        success_count = 0
        conflict_count = 0
        results = []

        def attempt_booking(idx: int):
            booking_data = self._sample_booking_data(pump_id, date_str, slot_str)
            booking_data["vehicleNumber"] = f"TN 01 C1 {idx:03d}"
            try:
                b = booking_service.create_booking(booking_data)
                return ("SUCCESS", b["id"])
            except ConflictError:
                return ("CONFLICT", None)
            except Exception as e:
                return ("ERROR", str(e))

        with concurrent.futures.ThreadPoolExecutor(max_workers=20) as executor:
            futures = [executor.submit(attempt_booking, i) for i in range(100)]
            for f in concurrent.futures.as_completed(futures):
                status, val = f.result()
                if status == "SUCCESS":
                    success_count += 1
                elif status == "CONFLICT":
                    conflict_count += 1
                results.append((status, val))

        # Expected result: exactly 1 confirmed booking, exactly 99 rejected
        self.assertEqual(success_count, 1, f"Expected exactly 1 booking for capacity 1, got {success_count}")
        self.assertEqual(conflict_count, 99, f"Expected 99 conflicts for capacity 1, got {conflict_count}")

        slot = slot_repository.find_slot(pump_id, date_str, slot_str)
        self.assertEqual(slot["bookedCount"], 1)
        self.assertEqual(slot["status"], "BOOKED")

    def test_concurrency_100_attempts_capacity_5(self):
        """100 simultaneous booking attempts for capacity 5 must yield exactly 5 bookings."""
        pump_id = "pump-hp-annanagar"
        date_str = "2026-11-02"
        slot_str = "09:00 – 09:15"

        db = get_db()
        db.execute("DELETE FROM slots WHERE pumpId = ? AND date = ? AND timeWindow = ?", (pump_id, date_str, slot_str))
        db.execute("""
            INSERT INTO slots (id, pumpId, date, timeWindow, slotGroup, capacity, bookedCount, status, version)
            VALUES (?, ?, ?, ?, 'Morning', 5, 0, 'AVAILABLE', 0)
        """, (f"slot-cap5-{date_str}", pump_id, date_str, slot_str))
        db.commit()

        success_count = 0
        conflict_count = 0

        def attempt_booking(idx: int):
            booking_data = self._sample_booking_data(pump_id, date_str, slot_str)
            booking_data["vehicleNumber"] = f"TN 01 C5 {idx:03d}"
            try:
                b = booking_service.create_booking(booking_data)
                return ("SUCCESS", b["id"])
            except ConflictError:
                return ("CONFLICT", None)
            except Exception as e:
                return ("ERROR", str(e))

        with concurrent.futures.ThreadPoolExecutor(max_workers=20) as executor:
            futures = [executor.submit(attempt_booking, i) for i in range(100)]
            for f in concurrent.futures.as_completed(futures):
                status, _ = f.result()
                if status == "SUCCESS":
                    success_count += 1
                elif status == "CONFLICT":
                    conflict_count += 1

        # Expected result: exactly 5 confirmed bookings, exactly 95 rejected
        self.assertEqual(success_count, 5, f"Expected exactly 5 bookings for capacity 5, got {success_count}")
        self.assertEqual(conflict_count, 95, f"Expected 95 conflicts for capacity 5, got {conflict_count}")

        slot = slot_repository.find_slot(pump_id, date_str, slot_str)
        self.assertEqual(slot["bookedCount"], 5)
        self.assertEqual(slot["status"], "BOOKED")

    # ────────────────────────────────────────────────────────────
    # 2 & 3. Duplicate Webhook, Verification & Refund Idempotency
    # ────────────────────────────────────────────────────────────

    def test_duplicate_payment_verification_is_idempotent(self):
        """Duplicate verify requests must be safe and idempotent."""
        pump_id = "pump-hp-annanagar"
        date_str = "2026-11-03"
        slot_str = "10:00 – 10:15"
        slot_repository.generate_slots(pump_id, date_str)

        booking_data = self._sample_booking_data(pump_id, date_str, slot_str)
        booking_data["paymentMethod"] = "RAZORPAY"
        booking = booking_service.create_booking(booking_data)
        booking_id = booking["id"]

        order = payment_service.create_order(booking_id)
        order_id = order["orderId"]

        # 1. First verification
        v1 = payment_service.verify_payment(
            booking_id=booking_id,
            razorpay_order_id=order_id,
            razorpay_payment_id=f"pay_audit_{booking_id}",
            razorpay_signature="demo_signature_1",
            method="RAZORPAY",
        )
        self.assertTrue(v1["verified"])
        self.assertFalse(v1["idempotent"])

        # 2. Duplicate verification call with same order
        v2 = payment_service.verify_payment(
            booking_id=booking_id,
            razorpay_order_id=order_id,
            razorpay_payment_id=f"pay_audit_{booking_id}",
            razorpay_signature="demo_signature_1",
            method="RAZORPAY",
        )
        self.assertTrue(v2["verified"])
        self.assertTrue(v2["idempotent"])  # Idempotent response returned safely

    def test_duplicate_payment_webhook_is_idempotent(self):
        """Duplicate webhook delivery must be handled idempotently."""
        pump_id = "pump-hp-annanagar"
        date_str = "2026-11-04"
        slot_str = "11:00 – 11:15"
        slot_repository.generate_slots(pump_id, date_str)

        booking_data = self._sample_booking_data(pump_id, date_str, slot_str)
        booking_data["paymentMethod"] = "RAZORPAY"
        booking = booking_service.create_booking(booking_data)
        booking_id = booking["id"]

        order = payment_service.create_order(booking_id)
        order_id = order["orderId"]
        payment_id = f"pay_hook_{booking_id}"

        webhook_payload = {
            "entity": "event",
            "event": "payment.captured",
            "payload": {
                "payment": {
                    "entity": {
                        "id": payment_id,
                        "order_id": order_id,
                        "amount": 51500,
                        "status": "captured",
                        "method": "upi",
                        "notes": {"bookingId": booking_id},
                    }
                }
            }
        }

        # 1. First delivery
        res1 = self.client.post(
            "/api/payments/webhook",
            json=webhook_payload,
            headers={"X-Razorpay-Signature": "demo_webhook_sig"}
        )
        self.assertEqual(res1.status_code, 200)
        self.assertFalse(res1.json().get("idempotent"))

        # 2. Duplicate delivery of the exact same event
        res2 = self.client.post(
            "/api/payments/webhook",
            json=webhook_payload,
            headers={"X-Razorpay-Signature": "demo_webhook_sig"}
        )
        self.assertEqual(res2.status_code, 200)
        self.assertTrue(res2.json().get("idempotent"))

    def test_duplicate_refund_requests_are_impossible(self):
        """Duplicate refund attempts must be rejected and impossible."""
        pump_id = "pump-hp-annanagar"
        date_str = "2026-11-05"
        slot_str = "12:00 – 12:15"
        slot_repository.generate_slots(pump_id, date_str)

        booking_data = self._sample_booking_data(pump_id, date_str, slot_str)
        booking_data["paymentMethod"] = "RAZORPAY"
        booking = booking_service.create_booking(booking_data)
        booking_id = booking["id"]

        order = payment_service.create_order(booking_id)
        payment_service.verify_payment(
            booking_id=booking_id,
            razorpay_order_id=order["orderId"],
            razorpay_payment_id=f"pay_rfnd_{booking_id}",
            razorpay_signature="demo_sig",
        )

        # 1. First refund request
        r1 = payment_service.refund_booking(booking_id, refund_amount=100.0)
        self.assertTrue(r1["refunded"])

        # 2. Duplicate refund request
        r2 = payment_service.refund_booking(booking_id, refund_amount=100.0)
        self.assertFalse(r2["refunded"])
        self.assertEqual(r2["reason"], "ALREADY_REFUNDED")

    def test_payment_idempotency_duplicate_create_order(self):
        """Duplicate create-order calls must return the existing order rather than creating multiple."""
        pump_id = "pump-hp-annanagar"
        date_str = "2026-11-06"
        slot_str = "13:00 – 13:15"
        slot_repository.generate_slots(pump_id, date_str)

        booking_data = self._sample_booking_data(pump_id, date_str, slot_str)
        booking_data["paymentMethod"] = "RAZORPAY"
        booking = booking_service.create_booking(booking_data)
        booking_id = booking["id"]

        o1 = payment_service.create_order(booking_id)
        o2 = payment_service.create_order(booking_id)

        self.assertEqual(o1["orderId"], o2["orderId"])
        self.assertTrue(o2.get("idempotent"))

    # ────────────────────────────────────────────────────────────
    # 1. Demo / Fallback Mode Lockdown in Production
    # ────────────────────────────────────────────────────────────

    def test_production_lockout_prevents_silent_mock(self):
        """Ensure mock payments can NEVER activate in production mode."""
        saved_env = config.ENVIRONMENT
        saved_key = config.RAZORPAY_KEY_ID
        saved_secret = config.RAZORPAY_KEY_SECRET

        try:
            config.ENVIRONMENT = "production"
            config.RAZORPAY_KEY_ID = ""
            config.RAZORPAY_KEY_SECRET = ""

            self.assertTrue(config.is_production)
            self.assertFalse(config.demo_mode_allowed)

            # Order creation must fail safely with PaymentConfigurationError
            with self.assertRaises(PaymentConfigurationError):
                razorpay_client.create_order(amount_rupees=500.0)

            # Signature verification must fail safely
            with self.assertRaises(PaymentConfigurationError):
                razorpay_client.verify_payment_signature("order_demo_1", "pay_1", "demo_sig")

            # Production validation check must raise
            with self.assertRaises(RuntimeError):
                config.validate_gateway_for_production()

        finally:
            config.ENVIRONMENT = saved_env
            config.RAZORPAY_KEY_ID = saved_key
            config.RAZORPAY_KEY_SECRET = saved_secret

    # ────────────────────────────────────────────────────────────
    # 2. Razorpay Webhook Security
    # ────────────────────────────────────────────────────────────

    def test_webhook_signature_verification_and_rejection(self):
        """Invalid webhook signatures must be rejected with HTTP 400."""
        payload = {"event": "payment.captured", "payload": {}}

        # In non-production, missing signature without secret might pass,
        # but bad signature must be explicitly rejected
        res = self.client.post(
            "/api/payments/webhook",
            json=payload,
            headers={"X-Razorpay-Signature": "invalid_tampered_signature"}
        )
        # Expect HTTP 400 Bad Request
        self.assertEqual(res.status_code, 400)
        self.assertIn("Invalid webhook signature", res.json().get("message", ""))

    # ────────────────────────────────────────────────────────────
    # 4 & 5. Booking/Payment State Consistency & Never Trust Frontend
    # ────────────────────────────────────────────────────────────

    def test_booking_state_machine_invalid_transitions(self):
        """State machine must reject illegal transitions."""
        pump_id = "pump-hp-annanagar"
        date_str = "2026-11-07"
        slot_str = "14:00 – 14:15"
        slot_repository.generate_slots(pump_id, date_str)

        booking_data = self._sample_booking_data(pump_id, date_str, slot_str)
        booking_data["paymentMethod"] = "RAZORPAY"
        booking = booking_service.create_booking(booking_data)
        booking_id = booking["id"]

        # 1. Illegal transition: AWAITING_PAYMENT cannot jump to COMPLETED
        with self.assertRaises(ConflictError):
            booking_service.update_status(booking_id, "COMPLETED")

        # 2. Illegal transition: CANCELLED booking cannot be CONFIRMED
        booking_service.cancel_booking(booking_id)
        with self.assertRaises(ConflictError):
            booking_service.update_status(booking_id, "CONFIRMED")

    def test_never_trust_frontend_payment_status(self):
        """Booking cannot be confirmed without verified payment transaction."""
        pump_id = "pump-hp-annanagar"
        date_str = "2026-11-08"
        slot_str = "15:00 – 15:15"
        slot_repository.generate_slots(pump_id, date_str)

        booking_data = self._sample_booking_data(pump_id, date_str, slot_str)
        booking_data["paymentMethod"] = "RAZORPAY"
        booking = booking_service.create_booking(booking_data)
        booking_id = booking["id"]

        # Attempt to confirm without verifying payment
        with self.assertRaises(ValidationError):
            booking_service.update_status(booking_id, "CONFIRMED")

    # ────────────────────────────────────────────────────────────
    # 7. Financial Correctness: Integer Paise Arithmetic
    # ────────────────────────────────────────────────────────────

    def test_financial_paise_conversions(self):
        """Ensure conversions avoid floating point IEEE-754 errors."""
        self.assertEqual(rupees_to_paise(100.75), 10075)
        self.assertEqual(rupees_to_paise("100.75"), 10075)
        self.assertEqual(rupees_to_paise(0.10), 10)
        self.assertEqual(rupees_to_paise(0.01), 1)
        self.assertEqual(paise_to_rupees(10075), 100.75)

        # Unspent balance calculation
        self.assertEqual(calculate_refund_paise(100000, 92000), 8000)
        self.assertEqual(calculate_refund_paise(100000, 100000), 0)
        self.assertEqual(calculate_refund_paise(100000, 110000), 0)  # No negative refund

    # ────────────────────────────────────────────────────────────
    # 9. Sensitive Information Log Sanitization
    # ────────────────────────────────────────────────────────────

    def test_sensitive_log_sanitization(self):
        """Ensure secrets, keys, and signatures are redacted from logs."""
        raw_log_payload = {
            "orderId": "order_12345",
            "razorpay_signature": "sensitive_sig_abcdef123456",
            "razorpay_key_secret": "my_super_secret_key",
            "webhook_secret": "whsec_live_999",
            "user": {
                "name": "Mohan",
                "password": "mypassword123",
                "token": "bearer_jwt_token_999"
            }
        }
        sanitized = sanitize_log_data(raw_log_payload)
        self.assertEqual(sanitized["razorpay_signature"], "[REDACTED]")
        self.assertEqual(sanitized["razorpay_key_secret"], "[REDACTED]")
        self.assertEqual(sanitized["webhook_secret"], "[REDACTED]")
        self.assertEqual(sanitized["user"]["password"], "[REDACTED]")
        self.assertEqual(sanitized["user"]["token"], "[REDACTED]")
        self.assertEqual(sanitized["user"]["name"], "Mohan")
        self.assertEqual(sanitized["orderId"], "order_12345")


if __name__ == "__main__":
    unittest.main()
