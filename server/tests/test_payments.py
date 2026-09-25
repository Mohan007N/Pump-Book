# server/tests/test_payments.py — Comprehensive tests for Load Balancing, Health Probes & Razorpay Integration
import threading
import unittest
from fastapi.testclient import TestClient

from server.config import config
from server.main import app
from server.database.connection import get_db
from server.database.migrations.migration_001_initial_schema import up as mig1
from server.database.migrations.migration_002_users_auth import up as mig2
from server.database.migrations.migration_003_slots_table import up as mig3
from server.database.migrations.migration_004_fuel_prices import up as mig4
from server.database.migrations.migration_005_payments import up as mig5
from server.database.migrations.migration_006_cloud_ready import up as mig6
from server.database.seed import seed_database
from server.database.repositories.payment_repository import payment_repository
from server.database.repositories.booking_repository import booking_repository
from server.modules.payments.razorpay_client import razorpay_client
from server.modules.payments.payment_service import payment_service
from server.modules.bookings.booking_service import booking_service
from server.middleware.rate_limiter import store as rate_limit_store


class TestPaymentsAndLoadBalancing(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        db = get_db()
        mig1(db)
        mig2(db)
        mig3(db)
        mig4(db)
        mig5(db)
        mig6(db)
        seed_database(db)
        cls.client = TestClient(app)

        # Log in customer to obtain JWT
        login_res = cls.client.post("/api/auth/demo-login", json={"role": "customer"})
        assert login_res.status_code == 200, f"Customer demo login failed: {login_res.text}"
        cls.customer_token = login_res.json()["accessToken"]
        cls.customer_headers = {"Authorization": f"Bearer {cls.customer_token}"}

    # ─── Part 1: Health, Readiness & Liveness Probes ───────────
    def test_health_endpoints(self):
        # 1. Full health probe
        res = self.client.get("/api/health")
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertIn("status", data)
        self.assertIn("database", data)
        self.assertEqual(data["database"]["status"], "healthy")
        self.assertIn("system", data)
        self.assertIn("memory", data["system"])
        self.assertIn("cpuPercent", data["system"])
        self.assertIn("razorpay", data)

        # 2. Liveness probe
        res_live = self.client.get("/api/health/live")
        self.assertEqual(res_live.status_code, 200)
        self.assertEqual(res_live.json().get("status"), "alive")

        # 3. Readiness probe
        res_ready = self.client.get("/api/health/ready")
        self.assertEqual(res_ready.status_code, 200)
        self.assertEqual(res_ready.json().get("status"), "ready")
        self.assertEqual(res_ready.json().get("database"), "connected")

    # ─── Part 1: Rate Limiter Thread Safety ─────────────────────
    def test_rate_limiter_thread_safety(self):
        category = "test_cat"
        key = "test_thread_user"
        max_requests = 50
        window = 10.0

        errors = []

        def worker():
            try:
                for _ in range(10):
                    rate_limit_store.is_rate_limited(category, key, max_requests, window)
            except Exception as e:
                errors.append(e)

        threads = [threading.Thread(target=worker) for _ in range(10)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()

        self.assertEqual(len(errors), 0, f"Thread safety errors: {errors}")

    # ─── Part 2: Payment Repository CRUD ───────────────────────
    def test_payment_repository_crud(self):
        import uuid
        existing_bookings = booking_repository.find_all()
        booking_id = existing_bookings[0]["id"] if existing_bookings else "FS-DEMO-999"
        tx_id = f"pay_test_{uuid.uuid4().hex[:10]}"
        order_id = f"order_test_{uuid.uuid4().hex[:10]}"

        tx_data = {
            "id": tx_id,
            "bookingId": booking_id,
            "razorpayOrderId": order_id,
            "amount": 1015.0,
            "currency": "INR",
            "status": "CREATED",
            "metadata": {"test": True},
        }
        created = payment_repository.create(tx_data)
        self.assertEqual(created["id"], tx_id)
        self.assertEqual(created["amount"], 1015.0)

        # Find by ID
        found = payment_repository.find_by_id(tx_id)
        self.assertIsNotNone(found)
        self.assertEqual(found["bookingId"], booking_id)

        # Find by Order ID
        found_order = payment_repository.find_by_order_id(order_id)
        self.assertIsNotNone(found_order)
        self.assertEqual(found_order["id"], tx_id)

        # Update status
        updated = payment_repository.update(
            tx_id,
            {
                "status": "CAPTURED",
                "razorpayPaymentId": "pay_capture_999",
                "razorpaySignature": "sig_verified_123",
            },
        )
        self.assertEqual(updated["status"], "CAPTURED")
        self.assertEqual(updated["razorpayPaymentId"], "pay_capture_999")

    # ─── Part 2: Razorpay Client & Demo Mode ───────────────────
    def test_razorpay_client_mock_flow(self):
        # Create order
        order = razorpay_client.create_order(amount_rupees=500.0, receipt="rcpt_unit_test")
        self.assertIn("id", order)
        self.assertEqual(order["amount"], 50000)  # in paise
        self.assertEqual(order["currency"], "INR")

        # Signature verification in demo mode
        valid = razorpay_client.verify_payment_signature(
            razorpay_order_id=order["id"],
            razorpay_payment_id="pay_demo_12345",
            razorpay_signature="demo_sig_ok",
        )
        self.assertTrue(valid)

        # Refund in demo mode
        refund = razorpay_client.refund_payment("pay_demo_12345", amount_rupees=500.0)
        self.assertIn("id", refund)
        self.assertEqual(refund["status"], "processed")

    # ─── Part 2 & 3: End-to-End Booking + Razorpay Order & Verification ───
    def test_booking_and_razorpay_payment_flow(self):
        from server.database.repositories.slot_repository import slot_repository
        import uuid
        test_date = "2026-10-15"
        test_slot = "14:00 – 14:15"
        slot_repository.generate_slots("pump-hp-annanagar", test_date)
        slot_repository.release_slot("pump-hp-annanagar", test_date, test_slot)

        # 1. Create booking with paymentMethod="RAZORPAY"
        booking_data = {
            "pump": {
                "id": "pump-hp-annanagar",
                "name": "HP AutoCare Centre",
                "brand": "HP",
                "address": "2nd Avenue, Anna Nagar",
                "prices": {"petrol": 100.75},
            },
            "date": test_date,
            "timeSlot": test_slot,
            "fuelType": "petrol",
            "estimatedAmount": 1000.0,
            "customerName": "Test Customer",
            "customerPhone": "+91 99999 88888",
            "vehicleNumber": "TN 01 AB 1234",
            "paymentMethod": "RAZORPAY",
        }

        booking = booking_service.create_booking(booking_data)
        booking_id = booking["id"]

        # Verify AWAITING_PAYMENT initial status
        self.assertEqual(booking["paymentStatus"], "AWAITING_PAYMENT")
        self.assertEqual(booking["bookingStatus"], "AWAITING_PAYMENT")

        # 2. Call /api/payments/create-order
        order_res = self.client.post(
            "/api/payments/create-order",
            json={"bookingId": booking_id},
            headers=self.customer_headers,
        )
        self.assertEqual(order_res.status_code, 201)
        order_info = order_res.json()
        self.assertIn("orderId", order_info)
        self.assertEqual(order_info["bookingId"], booking_id)
        self.assertEqual(order_info["amount"], booking["totalPaid"])

        # 3. Call /api/payments/verify
        verify_res = self.client.post(
            "/api/payments/verify",
            json={
                "bookingId": booking_id,
                "razorpayOrderId": order_info["orderId"],
                "razorpayPaymentId": f"pay_unit_{booking_id}",
                "razorpaySignature": "demo_sig_verified",
                "method": "RAZORPAY",
            },
            headers=self.customer_headers,
        )
        self.assertEqual(verify_res.status_code, 200)
        verify_data = verify_res.json()
        self.assertTrue(verify_data.get("verified"))

        # Verify booking is now CONFIRMED and PAID
        confirmed_booking = booking_repository.find_by_id(booking_id)
        self.assertEqual(confirmed_booking["paymentStatus"], "PAID")
        self.assertEqual(confirmed_booking["bookingStatus"], "CONFIRMED")

        # 4. Check payment status endpoint
        status_res = self.client.get(
            f"/api/payments/booking/{booking_id}",
            headers=self.customer_headers,
        )
        self.assertEqual(status_res.status_code, 200)
        tx_info = status_res.json()
        self.assertEqual(tx_info["status"], "CAPTURED")
        self.assertEqual(tx_info["razorpayPaymentId"], f"pay_unit_{booking_id}")


if __name__ == "__main__":
    unittest.main()
