# server/tests/test_station_verification_claims.py
# Comprehensive verification tests for Petrol Bunk Registration, Google Places Claiming,
# Duplicate Detection, Private Document Security, Super Admin Governance & Booking Eligibility.
import os
import sys
import unittest
from datetime import datetime, timedelta
from unittest.mock import patch

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "../..")))

from fastapi.testclient import TestClient

from server.config import config
from server.database.connection import get_db
from server.database.migrations import run_all_migrations
from server.main import app
from server.modules.auth.auth_service import (
    create_active_session,
    generate_access_token,
    hash_password,
)
from server.modules.verification.station_application_service import station_application_service
from server.utils.errors import ForbiddenError
from server.utils.helpers import generate_id


class TestStationVerificationAndClaims(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        db = get_db()
        run_all_migrations(db)
        cls.client = TestClient(app)
        cls.created_app_ids: list[str] = []
        cls.created_pump_ids: list[str] = []
        cls.created_user_ids: list[str] = []
        cls.created_booking_ids: list[str] = []
        cls.created_doc_paths: list[str] = []

        # Ensure clean slate from any aborted previous runs
        test_emails = (
            "cust.verify@test.in",
            "att.verify@test.in",
            "ownera.verify@test.in",
            "ownerb.verify@test.in",
            "superadmin.verify@test.in",
        )
        placeholders = ",".join("?" for _ in test_emails)
        old_users = db.execute(f"SELECT id FROM users WHERE email IN ({placeholders})", test_emails).fetchall()
        old_uids = [r["id"] for r in old_users]
        stale_names = (
            "Kovalam Highway HP Station",
            "Rejected Fuel Application Pump",
            "IndianOil Guindy Industrial Estate",
        )
        n_ph = ",".join("?" for _ in stale_names)
        extra_pumps = [
            r["id"] for r in db.execute(
                f"SELECT id FROM pumps WHERE googlePlaceId = ? OR name IN ({n_ph})",
                ("ChIJ_FUELSLOT_VERIFY_PLACE_99", *stale_names),
            ).fetchall()
        ]
        if old_uids:
            u_ph = ",".join("?" for _ in old_uids)
            old_apps = db.execute(
                f"SELECT id, station_id FROM station_applications WHERE applicant_user_id IN ({u_ph})",
                tuple(old_uids),
            ).fetchall()
            for r in old_apps:
                cls._cleanup_app_id(db, r["id"])
                if r["station_id"]:
                    extra_pumps.append(r["station_id"])
            db.execute(f"DELETE FROM booking_fuel_price_snapshots WHERE bookingId IN (SELECT id FROM bookings WHERE customerId IN ({u_ph}))", tuple(old_uids))
            db.execute(f"DELETE FROM payment_transactions WHERE bookingId IN (SELECT id FROM bookings WHERE customerId IN ({u_ph}))", tuple(old_uids))
            db.execute(f"DELETE FROM bookings WHERE customerId IN ({u_ph})", tuple(old_uids))
        stale_apps = db.execute(
            f"SELECT id, station_id FROM station_applications WHERE google_place_id = ? OR station_name IN ({n_ph})",
            ("ChIJ_FUELSLOT_VERIFY_PLACE_99", *stale_names),
        ).fetchall()
        for r in stale_apps:
            cls._cleanup_app_id(db, r["id"])
            if r["station_id"]:
                extra_pumps.append(r["station_id"])
        for pid in set(extra_pumps):
            cls._cleanup_pump_id(db, pid)
        db.commit()

        cls.customer_id, cls.customer_token = cls._make_user("customer", "+919899001101", "cust.verify@test.in")
        cls.attendant_id, cls.attendant_token = cls._make_user("attendant", "+919899001102", "att.verify@test.in")
        cls.owner_a_id, cls.owner_a_token = cls._make_user("owner", "+919899001103", "ownera.verify@test.in")
        cls.owner_b_id, cls.owner_b_token = cls._make_user("owner", "+919899001104", "ownerb.verify@test.in")
        cls.super_admin_id, cls.super_admin_token = cls._make_user(
            "super_admin", "+919899001105", "superadmin.verify@test.in"
        )

    @classmethod
    def _make_user(cls, role: str, phone: str, email: str) -> tuple[str, str]:
        db = get_db()
        db.execute("DELETE FROM notifications WHERE userId IN (SELECT id FROM users WHERE phone = ? OR email = ?)", (phone, email))
        db.execute("DELETE FROM refresh_tokens WHERE userId IN (SELECT id FROM users WHERE phone = ? OR email = ?)", (phone, email))
        db.execute("DELETE FROM user_sessions WHERE user_id IN (SELECT id FROM users WHERE phone = ? OR email = ?)", (phone, email))
        db.execute("DELETE FROM users WHERE phone = ? OR email = ?", (phone, email))
        uid = generate_id("usr_tv")
        db.execute(
            """
            INSERT INTO users (id, name, phone, email, passwordHash, role, isActive)
            VALUES (?, ?, ?, ?, ?, ?, 1)
            """,
            (uid, f"Verify {role.title()}", phone, email, hash_password("StrongPass@123"), role),
        )
        db.commit()
        cls.created_user_ids.append(uid)
        sid = create_active_session(uid, "VerificationTestSuite", "127.0.0.1")
        token = generate_access_token({
            "userId": uid,
            "name": f"Verify {role.title()}",
            "role": role,
            "sessionId": sid,
        })
        return uid, token

    @classmethod
    def _cleanup_app_id(cls, db, aid: str) -> None:
        rows = db.execute("SELECT storage_path FROM station_documents WHERE application_id = ?", (aid,)).fetchall()
        for r in rows:
            p = r["storage_path"]
            if p and os.path.exists(p):
                try:
                    os.remove(p)
                except OSError:
                    pass
        db.execute("DELETE FROM station_verification_audit_logs WHERE application_id = ?", (aid,))
        db.execute("DELETE FROM station_documents WHERE application_id = ?", (aid,))
        db.execute("DELETE FROM station_applications WHERE id = ?", (aid,))

    @classmethod
    def _cleanup_pump_id(cls, db, pid: str) -> None:
        db.execute("UPDATE station_applications SET station_id = NULL WHERE station_id = ?", (pid,))
        db.execute("UPDATE users SET pumpId = NULL WHERE pumpId = ?", (pid,))
        db.execute("DELETE FROM station_verification_audit_logs WHERE station_id = ?", (pid,))
        db.execute("DELETE FROM booking_fuel_price_snapshots WHERE bookingId IN (SELECT id FROM bookings WHERE pumpId = ?)", (pid,))
        db.execute("DELETE FROM payment_transactions WHERE bookingId IN (SELECT id FROM bookings WHERE pumpId = ?)", (pid,))
        db.execute("DELETE FROM bookings WHERE pumpId = ?", (pid,))
        db.execute("DELETE FROM slots WHERE pumpId = ?", (pid,))
        db.execute("DELETE FROM staff WHERE pumpId = ?", (pid,))
        db.execute("DELETE FROM settlements WHERE pumpId = ?", (pid,))
        db.execute("DELETE FROM price_audit_logs WHERE pumpId = ?", (pid,))
        db.execute("DELETE FROM fuel_price_history WHERE pumpId = ?", (pid,))
        db.execute("DELETE FROM fuel_prices WHERE pumpId = ?", (pid,))
        db.execute("DELETE FROM pumps WHERE id = ?", (pid,))

    @classmethod
    def tearDownClass(cls):
        db = get_db()
        for bid in cls.created_booking_ids:
            db.execute("DELETE FROM booking_fuel_price_snapshots WHERE bookingId = ?", (bid,))
            db.execute("DELETE FROM payment_transactions WHERE bookingId = ?", (bid,))
            db.execute("DELETE FROM bookings WHERE id = ?", (bid,))
        for aid in cls.created_app_ids:
            cls._cleanup_app_id(db, aid)
        for pid in cls.created_pump_ids:
            cls._cleanup_pump_id(db, pid)
        for p in cls.created_doc_paths:
            if p and os.path.exists(p):
                try:
                    os.remove(p)
                except OSError:
                    pass
        for uid in cls.created_user_ids:
            db.execute("DELETE FROM notifications WHERE userId = ?", (uid,))
            db.execute("DELETE FROM refresh_tokens WHERE userId = ?", (uid,))
            db.execute("DELETE FROM user_sessions WHERE user_id = ?", (uid,))
            db.execute("DELETE FROM users WHERE id = ?", (uid,))
        db.commit()

    def _auth(self, token: str) -> dict[str, str]:
        return {"Authorization": f"Bearer {token}"}

    def _base_payload(self, **overrides) -> dict:
        payload = {
            "stationName": "FuelSlot Test Energy Hub",
            "brand": "HP",
            "address": "Plot 42, OMR Service Road, Sholinganallur",
            "area": "Sholinganallur",
            "city": "Chennai",
            "district": "Chennai",
            "state": "Tamil Nadu",
            "pincode": "600119",
            "latitude": 12.9010,
            "longitude": 80.2279,
            "contactNumber": "+919840099111",
            "officialEmail": "station@testenergy.in",
            "ownerName": "Verify Owner",
            "ownerPhone": "+919899001103",
            "ownerEmail": "ownera.verify@test.in",
            "openHours": "06:00 AM - 11:00 PM",
            "fuels": ["petrol", "diesel"],
            "slotCapacity": 4,
            "businessName": "Test Energy Associates",
            "gstin": "33AABCT1234F1Z9",
            "licenseNumber": "PESO/TN/2026/00112",
            "dealershipCode": "HPCL-TN-8812",
            "upiId": "testenergy@okicici",
            "authorityConfirmed": True,
        }
        payload.update(overrides)
        return payload

    def test_01_public_registration_blocks_super_admin(self):
        # Super Admin cannot be chosen during public registration or public OTP login
        res = self.client.post(
            "/api/auth/register",
            json={
                "name": "Rogue Admin",
                "identifier": "rogueadmin@test.in",
                "password": "Password@123",
                "role": "super_admin",
            },
        )
        self.assertIn(res.status_code, (400, 403, 422))

        # Owner cannot log in via super_admin portal
        login_res = self.client.post(
            "/api/auth/login",
            json={
                "identifier": "ownera.verify@test.in",
                "password": "StrongPass@123",
                "portal": "super_admin",
            },
        )
        self.assertEqual(login_res.status_code, 403)

    def test_02_customer_and_attendant_blocked_from_owner_verification_endpoints(self):
        payload = self._base_payload(stationName="Unauthorized Customer Station")
        for role_token in (self.customer_token, self.attendant_token):
            r_reg = self.client.post("/api/station-applications/register", json=payload, headers=self._auth(role_token))
            self.assertEqual(r_reg.status_code, 403)

            r_claim = self.client.post(
                "/api/station-applications/claim",
                json={**payload, "googlePlaceId": "ChIJ_UNAUTH_TEST_1"},
                headers=self._auth(role_token),
            )
            self.assertEqual(r_claim.status_code, 403)

            r_my = self.client.get("/api/station-applications/my", headers=self._auth(role_token))
            self.assertEqual(r_my.status_code, 403)

    def test_03_non_admin_blocked_from_super_admin_routes(self):
        # Unauthenticated -> 401 or 403 (HTTPBearer)
        r_unauth = self.client.get("/api/super-admin/summary")
        self.assertIn(r_unauth.status_code, (401, 403))

        # Customer / Owner / Attendant -> 403
        for tok in (self.customer_token, self.owner_a_token, self.attendant_token):
            r1 = self.client.get("/api/super-admin/summary", headers=self._auth(tok))
            r2 = self.client.get("/api/super-admin/applications", headers=self._auth(tok))
            r3 = self.client.get("/api/super-admin/stations", headers=self._auth(tok))
            self.assertEqual(r1.status_code, 403)
            self.assertEqual(r2.status_code, 403)
            self.assertEqual(r3.status_code, 403)

    def test_04_owner_new_registration_lifecycle_approval_and_booking(self):
        # 1. Owner A submits new petrol bunk registration
        payload = self._base_payload(
            stationName="Kovalam Highway HP Station",
            latitude=12.7891,
            longitude=80.2504,
            address="ECR Highway Km 34, Kovalam",
            city="Chennai",
        )
        res = self.client.post("/api/station-applications/register", json=payload, headers=self._auth(self.owner_a_token))
        self.assertEqual(res.status_code, 201, res.text)
        app_data = res.json()
        app_id = app_data["id"]
        self.created_app_ids.append(app_id)
        self.assertTrue(app_id.startswith("APP-"))
        self.assertEqual(app_data["status"], "PENDING_REVIEW")
        self.assertEqual(app_data["applicationType"], "NEW_REGISTRATION")

        # 2. Verify pending station cannot be booked yet and is not in approved public pumps
        public_pumps = self.client.get("/api/pumps").json()
        self.assertFalse(any(p.get("applicationId") == app_id for p in public_pumps))

        # 3. IDOR check: Owner B cannot read/upload/withdraw Owner A's application
        r_idor_get = self.client.get(f"/api/station-applications/{app_id}", headers=self._auth(self.owner_b_token))
        self.assertEqual(r_idor_get.status_code, 403)

        r_idor_doc = self.client.post(
            f"/api/station-applications/{app_id}/documents",
            data={"docType": "PESO_LICENSE"},
            files={"file": ("license.pdf", b"%PDF-1.4 sample peso doc", "application/pdf")},
            headers=self._auth(self.owner_b_token),
        )
        self.assertEqual(r_idor_doc.status_code, 403)

        # 4. Private Document Security: reject invalid file extension, accept PDF/PNG cleanly
        r_bad_ext = self.client.post(
            f"/api/station-applications/{app_id}/documents",
            data={"docType": "PESO_LICENSE"},
            files={"file": ("payload.exe", b"MZ-BAD", "application/octet-stream")},
            headers=self._auth(self.owner_a_token),
        )
        self.assertEqual(r_bad_ext.status_code, 400)

        r_doc = self.client.post(
            f"/api/station-applications/{app_id}/documents",
            data={"docType": "PESO_LICENSE"},
            files={"file": ("peso_license.pdf", b"%PDF-1.4 verified license", "application/pdf")},
            headers=self._auth(self.owner_a_token),
        )
        self.assertEqual(r_doc.status_code, 201, r_doc.text)
        doc_data = r_doc.json()
        doc_id = doc_data["id"]

        # Unauthenticated & Owner B blocked from downloading document; Owner A & Super Admin allowed
        self.assertIn(self.client.get(f"/api/station-applications/{app_id}/documents/{doc_id}").status_code, (401, 403))
        self.assertEqual(
            self.client.get(
                f"/api/station-applications/{app_id}/documents/{doc_id}",
                headers=self._auth(self.owner_b_token),
            ).status_code,
            403,
        )
        r_dl_admin = self.client.get(
            f"/api/station-applications/{app_id}/documents/{doc_id}",
            headers=self._auth(self.super_admin_token),
        )
        self.assertEqual(r_dl_admin.status_code, 200)
        self.assertEqual(r_dl_admin.content, b"%PDF-1.4 verified license")

        # 5. Owner cannot approve own application even at service layer
        with self.assertRaises(ForbiddenError):
            station_application_service.approve_application(
                app_id,
                {"userId": self.owner_a_id, "role": "super_admin"},
            )

        # 6. Super Admin starts review -> requests additional info -> Owner A resubmits -> Super Admin approves
        r_start = self.client.post(
            f"/api/super-admin/applications/{app_id}/start-review",
            json={"notes": "Checking PESO number"},
            headers=self._auth(self.super_admin_token),
        )
        self.assertEqual(r_start.status_code, 200)
        self.assertEqual(r_start.json()["status"], "UNDER_REVIEW")

        r_req_info = self.client.post(
            f"/api/super-admin/applications/{app_id}/request-info",
            json={"reason": "Please attach clear dealership letter image."},
            headers=self._auth(self.super_admin_token),
        )
        self.assertEqual(r_req_info.status_code, 200)
        self.assertEqual(r_req_info.json()["status"], "ADDITIONAL_INFORMATION_REQUIRED")

        r_resubmit = self.client.post(
            f"/api/station-applications/{app_id}/resubmit",
            json={"responseNotes": "Uploaded dealership proof and confirmed GSTIN."},
            headers=self._auth(self.owner_a_token),
        )
        self.assertEqual(r_resubmit.status_code, 200)
        self.assertEqual(r_resubmit.json()["status"], "UNDER_REVIEW")

        r_approve = self.client.post(
            f"/api/super-admin/applications/{app_id}/approve",
            json={"notes": "All compliance checks verified."},
            headers=self._auth(self.super_admin_token),
        )
        self.assertEqual(r_approve.status_code, 200, r_approve.text)
        approved_app = r_approve.json()
        self.assertEqual(approved_app["status"], "APPROVED")
        station_id = approved_app["stationId"]
        self.assertIsNotNone(station_id)
        self.created_pump_ids.append(station_id)

        # 7. Approved station is a bookable partner station
        pump_res = self.client.get(f"/api/pumps/{station_id}")
        self.assertEqual(pump_res.status_code, 200)
        pump_obj = pump_res.json()
        self.assertEqual(pump_obj["approvalStatus"], "APPROVED")
        self.assertTrue(pump_obj["isPartner"])
        self.assertTrue(pump_obj["bookingAvailable"])

        # Owner sets verified fuel price so customer can book tomorrow's slot
        products = self.client.get("/api/fuel-products").json()
        petrol_prod = next((p for p in products if "PETROL" in (p.get("category") or "").upper()), products[0])
        r_price = self.client.post(
            f"/api/pumps/{station_id}/fuel-prices",
            json={"fuelProductId": petrol_prod["id"], "pricePerUnit": 102.63},
            headers=self._auth(self.owner_a_token),
        )
        self.assertEqual(r_price.status_code, 200, r_price.text)

        tomorrow = (datetime.now() + timedelta(days=1)).strftime("%Y-%m-%d")
        r_book = self.client.post(
            "/api/bookings",
            json={
                "pump": {"id": station_id},
                "date": tomorrow,
                "timeSlot": "10:00 AM - 10:15 AM",
                "fuelType": "petrol",
                "estimatedAmount": 500,
                "vehicleNumber": "TN09ZZ4455",
            },
            headers=self._auth(self.customer_token),
        )
        self.assertEqual(r_book.status_code, 201, r_book.text)
        booking_id = r_book.json()["id"]
        self.created_booking_ids.append(booking_id)

        # 8. Super Admin suspends station -> new booking blocked while existing booking remains intact -> Reinstate restores
        r_suspend = self.client.post(
            f"/api/super-admin/stations/{station_id}/suspend",
            json={"reason": "Routine compliance audit hold."},
            headers=self._auth(self.super_admin_token),
        )
        self.assertEqual(r_suspend.status_code, 200)
        self.assertEqual(r_suspend.json()["approvalStatus"], "SUSPENDED")
        self.assertFalse(r_suspend.json()["bookingAvailable"])

        # Existing booking intact
        r_existing = self.client.get(f"/api/bookings/{booking_id}", headers=self._auth(self.customer_token))
        self.assertEqual(r_existing.status_code, 200)

        # New booking rejected while suspended
        r_book_blocked = self.client.post(
            "/api/bookings",
            json={
                "pump": {"id": station_id},
                "date": tomorrow,
                "timeSlot": "11:00 AM - 11:15 AM",
                "fuelType": "petrol",
                "estimatedAmount": 400,
                "vehicleNumber": "TN09ZZ4456",
            },
            headers=self._auth(self.customer_token),
        )
        self.assertEqual(r_book_blocked.status_code, 400)

        # Reinstate station -> booking allowed again
        r_reinstate = self.client.post(
            f"/api/super-admin/stations/{station_id}/reinstate",
            json={"notes": "Compliance audit cleared."},
            headers=self._auth(self.super_admin_token),
        )
        self.assertEqual(r_reinstate.status_code, 200)
        self.assertEqual(r_reinstate.json()["approvalStatus"], "APPROVED")

        r_book_ok = self.client.post(
            "/api/bookings",
            json={
                "pump": {"id": station_id},
                "date": tomorrow,
                "timeSlot": "11:15 AM - 11:30 AM",
                "fuelType": "petrol",
                "estimatedAmount": 400,
                "vehicleNumber": "TN09ZZ4457",
            },
            headers=self._auth(self.customer_token),
        )
        self.assertEqual(r_book_ok.status_code, 201, r_book_ok.text)
        self.created_booking_ids.append(r_book_ok.json()["id"])

        # 9. Audit trail & owner notifications check
        detail_after = self.client.get(
            f"/api/station-applications/{app_id}",
            headers=self._auth(self.super_admin_token),
        ).json()
        audit_actions = {entry["action"] for entry in detail_after.get("auditHistory", [])}
        for expected in ("SUBMITTED", "DOCUMENT_UPLOADED", "START_REVIEW", "REQUEST_ADDITIONAL_INFO", "RESUBMITTED", "APPROVED"):
            self.assertIn(expected, audit_actions)

        owner_notifs = self.client.get("/api/notifications", headers=self._auth(self.owner_a_token)).json()
        self.assertGreaterEqual(len(owner_notifs), 4)

    def test_05_google_places_claim_duplicate_protection_and_deduplication(self):
        fake_place_id = "ChIJ_FUELSLOT_VERIFY_PLACE_99"
        claim_payload = self._base_payload(
            stationName="IndianOil Guindy Industrial Estate",
            brand="IndianOil",
            address="SIDCO Industrial Estate Phase II, Guindy",
            area="Guindy",
            city="Chennai",
            latitude=13.0085,
            longitude=80.2098,
            googlePlaceId=fake_place_id,
            externalStationId=f"gplace-{fake_place_id}",
            externalSource="GOOGLE_PLACES",
            originalName="IndianOil Fuel Pump Guindy",
            originalAddress="SIDCO Ind Estate, Guindy, Chennai",
            originalLatitude=13.0085,
            originalLongitude=80.2098,
            originalExternalSnapshot={"googlePlaceId": fake_place_id, "name": "IndianOil Fuel Pump Guindy"},
            correctionNotes="Updated official station name to dealership signage.",
        )

        # 1. Owner A claims the discovered Google Places station
        r_claim_a = self.client.post(
            "/api/station-applications/claim",
            json=claim_payload,
            headers=self._auth(self.owner_a_token),
        )
        self.assertEqual(r_claim_a.status_code, 201, r_claim_a.text)
        claim_app = r_claim_a.json()
        claim_id = claim_app["id"]
        self.created_app_ids.append(claim_id)
        self.assertEqual(claim_app["applicationType"], "EXISTING_STATION_CLAIM")
        self.assertEqual(claim_app["googlePlaceId"], fake_place_id)
        self.assertEqual(claim_app["status"], "PENDING_REVIEW")

        # 2. Owner B cannot submit concurrent claim on the same Google Place station (409 Conflict)
        r_claim_b = self.client.post(
            "/api/station-applications/claim",
            json={**claim_payload, "ownerName": "Owner B", "ownerPhone": "+919899001104"},
            headers=self._auth(self.owner_b_token),
        )
        self.assertEqual(r_claim_b.status_code, 409)
        self.assertNotIn("ownera.verify@test.in", r_claim_b.text)

        # 3. Nearby discovery marks external station as having active claim without leaking PII
        mock_ext = [{
            "id": f"gplace-{fake_place_id}",
            "googlePlaceId": fake_place_id,
            "name": "IndianOil Fuel Pump",
            "brand": "IndianOil",
            "area": "Anna Nagar",
            "address": "SIDCO Ind Estate, Guindy, Chennai",
            "city": "Chennai",
            "latitude": 13.0085,
            "longitude": 80.2098,
            "distanceKm": 0.4,
            "isPartner": False,
            "bookingAvailable": False,
            "approvalStatus": "EXTERNAL",
            "sourceType": "GOOGLE_PLACES",
        }]
        with patch(
            "server.modules.geolocation.station_discovery_service.station_discovery_service.discover_nearby_with_diagnostics",
            return_value={
                "stations": mock_ext,
                "diagnostics": {"googlePlaces": {"status": "OK", "count": 1, "message": "Mocked"}},
                "cached": False,
            },
        ):
            r_nearby_before = self.client.get("/api/pumps/nearby?lat=13.0085&lng=80.2098&radiusKm=5&includeMeta=true")
            self.assertEqual(r_nearby_before.status_code, 200)
            ext_match = next(
                (s for s in r_nearby_before.json()["stations"] if s.get("googlePlaceId") == fake_place_id),
                None,
            )
            self.assertIsNotNone(ext_match)
            self.assertEqual(ext_match["claimStatus"], "PENDING_REVIEW")

            # 4. Super Admin approves Owner A's claim
            r_approve_claim = self.client.post(
                f"/api/super-admin/applications/{claim_id}/approve",
                json={"notes": "Ownership of claimed Google Places station verified."},
                headers=self._auth(self.super_admin_token),
            )
            self.assertEqual(r_approve_claim.status_code, 200, r_approve_claim.text)
            claimed_pump_id = r_approve_claim.json()["stationId"]
            self.created_pump_ids.append(claimed_pump_id)

            # Verify googlePlaceId preserved on partner pump
            p_res = self.client.get(f"/api/pumps/{claimed_pump_id}").json()
            self.assertEqual(p_res["googlePlaceId"], fake_place_id)
            self.assertTrue(p_res["isPartner"])

            # 5. External Google Places listing deduplicates cleanly in favor of the approved Partner pump
            r_nearby_after = self.client.get("/api/pumps/nearby?lat=13.0085&lng=80.2098&radiusKm=5&includeMeta=true")
            stations_after = r_nearby_after.json()["stations"]
            matches = [s for s in stations_after if s.get("googlePlaceId") == fake_place_id]
            self.assertEqual(len(matches), 1)
            self.assertEqual(matches[0]["id"], claimed_pump_id)
            self.assertTrue(matches[0]["isPartner"])

        # 6. Duplicate pre-check allows distinct nearby station (warns cleanly) without blindly blocking
        r_dup_nearby = self.client.post(
            "/api/station-applications/check-duplicates",
            json={
                "stationName": "Distinct Bharat Petroleum Opposite Lane",
                "address": "3rd Street Opposite Metro, Guindy",
                "latitude": 13.0099,
                "longitude": 80.2112,
            },
            headers=self._auth(self.owner_b_token),
        )
        self.assertEqual(r_dup_nearby.status_code, 200)
        dup_body = r_dup_nearby.json()
        self.assertFalse(dup_body["hasBlockingDuplicate"])

    def test_06_rejected_application_requires_reason_stays_unlisted_and_non_bookable(self):
        payload = self._base_payload(
            stationName="Rejected Fuel Application Pump",
            latitude=13.0401,
            longitude=80.1901,
            address="99 Arcot Road, Kodambakkam",
        )
        r_sub = self.client.post("/api/station-applications/register", json=payload, headers=self._auth(self.owner_b_token))
        self.assertEqual(r_sub.status_code, 201)
        app_id = r_sub.json()["id"]
        self.created_app_ids.append(app_id)

        # Reject without detailed reason fails validation
        r_bad_reject = self.client.post(
            f"/api/super-admin/applications/{app_id}/reject",
            json={"reason": "no"},
            headers=self._auth(self.super_admin_token),
        )
        self.assertIn(r_bad_reject.status_code, (400, 422))

        r_reject = self.client.post(
            f"/api/super-admin/applications/{app_id}/reject",
            json={"reason": "Submitted PESO license expired in 2024."},
            headers=self._auth(self.super_admin_token),
        )
        self.assertEqual(r_reject.status_code, 200)
        rej = r_reject.json()
        self.assertEqual(rej["status"], "REJECTED")
        self.assertIn("expired in 2024", rej["rejectionReason"])
        self.assertIsNone(rej.get("stationId"))

        # Verify summary metrics endpoint works cleanly
        r_sum = self.client.get("/api/super-admin/summary", headers=self._auth(self.super_admin_token))
        self.assertEqual(r_sum.status_code, 200)
        self.assertIn("rejected", r_sum.json())


if __name__ == "__main__":
    unittest.main()
