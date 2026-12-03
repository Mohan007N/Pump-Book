# server/tests/test_qr_fueling.py — Phase 7 Opaque Single-Use QR & Fueling Workflow Tests
import concurrent.futures
from datetime import datetime, timedelta, timezone
import os
import sys
import unittest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "../..")))

from fastapi.testclient import TestClient

from server.database.connection import get_db
from server.database.migrations import run_all_migrations
from server.main import app
from server.modules.auth.auth_service import (
    create_active_session,
    generate_access_token,
    hash_password,
)
from server.modules.bookings.booking_service import booking_service
from server.utils.helpers import generate_id

IST = timezone(timedelta(hours=5, minutes=30))


class TestPhase7QRAndFueling(unittest.TestCase):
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
            (uid, f"QR {role}", phone, hash_password("StrongPass123!"), role, pump_id),
        )
        db.commit()
        sid = create_active_session(uid, "TestSuite", "127.0.0.1")
        token = generate_access_token({
            "userId": uid,
            "name": f"QR {role}",
            "role": role,
            "pumpId": pump_id,
            "sessionId": sid,
        })
        return uid, token

    def _setup_pumps(self):
        db = get_db()
        for pid in ("pump-phase7-a", "pump-phase7-b"):
            db.execute("DELETE FROM bookings WHERE pumpId = ?", (pid,))
            db.execute("DELETE FROM slots WHERE pumpId = ?", (pid,))
            db.execute(
                """
                INSERT INTO pumps (id, name, brand, area, address, city, fuels, prices, approvalStatus, isOpen, slotCapacity)
                VALUES (?, ?, 'HP', 'Area', 'Addr', 'City', '["petrol"]', '{"petrol": 100.0}', 'APPROVED', 1, 10)
                ON CONFLICT(id) DO UPDATE SET approvalStatus = 'APPROVED', prices = '{"petrol": 100.0}'
                """,
                (pid, f"Station {pid}"),
            )
        db.commit()

    def _today_ist_and_valid_window(self) -> tuple[str, str]:
        now = datetime.now(IST)
        today = now.strftime("%Y-%m-%d")
        # Valid through the end of the current IST calendar day (24:00 supported by is_slot_expired)
        return today, "23:45 – 24:00"

    def test_qr_lifecycle_security_and_atomic_concurrent_redemption(self):
        self._setup_pumps()
        cust_id, cust_tok = self._create_user_token("customer", "9500000011")
        _, att_a_tok = self._create_user_token("attendant", "9500000021", "pump-phase7-a")
        _, att_b_tok = self._create_user_token("attendant", "9500000022", "pump-phase7-b")

        today, valid_slot = self._today_ist_and_valid_window()

        # 1. Create unpaid Razorpay booking -> QR must NOT exist yet
        unpaid = booking_service.create_booking({
            "pump": {"id": "pump-phase7-a"},
            "customerId": cust_id,
            "date": today,
            "timeSlot": valid_slot,
            "fuelType": "petrol",
            "estimatedAmount": 1000.0,
            "paymentMethod": "RAZORPAY",
        })
        self.assertEqual(unpaid["qrPayload"], "")

        # Raw booking ID cannot redeem unpaid booking
        r_unpaid = self.client.post(
            "/api/bookings/verify",
            json={"qrText": unpaid["id"]},
            headers={"Authorization": f"Bearer {att_a_tok}"},
        )
        self.assertFalse(r_unpaid.json()["verified"])

        # 2. Pay & verify via API -> issues opaque FSP_ token
        ord_info = self.client.post("/api/payments/create-order", json={"bookingId": unpaid["id"]}, headers={"Authorization": f"Bearer {cust_tok}"}).json()
        ver = self.client.post(
            "/api/payments/verify",
            json={
                "bookingId": unpaid["id"],
                "razorpayOrderId": ord_info["orderId"],
                "razorpayPaymentId": "pay_demo_qr7",
                "razorpaySignature": "demo_sig",
            },
            headers={"Authorization": f"Bearer {cust_tok}"},
        ).json()
        paid_booking = ver["booking"]
        qr_token = paid_booking["qrPayload"]
        self.assertTrue(qr_token.startswith("FSP_"))
        self.assertNotIn(cust_id, qr_token)
        self.assertNotIn(paid_booking["id"], qr_token)

        # 3. Raw predictable booking ID or spoofed FUELSLOT-PASS fails once qrTokenHash is set
        spoof = self.client.post(
            "/api/bookings/verify",
            json={"qrText": f"FUELSLOT-PASS:{paid_booking['id']}"},
            headers={"Authorization": f"Bearer {att_a_tok}"},
        ).json()
        self.assertFalse(spoof["verified"])

        # 4. Attendant from WRONG station (Station B) cannot redeem Station A pass
        wrong_st = self.client.post(
            "/api/bookings/verify",
            json={"qrText": qr_token},
            headers={"Authorization": f"Bearer {att_b_tok}"},
        ).json()
        self.assertFalse(wrong_st["verified"])
        self.assertIn(wrong_st["reason"], ("WRONG_STATION", "UNAUTHORIZED_ATTENDANT"))

        # 5. Concurrent double-scan: ONLY 1 of 5 parallel scans can redeem!
        def scan_once(_i: int):
            res = self.client.post(
                "/api/bookings/verify",
                json={"qrText": qr_token},
                headers={"Authorization": f"Bearer {att_a_tok}"},
            ).json()
            return res["verified"], res["reason"]

        with concurrent.futures.ThreadPoolExecutor(max_workers=5) as pool:
            scan_results = list(pool.map(scan_once, range(5)))

        successes = [r for r in scan_results if r[0]]
        already_used = [r for r in scan_results if not r[0] and r[1] == "ALREADY_USED"]
        self.assertEqual(len(successes), 1)
        self.assertEqual(len(already_used), 4)

        # 6. Complete fueling -> generates invoiceNumber & refund, blocks double-completion
        comp_res = self.client.post(
            f"/api/bookings/{paid_booking['id']}/complete",
            json={"actualAmount": 750.0},
            headers={"Authorization": f"Bearer {att_a_tok}"},
        )
        self.assertEqual(comp_res.status_code, 200)
        comp = comp_res.json()
        self.assertEqual(comp["bookingStatus"], "COMPLETED")
        self.assertEqual(comp["actualAmount"], 750.0)
        self.assertEqual(comp["actualLitres"], 7.5)
        self.assertEqual(comp["refundAmount"], 250.0)
        self.assertEqual(comp["invoiceNumber"], f"INV-{paid_booking['id']}")

        # Second completion attempt must fail with 409 Conflict
        dup_comp = self.client.post(
            f"/api/bookings/{paid_booking['id']}/complete",
            json={"actualAmount": 750.0},
            headers={"Authorization": f"Bearer {att_a_tok}"},
        )
        self.assertEqual(dup_comp.status_code, 409)


if __name__ == "__main__":
    unittest.main()
