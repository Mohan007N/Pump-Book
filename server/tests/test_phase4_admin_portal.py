# server/tests/test_phase4_admin_portal.py
# Phase 4 Comprehensive Admin Portal Verification Tests:
#   - RBAC enforcement for super_admin vs customer/owner/attendant across all admin endpoints
#   - Platform metrics, users directory (zero sensitive fields), account activation toggle, staff directory
#   - Admin payments & refund_operations ledger visibility
#   - Fuel prices verification / reject / override by super_admin (audit trail accuracy)
#   - Super admin station verification workflow (start-review, request-info, approve, reject, suspend, reinstate)
import os
import sys
import unittest

from fastapi.testclient import TestClient

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "../..")))

from server.database.connection import now_utc_iso
from server.database.repositories.fuel_price_repository import fuel_price_repository
from server.database.repositories.payment_repository import payment_repository
from server.database.repositories.refund_repository import refund_repository
from server.main import app
from server.modules.auth.auth_service import create_active_session, generate_access_token, hash_password
from server.tests.test_phase2_database_foundation import isolated_sqlite_db
from server.utils.helpers import generate_id


def _seed_admin_fixture(db, suffix: str = "p4"):
    now = now_utc_iso()
    pwd_hash = hash_password("TestPass123!")

    ids = {
        "super_admin": f"usr-p4-sa-{suffix}",
        "super_admin_2": f"usr-p4-sa2-{suffix}",
        "owner": f"usr-p4-own-{suffix}",
        "customer": f"usr-p4-cust-{suffix}",
        "attendant": f"usr-p4-att-{suffix}",
        "pump": f"pump-p4-{suffix}",
        "staff": f"stf-p4-{suffix}",
        "booking": f"BKG-P4-{suffix}",
        "app_new": f"APP-P4-NEW-{suffix}",
        "app_rej": f"APP-P4-REJ-{suffix}",
    }

    db.execute(
        """
        INSERT INTO pumps (
            id, name, brand, area, address, city, distanceKm, rating, totalReviews, isOpen,
            openHours, availableSlotsCount, approxServiceTime, fuels, prices, amenities,
            imageUrl, approvalStatus, ownerId, slotCapacity, isVerifiedPartner,
            timezone, createdAt, updatedAt
        ) VALUES (?, ?, ?, ?, ?, ?, 1.0, ?, ?, ?, ?, 10, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'Asia/Kolkata', ?, ?)
        """,
        (
            ids["pump"],
            "Phase4 Test Station",
            "IndianOil",
            "Central",
            "42 Anna Salai",
            "Chennai",
            4.5,
            10,
            1,
            "06:00 - 23:00",
            "6 mins",
            '["petrol", "diesel"]',
            '{"petrol": 102.5, "diesel": 94.2}',
            '["UPI"]',
            "",
            "APPROVED",
            ids["owner"],
            8,
            now,
            now,
        ),
    )

    users_seed = [
        (ids["super_admin"], "Primary Super Admin", f"sa-{suffix}@fuelslot.in", f"sa_{suffix}", "9000000001", "super_admin", None),
        (ids["super_admin_2"], "Secondary Super Admin", f"sa2-{suffix}@fuelslot.in", f"sa2_{suffix}", "9000000002", "super_admin", None),
        (ids["owner"], "Station Owner", f"owner-{suffix}@fuelslot.in", f"own_{suffix}", "9000000003", "owner", ids["pump"]),
        (ids["customer"], "Regular Customer", f"cust-{suffix}@fuelslot.in", f"cust_{suffix}", "9000000004", "customer", None),
        (ids["attendant"], "Forecourt Attendant", f"att-{suffix}@fuelslot.in", f"att_{suffix}", "9000000005", "attendant", ids["pump"]),
    ]
    for uid, name, email, uname, phone, role, pid in users_seed:
        db.execute(
            """
            INSERT INTO users (id, name, email, username, phone, passwordHash, role, pumpId, isActive, createdAt)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
            """,
            (uid, name, email, uname, phone, pwd_hash, role, pid, now),
        )

    db.execute(
        """
        INSERT INTO staff (
            id, name, phone, email, pumpId, role, shift, assignedDispenser,
            status, ratings, userId, invite_code_hash
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', 4.8, ?, 'secret-hash-must-not-leak')
        """,
        (
            ids["staff"],
            "Ravi Attendant",
            "9000000005",
            f"att-{suffix}@fuelslot.in",
            ids["pump"],
            "Senior Attendant",
            "Morning",
            "Bay 1",
            ids["attendant"],
        ),
    )

    db.execute(
        """
        INSERT INTO bookings (
            id, pumpId, pumpName, pumpBrand, pumpAddress, customerId, customerName,
            customerPhone, vehicleNumber, vehicleType, date, timeSlot, fuelType,
            fuelRate, estimatedAmount, estimatedLitres, convenienceFee, totalPaid,
            paymentMethod, paymentStatus, bookingStatus, qrPayload, timeline, createdAt
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            ids["booking"],
            ids["pump"],
            "Phase4 Test Station",
            "IndianOil",
            "42 Anna Salai",
            ids["customer"],
            "Regular Customer",
            "9000000004",
            "TN09AB1234",
            "four_wheeler",
            "2026-12-06",
            "10:00 – 10:15",
            "petrol",
            102.5,
            500.0,
            4.88,
            10.0,
            510.0,
            "RAZORPAY",
            "PAID",
            "CONFIRMED",
            "QR-TEST-TOKEN",
            "[]",
            now,
        ),
    )

    db.execute(
        """
        INSERT INTO settlements (id, date, pumpName, pumpId, totalOrders, grossAmount, platformFee, netPayout, status)
        VALUES (?, ?, ?, ?, 1, 510.0, 10.0, 500.0, 'SETTLED')
        """,
        (f"SET-P4-{suffix}", "2026-12-06", "Phase4 Test Station", ids["pump"]),
    )

    db.commit()

    payment_repository.create({
        "id": f"PAY-P4-{suffix}",
        "bookingId": ids["booking"],
        "razorpayOrderId": f"order_p4_{suffix}",
        "razorpayPaymentId": f"pay_p4_{suffix}",
        "amount": 510.0,
        "currency": "INR",
        "status": "PAID",
        "method": "RAZORPAY",
    })

    refund_repository.create({
        "id": f"RFD-P4-{suffix}",
        "idempotencyKey": f"rfnd-key-p4-{suffix}",
        "bookingId": ids["booking"],
        "paymentTransactionId": f"PAY-P4-{suffix}",
        "razorpayPaymentId": f"pay_p4_{suffix}",
        "gatewayRefundId": f"rfnd_gw_{suffix}",
        "amount": 510.0,
        "amountPaise": 51000,
        "currency": "INR",
        "status": "REFUNDED",
        "reason": "Phase4 test refund",
    })

    # Seed fuel product + price record
    db.execute(
        """
        INSERT OR IGNORE INTO fuel_products (id, name, brand, category, unit, isActive)
        VALUES (?, ?, ?, ?, ?, 1)
        """,
        ("fp-ms-p4", "Petrol (MS)", "IndianOil", "PETROL", "L"),
    )
    db.commit()

    price_rec = fuel_price_repository.upsert_price(
        pump_id=ids["pump"],
        fuel_product_id="fp-ms-p4",
        price_per_unit=102.5,
        currency="INR",
        source="PUMP_VERIFIED",
        changed_by=ids["owner"],
        source_reference="Owner initial price",
    )
    ids["priceId"] = price_rec.get("priceId") or price_rec.get("id")

    # Seed verification applications (NEW + one to reject)
    for app_id, sname in [
        (ids["app_new"], "New Applicant Petrol Bunk"),
        (ids["app_rej"], "Incomplete Applicant Bunk"),
    ]:
        db.execute(
            """
            INSERT INTO station_applications (
                id, application_type, applicant_user_id, station_name, brand, address,
                area, city, district, state, pincode, latitude, longitude,
                contact_number, official_email, owner_name, owner_phone, owner_email,
                open_hours, fuels_json, slot_capacity, business_details_json, authority_confirmed,
                status, submitted_at, updated_at
            ) VALUES (?, 'NEW_REGISTRATION', ?, ?, 'HP', '100 Mount Road', 'Guindy', 'Chennai', 'Chennai', 'Tamil Nadu', '600032', 13.01, 80.22,
                      '9888877777', 'bunk@example.com', 'Owner One', '9000000003', 'owner@example.com',
                      '24 Hours', '["petrol","diesel"]', 6, '{"gstin":"33AAAAA0000A1Z5"}', 1, 'PENDING_REVIEW', ?, ?)
            """,
            (app_id, ids["owner"], sname, now, now),
        )
    db.commit()

    tokens = {}
    for key, role in [
        ("super_admin", "super_admin"),
        ("owner", "owner"),
        ("customer", "customer"),
        ("attendant", "attendant"),
    ]:
        uid = ids[key]
        sid = create_active_session(uid, "pytest")
        tokens[key] = generate_access_token({
            "userId": uid,
            "role": role,
            "email": f"{key}@fuelslot.in",
            "name": key.title(),
            "pumpId": ids["pump"] if role in ("owner", "attendant") else None,
            "sessionId": sid,
        })

    return ids, tokens


class Phase4AdminPortalTests(unittest.TestCase):
    def test_admin_rbac_and_no_sensitive_field_leakage(self):
        with isolated_sqlite_db() as (db, _tmpdir):
            ids, tokens = _seed_admin_fixture(db, suffix="rbac")
            client = TestClient(app)

            admin_endpoints = [
                ("GET", "/api/admin/metrics"),
                ("GET", "/api/admin/users"),
                ("GET", "/api/admin/staff"),
                ("GET", "/api/admin/payments"),
                ("GET", "/api/admin/refunds"),
                ("GET", "/api/admin/pumps/pending"),
                ("GET", "/api/v1/admin/fuel-prices"),
                ("GET", "/api/v1/admin/fuel-prices/audit-logs"),
                ("GET", "/api/super-admin/summary"),
                ("GET", "/api/super-admin/applications"),
                ("GET", "/api/super-admin/stations"),
            ]

            for method, path in admin_endpoints:
                unauth = client.request(method, path)
                self.assertIn(unauth.status_code, (401, 403), f"{path} must reject unauthenticated")

                bad_tok = client.request(method, path, headers={"Authorization": "Bearer invalid-token"})
                self.assertEqual(bad_tok.status_code, 401, f"{path} must reject invalid Bearer token with 401")

                for forbidden_role in ("customer", "owner", "attendant"):
                    res = client.request(
                        method,
                        path,
                        headers={"Authorization": f"Bearer {tokens[forbidden_role]}"},
                    )
                    self.assertEqual(
                        res.status_code,
                        403,
                        f"{path} must reject {forbidden_role} with 403, got {res.status_code}",
                    )

            sa_headers = {"Authorization": f"Bearer {tokens['super_admin']}"}

            # Metrics must reflect real DB totals
            m_res = client.get("/api/admin/metrics", headers=sa_headers)
            self.assertEqual(m_res.status_code, 200)
            metrics = m_res.json()
            self.assertGreaterEqual(metrics["platform"]["totalBookings"], 1)
            self.assertGreaterEqual(metrics["platform"]["totalGMV"], 510.0)
            self.assertEqual(metrics["payments"].get("PAID"), 1)
            self.assertEqual(metrics["refunds"].get("REFUNDED"), 1)

            # Users must NOT expose passwordHash or current_session_id
            u_res = client.get("/api/admin/users", headers=sa_headers)
            self.assertEqual(u_res.status_code, 200)
            users = u_res.json()
            self.assertGreaterEqual(len(users), 5)
            for u in users:
                self.assertNotIn("passwordHash", u)
                self.assertNotIn("current_session_id", u)
                self.assertIn("isActive", u)

            # Staff directory must NOT expose invite_code_hash and must include pumpName
            s_res = client.get("/api/admin/staff", headers=sa_headers)
            self.assertEqual(s_res.status_code, 200)
            staff = s_res.json()
            self.assertGreaterEqual(len(staff), 1)
            for st_item in staff:
                self.assertNotIn("invite_code_hash", st_item)
            matched = next((s for s in staff if s["id"] == ids["staff"]), None)
            self.assertIsNotNone(matched)
            self.assertEqual(matched["pumpName"], "Phase4 Test Station")

            # Payments & Refunds endpoints return real records
            p_res = client.get("/api/admin/payments", headers=sa_headers)
            self.assertEqual(p_res.status_code, 200)
            self.assertEqual(p_res.json()[0]["id"], f"PAY-P4-rbac")

            r_res = client.get("/api/admin/refunds", headers=sa_headers)
            self.assertEqual(r_res.status_code, 200)
            self.assertEqual(r_res.json()[0]["id"], f"RFD-P4-rbac")

    def test_user_status_toggle_and_protections(self):
        with isolated_sqlite_db() as (db, _tmpdir):
            ids, tokens = _seed_admin_fixture(db, suffix="usr")
            client = TestClient(app)
            sa_headers = {"Authorization": f"Bearer {tokens['super_admin']}"}

            # Cannot deactivate self
            self_res = client.patch(
                f"/api/admin/users/{ids['super_admin']}/status",
                json={"isActive": False},
                headers=sa_headers,
            )
            self.assertEqual(self_res.status_code, 400)

            # Cannot deactivate another super_admin
            other_sa = client.patch(
                f"/api/admin/users/{ids['super_admin_2']}/status",
                json={"isActive": False},
                headers=sa_headers,
            )
            self.assertEqual(other_sa.status_code, 403)

            # Can deactivate customer and deactivated token is rejected on /api/auth/me
            deact = client.patch(
                f"/api/admin/users/{ids['customer']}/status",
                json={"isActive": False},
                headers=sa_headers,
            )
            self.assertEqual(deact.status_code, 200)
            self.assertFalse(deact.json()["isActive"])

            cust_me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {tokens['customer']}"})
            self.assertEqual(cust_me.status_code, 401)

            # Reactivate customer cleanly
            react = client.patch(
                f"/api/admin/users/{ids['customer']}/status",
                json={"isActive": True},
                headers=sa_headers,
            )
            self.assertEqual(react.status_code, 200)
            self.assertTrue(react.json()["isActive"])

    def test_super_admin_fuel_price_verify_override_reject_and_audit(self):
        with isolated_sqlite_db() as (db, _tmpdir):
            ids, tokens = _seed_admin_fixture(db, suffix="fp")
            client = TestClient(app)
            sa_headers = {"Authorization": f"Bearer {tokens['super_admin']}"}
            price_id = ids["priceId"]

            # List admin fuel prices returns priceId
            list_res = client.get("/api/v1/admin/fuel-prices", headers=sa_headers)
            self.assertEqual(list_res.status_code, 200)
            rows = list_res.json()
            self.assertEqual(rows[0]["priceId"], price_id)

            # Super admin verifies price (previously failed due to role == "admin" check!)
            v_res = client.post(f"/api/v1/admin/fuel-prices/{price_id}/verify", headers=sa_headers)
            self.assertEqual(v_res.status_code, 200, v_res.text)
            self.assertEqual(v_res.json()["source"], "ADMIN_VERIFIED")

            # Super admin overrides price
            o_res = client.post(
                f"/api/v1/admin/fuel-prices/{price_id}/override",
                json={"pricePerUnit": 103.75, "reason": "State benchmark update"},
                headers=sa_headers,
            )
            self.assertEqual(o_res.status_code, 200, o_res.text)
            self.assertAlmostEqual(o_res.json()["pricePerUnit"], 103.75)

            # Super admin flags/rejects price
            r_res = client.post(f"/api/v1/admin/fuel-prices/{price_id}/reject", headers=sa_headers)
            self.assertEqual(r_res.status_code, 200, r_res.text)
            self.assertEqual(r_res.json()["source"], "PUMP_VERIFIED")

            # Audit logs reflect ADMIN_VERIFY, ADMIN_OVERRIDE, ADMIN_REJECT
            logs_res = client.get("/api/v1/admin/fuel-prices/audit-logs", headers=sa_headers)
            self.assertEqual(logs_res.status_code, 200)
            actions = {entry["action"] for entry in logs_res.json()}
            self.assertIn("ADMIN_VERIFY", actions)
            self.assertIn("ADMIN_OVERRIDE", actions)
            self.assertIn("ADMIN_REJECT", actions)

    def test_super_admin_station_verification_lifecycle(self):
        with isolated_sqlite_db() as (db, _tmpdir):
            ids, tokens = _seed_admin_fixture(db, suffix="ver")
            client = TestClient(app)
            sa_headers = {"Authorization": f"Bearer {tokens['super_admin']}"}

            # Start review -> Request Info -> Approve
            s_res = client.post(
                f"/api/super-admin/applications/{ids['app_new']}/start-review",
                json={"notes": "Checking documents"},
                headers=sa_headers,
            )
            self.assertEqual(s_res.status_code, 200)
            self.assertEqual(s_res.json()["status"], "UNDER_REVIEW")

            ri_res = client.post(
                f"/api/super-admin/applications/{ids['app_new']}/request-info",
                json={"reason": "Please clarify dealership code document."},
                headers=sa_headers,
            )
            self.assertEqual(ri_res.status_code, 200)
            self.assertEqual(ri_res.json()["status"], "ADDITIONAL_INFORMATION_REQUIRED")

            ap_res = client.post(
                f"/api/super-admin/applications/{ids['app_new']}/approve",
                json={"notes": "Verified license & ownership"},
                headers=sa_headers,
            )
            self.assertEqual(ap_res.status_code, 200)
            approved_app = ap_res.json()
            self.assertEqual(approved_app["status"], "APPROVED")
            new_station_id = approved_app["stationId"]
            self.assertTrue(new_station_id)

            # Suspend & Reinstate created station
            susp = client.post(
                f"/api/super-admin/stations/{new_station_id}/suspend",
                json={"reason": "Routine compliance audit hold"},
                headers=sa_headers,
            )
            self.assertEqual(susp.status_code, 200)
            self.assertEqual(susp.json()["approvalStatus"], "SUSPENDED")

            reinst = client.post(
                f"/api/super-admin/stations/{new_station_id}/reinstate",
                json={"notes": "Compliance cleared"},
                headers=sa_headers,
            )
            self.assertEqual(reinst.status_code, 200)
            self.assertEqual(reinst.json()["approvalStatus"], "APPROVED")

            # Reject incomplete application
            rej = client.post(
                f"/api/super-admin/applications/{ids['app_rej']}/reject",
                json={"reason": "Missing valid explosive safety license"},
                headers=sa_headers,
            )
            self.assertEqual(rej.status_code, 200)
            self.assertEqual(rej.json()["status"], "REJECTED")


if __name__ == "__main__":
    unittest.main()

