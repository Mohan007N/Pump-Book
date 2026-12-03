# server/tests/test_payment_hardening.py — Phase 6 Payment Security, Ownership & Webhook Dedup Tests
import hmac
import hashlib
import json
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


class TestPhase6PaymentHardening(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        db = get_db()
        run_all_migrations(db)
        cls.client = TestClient(app)

    def _create_user_token(self, role: str, phone: str) -> tuple[str, str]:
        db = get_db()
        db.execute("DELETE FROM refresh_tokens WHERE userId IN (SELECT id FROM users WHERE phone = ?)", (phone,))
        db.execute("DELETE FROM user_sessions WHERE user_id IN (SELECT id FROM users WHERE phone = ?)", (phone,))
        db.execute("DELETE FROM users WHERE phone = ?", (phone,))
        uid = generate_id("usr")
        db.execute(
            "INSERT INTO users (id, name, phone, passwordHash, role, isActive) VALUES (?, ?, ?, ?, ?, 1)",
            (uid, f"Pay {role}", phone, hash_password("StrongPass123!"), role),
        )
        db.commit()
        sid = create_active_session(uid, "TestSuite", "127.0.0.1")
        token = generate_access_token({
            "userId": uid,
            "name": f"Pay {role}",
            "role": role,
            "sessionId": sid,
        })
        return uid, token

    def test_payment_endpoint_ownership_and_order_mismatch(self):
        db = get_db()
        pump_id = "pump-phase6-hp"
        db.execute("DELETE FROM bookings WHERE pumpId = ?", (pump_id,))
        db.execute("DELETE FROM slots WHERE pumpId = ?", (pump_id,))
        db.execute(
            """
            INSERT INTO pumps (id, name, brand, area, address, city, fuels, prices, approvalStatus, isOpen, slotCapacity)
            VALUES (?, 'Phase6 Pump', 'HP', 'Area', 'Addr', 'City', '["petrol"]', '{"petrol": 100.0}', 'APPROVED', 1, 6)
            ON CONFLICT(id) DO UPDATE SET approvalStatus = 'APPROVED', prices = '{"petrol": 100.0}'
            """,
            (pump_id,),
        )
        db.commit()

        cust_a, tok_a = self._create_user_token("customer", "9400000011")
        cust_b, tok_b = self._create_user_token("customer", "9400000012")

        b_a = booking_service.create_booking({
            "pump": {"id": pump_id},
            "customerId": cust_a,
            "date": "2026-12-15",
            "timeSlot": "11:00 AM - 11:30 AM",
            "fuelType": "petrol",
            "estimatedAmount": 500,
            "paymentMethod": "RAZORPAY",
        })
        b_b = booking_service.create_booking({
            "pump": {"id": pump_id},
            "customerId": cust_b,
            "date": "2026-12-15",
            "timeSlot": "11:30 AM - 12:00 PM",
            "fuelType": "petrol",
            "estimatedAmount": 600,
            "paymentMethod": "RAZORPAY",
        })

        # Customer B blocked on ALL payment endpoints for Customer A's booking
        self.assertEqual(
            self.client.post("/api/payments/create-order", json={"bookingId": b_a["id"]}, headers={"Authorization": f"Bearer {tok_b}"}).status_code,
            403,
        )
        self.assertEqual(
            self.client.get(f"/api/payments/booking/{b_a['id']}", headers={"Authorization": f"Bearer {tok_b}"}).status_code,
            403,
        )
        self.assertEqual(
            self.client.get(f"/api/payments/booking/{b_a['id']}/history", headers={"Authorization": f"Bearer {tok_b}"}).status_code,
            403,
        )
        self.assertEqual(
            self.client.post("/api/payments/refund", json={"bookingId": b_a["id"]}, headers={"Authorization": f"Bearer {tok_b}"}).status_code,
            403,
        )

        # Create real orders for A and B
        ord_a = self.client.post("/api/payments/create-order", json={"bookingId": b_a["id"]}, headers={"Authorization": f"Bearer {tok_a}"}).json()
        ord_b = self.client.post("/api/payments/create-order", json={"bookingId": b_b["id"]}, headers={"Authorization": f"Bearer {tok_b}"}).json()

        # Tampering: Customer A tries verifying Booking A with Order B's orderId -> rejected 400!
        res_mismatch = self.client.post(
            "/api/payments/verify",
            json={
                "bookingId": b_a["id"],
                "razorpayOrderId": ord_b["orderId"],
                "razorpayPaymentId": "pay_demo_mismatch",
                "razorpaySignature": "demo_sig",
            },
            headers={"Authorization": f"Bearer {tok_a}"},
        )
        self.assertEqual(res_mismatch.status_code, 400)

        # Verify A cleanly -> now QR payload is issued ONLY after payment confirmation
        self.assertEqual(b_a["qrPayload"], "")
        res_ok = self.client.post(
            "/api/payments/verify",
            json={
                "bookingId": b_a["id"],
                "razorpayOrderId": ord_a["orderId"],
                "razorpayPaymentId": "pay_demo_a_ok",
                "razorpaySignature": "demo_sig",
            },
            headers={"Authorization": f"Bearer {tok_a}"},
        )
        self.assertEqual(res_ok.status_code, 200)
        confirmed = res_ok.json()["booking"]
        self.assertTrue(confirmed["qrPayload"].startswith("FSP_"))

        # Check history endpoint returns transactions for owner
        hist = self.client.get(f"/api/payments/booking/{b_a['id']}/history", headers={"Authorization": f"Bearer {tok_a}"})
        self.assertEqual(hist.status_code, 200)
        self.assertGreaterEqual(len(hist.json()), 1)

    def test_webhook_event_id_dedup_out_of_order_and_cancelled_refund_status(self):
        db = get_db()
        pump_id = "pump-phase6-wh"
        db.execute("DELETE FROM bookings WHERE pumpId = ?", (pump_id,))
        db.execute("DELETE FROM slots WHERE pumpId = ?", (pump_id,))
        db.execute(
            """
            INSERT INTO pumps (id, name, brand, area, address, city, fuels, prices, approvalStatus, isOpen, slotCapacity)
            VALUES (?, 'Phase6 WH Pump', 'Shell', 'Area', 'Addr', 'City', '["petrol"]', '{"petrol": 100.0}', 'APPROVED', 1, 6)
            ON CONFLICT(id) DO UPDATE SET approvalStatus = 'APPROVED', prices = '{"petrol": 100.0}'
            """,
            (pump_id,),
        )
        db.commit()

        cust, tok = self._create_user_token("customer", "9400000013")
        b = booking_service.create_booking({
            "pump": {"id": pump_id},
            "customerId": cust,
            "date": "2026-12-16",
            "timeSlot": "12:00 PM - 12:30 PM",
            "fuelType": "petrol",
            "estimatedAmount": 800,
            "paymentMethod": "RAZORPAY",
        })
        ord_res = self.client.post("/api/payments/create-order", json={"bookingId": b["id"]}, headers={"Authorization": f"Bearer {tok}"}).json()
        order_id = ord_res["orderId"]
        pay_id = f"pay_wh_{b['id']}"

        cap_payload = json.dumps({
            "event": "payment.captured",
            "payload": {
                "payment": {
                    "entity": {
                        "id": pay_id,
                        "order_id": order_id,
                        "amount": 80000,
                        "method": "upi",
                        "notes": {"bookingId": b["id"]},
                    }
                }
            },
        })
        sig = hmac.new(b"demo_webhook_secret", cap_payload.encode("utf-8"), hashlib.sha256).hexdigest()

        # 1. Explicit X-Razorpay-Event-Id processed once, deduplicated second time
        evt_id = f"evt_cap_{b['id']}"
        r1 = self.client.post("/api/payments/webhook", content=cap_payload, headers={"X-Razorpay-Signature": sig, "X-Razorpay-Event-Id": evt_id, "Content-Type": "application/json"})
        self.assertEqual(r1.status_code, 200)
        self.assertFalse(r1.json()["idempotent"])

        r2 = self.client.post("/api/payments/webhook", content=cap_payload, headers={"X-Razorpay-Signature": sig, "X-Razorpay-Event-Id": evt_id, "Content-Type": "application/json"})
        self.assertEqual(r2.status_code, 200)
        self.assertTrue(r2.json()["idempotent"])

        # 2. Out-of-order delayed payment.failed must NOT downgrade already PAID/CONFIRMED booking
        fail_payload = json.dumps({
            "event": "payment.failed",
            "payload": {
                "payment": {
                    "entity": {
                        "id": "pay_old_attempt",
                        "order_id": order_id,
                        "notes": {"bookingId": b["id"]},
                        "error_code": "DELAYED_FAIL",
                    }
                }
            },
        })
        fail_sig = hmac.new(b"demo_webhook_secret", fail_payload.encode("utf-8"), hashlib.sha256).hexdigest()
        rf = self.client.post("/api/payments/webhook", content=fail_payload, headers={"X-Razorpay-Signature": fail_sig, "X-Razorpay-Event-Id": f"evt_fail_{b['id']}", "Content-Type": "application/json"})
        self.assertEqual(rf.status_code, 200)
        after_fail = booking_service.get_booking_by_id(b["id"])
        self.assertEqual(after_fail["bookingStatus"], "CONFIRMED")
        self.assertEqual(after_fail["paymentStatus"], "PAID")

        # 3. Cancel & refund keeps bookingStatus == CANCELLED (not overwritten as COMPLETED)
        cancel_res = self.client.post(f"/api/bookings/{b['id']}/cancel", headers={"Authorization": f"Bearer {tok}"})
        self.assertEqual(cancel_res.status_code, 200)
        after_cancel = booking_service.get_booking_by_id(b["id"])
        self.assertEqual(after_cancel["bookingStatus"], "CANCELLED")
        self.assertEqual(after_cancel["paymentStatus"], "REFUNDED")


if __name__ == "__main__":
    unittest.main()

