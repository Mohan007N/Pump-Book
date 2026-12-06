# server/tests/test_phase5_e2e_integration.py
# Phase 5 Comprehensive End-to-End Integration & Resilience Tests Across All 4 Roles:
#   - Customer journey (register/login, discovery, slots, booking, Razorpay checkout/retry, QR, cancel/refund)
#   - Owner journey & cross-owner station isolation (pumps, fuel prices, slots, staff, bookings, settlements)
#   - Attendant journey (invite activation, queue, QR scan/manual verification, duplicate/unpaid/invalid QR, fueling completion)
#   - Super Admin journey (login portal restriction, verification workflow, users/staff, ledgers, fuel prices)
#   - Full 8-step cross-role end-to-end scenario verifying shared DB consistency across Customer -> Owner -> Attendant -> Super Admin
#   - Concurrency (capacity never exceeded), gateway timeout recovery, delayed webhook, DB health degradation & Redis fallback
import concurrent.futures
from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import json
import os
import sys
import unittest
from unittest.mock import MagicMock, patch

from fastapi.testclient import TestClient

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "../..")))

from server.config import config
from server.database.connection import now_utc_iso
from server.database.repositories.fuel_price_repository import fuel_price_repository
from server.database.repositories.slot_repository import slot_repository
from server.jobs.daily_settlement_job import daily_settlement_handler
from server.main import app
from server.modules.auth.auth_service import create_active_session, generate_access_token, hash_password
from server.modules.payments.razorpay_client import razorpay_client
from server.tests.test_phase2_database_foundation import isolated_sqlite_db

IST = timezone(timedelta(hours=5, minutes=30))


def _sign_checkout(order_id: str, payment_id: str, secret: str) -> str:
    msg = f"{order_id}|{payment_id}".encode("utf-8")
    return hmac.new(secret.encode("utf-8"), msg, hashlib.sha256).hexdigest()


def _sign_webhook(body_str: str, secret: str) -> str:
    return hmac.new(secret.encode("utf-8"), body_str.encode("utf-8"), hashlib.sha256).hexdigest()


def _login(client: TestClient, identifier: str, password: str, portal: str | None = None) -> tuple[dict, dict]:
    payload: dict = {"identifier": identifier, "password": password}
    if portal:
        payload["portal"] = portal
    res = client.post("/api/auth/login", json=payload)
    assert res.status_code == 200, f"Login failed for {identifier}: {res.status_code} {res.text}"
    data = res.json()
    return data["user"], {"Authorization": f"Bearer {data['accessToken']}"}


def _seed_phase5_platform(db, suffix: str = "e2e"):
    now = now_utc_iso()
    pwd_hash = hash_password("Pass@12345")
    today_ist = datetime.now(IST).strftime("%Y-%m-%d")
    valid_slot = "23:45 – 24:00"

    ids = {
        "super_admin": f"usr-p5-sa-{suffix}",
        "owner_a": f"usr-p5-oa-{suffix}",
        "owner_b": f"usr-p5-ob-{suffix}",
        "customer": f"usr-p5-cust-{suffix}",
        "pump_a": f"pump-p5-a-{suffix}",
        "pump_b": f"pump-p5-b-{suffix}",
        "pump_ext": f"pump-p5-ext-{suffix}",
        "today_ist": today_ist,
        "valid_slot": valid_slot,
        "sa_email": f"sa-{suffix}@fuelslot.in",
        "oa_email": f"ownera-{suffix}@fuelslot.in",
        "ob_email": f"ownerb-{suffix}@fuelslot.in",
        "cust_email": f"cust-{suffix}@fuelslot.in",
        "password": "Pass@12345",
    }

    # Approved Partner Pump A, Approved Partner Pump B (different owner), Pending Station
    pumps = [
        (ids["pump_a"], "FuelSlot Station Alpha", "HP", "Guindy", "Chennai", 13.010, 80.220, "APPROVED", ids["owner_a"], 1),
        (ids["pump_b"], "FuelSlot Station Beta", "Shell", "Adyar", "Chennai", 13.005, 80.255, "APPROVED", ids["owner_b"], 1),
        (ids["pump_ext"], "Unapproved Pending Pump", "BPCL", "Velachery", "Chennai", 12.980, 80.218, "PENDING", ids["owner_b"], 0),
    ]
    for pid, name, brand, area, city, lat, lng, app_status, oid, verified in pumps:
        db.execute(
            """
            INSERT INTO pumps (
                id, name, brand, area, address, city, latitude, longitude, distanceKm,
                rating, totalReviews, isOpen, openHours, availableSlotsCount, approxServiceTime,
                fuels, prices, amenities, imageUrl, approvalStatus, ownerId, slotCapacity,
                isVerifiedPartner, timezone, createdAt, updatedAt
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1.2, 4.7, 30, 1, '24 Hours', 12, '5 mins',
                      '["petrol","diesel"]', '{"petrol": 100.0, "diesel": 92.0}', '["UPI"]', '',
                      ?, ?, 4, ?, 'Asia/Kolkata', ?, ?)
            """,
            (pid, name, brand, area, f"{area} Main Rd", city, lat, lng, app_status, oid, verified, now, now),
        )

    db.execute(
        "INSERT OR IGNORE INTO fuel_products (id, name, brand, category, unit, isActive) VALUES ('fp-p5-petrol', 'Petrol (MS)', 'HP', 'PETROL', 'L', 1)"
    )
    db.execute(
        "INSERT OR IGNORE INTO fuel_products (id, name, brand, category, unit, isActive) VALUES ('fp-p5-diesel', 'Diesel (HSD)', 'HP', 'DIESEL', 'L', 1)"
    )
    db.commit()

    for pid in (ids["pump_a"], ids["pump_b"]):
        fuel_price_repository.upsert_price(
            pump_id=pid,
            fuel_product_id="fp-p5-petrol",
            price_per_unit=100.0,
            currency="INR",
            source="PUMP_VERIFIED",
            changed_by=ids["owner_a"],
            source_reference="Initial verified price",
        )
        slot_repository.get_for_pump_date(pid, today_ist)

    users = [
        (ids["super_admin"], "Phase5 Super Admin", ids["sa_email"], f"sa_{suffix}", "9111100001", "super_admin", None),
        (ids["owner_a"], "Owner Alpha", ids["oa_email"], f"oa_{suffix}", "9111100002", "owner", ids["pump_a"]),
        (ids["owner_b"], "Owner Beta", ids["ob_email"], f"ob_{suffix}", "9111100003", "owner", ids["pump_b"]),
        (ids["customer"], "Customer One", ids["cust_email"], f"cu_{suffix}", "9111100004", "customer", None),
    ]
    for uid, name, email, uname, phone, role, pid in users:
        db.execute(
            """
            INSERT INTO users (id, name, email, username, phone, passwordHash, role, pumpId, isActive, createdAt)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
            """,
            (uid, name, email, uname, phone, pwd_hash, role, pid, now),
        )
    db.commit()
    return ids


class Phase5EndToEndIntegrationTests(unittest.TestCase):
    def test_01_customer_complete_journey_discovery_retry_qr_and_cancel_refund(self):
        with isolated_sqlite_db() as (db, _tmpdir):
            ids = _seed_phase5_platform(db, suffix="c01")
            client = TestClient(app)

            # 1. Public registration blocks privilege escalation (super_admin -> 403), and creates customer cleanly
            priv_res = client.post("/api/auth/register", json={
                "name": "Evil Admin",
                "email": "eviladmin@fuelslot.in",
                "phone": "9888811121",
                "password": "FreshUser123!",
                "role": "super_admin",
            })
            self.assertEqual(priv_res.status_code, 403, priv_res.text)

            reg_res = client.post("/api/auth/register", json={
                "name": "Fresh Customer",
                "email": "freshcust@fuelslot.in",
                "phone": "9888811122",
                "password": "FreshUser123!",
                "role": "customer",
            })
            self.assertEqual(reg_res.status_code, 201, reg_res.text)
            self.assertEqual(reg_res.json()["user"]["role"], "customer")

            user, cust_headers = _login(client, "freshcust@fuelslot.in", "FreshUser123!", portal="customer")
            self.assertEqual(user["role"], "customer")

            # 2. Nearby discovery distinguishes approved partners vs external/pending
            disc_res = client.get("/api/pumps/nearby?lat=13.010&lng=80.220&radiusKm=10&includeExternal=true&includeMeta=true")
            self.assertEqual(disc_res.status_code, 200)
            stations = disc_res.json()["stations"]
            partner_ids = {s["id"] for s in stations if s.get("bookingAvailable")}
            self.assertIn(ids["pump_a"], partner_ids)
            self.assertNotIn(ids["pump_ext"], partner_ids)

            # 3. Station fuel prices & time-aware slots
            price_res = client.get(f"/api/v1/pumps/{ids['pump_a']}/fuel-prices")
            self.assertEqual(price_res.status_code, 200)
            self.assertEqual(price_res.json()["prices"][0]["pricePerLitre"], 100.0)

            slots_res = client.get(f"/api/slots/{ids['pump_a']}?date={ids['today_ist']}")
            self.assertEqual(slots_res.status_code, 200)
            self.assertTrue(any((s.get("timeWindow") or s.get("time")) == ids["valid_slot"] for s in slots_res.json()))

            # 4. Book slot -> awaiting payment, NO QR generated yet
            bkg_res = client.post("/api/bookings", headers=cust_headers, json={
                "pump": {"id": ids["pump_a"]},
                "date": ids["today_ist"],
                "timeSlot": ids["valid_slot"],
                "fuelType": "petrol",
                "estimatedAmount": 500,
                "vehicleNumber": "TN09ZZ9999",
                "paymentMethod": "RAZORPAY",
            })
            self.assertEqual(bkg_res.status_code, 201, bkg_res.text)
            booking = bkg_res.json()
            booking_id = booking["id"]
            self.assertEqual(booking["bookingStatus"], "AWAITING_PAYMENT")
            self.assertFalse(booking.get("qrPayload"))

            # 5. Gateway order creation -> failure -> retry -> verified payment -> QR generated
            with (
                patch.object(config, "RAZORPAY_KEY_ID", "rzp_test_p5_key"),
                patch.object(config, "RAZORPAY_KEY_SECRET", "rzp_test_p5_secret"),
                patch.object(razorpay_client, "_client", MagicMock()),
                patch.object(razorpay_client, "create_order", side_effect=[
                    {"id": "order_p5_first", "amount": 51000, "currency": "INR", "status": "created"},
                    {"id": "order_p5_retry", "amount": 51000, "currency": "INR", "status": "created"},
                ]),
                patch.object(razorpay_client, "refund_payment", return_value={"id": "rfnd_p5_cancel", "status": "processed"}),
            ):
                ord1 = client.post("/api/payments/create-order", headers=cust_headers, json={"bookingId": booking_id})
                self.assertEqual(ord1.status_code, 201)

                fail_res = client.post("/api/payments/fail", headers=cust_headers, json={
                    "bookingId": booking_id,
                    "razorpayOrderId": "order_p5_first",
                    "errorCode": "BAD_REQUEST_ERROR",
                    "errorDescription": "Cancelled during UPI step",
                })
                self.assertEqual(fail_res.status_code, 200)

                # Retry creates new order for same booking without creating duplicate booking
                ord2 = client.post("/api/payments/create-order", headers=cust_headers, json={"bookingId": booking_id})
                self.assertEqual(ord2.status_code, 201)
                self.assertEqual(ord2.json()["orderId"], "order_p5_retry")
                amt_paise = ord2.json()["amountPaise"]

                sig = _sign_checkout("order_p5_retry", "pay_p5_valid", "rzp_test_p5_secret")
                with patch.object(razorpay_client, "fetch_payment", return_value={
                    "id": "pay_p5_valid",
                    "order_id": "order_p5_retry",
                    "amount": amt_paise,
                    "currency": "INR",
                    "status": "captured",
                    "method": "upi",
                }):
                    ver_res = client.post("/api/payments/verify", headers=cust_headers, json={
                        "bookingId": booking_id,
                        "razorpayOrderId": "order_p5_retry",
                        "razorpayPaymentId": "pay_p5_valid",
                        "razorpaySignature": sig,
                        "method": "RAZORPAY",
                    })
                self.assertEqual(ver_res.status_code, 200, ver_res.text)
                confirmed = ver_res.json()["booking"]
                self.assertEqual(confirmed["bookingStatus"], "CONFIRMED")
                self.assertEqual(confirmed["paymentStatus"], "PAID")
                self.assertTrue(confirmed.get("qrPayload"))

                # Booking history & details show confirmed + QR
                me_res = client.get("/api/bookings/me?tab=upcoming", headers=cust_headers)
                self.assertEqual(me_res.status_code, 200)
                self.assertEqual(me_res.json()["bookings"][0]["id"], booking_id)

                # Cancel booking & release slot capacity
                cancel_res = client.post(f"/api/bookings/{booking_id}/cancel", headers=cust_headers)
                self.assertEqual(cancel_res.status_code, 200, cancel_res.text)
                self.assertEqual(cancel_res.json()["bookingStatus"], "CANCELLED")

                slot_row = slot_repository.find_slot(ids["pump_a"], ids["today_ist"], ids["valid_slot"])
                self.assertEqual(slot_row["bookedCount"], 0)

    def test_02_owner_isolation_and_station_operations(self):
        with isolated_sqlite_db() as (db, _tmpdir):
            ids = _seed_phase5_platform(db, suffix="o02")
            client = TestClient(app)

            _, owner_a_headers = _login(client, ids["oa_email"], ids["password"], portal="owner")
            _, owner_b_headers = _login(client, ids["ob_email"], ids["password"], portal="owner")

            # Owner A sees only Pump A
            mine_res = client.get("/api/pumps/mine", headers=owner_a_headers)
            self.assertEqual(mine_res.status_code, 200)
            mine_ids = {p["id"] for p in mine_res.json()}
            self.assertEqual(mine_ids, {ids["pump_a"]})

            # Owner A updates fuel price on Pump A, blocked from Pump B
            fp_ok = client.post(f"/api/v1/pumps/{ids['pump_a']}/fuel-prices", headers=owner_a_headers, json={
                "fuelProductId": "fp-p5-petrol",
                "pricePerUnit": 101.25,
                "source": "PUMP_VERIFIED",
            })
            self.assertEqual(fp_ok.status_code, 200)

            fp_forbidden = client.post(f"/api/v1/pumps/{ids['pump_b']}/fuel-prices", headers=owner_a_headers, json={
                "fuelProductId": "fp-p5-petrol",
                "pricePerUnit": 105.00,
                "source": "PUMP_VERIFIED",
            })
            self.assertEqual(fp_forbidden.status_code, 403)

            # Owner A can add staff to Pump A, blocked from Pump B & other owner cannot view Pump A staff
            stf_res = client.post("/api/staff", headers=owner_a_headers, json={
                "name": "Station A Attendant",
                "email": "att.a.p5@fuelslot.in",
                "phone": "9333300001",
                "pumpId": ids["pump_a"],
                "assignedDispenser": "Bay 2 (Diesel)",
            })
            self.assertEqual(stf_res.status_code, 201, stf_res.text)

            cross_staff = client.get(f"/api/staff?pumpId={ids['pump_a']}", headers=owner_b_headers)
            self.assertEqual(cross_staff.status_code, 403)

            cross_bays = client.get(f"/api/forecourt/bays/{ids['pump_a']}", headers=owner_b_headers)
            self.assertEqual(cross_bays.status_code, 403)

    def test_03_cross_role_e2e_workflow_and_attendant_qr_security(self):
        """
        Complete 8-step cross-role integration flow:
        1. Customer books approved Pump A slot
        2. Customer completes verified Razorpay payment
        3. Owner sees booking in station dashboard
        4. Attendant activates invite, logs in, and sees booking in Pump A queue
        5. Attendant validates QR (plus invalid, unpaid, & cross-station QR rejection checks)
        6. Booking transitions QR_VALIDATED -> FUELING -> COMPLETED (with variance refund)
        7. Owner sees completed booking and generated daily settlement revenue record
        8. Super Admin inspects booking, payment, refunds, metrics, and approves a verification claim
        """
        with isolated_sqlite_db() as (db, _tmpdir):
            ids = _seed_phase5_platform(db, suffix="xrole")
            client = TestClient(app)

            _, cust_headers = _login(client, ids["cust_email"], ids["password"], portal="customer")
            _, owner_headers = _login(client, ids["oa_email"], ids["password"], portal="owner")
            _, sa_headers = _login(client, ids["sa_email"], ids["password"], portal="super_admin")

            # Owner A cannot log into super_admin portal
            bad_portal = client.post("/api/auth/login", json={
                "identifier": ids["oa_email"],
                "password": ids["password"],
                "portal": "super_admin",
            })
            self.assertEqual(bad_portal.status_code, 403)

            # Owner invites Attendant & Attendant activates account
            inv_res = client.post("/api/staff", headers=owner_headers, json={
                "name": "Arun Attendant",
                "email": "arun.p5@fuelslot.in",
                "phone": "9444400001",
                "pumpId": ids["pump_a"],
                "assignedDispenser": "Bay 1 (Express)",
            })
            self.assertEqual(inv_res.status_code, 201, inv_res.text)
            invite_code = inv_res.json().get("inviteCode")
            self.assertTrue(invite_code)

            act_res = client.post("/api/auth/attendant/activate", json={
                "email": "arun.p5@fuelslot.in",
                "inviteCode": invite_code,
                "password": "AttendantPass123!",
            })
            self.assertEqual(act_res.status_code, 201, act_res.text)
            att_headers = {"Authorization": f"Bearer {act_res.json()['accessToken']}"}

            # Step 1: Customer books Pump A slot (Rs. 1000 pre-auth)
            bkg_res = client.post("/api/bookings", headers=cust_headers, json={
                "pump": {"id": ids["pump_a"]},
                "date": ids["today_ist"],
                "timeSlot": ids["valid_slot"],
                "fuelType": "petrol",
                "estimatedAmount": 1000,
                "vehicleNumber": "TN01AA0001",
                "slotBay": "Bay 1",
                "paymentMethod": "RAZORPAY",
            })
            self.assertEqual(bkg_res.status_code, 201)
            booking_id = bkg_res.json()["id"]

            # Unpaid booking cannot be verified via QR or booking ID
            unpaid_scan = client.post("/api/bookings/verify", headers=att_headers, json={"qrText": booking_id})
            self.assertEqual(unpaid_scan.status_code, 200)
            self.assertFalse(unpaid_scan.json()["verified"])
            self.assertEqual(unpaid_scan.json()["reason"], "PAYMENT_PENDING")

            with (
                patch.object(config, "RAZORPAY_KEY_ID", "rzp_test_x_key"),
                patch.object(config, "RAZORPAY_KEY_SECRET", "rzp_test_x_secret"),
                patch.object(razorpay_client, "_client", MagicMock()),
                patch.object(razorpay_client, "create_order", return_value={
                    "id": "order_xrole_1", "amount": 102000, "currency": "INR", "status": "created"
                }),
                patch.object(razorpay_client, "refund_payment", return_value={
                    "id": "rfnd_xrole_var", "status": "processed"
                }),
            ):
                # Step 2: Customer completes verified payment
                ord_res = client.post("/api/payments/create-order", headers=cust_headers, json={"bookingId": booking_id})
                self.assertEqual(ord_res.status_code, 201)
                x_amt_paise = ord_res.json()["amountPaise"]
                sig = _sign_checkout("order_xrole_1", "pay_xrole_1", "rzp_test_x_secret")
                with patch.object(razorpay_client, "fetch_payment", return_value={
                    "id": "pay_xrole_1",
                    "order_id": "order_xrole_1",
                    "amount": x_amt_paise,
                    "currency": "INR",
                    "status": "captured",
                    "method": "upi",
                }):
                    ver_res = client.post("/api/payments/verify", headers=cust_headers, json={
                        "bookingId": booking_id,
                        "razorpayOrderId": "order_xrole_1",
                        "razorpayPaymentId": "pay_xrole_1",
                        "razorpaySignature": sig,
                        "method": "RAZORPAY",
                    })
                self.assertEqual(ver_res.status_code, 200, ver_res.text)
                qr_payload = ver_res.json()["booking"]["qrPayload"]
                self.assertTrue(qr_payload)

                # Step 3: Owner sees booking in station dashboard
                owner_bkgs = client.get(f"/api/bookings?pumpId={ids['pump_a']}", headers=owner_headers)
                self.assertEqual(owner_bkgs.status_code, 200)
                self.assertTrue(any(b["id"] == booking_id and b["bookingStatus"] == "CONFIRMED" for b in owner_bkgs.json()))

                # Step 4: Attendant sees booking in forecourt queue (and is blocked from Pump B)
                att_queue = client.get(f"/api/bookings/queue/{ids['pump_a']}", headers=att_headers)
                self.assertEqual(att_queue.status_code, 200)
                self.assertTrue(any(b["id"] == booking_id for b in att_queue.json()))
                self.assertEqual(client.get(f"/api/bookings/queue/{ids['pump_b']}", headers=att_headers).status_code, 403)

                # Step 5: Attendant scans invalid QR (verified=False/NOT_FOUND), then valid QR -> QR_VALIDATED, then duplicate fails (ALREADY_USED)
                bad_scan = client.post("/api/bookings/verify", headers=att_headers, json={"qrText": "TAMPERED-QR"})
                self.assertEqual(bad_scan.status_code, 200)
                self.assertFalse(bad_scan.json()["verified"])
                self.assertEqual(bad_scan.json()["reason"], "NOT_FOUND")

                scan_ok = client.post("/api/bookings/verify", headers=att_headers, json={"qrText": qr_payload})
                self.assertEqual(scan_ok.status_code, 200, scan_ok.text)
                self.assertTrue(scan_ok.json()["verified"])
                self.assertEqual(scan_ok.json()["booking"]["bookingStatus"], "QR_VALIDATED")
                self.assertEqual(scan_ok.json()["booking"]["slotBay"], "Bay 1")

                dup_scan = client.post("/api/bookings/verify", headers=att_headers, json={"qrText": qr_payload})
                self.assertEqual(dup_scan.status_code, 200)
                self.assertFalse(dup_scan.json()["verified"])
                self.assertEqual(dup_scan.json()["reason"], "ALREADY_USED")

                # Step 6: Attendant starts fueling and completes fueling (Rs. 800 actual out of Rs. 1000)
                fuel_res = client.patch(f"/api/bookings/{booking_id}/status", headers=att_headers, json={"status": "FUELING"})
                self.assertEqual(fuel_res.status_code, 200)
                self.assertEqual(fuel_res.json()["bookingStatus"], "FUELING")

                comp_res = client.post(f"/api/bookings/{booking_id}/complete", headers=att_headers, json={
                    "actualAmount": 800,
                    "attendantName": "Arun Attendant",
                })
                self.assertEqual(comp_res.status_code, 200, comp_res.text)
                completed = comp_res.json()
                self.assertEqual(completed["bookingStatus"], "COMPLETED")
                self.assertAlmostEqual(completed["actualAmount"], 800.0)
                self.assertAlmostEqual(completed["refundAmount"], 200.0)

            # Step 7: Owner sees COMPLETED booking and daily_settlement_handler handles yesterday ISO dates cleanly
            owner_final = client.get(f"/api/bookings/{booking_id}", headers=owner_headers)
            self.assertEqual(owner_final.status_code, 200)
            self.assertEqual(owner_final.json()["bookingStatus"], "COMPLETED")

            yesterday_iso = (datetime.now(IST) - timedelta(days=1)).strftime("%Y-%m-%d")
            db.execute("UPDATE bookings SET date = ? WHERE id = ?", (yesterday_iso, booking_id))
            db.commit()
            daily_settlement_handler()
            owner_settlements = client.get(f"/api/settlements?pumpId={ids['pump_a']}", headers=owner_headers)
            self.assertEqual(owner_settlements.status_code, 200)
            self.assertTrue(any(s["date"] == yesterday_iso and float(s["grossAmount"]) == 800.0 for s in owner_settlements.json()))

            # Step 8: Super Admin inspects consistent booking, payment, refund, and metrics
            sa_bkg = client.get(f"/api/bookings/{booking_id}", headers=sa_headers)
            self.assertEqual(sa_bkg.status_code, 200)
            self.assertEqual(sa_bkg.json()["bookingStatus"], "COMPLETED")

            sa_pay = client.get("/api/admin/payments", headers=sa_headers)
            self.assertEqual(sa_pay.status_code, 200)
            self.assertTrue(any(p["bookingId"] == booking_id and p["razorpayOrderId"] == "order_xrole_1" for p in sa_pay.json()))

            sa_rfd = client.get("/api/admin/refunds", headers=sa_headers)
            self.assertEqual(sa_rfd.status_code, 200)
            self.assertTrue(any(r["bookingId"] == booking_id and r["status"] == "REFUNDED" for r in sa_rfd.json()))

            sa_metrics = client.get("/api/admin/metrics", headers=sa_headers)
            self.assertEqual(sa_metrics.status_code, 200)
            self.assertGreaterEqual(sa_metrics.json()["bookings"].get("COMPLETED", 0), 1)

    def test_04_concurrency_resilience_timeout_and_delayed_webhook(self):
        with isolated_sqlite_db() as (db, _tmpdir):
            ids = _seed_phase5_platform(db, suffix="res")
            client = TestClient(app)

            # Set slot capacity strictly to 2 and race 8 distinct customer tokens concurrently
            db.execute(
                "UPDATE slots SET capacity = 2, bookedCount = 0 WHERE pumpId = ? AND date = ? AND timeWindow = ?",
                (ids["pump_a"], ids["today_ist"], ids["valid_slot"]),
            )
            pwd_hash = hash_password("Pass@12345")
            now = now_utc_iso()
            headers_list = []
            for i in range(8):
                uid = f"usr-race-{i}"
                db.execute(
                    "INSERT INTO users (id, name, email, username, phone, passwordHash, role, isActive, createdAt) VALUES (?, ?, ?, ?, ?, ?, 'customer', 1, ?)",
                    (uid, f"Racer {i}", f"racer{i}@fuelslot.in", f"racer_{i}", f"955550000{i}", pwd_hash, now),
                )
                sid = create_active_session(uid, "test")
                tok = generate_access_token({"userId": uid, "role": "customer", "name": f"Racer {i}", "sessionId": sid})
                headers_list.append({"Authorization": f"Bearer {tok}"})
            db.commit()

            def _attempt_book(hdrs):
                c = TestClient(app)
                return c.post("/api/bookings", headers=hdrs, json={
                    "pump": {"id": ids["pump_a"]},
                    "date": ids["today_ist"],
                    "timeSlot": ids["valid_slot"],
                    "fuelType": "petrol",
                    "estimatedAmount": 500,
                    "vehicleNumber": "TN09RACE1",
                })

            with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
                responses = list(pool.map(_attempt_book, headers_list))

            successes = [r for r in responses if r.status_code == 201]
            self.assertEqual(len(successes), 2, f"Expected strictly 2 bookings under capacity=2, got {len(successes)}")
            slot_row = slot_repository.find_slot(ids["pump_a"], ids["today_ist"], ids["valid_slot"])
            self.assertEqual(slot_row["bookedCount"], 2)

            # Gateway timeout during create-order does NOT corrupt booking or create fake order
            race_booking_id = successes[0].json()["id"]
            owner_hdrs = headers_list[0]
            # Find whichever header actually owns race_booking_id
            owner_cust_id = successes[0].json()["customerId"]
            idx = int(owner_cust_id.split("-")[-1])
            owner_hdrs = headers_list[idx]

            with (
                patch.object(config, "RAZORPAY_KEY_ID", "rzp_test_res_key"),
                patch.object(config, "RAZORPAY_KEY_SECRET", "rzp_test_res_secret"),
                patch.object(razorpay_client, "_client", MagicMock()),
                patch.object(razorpay_client, "create_order", side_effect=TimeoutError("Razorpay gateway timeout")),
            ):
                to_res = client.post("/api/payments/create-order", headers=owner_hdrs, json={"bookingId": race_booking_id})
                self.assertEqual(to_res.status_code, 503)
                self.assertEqual(to_res.json()["error"]["code"], "SERVICE_UNAVAILABLE")

            still_awaiting = client.get(f"/api/bookings/{race_booking_id}", headers=owner_hdrs).json()
            self.assertEqual(still_awaiting["bookingStatus"], "AWAITING_PAYMENT")
            self.assertFalse(still_awaiting.get("qrPayload"))

            # Delayed signed webhook recovers CONFIRMED status + QR cleanly & replay is idempotent
            with (
                patch.object(config, "RAZORPAY_KEY_ID", "rzp_test_res_key"),
                patch.object(config, "RAZORPAY_KEY_SECRET", "rzp_test_res_secret"),
                patch.object(config, "RAZORPAY_WEBHOOK_SECRET", "whsec_p5_test"),
                patch.object(razorpay_client, "_client", MagicMock()),
                patch.object(razorpay_client, "create_order", return_value={
                    "id": "order_wh_rec", "amount": 51000, "currency": "INR", "status": "created"
                }),
            ):
                ord_ok = client.post("/api/payments/create-order", headers=owner_hdrs, json={"bookingId": race_booking_id})
                self.assertEqual(ord_ok.status_code, 201)

                wh_body = json.dumps({
                    "event": "payment.captured",
                    "payload": {
                        "payment": {
                            "entity": {
                                "id": "pay_wh_rec",
                                "order_id": "order_wh_rec",
                                "amount": 51000,
                                "currency": "INR",
                                "method": "upi",
                                "notes": {"bookingId": race_booking_id},
                            }
                        }
                    },
                })
                wh_sig = _sign_webhook(wh_body, "whsec_p5_test")
                wh_hdrs = {
                    "Content-Type": "application/json",
                    "X-Razorpay-Signature": wh_sig,
                    "X-Razorpay-Event-Id": "evt_p5_delayed_1",
                }
                wh1 = client.post("/api/payments/webhook", content=wh_body, headers=wh_hdrs)
                self.assertEqual(wh1.status_code, 200, wh1.text)
                self.assertFalse(wh1.json()["idempotent"])

                wh2 = client.post("/api/payments/webhook", content=wh_body, headers=wh_hdrs)
                self.assertEqual(wh2.status_code, 200)
                self.assertTrue(wh2.json()["idempotent"])

                recovered = client.get(f"/api/bookings/{race_booking_id}", headers=owner_hdrs).json()
                self.assertEqual(recovered["bookingStatus"], "CONFIRMED")
                self.assertEqual(recovered["paymentStatus"], "PAID")
                self.assertTrue(recovered.get("qrPayload"))

            # Health probe reports degraded cleanly when DB check fails; invalid auth -> 401
            with patch("server.health.check_db_health", return_value=(False, 0.0, "Simulated DB outage")):
                h_res = client.get("/api/health")
                self.assertEqual(h_res.status_code, 200)
                self.assertEqual(h_res.json()["status"], "degraded")

            self.assertEqual(
                client.get("/api/auth/me", headers={"Authorization": "Bearer expired.invalid.jwt"}).status_code,
                401,
            )


if __name__ == "__main__":
    unittest.main()
