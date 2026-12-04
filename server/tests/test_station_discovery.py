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

    def test_places_api_new_parsing_and_diagnostics(self):
        import io
        import json
        import urllib.error

        StationDiscoveryService.clear_cache()

        places_response = {
            "places": [
                {
                    "id": "ChIJ_test_1",
                    "displayName": {"text": "City Highway Fuels"},
                    "formattedAddress": "42 GST Road, Guindy, Chennai",
                    "shortFormattedAddress": "Guindy, Chennai",
                    "location": {"latitude": 13.0095, "longitude": 80.2120},
                    "rating": 4.4,
                    "userRatingCount": 120,
                    "currentOpeningHours": {"openNow": True},
                    "regularOpeningHours": {"weekdayDescriptions": ["Monday: 6:00 AM – 10:00 PM"]},
                    "googleMapsUri": "https://maps.google.com/?cid=123",
                },
                {
                    "id": "ChIJ_far_station",
                    "displayName": {"text": "Far Outskirts Shell"},
                    "formattedAddress": "Sriperumbudur Highway",
                    "location": {"latitude": 12.9675, "longitude": 79.9410},
                    "currentOpeningHours": {"openNow": False},
                },
            ]
        }

        captured_req = {}

        class _MockResp:
            def __init__(self, data: bytes):
                self._data = data

            def read(self) -> bytes:
                return self._data

            def __enter__(self):
                return self

            def __exit__(self, *args):
                return False

        def fake_urlopen(req, timeout=6):
            captured_req["url"] = req.full_url
            captured_req["method"] = req.get_method()
            captured_req["headers"] = {k.lower(): v for k, v in req.header_items()}
            captured_req["body"] = json.loads(req.data.decode("utf-8"))
            return _MockResp(json.dumps(places_response).encode("utf-8"))

        with patch("server.config.config.GOOGLE_MAPS_API_KEY", "test-places-key-123"), \
             patch("server.modules.geolocation.station_discovery_service.urllib.request.urlopen", side_effect=fake_urlopen), \
             patch.object(StationDiscoveryService, "_fetch_osm_pumps", return_value=[]):
            res_2km = self.client.get("/api/pumps/discover?lat=13.0080&lng=80.2110&radiusKm=2")
            self.assertEqual(res_2km.status_code, 200)
            body = res_2km.json()
            self.assertEqual(captured_req["url"], "https://places.googleapis.com/v1/places:searchNearby")
            self.assertEqual(captured_req["method"], "POST")
            self.assertEqual(captured_req["headers"].get("x-goog-api-key"), "test-places-key-123")
            self.assertIn("places.displayName", captured_req["headers"].get("x-goog-fieldmask", ""))
            self.assertEqual(captured_req["body"]["includedTypes"], ["gas_station"])
            self.assertEqual(body["diagnostics"]["googlePlaces"]["status"], "OK")

            ext_stations = [s for s in body["stations"] if s["id"] == "place-ChIJ_test_1"]
            self.assertEqual(len(ext_stations), 1)
            self.assertFalse(ext_stations[0]["isPartner"])
            self.assertFalse(ext_stations[0]["bookingAvailable"])
            self.assertEqual(ext_stations[0]["brand"], "Independent")
            self.assertEqual(ext_stations[0]["prices"], {})
            self.assertTrue(ext_stations[0]["isOpen"])
            # Far station (~29 km) excluded by 2km filter
            self.assertFalse(any(s["id"] == "place-ChIJ_far_station" for s in body["stations"]))

        # Verify structured Google Places HTTP error diagnostics (403 API_NOT_ENABLED & 429 QUOTA_EXCEEDED)
        err_403 = urllib.error.HTTPError(
            url="https://places.googleapis.com/v1/places:searchNearby",
            code=403,
            msg="Forbidden",
            hdrs=None,
            fp=io.BytesIO(json.dumps({
                "error": {
                    "code": 403,
                    "status": "PERMISSION_DENIED",
                    "message": "Places API (New) has not been used in project before or it is disabled.",
                }
            }).encode("utf-8")),
        )
        with patch("server.config.config.GOOGLE_MAPS_API_KEY", "test-places-key-123"), \
             patch("server.modules.geolocation.station_discovery_service.urllib.request.urlopen", side_effect=err_403), \
             patch.object(StationDiscoveryService, "_fetch_osm_pumps", return_value=[]):
            diag_res = StationDiscoveryService.discover_nearby_with_diagnostics(lat=13.0080, lng=80.2110, radius_km=5)
            self.assertEqual(diag_res["diagnostics"]["googlePlaces"]["status"], "API_NOT_ENABLED")
            self.assertTrue(diag_res["diagnostics"]["degraded"])

        err_429 = urllib.error.HTTPError(
            url="https://places.googleapis.com/v1/places:searchNearby",
            code=429,
            msg="Too Many Requests",
            hdrs=None,
            fp=io.BytesIO(json.dumps({"error": {"status": "RESOURCE_EXHAUSTED", "message": "Quota exceeded"}}).encode("utf-8")),
        )
        with patch("server.config.config.GOOGLE_MAPS_API_KEY", "test-places-key-123"), \
             patch("server.modules.geolocation.station_discovery_service.urllib.request.urlopen", side_effect=err_429), \
             patch.object(StationDiscoveryService, "_fetch_osm_pumps", return_value=[]):
            diag_429 = StationDiscoveryService.discover_nearby_with_diagnostics(lat=13.0080, lng=80.2110, radius_km=5)
            self.assertEqual(diag_429["diagnostics"]["googlePlaces"]["status"], "QUOTA_EXCEEDED")

    def test_radius_filters_and_partner_external_deduplication(self):
        # Overlapping external station at same coordinates as pump-hp-annanagar (13.0850, 80.2101) MUST be deduplicated
        overlapping_ext = [{
            "id": "place-overlap-anna",
            "name": "HP Fuel Station Anna Nagar",
            "brand": "HP",
            "area": "Anna Nagar",
            "address": "2nd Ave",
            "latitude": 13.0851,
            "longitude": 80.2102,
            "isOpen": True,
            "operatingHours": "Open now",
            "openHours": "Open now",
            "rating": 4.2,
            "totalReviews": 50,
            "expressSlotsAvailable": 0,
            "availableSlotsCount": 0,
            "totalExpressSlots": 0,
            "fuels": [],
            "amenities": [],
            "imageUrl": "",
            "phone": "",
            "isPartner": False,
            "bookingAvailable": False,
            "sourceType": "GOOGLE_PLACES",
            "approvalStatus": "EXTERNAL",
        }]
        with patch.object(StationDiscoveryService, "_fetch_google_places", return_value=overlapping_ext), \
             patch.object(StationDiscoveryService, "_fetch_osm_pumps", return_value=[]), \
             patch("server.config.config.GOOGLE_MAPS_API_KEY", "test-key"):
            res = self.client.get("/api/pumps/discover?lat=13.0850&lng=80.2101&radiusKm=15")
            self.assertEqual(res.status_code, 200)
            data = res.json()
            ids = {s["id"] for s in data["stations"]}
            self.assertIn("pump-hp-annanagar", ids)
            self.assertNotIn("place-overlap-anna", ids)
            partner_station = next(s for s in data["stations"] if s["id"] == "pump-hp-annanagar")
            self.assertTrue(partner_station["isPartner"])
            self.assertTrue(partner_station["bookingAvailable"])

            # Verify radius expansion from 2 km -> 15 km includes farther stations
            r2 = self.client.get("/api/pumps/discover?lat=13.0850&lng=80.2101&radiusKm=2").json()
            r15 = self.client.get("/api/pumps/discover?lat=13.0850&lng=80.2101&radiusKm=15").json()
            self.assertGreaterEqual(len(r15["stations"]), len(r2["stations"]))

            # Verify /api/pumps/nearby?includeMeta=true also returns full diagnostics envelope
            nearby_meta = self.client.get("/api/pumps/nearby?lat=13.0850&lng=80.2101&radiusKm=5&includeMeta=true")
            self.assertEqual(nearby_meta.status_code, 200)
            self.assertEqual(nearby_meta.headers.get("x-discovery-google-status"), "OK")
            meta_json = nearby_meta.json()
            self.assertIn("stations", meta_json)
            self.assertIn("diagnostics", meta_json)


if __name__ == "__main__":
    unittest.main()

