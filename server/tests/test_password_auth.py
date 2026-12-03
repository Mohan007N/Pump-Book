import unittest

from fastapi.testclient import TestClient

from server.config import config
from server.database.connection import get_db
from server.database.migrations import run_all_migrations
from server.database.repositories.user_repository import user_repository
from server.infrastructure.redis_client import redis_client
from server.main import app


class TestPasswordAuth(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        db = get_db()
        run_all_migrations(db)
        cls.client = TestClient(app)

    def _cleanup_user(self, email: str, username: str):
        db = get_db()
        db.execute(
            "DELETE FROM password_reset_tokens WHERE user_id IN (SELECT id FROM users WHERE LOWER(email) = LOWER(?) OR LOWER(username) = LOWER(?))",
            (email, username),
        )
        db.execute(
            "DELETE FROM refresh_tokens WHERE userId IN (SELECT id FROM users WHERE LOWER(email) = LOWER(?) OR LOWER(username) = LOWER(?))",
            (email, username),
        )
        db.execute(
            "DELETE FROM user_sessions WHERE user_id IN (SELECT id FROM users WHERE LOWER(email) = LOWER(?) OR LOWER(username) = LOWER(?))",
            (email, username),
        )
        db.execute(
            "DELETE FROM staff WHERE LOWER(email) = LOWER(?)",
            (email,),
        )
        db.execute(
            "DELETE FROM users WHERE LOWER(email) = LOWER(?) OR LOWER(username) = LOWER(?)",
            (email, username),
        )
        db.commit()
        redis_client.delete(f"login_fail:{email.lower()}")
        redis_client.delete(f"login_fail:{username.lower()}")
        redis_client.delete(f"pwreset_rl:{email.lower()}")
        redis_client.delete(f"pwreset_rl:{username.lower()}")

    def test_otp_disabled_by_default_in_password_mode(self):
        self.assertEqual(config.AUTH_PROVIDER, "password")
        self.assertFalse(config.OTP_ENABLED)
        res = self.client.post("/api/auth/otp/send", json={"phone": "9876543210"})
        self.assertEqual(res.status_code, 403)
        res2 = self.client.post("/api/auth/otp/verify", json={"phone": "9876543210", "otp": "123456"})
        self.assertEqual(res2.status_code, 403)

    def test_customer_and_owner_registration_bcrypt_and_portal_isolation(self):
        self._cleanup_user("cust_pw@example.com", "cust_pw_user")
        self._cleanup_user("owner_pw@example.com", "owner_pw_user")

        # 1. Customer registers with username + email + password (no phone required)
        reg = self.client.post("/api/auth/register", json={
            "name": "Password Customer",
            "email": "cust_pw@example.com",
            "username": "cust_pw_user",
            "password": "StrongPassword!1",
            "role": "customer",
        })
        self.assertEqual(reg.status_code, 201)
        data = reg.json()
        self.assertEqual(data["user"]["role"], "customer")
        self.assertEqual(data["user"]["username"], "cust_pw_user")

        # Stored password hash must be bcrypt ($2b$) and never plaintext
        db_user = user_repository.find_by_username("cust_pw_user")
        self.assertIsNotNone(db_user)
        self.assertTrue(db_user["passwordHash"].startswith("$2b$"))
        self.assertNotIn("StrongPassword", db_user["passwordHash"])

        # 2. Customer can sign in using username OR email on customer portal
        login_u = self.client.post("/api/auth/login", json={
            "identifier": "cust_pw_user",
            "password": "StrongPassword!1",
            "portal": "customer",
        })
        self.assertEqual(login_u.status_code, 200)
        tok1 = login_u.json()["accessToken"]

        # 3. Single-device enforcement: second login supersedes first session
        login_e = self.client.post("/api/auth/login", json={
            "identifier": "cust_pw@example.com",
            "password": "StrongPassword!1",
            "portal": "customer",
        })
        self.assertEqual(login_e.status_code, 200)
        tok2 = login_e.json()["accessToken"]
        me_old = self.client.get("/api/auth/me", headers={"Authorization": f"Bearer {tok1}"})
        self.assertEqual(me_old.status_code, 401)
        me_new = self.client.get("/api/auth/me", headers={"Authorization": f"Bearer {tok2}"})
        self.assertEqual(me_new.status_code, 200)

        # 4. Customer cannot escalate into Owner or Attendant portal
        esc_owner = self.client.post("/api/auth/login", json={
            "identifier": "cust_pw_user",
            "password": "StrongPassword!1",
            "portal": "owner",
        })
        self.assertEqual(esc_owner.status_code, 403)

        # 5. Admin / platform_operator cannot be registered publicly
        adm = self.client.post("/api/auth/register", json={
            "name": "Bad Admin",
            "email": "bad_admin@example.com",
            "username": "bad_admin",
            "password": "StrongPassword!1",
            "role": "admin",
        })
        self.assertEqual(adm.status_code, 403)

    def test_attendant_invitation_code_and_owner_direct_creation(self):
        self._cleanup_user("owner_inv@example.com", "owner_inv_u")
        self._cleanup_user("att_code@example.com", "att_code_u")
        self._cleanup_user("att_direct@example.com", "att_direct_u")

        # 1. Public uninvited attendant signup fails
        uninvited = self.client.post("/api/auth/register", json={
            "name": "No Invite",
            "email": "noinv@example.com",
            "username": "noinv_u",
            "password": "StrongPassword!1",
            "role": "attendant",
        })
        self.assertEqual(uninvited.status_code, 403)

        # 2. Register Owner + submit station -> approved
        own_reg = self.client.post("/api/auth/register", json={
            "name": "Owner Inviter",
            "email": "owner_inv@example.com",
            "username": "owner_inv_u",
            "password": "OwnerPassword!1",
            "role": "owner",
        })
        self.assertEqual(own_reg.status_code, 201)
        owner_hdr = {"Authorization": f"Bearer {own_reg.json()['accessToken']}"}

        pump_res = self.client.post("/api/pumps", headers=owner_hdr, json={
            "name": "Invite Station",
            "brand": "HP",
            "area": "Adyar",
            "address": "1 Main Rd",
            "city": "Chennai",
            "latitude": 13.01,
            "longitude": 80.25,
        })
        self.assertEqual(pump_res.status_code, 201)
        pump_id = pump_res.json()["id"]

        # 3a. Owner invites attendant WITHOUT preset password -> gets one-time inviteCode
        inv_res = self.client.post("/api/staff", headers=owner_hdr, json={
            "name": "Code Attendant",
            "email": "att_code@example.com",
            "pumpId": pump_id,
            "role": "Senior Attendant",
        })
        self.assertEqual(inv_res.status_code, 201)
        invite_code = inv_res.json().get("inviteCode")
        self.assertTrue(invite_code and invite_code.startswith("FSI-"))

        # Attendant activates using inviteCode + sets own username/password
        act_res = self.client.post("/api/auth/attendant/activate", json={
            "inviteCode": invite_code,
            "email": "att_code@example.com",
            "username": "att_code_u",
            "password": "AttendantPass!1",
        })
        self.assertEqual(act_res.status_code, 201)
        self.assertEqual(act_res.json()["user"]["role"], "attendant")
        self.assertEqual(act_res.json()["user"]["pumpId"], pump_id)

        # Invite code cannot be reused
        reuse = self.client.post("/api/auth/attendant/activate", json={
            "inviteCode": invite_code,
            "email": "att_code2@example.com",
            "username": "att_code_u2",
            "password": "AttendantPass!1",
        })
        self.assertEqual(reuse.status_code, 403)

        # 3b. Owner invites attendant WITH initial password -> immediate login works
        direct_res = self.client.post("/api/staff", headers=owner_hdr, json={
            "name": "Direct Attendant",
            "email": "att_direct@example.com",
            "username": "att_direct_u",
            "password": "DirectPass!123",
            "pumpId": pump_id,
        })
        self.assertEqual(direct_res.status_code, 201)
        att_login = self.client.post("/api/auth/login", json={
            "identifier": "att_direct_u",
            "password": "DirectPass!123",
            "portal": "attendant",
        })
        self.assertEqual(att_login.status_code, 200)
        self.assertEqual(att_login.json()["user"]["pumpId"], pump_id)

    def test_brute_force_lockout_and_password_reset_flow(self):
        self._cleanup_user("reset_u@example.com", "reset_handle")

        reg = self.client.post("/api/auth/register", json={
            "name": "Reset User",
            "email": "reset_u@example.com",
            "username": "reset_handle",
            "password": "InitialPass!123",
            "role": "customer",
        })
        self.assertEqual(reg.status_code, 201)
        old_access = reg.json()["accessToken"]
        old_refresh = reg.json()["refreshToken"]

        # Trigger brute-force lockout with LOGIN_MAX_ATTEMPTS wrong passwords
        for _ in range(config.LOGIN_MAX_ATTEMPTS):
            bad = self.client.post("/api/auth/login", json={
                "identifier": "reset_handle",
                "password": "WrongPassword!",
                "portal": "customer",
            })
            self.assertEqual(bad.status_code, 401)

        locked = self.client.post("/api/auth/login", json={
            "identifier": "reset_handle",
            "password": "InitialPass!123",
            "portal": "customer",
        })
        self.assertEqual(locked.status_code, 429)

        # Forgot password + reset clears sessions and lets user sign in with new password
        forgot = self.client.post("/api/auth/password/forgot", json={"identifier": "reset_handle"})
        self.assertEqual(forgot.status_code, 200)
        reset_tok = forgot.json().get("resetToken")
        self.assertIsNotNone(reset_tok)

        reset_res = self.client.post("/api/auth/password/reset", json={
            "token": reset_tok,
            "newPassword": "UpdatedPass!456",
        })
        self.assertEqual(reset_res.status_code, 200)

        # Token cannot be reused
        reuse_res = self.client.post("/api/auth/password/reset", json={
            "token": reset_tok,
            "newPassword": "AnotherPass!789",
        })
        self.assertEqual(reuse_res.status_code, 401)

        # Previous access & refresh tokens were revoked on password reset
        self.assertEqual(
            self.client.get("/api/auth/me", headers={"Authorization": f"Bearer {old_access}"}).status_code,
            401,
        )
        self.assertEqual(
            self.client.post("/api/auth/refresh", json={"refreshToken": old_refresh}).status_code,
            401,
        )

        # Clear brute-force bucket for login check and verify new password works while old fails
        redis_client.delete("login_fail:reset_handle")
        old_pw_login = self.client.post("/api/auth/login", json={
            "identifier": "reset_handle",
            "password": "InitialPass!123",
            "portal": "customer",
        })
        self.assertEqual(old_pw_login.status_code, 401)

        new_pw_login = self.client.post("/api/auth/login", json={
            "identifier": "reset_handle",
            "password": "UpdatedPass!456",
            "portal": "customer",
        })
        self.assertEqual(new_pw_login.status_code, 200)
        fresh_tok = new_pw_login.json()["accessToken"]

        # Authenticated password change
        chg_res = self.client.post(
            "/api/auth/password/change",
            headers={"Authorization": f"Bearer {fresh_tok}"},
            json={"currentPassword": "UpdatedPass!456", "newPassword": "FinalPass!789"},
        )
        self.assertEqual(chg_res.status_code, 200)


if __name__ == "__main__":
    unittest.main()

