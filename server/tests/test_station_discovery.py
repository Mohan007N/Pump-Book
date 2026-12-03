# server/tests/test_station_discovery.py — Phase 4 Station Discovery & Approval Workflow Tests
import os
import sys
import unittest
from unittest.mock import patch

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
from server.modules.geolocation.station_discovery_service import StationDiscoveryService
from server.utils.helpers import generate_id


class TestPhase4StationDiscovery(unittest.TestCase):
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
            (uid, f"Test {role}", phone, hash_password("StrongPass123!"), role),
        )
        db.commit()
        sid = create_active_session(uid, "TestSuite", "127.0.0.1")
        token = generate_access_token({
            "userId": uid,
            "name": f"Test {role}",
            "role": role,
            "sessionId": sid,
        })
        return uid, token

    def test_no_fabricated_grid_stations_when_external_apis_empty(self):
        with patch.object(StationDiscoveryService, "_fetch_google_places", return_value=[]), \
             patch.object(StationDiscoveryService, "_fetch_osm_pumps", return_value=[]):
            results = StationDiscoveryService.discover_nearby_stations(lat=19.0760, lng=72.8777, radius_km=5.0)
            self.assertEqual(results, [])

    def test_external_osm_station_has_no_fake_prices_or_booking(self):
        fake_osm = [{
            "id": "osm-123",
            "name": "HP Highway Fuel Point",
            "brand": "HP",
            "area": "Andheri East",
            "address": "Western Express Hwy, Mumbai",
            "latitude": 19.1136,
            "longitude": 72.8697,
            "isOpen": None,
            "operatingHours": None,
            "openHours": "Hours unavailable",
            "rating": None,
            "totalReviews": None,
            "expressSlotsAvailable": 0,
            "availableSlotsCount": 0,
            "totalExpressSlots": 0,
            "fuels": [],
            "amenities": [],
            "imageUrl": "",
            "phone": "",
            "isPartner": False,
            "bookingAvailable": False,
            "sourceType": "OPENSTREETMAP",
            "approvalStatus": "EXTERNAL",
        }]
        with patch.object(StationDiscoveryService, "_fetch_google_places", return_value=[]), \
             patch.object(StationDiscoveryService, "_fetch_osm_pumps", return_value=fake_osm):
            res = self.client.get("/api/pumps/nearby?lat=19.1100&lng=72.8700&radiusKm=5")
            self.assertEqual(res.status_code, 200)
            data = res.json()
            osm_items = [s for s in data if s["id"] == "osm-123"]
            self.assertEqual(len(osm_items), 1)
            self.assertFalse(osm_items[0]["isPartner"])
            self.assertFalse(osm_items[0]["bookingAvailable"])
            self.assertEqual(osm_items[0]["prices"], {})
            self.assertEqual(osm_items[0]["fuelPrices"], [])

    def test_pending_and_suspended_pumps_hidden_until_approved(self):
        _, owner_token = self._create_user_token("owner", "9200000011")
        _, op_token = self._create_user_token("platform_operator", "9200000012")

        res_create = self.client.post(
            "/api/pumps",
            json={
                "name": "Phase4 Owner Station",
                "brand": "IndianOil",
                "area": "Indiranagar",
                "address": "100 Feet Road",
                "city": "Bengaluru",
                "state": "Karnataka",
                "latitude": 12.9784,
                "longitude": 77.6408,
                "businessName": "Phase4 Fuels Pvt Ltd",
                "gstin": "29ABCDE1234F1Z5",
                "licenseNumber": "IOCL-BLR-991",
                "slotCapacity": 6,
            },
            headers={"Authorization": f"Bearer {owner_token}"},
        )
        self.assertEqual(res_create.status_code, 201)
        pump = res_create.json()
        pump_id = pump["id"]
        self.assertEqual(pump["approvalStatus"], "PENDING")

        # Public listing MUST NOT show PENDING station
        pub_list = self.client.get("/api/pumps").json()
        self.assertFalse(any(p["id"] == pump_id for p in pub_list))

        # Owner CAN see own pending application
        mine = self.client.get("/api/pumps/mine", headers={"Authorization": f"Bearer {owner_token}"}).json()
        self.assertTrue(any(p["id"] == pump_id and p["approvalStatus"] == "PENDING" for p in mine))

        # Approve station -> now visible publicly
        res_app = self.client.patch(
            f"/api/pumps/{pump_id}/status",
            json={"status": "APPROVED"},
            headers={"Authorization": f"Bearer {op_token}"},
        )
        self.assertEqual(res_app.status_code, 200)
        pub_after_approve = self.client.get("/api/pumps").json()
        self.assertTrue(any(p["id"] == pump_id for p in pub_after_approve))

        # Suspend station -> removed from public listing immediately
        res_susp = self.client.patch(
            f"/api/pumps/{pump_id}/status",
            json={"status": "SUSPENDED", "reason": "Audit check"},
            headers={"Authorization": f"Bearer {op_token}"},
        )
        self.assertEqual(res_susp.status_code, 200)
        pub_after_suspend = self.client.get("/api/pumps").json()
        self.assertFalse(any(p["id"] == pump_id for p in pub_after_suspend))

    def test_geolocation_detect_does_not_default_to_chennai_when_offline(self):
        with patch("server.modules.geolocation.geolocation_routes.requests.get", side_effect=OSError("offline")):
            res = self.client.get("/api/geolocation/detect")
            self.assertEqual(res.status_code, 503)
            body = res.json()
            self.assertEqual(body.get("error", {}).get("code"), "LOCATION_UNAVAILABLE")


if __name__ == "__main__":
    unittest.main()

