# server/tests/test_backend.py — Comprehensive End-to-End Test Suite for Python Backend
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
from server.utils.helpers import (
    generate_booking_id, generate_id, format_date_display,
    generate_slot_windows, is_slot_expired, get_slot_group
)
from server.modules.auth.auth_service import auth_service, hash_password, verify_password
from server.database.repositories.user_repository import user_repository
from server.database.repositories.pump_repository import pump_repository
from server.database.repositories.slot_repository import slot_repository
from server.database.repositories.booking_repository import booking_repository
from server.database.repositories.staff_repository import staff_repository
from server.database.repositories.notification_repository import notification_repository
from server.database.repositories.settlement_repository import settlement_repository
from server.modules.bookings.booking_service import booking_service


class TestFuelSlotBackend(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        # Initialize DB and seed
        db = get_db()
        mig1(db)
        mig2(db)
        mig3(db)
        mig4(db)
        mig5(db)
        mig6(db)
        seed_database(db)
        cls.client = TestClient(app)

    # ─── Phase 1: Infrastructure & Helpers ─────────────────────
    def test_helpers(self):
        booking_id = generate_booking_id()
        self.assertTrue(booking_id.startswith("FS-"))
        self.assertEqual(len(booking_id.split("-")), 3)

        entity_id = generate_id("usr")
        self.assertTrue(entity_id.startswith("usr-"))

        windows = generate_slot_windows(6, 22)
        self.assertEqual(len(windows), 64)  # 16 hours * 4 slots/hour
        self.assertEqual(windows[0], "06:00 – 06:15")

        self.assertEqual(get_slot_group("08:00 – 08:15"), "morning")
        self.assertEqual(get_slot_group("14:00 – 14:15"), "afternoon")
        self.assertEqual(get_slot_group("19:00 – 19:15"), "evening")

        # Past vs future expiration
        self.assertTrue(is_slot_expired("06:00 – 06:15", "2020-01-01"))
        self.assertFalse(is_slot_expired("23:00 – 23:15", "2030-01-01"))

    # ─── Phase 2: Database Repositories ────────────────────────
    def test_repositories(self):
        # User
        user = user_repository.find_by_email("customer@fuelslot.in")
        self.assertIsNotNone(user)
        self.assertEqual(user["role"], "customer")

        # Pump
        pumps = pump_repository.find_all()
        self.assertGreaterEqual(len(pumps), 6)
        pump = pump_repository.find_by_id("pump-hp-annanagar")
        self.assertIsNotNone(pump)
        self.assertIn("petrol", pump["fuels"])

        # Slot repository
        date_str = "2026-09-25"
        slots = slot_repository.get_for_pump_date("pump-hp-annanagar", date_str)
        self.assertEqual(len(slots), 64)

        # Optimistic Concurrency Slot Locking test
        slot = slots[0]
        v0 = slot["version"]
        # Lock with correct version -> True
        locked1 = slot_repository.lock_slot("pump-hp-annanagar", date_str, slot["timeWindow"], v0)
        self.assertTrue(locked1)

        # Attempt lock with stale version v0 -> False (concurrency rejection)
        locked_stale = slot_repository.lock_slot("pump-hp-annanagar", date_str, slot["timeWindow"], v0)
        self.assertFalse(locked_stale)

        # Release slot
        released = slot_repository.release_slot("pump-hp-annanagar", date_str, slot["timeWindow"])
        self.assertTrue(released)

        # Staff
        staff = staff_repository.find_all("pump-hp-annanagar")
        self.assertGreaterEqual(len(staff), 1)

        # Notifications
        notifs = notification_repository.find_all("user-customer-demo")
        self.assertGreaterEqual(len(notifs), 1)

        # Settlements
        settlements = settlement_repository.find_all()
        self.assertGreaterEqual(len(settlements), 4)

    # ─── Phase 3: Auth & Password Hashing ──────────────────────
    def test_auth(self):
        pwd = "SecretPass@123"
        hashed = hash_password(pwd)
        self.assertTrue(verify_password(pwd, hashed))
        self.assertFalse(verify_password("WrongPass", hashed))
        self.assertFalse(verify_password(pwd, "invalid_hash_without_colon"))

        # Login with seed user
        login_res = auth_service.login({"email": "customer@fuelslot.in", "password": "Demo@123"})
        self.assertIn("accessToken", login_res)
        self.assertIn("refreshToken", login_res)

        # Verify access token
        payload = auth_service.verify_access_token(login_res["accessToken"])
        self.assertEqual(payload["email"], "customer@fuelslot.in")

        # Rotate refresh token
        refreshed = auth_service.refresh(login_res["refreshToken"])
        self.assertIn("accessToken", refreshed)
        self.assertIn("refreshToken", refreshed)

    # ─── Phase 3b: Mobile Number + OTP Login Flow ───────────────
    def test_mobile_otp_flow(self):
        # 1. Send OTP to valid 10-digit Indian mobile number
        phone = "9876543210"
        res = self.client.post("/api/auth/otp/send", json={"phone": phone})
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertTrue(data.get("success"))
        self.assertEqual(data.get("phone"), "+91 98765 43210")
        self.assertIn("expiresIn", data)
        otp = data.get("demoOtp") or "123456"

        # 2. Rejection of invalid phone format
        invalid_res = self.client.post("/api/auth/otp/send", json={"phone": "12345"})
        self.assertEqual(invalid_res.status_code, 400)

        # 3. Rejection of incorrect OTP (401 Unauthorized)
        bad_otp_res = self.client.post("/api/auth/otp/verify", json={
            "phone": phone,
            "otp": "000000",
            "name": "Kavitha R"
        })
        self.assertEqual(bad_otp_res.status_code, 401)

        # 4. Successful verification with user creation / update
        verify_res = self.client.post("/api/auth/otp/verify", json={
            "phone": phone,
            "otp": otp,
            "name": "Kavitha R"
        })
        self.assertEqual(verify_res.status_code, 200)
        auth_data = verify_res.json()
        self.assertIn("accessToken", auth_data)
        self.assertIn("refreshToken", auth_data)
        self.assertEqual(auth_data["user"]["name"], "Kavitha R")
        self.assertEqual(auth_data["user"]["phone"], "+91 98765 43210")
        self.assertEqual(auth_data["user"]["role"], "customer")

        # 5. Authenticated profile check using OTP JWT
        me_res = self.client.get("/api/auth/me", headers={"Authorization": f"Bearer {auth_data['accessToken']}"})
        self.assertEqual(me_res.status_code, 200)
        self.assertEqual(me_res.json()["name"], "Kavitha R")

        # 6. Rotate refresh token received via OTP
        otp_refreshed = auth_service.refresh(auth_data["refreshToken"])
        self.assertIn("accessToken", otp_refreshed)
        self.assertIn("refreshToken", otp_refreshed)

    # ─── Phase 5: Booking Lifecycle & Endpoints ────────────────
    def test_booking_flow(self):
        pump = pump_repository.find_by_id("pump-hp-annanagar")
        self.assertIsNotNone(pump)

        date_str = "2026-09-28"
        time_slot = "11:00 AM – 11:15 AM"
        db = get_db()
        db.execute("DELETE FROM slots WHERE pumpId = ? AND date = ?", (pump["id"], date_str))
        db.commit()

        # Create booking
        booking = booking_service.create_booking({

            "pump": pump,
            "date": date_str,
            "timeSlot": time_slot,
            "fuelType": "petrol",
            "estimatedAmount": 1500,
            "customerName": "Test Driver",
            "customerPhone": "+91 99999 88888",
            "vehicleNumber": "TN 01 AA 1111",
            "paymentMethod": "UPI"
        })
        self.assertIsNotNone(booking["id"])
        self.assertEqual(booking["bookingStatus"], "CONFIRMED")
        self.assertEqual(booking["totalPaid"], 1500.0)

        # Verify QR
        qr_payload = booking["qrPayload"]
        verify_res = booking_service.verify_qr(qr_payload, pump["id"])
        self.assertTrue(verify_res["verified"])
        self.assertEqual(verify_res["reason"], "VALID")

        # Update status to ARRIVING
        arriving = booking_service.update_status(booking["id"], "ARRIVING")
        self.assertEqual(arriving["bookingStatus"], "ARRIVING")

        # Update status to FUELING
        fueling = booking_service.update_status(booking["id"], "FUELING")
        self.assertEqual(fueling["bookingStatus"], "FUELING")

        # Complete fueling with actual ₹1400 (₹100 refund)
        completed = booking_service.complete_fueling(booking["id"], actual_amount=1400, attendant_name="Ramesh Babu")
        self.assertEqual(completed["bookingStatus"], "COMPLETED")
        self.assertEqual(completed["actualAmount"], 1400.0)
        self.assertEqual(completed["refundAmount"], 100.0)
        self.assertEqual(completed["paymentStatus"], "REFUNDED")

    # ─── Phase 8: REST Endpoints via TestClient ────────────────
    def test_fastapi_endpoints(self):
        # Health check
        res = self.client.get("/api/health")
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertEqual(data["status"], "ok")
        self.assertEqual(data["version"], "2.0.0")

        # Pumps listing
        res = self.client.get("/api/pumps")
        self.assertEqual(res.status_code, 200)
        self.assertIsInstance(res.json(), list)

        # Pumps search
        res = self.client.get("/api/pumps/search?brand=HP")
        self.assertEqual(res.status_code, 200)
        pumps = res.json()
        for p in pumps:
            self.assertEqual(p["brand"], "HP")

        # Pump by ID
        res = self.client.get("/api/pumps/pump-hp-annanagar")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()["name"], "HP Fuel Station – Anna Nagar")

        # Slots
        res = self.client.get("/api/slots/pump-hp-annanagar?date=2026-09-20")
        self.assertEqual(res.status_code, 200)
        self.assertGreater(len(res.json()), 0)

        # Staff
        res = self.client.get("/api/staff")
        self.assertEqual(res.status_code, 200)
        self.assertIsInstance(res.json(), list)

        # Settlements
        # Demo mode allows requests as customer; settlements requires owner/admin
        # Let's login as owner to test settlements
        owner_login = self.client.post("/api/auth/demo-login", json={"role": "owner"}).json()
        token = owner_login["accessToken"]
        res = self.client.get("/api/settlements", headers={"Authorization": f"Bearer {token}"})
        self.assertEqual(res.status_code, 200)
        self.assertIsInstance(res.json(), list)

        # Admin metrics
        admin_login = self.client.post("/api/auth/demo-login", json={"role": "admin"}).json()
        admin_token = admin_login["accessToken"]
        res = self.client.get("/api/admin/metrics", headers={"Authorization": f"Bearer {admin_token}"})
        self.assertEqual(res.status_code, 200)
        self.assertIn("platform", res.json())
        self.assertIn("totalBookings", res.json()["platform"])

    # ─── Phase 7: WebSocket Test ───────────────────────────────
    def test_websocket(self):
        with self.client.websocket_connect("/ws") as ws:
            # 1. Welcome handshake
            welcome = ws.receive_json()
            self.assertEqual(welcome["type"], "CONNECTED")

            # 2. Ping-pong
            ws.send_json({"type": "ping"})
            pong = ws.receive_json()
            self.assertEqual(pong["type"], "pong")

            # 3. Channel subscribe
            ws.send_json({"type": "subscribe", "channel": "slots:pump-hp-annanagar"})


if __name__ == "__main__":
    unittest.main()
