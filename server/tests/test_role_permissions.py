# server/tests/test_role_permissions.py — Role & Authorization Test Suite
import unittest
from fastapi.testclient import TestClient

from server.main import app
from server.database.connection import get_db
from server.database.migrations.migration_007_role_simplification import up as mig7
from server.database.repositories.user_repository import user_repository
from server.database.repositories.staff_repository import staff_repository
from server.database.repositories.pump_repository import pump_repository
from server.modules.auth.otp_service import otp_service


class TestRolePermissions(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        db = get_db()
        mig7(db)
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
        uninvited_phone = "+91 98888 77777"
        otp_service.send_otp(uninvited_phone)

        res = self.client.post("/api/auth/otp/verify", json={
            "phone": uninvited_phone,
            "otp": "123456",
            "portal": "attendant"
        })
        self.assertEqual(res.status_code, 403)
        msg = res.json().get("error", {}).get("message", "")
        self.assertIn("not registered as an attendant", msg)

    def test_attendant_otp_login_succeeds_for_invited_phone(self):
        """Invited attendant can log in via OTP into attendant portal and gets assigned pump."""
        # +91 98400 12345 was seeded / migrated for HPCL Anna Nagar
        invited_phone = "+91 98400 12345"
        otp_service.send_otp(invited_phone)

        res = self.client.post("/api/auth/otp/verify", json={
            "phone": invited_phone,
            "otp": "123456",
            "name": "R. Kumar",
            "portal": "attendant"
        })
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertEqual(data["user"]["role"], "attendant")
        self.assertIsNotNone(data["user"].get("pumpId"))
        self.assertEqual(data["user"]["pumpId"], "pump-hp-annanagar")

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
