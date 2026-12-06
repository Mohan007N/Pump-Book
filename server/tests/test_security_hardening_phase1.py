# server/tests/test_security_hardening_phase1.py
# Comprehensive Security Hardening Tests (Phase 1):
#   1. Isolated & Distributed Rate Limiting (JWT identity, invalid tokens, Redis ZSET)
#   2. WebSocket JWT Handshake Auth & Role-Scoped Channel Authorization
#   3. RBAC, IDOR, Booking/Payment Authorization & Private Document Traversal Protection
from datetime import datetime, timedelta, timezone
import os
import sys
import time
import unittest
from unittest.mock import patch

import jwt
from fastapi.testclient import TestClient

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "../..")))

from server.config import config
from server.database.connection import get_db
from server.database.migrations import run_all_migrations
from server.infrastructure.redis_client import RedisClient
from server.main import app
from server.middleware.rate_limiter import store as local_rate_store
from server.modules.auth.auth_service import create_active_session, generate_access_token, hash_password
from server.modules.bookings.booking_service import booking_service
from server.utils.helpers import generate_id
from server.websocket.channels import get_connected_count


class _SharedFakeRedis:
    """In-memory ZSET simulator shared across simulated backend instances."""
    def __init__(self):
        self.zsets: dict[str, dict[str, float]] = {}

    def pipeline(self):
        return _SharedFakePipeline(self)


class _SharedFakePipeline:
    def __init__(self, backend: _SharedFakeRedis):
        self.backend = backend
        self.ops: list[tuple] = []

    def zremrangebyscore(self, key: str, _min: str, max_score: float):
        self.ops.append(("zrem", key, float(max_score)))

    def zcard(self, key: str):
        self.ops.append(("zcard", key))

    def zadd(self, key: str, mapping: dict[str, float]):
        self.ops.append(("zadd", key, mapping))

    def expire(self, key: str, ttl: int):
        self.ops.append(("expire", key, ttl))

    def execute(self):
        results = []
        for op in self.ops:
            kind = op[0]
            key = op[1]
            zset = self.backend.zsets.setdefault(key, {})
            if kind == "zrem":
                cutoff = op[2]
                for m in [k for k, sc in zset.items() if sc <= cutoff]:
                    del zset[m]
                results.append(True)
            elif kind == "zcard":
                results.append(len(zset))
            elif kind == "zadd":
                for m, sc in op[2].items():
                    zset[m] = sc
                results.append(len(op[2]))
            elif kind == "expire":
                results.append(True)
        return results


class TestPhase1SecurityHardening(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        db = get_db()
        run_all_migrations(db)
        cls.client = TestClient(app)
        cls.created_user_ids: list[str] = []
        cls.created_pump_ids: list[str] = []
        cls.created_booking_ids: list[str] = []
        cls.created_app_ids: list[str] = []

        # Clean up stale test artifacts
        test_emails = (
            "sec.cust1@test.in",
            "sec.cust2@test.in",
            "sec.owner1@test.in",
            "sec.owner2@test.in",
            "sec.att1@test.in",
            "sec.super@test.in",
        )
        ph = ",".join("?" for _ in test_emails)
        old_users = [r["id"] for r in db.execute(f"SELECT id FROM users WHERE email IN ({ph})", test_emails).fetchall()]
        if old_users:
            uph = ",".join("?" for _ in old_users)
            db.execute(f"DELETE FROM bookings WHERE customerId IN ({uph})", tuple(old_users))
            db.execute(f"DELETE FROM user_sessions WHERE user_id IN ({uph})", tuple(old_users))
            db.execute(f"DELETE FROM refresh_tokens WHERE userId IN ({uph})", tuple(old_users))
            db.execute(f"DELETE FROM notifications WHERE userId IN ({uph})", tuple(old_users))
        db.execute("DELETE FROM pumps WHERE id IN ('pump-sec-1', 'pump-sec-2')")
        if old_users:
            uph = ",".join("?" for _ in old_users)
            db.execute(f"DELETE FROM users WHERE id IN ({uph})", tuple(old_users))
        db.commit()

        # Create users & two approved stations owned by separate owners
        cls.owner1_id, cls.owner1_token = cls._make_user("owner", "+919777000101", "sec.owner1@test.in")
        cls.owner2_id, cls.owner2_token = cls._make_user("owner", "+919777000102", "sec.owner2@test.in")
        cls.cust1_id, cls.cust1_token = cls._make_user("customer", "+919777000103", "sec.cust1@test.in")
        cls.cust2_id, cls.cust2_token = cls._make_user("customer", "+919777000104", "sec.cust2@test.in")
        cls.super_id, cls.super_token = cls._make_user("super_admin", "+919777000105", "sec.super@test.in")

        for pid, oid in (("pump-sec-1", cls.owner1_id), ("pump-sec-2", cls.owner2_id)):
            db.execute(
                """
                INSERT INTO pumps (
                    id, name, brand, area, address, city, fuels, prices,
                    approvalStatus, isVerifiedPartner, isOpen, slotCapacity, ownerId, timezone
                ) VALUES (?, ?, 'HP', 'Area', 'Addr', 'Chennai', '["petrol"]', '{"petrol": 101.0}', 'APPROVED', 1, 1, 6, ?, 'Asia/Kolkata')
                ON CONFLICT(id) DO UPDATE SET ownerId = excluded.ownerId, approvalStatus = 'APPROVED', prices = '{"petrol": 101.0}'
                """,
                (pid, f"Security Pump {pid}", oid),
            )
            cls.created_pump_ids.append(pid)
        db.execute("UPDATE users SET pumpId = 'pump-sec-1' WHERE id = ?", (cls.owner1_id,))
        db.execute("UPDATE users SET pumpId = 'pump-sec-2' WHERE id = ?", (cls.owner2_id,))
        db.commit()

        cls.att1_id, cls.att1_token = cls._make_user(
            "attendant", "+919777000106", "sec.att1@test.in", pump_id="pump-sec-1"
        )

        # Create a confirmed booking for cust1 at pump-sec-1
        tomorrow = (datetime.now() + timedelta(days=2)).strftime("%Y-%m-%d")
        cls.booking1 = booking_service.create_booking({
            "pump": {"id": "pump-sec-1"},
            "customerId": cls.cust1_id,
            "customerName": "Sec Customer 1",
            "date": tomorrow,
            "timeSlot": "10:00 AM - 10:15 AM",
            "fuelType": "petrol",
            "estimatedAmount": 500,
            "paymentMethod": "RAZORPAY",
        })
        cls.created_booking_ids.append(cls.booking1["id"])
        cls.order1 = cls.client.post(
            "/api/payments/create-order",
            json={"bookingId": cls.booking1["id"]},
            headers={"Authorization": f"Bearer {cls.cust1_token}"},
        ).json()

    @classmethod
    def _make_user(cls, role: str, phone: str, email: str, pump_id: str | None = None) -> tuple[str, str]:
        db = get_db()
        uid = generate_id("usr_sec")
        db.execute(
            """
            INSERT INTO users (id, name, phone, email, passwordHash, role, pumpId, isActive)
            VALUES (?, ?, ?, ?, ?, ?, ?, 1)
            """,
            (uid, f"Sec {role}", phone, email, hash_password("StrongPass@123"), role, pump_id),
        )
        db.commit()
        cls.created_user_ids.append(uid)
        sid = create_active_session(uid, "SecSuite", "127.0.0.1")
        tok = generate_access_token({
            "userId": uid,
            "name": f"Sec {role}",
            "role": role,
            "pumpId": pump_id,
            "sessionId": sid,
        })
        return uid, tok

    @classmethod
    def tearDownClass(cls):
        db = get_db()
        for bid in cls.created_booking_ids:
            db.execute("DELETE FROM booking_fuel_price_snapshots WHERE bookingId = ?", (bid,))
            db.execute("DELETE FROM payment_transactions WHERE bookingId = ?", (bid,))
            db.execute("DELETE FROM bookings WHERE id = ?", (bid,))
        for pid in cls.created_pump_ids:
            db.execute("DELETE FROM slots WHERE pumpId = ?", (pid,))
            db.execute("DELETE FROM fuel_price_history WHERE pumpId = ?", (pid,))
            db.execute("DELETE FROM fuel_prices WHERE pumpId = ?", (pid,))
            db.execute("UPDATE users SET pumpId = NULL WHERE pumpId = ?", (pid,))
            db.execute("DELETE FROM pumps WHERE id = ?", (pid,))
        for uid in cls.created_user_ids:
            db.execute("DELETE FROM notifications WHERE userId = ?", (uid,))
            db.execute("DELETE FROM refresh_tokens WHERE userId = ?", (uid,))
            db.execute("DELETE FROM user_sessions WHERE user_id = ?", (uid,))
            db.execute("DELETE FROM users WHERE id = ?", (uid,))
        db.commit()

    def _auth(self, token: str) -> dict[str, str]:
        return {"Authorization": f"Bearer {token}"}

    # ─── 1. Rate Limiter Isolation & Distributed Redis Tests ─────

    def test_01_rate_limiter_isolates_authenticated_users_and_invalid_tokens(self):
        local_rate_store.stores.clear()
        client_u1 = TestClient(app, client=("198.51.100.11", 50001))
        client_u2 = TestClient(app, client=("198.51.100.12", 50002))
        client_anon_a = TestClient(app, client=("198.51.100.21", 50003))
        client_anon_b = TestClient(app, client=("198.51.100.22", 50004))

        with patch.object(config, "RATE_LIMIT_MAX_GENERAL", 3), \
             patch.object(config, "RATE_LIMIT_WINDOW_SECONDS", 60):
            # User 1 exhausts their general quota (3 requests -> 4th is 429)
            for _ in range(3):
                r = client_u1.get("/api/pumps", headers=self._auth(self.cust1_token))
                self.assertEqual(r.status_code, 200)
            r_limited = client_u1.get("/api/pumps", headers=self._auth(self.cust1_token))
            self.assertEqual(r_limited.status_code, 429)

            # User 2 MUST still succeed cleanly even though JWT prefixes share auth_header[:30]
            r_u2 = client_u2.get("/api/pumps", headers=self._auth(self.cust2_token))
            self.assertEqual(r_u2.status_code, 200)

            # Invalid token must NOT steal an authenticated bucket and must fall back to IP bucket
            for _ in range(3):
                r_inv = client_anon_a.get("/api/pumps", headers={"Authorization": "Bearer invalid.jwt.token"})
                self.assertEqual(r_inv.status_code, 200)
            self.assertEqual(
                client_anon_a.get("/api/pumps", headers={"Authorization": "Bearer invalid.jwt.token"}).status_code,
                429,
            )

            # Different anonymous IP remains unaffected
            self.assertEqual(client_anon_b.get("/api/pumps").status_code, 200)
            # And valid User 2 remains unaffected by anon_a's invalid-token spam
            self.assertEqual(client_u2.get("/api/pumps", headers=self._auth(self.cust2_token)).status_code, 200)

    def test_02_distributed_redis_rate_limit_shared_across_instances(self):
        fake_redis = _SharedFakeRedis()
        instance_a = RedisClient.__new__(RedisClient)
        instance_a._client = fake_redis
        instance_a._is_connected = True
        instance_a._local_fallback_cache = {}

        instance_b = RedisClient.__new__(RedisClient)
        instance_b._client = fake_redis
        instance_b._is_connected = True
        instance_b._local_fallback_cache = {}

        key = "general:user:dist_test_user"
        # Two requests hit instance A, one hits instance B -> 4th on instance A exceeds shared limit of 3
        self.assertFalse(instance_a.rate_limit(key, 3, 60)[0])
        self.assertFalse(instance_a.rate_limit(key, 3, 60)[0])
        self.assertFalse(instance_b.rate_limit(key, 3, 60)[0])
        limited, retry_after = instance_a.rate_limit(key, 3, 60)
        self.assertTrue(limited)
        self.assertGreaterEqual(retry_after, 1.0)

        # Different user key on instance B is completely unaffected
        self.assertFalse(instance_b.rate_limit("general:user:other_dist_user", 3, 60)[0])

    # ─── 2. WebSocket Authentication & Channel Authorization Tests ─

    def test_03_websocket_rejects_missing_invalid_and_expired_jwt(self):
        # 1. Missing JWT
        with self.assertRaises(Exception):
            with self.client.websocket_connect("/ws"):
                pass

        # 2. Invalid JWT
        with self.assertRaises(Exception):
            with self.client.websocket_connect("/ws?token=not-a-valid-jwt"):
                pass

        # 3. Expired JWT
        expired_tok = jwt.encode(
            {
                "userId": self.cust1_id,
                "role": "customer",
                "exp": int(time.time()) - 30,
                "iat": int(time.time()) - 90,
            },
            config.JWT_SECRET,
            algorithm=config.JWT_ALGORITHM,
        )
        with self.assertRaises(Exception):
            with self.client.websocket_connect(f"/ws?token={expired_tok}"):
                pass

    def test_04_websocket_channel_permissions_and_cleanup(self):
        baseline_conns = get_connected_count()

        # Customer 1: own booking allowed, public approved pump allowed; other booking/private/wildcard/admin blocked
        with self.client.websocket_connect(f"/ws?token={self.cust1_token}") as ws_c1:
            welcome = ws_c1.receive_json()
            self.assertEqual(welcome["type"], "CONNECTED")
            self.assertEqual(get_connected_count(), baseline_conns + 1)

            # Allowed: own booking channel
            ws_c1.send_json({"type": "subscribe", "channel": f"booking:{self.booking1['id']}"})
            self.assertEqual(ws_c1.receive_json()["type"], "SUBSCRIBED")

            # Allowed: public approved pump channel
            ws_c1.send_json({"type": "subscribe", "channel": "pump:pump-sec-1"})
            self.assertEqual(ws_c1.receive_json()["type"], "SUBSCRIBED")

            # Blocked: Customer 2 tries Customer 1 booking below, and here Customer 1 tries wildcard / admin / forecourt
            for forbidden_chan in ("*", "bookings:all", "queue:all", "forecourt:all", "forecourt:pump-sec-1", "queue:pump-sec-1", "admin:audit"):
                ws_c1.send_json({"type": "subscribe", "channel": forbidden_chan})
                err = ws_c1.receive_json()
                self.assertEqual(err["type"], "ERROR", f"Expected FORBIDDEN for {forbidden_chan}, got {err}")
                self.assertEqual(err["code"], "FORBIDDEN")

        # Connection cleanup verified after context exit
        self.assertEqual(get_connected_count(), baseline_conns)

        # Customer 2 cannot subscribe to Customer 1's booking channel
        with self.client.websocket_connect(f"/ws?token={self.cust2_token}") as ws_c2:
            ws_c2.receive_json()
            ws_c2.send_json({"type": "subscribe", "channel": f"booking:{self.booking1['id']}"})
            err = ws_c2.receive_json()
            self.assertEqual(err["code"], "FORBIDDEN")

        # Attendant 1 (assigned to pump-sec-1): can access pump-sec-1, blocked on pump-sec-2 & queue:all
        with self.client.websocket_connect("/ws", headers=self._auth(self.att1_token)) as ws_att:
            ws_att.receive_json()
            ws_att.send_json({"type": "subscribe", "channel": "forecourt:pump-sec-1"})
            self.assertEqual(ws_att.receive_json()["type"], "SUBSCRIBED")

            ws_att.send_json({"type": "subscribe", "channel": "forecourt:pump-sec-2"})
            self.assertEqual(ws_att.receive_json()["code"], "FORBIDDEN")

            ws_att.send_json({"type": "subscribe", "channel": "queue:all"})
            self.assertEqual(ws_att.receive_json()["code"], "FORBIDDEN")

        # Owner 1: can access pump-sec-1, blocked on pump-sec-2 & forecourt:all
        with self.client.websocket_connect("/ws", headers=self._auth(self.owner1_token)) as ws_own:
            ws_own.receive_json()
            ws_own.send_json({"type": "subscribe", "channel": "queue:pump-sec-1"})
            self.assertEqual(ws_own.receive_json()["type"], "SUBSCRIBED")

            ws_own.send_json({"type": "subscribe", "channel": "queue:pump-sec-2"})
            self.assertEqual(ws_own.receive_json()["code"], "FORBIDDEN")

            ws_own.send_json({"type": "subscribe", "channel": "forecourt:all"})
            self.assertEqual(ws_own.receive_json()["code"], "FORBIDDEN")

        # Super Admin: authorized for global monitoring & admin channels
        with self.client.websocket_connect("/ws", headers=self._auth(self.super_token)) as ws_sa:
            ws_sa.receive_json()
            for ch in ("forecourt:all", "queue:all", "bookings:all", "*"):
                ws_sa.send_json({"type": "subscribe", "channel": ch})
                self.assertEqual(ws_sa.receive_json()["type"], "SUBSCRIBED")

    # ─── 3. RBAC, IDOR, Booking/Payment & Document Access Tests ──

    def test_05_booking_and_payment_idor_and_privilege_escalation(self):
        bid = self.booking1["id"]

        # Customer 2 cannot view, cancel, read payment, create-order, or refund Customer 1's booking
        self.assertEqual(self.client.get(f"/api/bookings/{bid}", headers=self._auth(self.cust2_token)).status_code, 403)
        self.assertEqual(self.client.post(f"/api/bookings/{bid}/cancel", headers=self._auth(self.cust2_token)).status_code, 403)
        self.assertEqual(self.client.get(f"/api/payments/booking/{bid}", headers=self._auth(self.cust2_token)).status_code, 403)
        self.assertEqual(self.client.post("/api/payments/create-order", json={"bookingId": bid}, headers=self._auth(self.cust2_token)).status_code, 403)
        self.assertEqual(self.client.post("/api/payments/refund", json={"bookingId": bid}, headers=self._auth(self.cust2_token)).status_code, 403)

        # Customer 1 cannot mark their own booking as FUELING or COMPLETED via PATCH status, nor call /payments/refund
        self.assertEqual(
            self.client.patch(f"/api/bookings/{bid}/status", json={"status": "FUELING"}, headers=self._auth(self.cust1_token)).status_code,
            403,
        )
        self.assertEqual(
            self.client.post("/api/payments/refund", json={"bookingId": bid}, headers=self._auth(self.cust1_token)).status_code,
            403,
        )

        # Owner 2 (unrelated station) cannot read or update pump-sec-1 booking, slots, queue, or staff
        self.assertEqual(self.client.get(f"/api/bookings/{bid}", headers=self._auth(self.owner2_token)).status_code, 403)
        self.assertEqual(
            self.client.post("/api/slots/lock", json={"pumpId": "pump-sec-1", "date": self.booking1["date"], "timeWindow": "10:00 AM - 10:15 AM"}, headers=self._auth(self.owner2_token)).status_code,
            403,
        )
        self.assertEqual(
            self.client.get("/api/bookings/queue/pump-sec-1", headers=self._auth(self.owner2_token)).status_code,
            403,
        )

        # Attendant 1 (assigned to pump-sec-1) cannot operate on pump-sec-2
        self.assertEqual(
            self.client.post("/api/slots/lock", json={"pumpId": "pump-sec-2", "date": self.booking1["date"], "timeWindow": "10:00 AM - 10:15 AM"}, headers=self._auth(self.att1_token)).status_code,
            403,
        )
        self.assertEqual(
            self.client.get("/api/forecourt/bays/pump-sec-2", headers=self._auth(self.att1_token)).status_code,
            403,
        )

        # Customer cannot lock arbitrary station slots directly
        self.assertEqual(
            self.client.post("/api/slots/lock", json={"pumpId": "pump-sec-1", "date": self.booking1["date"], "timeWindow": "10:00 AM - 10:15 AM"}, headers=self._auth(self.cust1_token)).status_code,
            403,
        )

    def test_06_admin_privilege_boundary_notifications_and_doc_traversal(self):
        # 1. Public registration cannot assign super_admin, and PATCH /api/auth/me cannot escalate role
        r_reg = self.client.post(
            "/api/auth/register",
            json={
                "name": "Fake Super",
                "identifier": "fakesuper@test.in",
                "password": "Password@123",
                "role": "super_admin",
            },
        )
        self.assertIn(r_reg.status_code, (400, 403, 422))

        self.client.patch(
            "/api/auth/me",
            json={"name": "Sec customer", "role": "super_admin"},
            headers=self._auth(self.cust1_token),
        )
        me_after = self.client.get("/api/auth/me", headers=self._auth(self.cust1_token)).json()
        self.assertEqual(me_after["role"], "customer")

        # 2. Customer cannot modify a global (userId IS NULL) notification record
        r_notif = self.client.patch("/api/notifications/notif-004/read", headers=self._auth(self.cust1_token))
        self.assertEqual(r_notif.status_code, 403)

        # 3. Document access rejects path traversal attempts cleanly
        r_trav = self.client.get(
            "/api/station-applications/APP-INVALID..123/documents/doc..bad",
            headers=self._auth(self.super_token),
        )
        self.assertIn(r_trav.status_code, (400, 404, 422))


if __name__ == "__main__":
    unittest.main()

