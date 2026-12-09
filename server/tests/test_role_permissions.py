# server/tests/test_role_permissions.py — Role & Authorization Test Suite
import unittest
from fastapi.testclient import TestClient

from server.main import app
from server.database.connection import get_db
from server.database.migrations import run_all_migrations
from server.database.seed import seed_database
from server.database.repositories.user_repository import user_repository
from server.database.repositories.staff_repository import staff_repository
from server.database.repositories.pump_repository import pump_repository
from server.modules.auth.otp_service import otp_service


class TestRolePermissions(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        db = get_db()
        run_all_migrations(db)
        seed_database(db)
        cls.client = TestClient(app)

    def test_public_registration_blocks_admin_and_platform_operator(self):
        """Public registration cannot create admin or platform_operator accounts."""
        res_admin = self.client.post("/api/auth/register", json={
            "name": "Malicious Admin",
            "email": "hacker_admin@example.com",
            "phone": "+91 99999 00001",
            "password": "Password123!",
            "role": "admin"
        })
        self.assertEqual(res_admin.status_code, 403)
        msg_admin = res_admin.json().get("error", {}).get("message", "")
        self.assertIn("Public registration for platform administration is not permitted", msg_admin)

        res_op = self.client.post("/api/auth/register", json={
            "name": "Malicious Operator",
            "email": "hacker_op@example.com",
            "phone": "+91 99999 00002",
            "password": "Password123!",
            "role": "platform_operator"
        })
        self.assertEqual(res_op.status_code, 403)

    def test_attendant_registration_requires_invitation(self):
        """Attendant registration fails if the phone number was not invited by a station owner."""
        res = self.client.post("/api/auth/register", json={
            "name": "Random Attendant",
            "email": "uninvited_attendant@example.com",
            "phone": "+91 98888 11111",
            "password": "Password123!",
            "role": "attendant"
        })
        self.assertEqual(res.status_code, 403)
        msg = res.json().get("error", {}).get("message", "")
        self.assertIn("invited", msg)

    def test_attendant_otp_login_blocks_uninvited_phone(self):
        """Forecourt attendant OTP login rejects phone numbers not registered in station staff roster."""
        from unittest.mock import patch
        from server.config import config
        from server.modules.auth.otp_service import _consume_otp_challenge
        with patch.object(config, "OTP_ENABLED", True):
            uninvited_phone = "+91 98888 77777"
            _consume_otp_challenge("9888877777")
            send_res = otp_service.send_otp(uninvited_phone)
            otp_code = send_res["demoOtp"]

            res = self.client.post("/api/auth/otp/verify", json={
                "phone": uninvited_phone,
                "otp": otp_code,
                "portal": "attendant"
            })
            self.assertEqual(res.status_code, 403)
            msg = res.json().get("error", {}).get("message", "")
            self.assertIn("not registered as an attendant", msg)

    def test_attendant_otp_login_succeeds_for_invited_phone(self):
        """Invited attendant can log in via OTP into attendant portal and gets assigned pump."""
        from unittest.mock import patch
        from server.config import config
        from server.modules.auth.otp_service import _consume_otp_challenge
        with patch.object(config, "OTP_ENABLED", True):
            # +91 98400 12345 was seeded / migrated for HPCL Anna Nagar
            invited_phone = "+91 98400 12345"
            _consume_otp_challenge("9840012345")
            send_res = otp_service.send_otp(invited_phone)
            otp_code = send_res["demoOtp"]

            res = self.client.post("/api/auth/otp/verify", json={
                "phone": invited_phone,
                "otp": otp_code,
                "name": "R. Kumar",
                "portal": "attendant"
            })
            self.assertEqual(res.status_code, 200)
            data = res.json()
            self.assertEqual(data["user"]["role"], "attendant")
            self.assertIsNotNone(data["user"].get("pumpId"))
            self.assertEqual(data["user"]["pumpId"], "pump-hp-annanagar")

    def test_customer_cannot_escalate_to_owner_via_owner_portal(self):
        """An existing customer account cannot become an owner by selecting portal='owner'."""
        from unittest.mock import patch
        from server.config import config
        from server.modules.auth.otp_service import _consume_otp_challenge
        with patch.object(config, "OTP_ENABLED", True):
            cust_phone = "+91 98765 43210"
            _consume_otp_challenge("9876543210")
            send_res = otp_service.send_otp(cust_phone)
            otp_code = send_res["demoOtp"]

            res = self.client.post("/api/auth/otp/verify", json={
                "phone": cust_phone,
                "otp": otp_code,
                "portal": "owner"
            })
            self.assertEqual(res.status_code, 403)
            msg = res.json().get("error", {}).get("message", "")
            self.assertIn("cannot escalate", msg.lower())

    def test_otp_single_use_and_brute_force_protection(self):
        """OTP cannot be reused once verified and is invalidated after max failed attempts."""
        from unittest.mock import patch
        from server.config import config
        from server.modules.auth.otp_service import _consume_otp_challenge
        with patch.object(config, "OTP_ENABLED", True):
            phone = "+91 97111 22334"
            _consume_otp_challenge("9711122334")
            send_res = otp_service.send_otp(phone)
            otp_code = send_res["demoOtp"]

            # Resend within cooldown -> 429
            cooldown_res = self.client.post("/api/auth/otp/send", json={"phone": phone})
            self.assertEqual(cooldown_res.status_code, 429)

            # Verify once -> succeeds
            ok_res = self.client.post("/api/auth/otp/verify", json={
                "phone": phone,
                "otp": otp_code,
                "name": "Real Driver",
                "portal": "customer"
            })
            self.assertEqual(ok_res.status_code, 200)
            access_tok = ok_res.json()["accessToken"]
            refresh_tok = ok_res.json()["refreshToken"]

            # Reuse same OTP -> 401
            reuse_res = self.client.post("/api/auth/otp/verify", json={
                "phone": phone,
                "otp": otp_code,
                "portal": "customer"
            })
            self.assertEqual(reuse_res.status_code, 401)

            # Logout revokes session and refresh token
            logout_res = self.client.post("/api/auth/logout", headers={"Authorization": f"Bearer {access_tok}"})
            self.assertEqual(logout_res.status_code, 200)
            refresh_res = self.client.post("/api/auth/refresh", json={"refreshToken": refresh_tok})
            self.assertEqual(refresh_res.status_code, 401)

            # Brute-force wrong OTP (>5 attempts)
            _consume_otp_challenge("9711122335")
            send_res2 = otp_service.send_otp("+91 97111 22335")
            real_otp2 = send_res2["demoOtp"]
            for _ in range(5):
                bad = self.client.post("/api/auth/otp/verify", json={"phone": "+91 97111 22335", "otp": "000000"})
                self.assertEqual(bad.status_code, 401)
            # 6th attempt even with real OTP fails because challenge was invalidated
            locked = self.client.post("/api/auth/otp/verify", json={"phone": "+91 97111 22335", "otp": real_otp2})
            self.assertEqual(locked.status_code, 401)

    def test_otp_expiry_rejection(self):
        """Expired OTP challenge is rejected with 401."""
        import time
        from unittest.mock import patch
        from server.config import config
        from server.modules.auth.otp_service import _store_otp_challenge, _hash_otp
        with patch.object(config, "OTP_ENABLED", True):
            phone = "9711122336"
            _store_otp_challenge(phone, _hash_otp(phone, "654321"), time.time() - 10, time.time() - 10)
            res = self.client.post("/api/auth/otp/verify", json={"phone": phone, "otp": "654321"})
            self.assertEqual(res.status_code, 401)
            self.assertIn("expired", res.json().get("error", {}).get("message", "").lower())

    def test_customer_cannot_perform_privileged_forecourt_or_admin_operations(self):
        """Customer role cannot add staff, update pump status, or access admin metrics."""
        # Login as customer
        res = self.client.post("/api/auth/demo-login", json={"role": "customer"})
        self.assertEqual(res.status_code, 200)
        customer_token = res.json()["accessToken"]
        headers = {"Authorization": f"Bearer {customer_token}"}

        # Attempt to add staff -> 403
        res_staff = self.client.post("/api/staff", json={
            "name": "New Attendant",
            "phone": "+91 98400 99999",
            "role": "Attendant",
            "assignedDispenser": "Bay 1",
            "shift": "Morning"
        }, headers=headers)
        self.assertEqual(res_staff.status_code, 403)

        # Attempt to modify pump status -> 403
        res_status = self.client.patch("/api/pumps/pump-hp-annanagar/status", json={
            "status": "SUSPENDED"
        }, headers=headers)
        self.assertEqual(res_status.status_code, 403)

        # Attempt to access admin metrics -> 403
        res_admin = self.client.get("/api/admin/metrics", headers=headers)
        self.assertEqual(res_admin.status_code, 403)

    def test_owner_station_scoping_and_cross_station_protection(self):
        """Owner can manage their own station but cannot access or mutate other stations."""
        # Login as owner
        res = self.client.post("/api/auth/demo-login", json={"role": "owner"})
        self.assertEqual(res.status_code, 200)
        owner_token = res.json()["accessToken"]
        owner_pump = res.json()["user"]["pumpId"]
        self.assertEqual(owner_pump, "pump-hp-annanagar")
        headers = {"Authorization": f"Bearer {owner_token}"}

        # Owner can view staff of their own station
        res_own_staff = self.client.get(f"/api/staff?pumpId={owner_pump}", headers=headers)
        self.assertEqual(res_own_staff.status_code, 200)

        # Owner attempting to query another station's staff -> 403
        res_foreign_staff = self.client.get("/api/staff?pumpId=pump-indian-oil-t-nagar", headers=headers)
        self.assertEqual(res_foreign_staff.status_code, 403)

        # Owner cannot approve / suspend stations (platform operator only)
        res_status = self.client.patch(f"/api/pumps/{owner_pump}/status", json={
            "status": "APPROVED"
        }, headers=headers)
        self.assertEqual(res_status.status_code, 403)


if __name__ == "__main__":
    unittest.main()
