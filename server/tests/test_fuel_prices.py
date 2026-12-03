# server/tests/test_fuel_prices.py — Automated Unit & Integration Tests for Fuel Price Engine
import unittest
from fastapi.testclient import TestClient

from server.main import app
from server.database.connection import get_db
from server.database.migrations.migration_001_initial_schema import up as mig1
from server.database.migrations.migration_002_users_auth import up as mig2
from server.database.migrations.migration_003_slots_table import up as mig3
from server.database.migrations.migration_004_fuel_prices import up as mig4
from server.database.migrations.migration_005_payments import up as mig5
from server.database.migrations.migration_006_cloud_ready import up as mig6
from server.database.seed import seed_database
from server.modules.fuel_prices.fuel_price_service import fuel_price_service
from server.modules.fuel_prices.fuel_price_cache_service import fuel_price_cache_service
from server.database.repositories.fuel_price_repository import fuel_price_repository
from server.modules.bookings.booking_service import booking_service
from server.utils.errors import ValidationError, NotFoundError


class TestFuelPriceEngine(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        db = get_db()
        mig1(db)
        mig2(db)
        mig3(db)
        mig4(db)
        mig5(db)
        mig6(db)
        seed_database(db)
        cls.client = TestClient(app)

    def setUp(self):
        fuel_price_cache_service.clear()

    # ─── 1. Price Input Validation ──────────────────────────────
    def test_price_validation(self):
        pump_id = "pump-hp-annanagar"
        product_id = "prod-petrol"

        # Valid price
        valid = fuel_price_service.validate_price_input(100.75, "INR", "PUMP_VERIFIED", product_id, pump_id)
        self.assertEqual(valid, 100.75)

        # Negative price -> Rejected
        with self.assertRaises(ValidationError):
            fuel_price_service.validate_price_input(-50.0, "INR", "PUMP_VERIFIED", product_id, pump_id)

        # Zero price -> Rejected
        with self.assertRaises(ValidationError):
            fuel_price_service.validate_price_input(0.0, "INR", "PUMP_VERIFIED", product_id, pump_id)

        # Invalid currency -> Rejected
        with self.assertRaises(ValidationError):
            fuel_price_service.validate_price_input(100.0, "INVALID_CURR", "PUMP_VERIFIED", product_id, pump_id)

        # Invalid source -> Rejected
        with self.assertRaises(ValidationError):
            fuel_price_service.validate_price_input(100.0, "INR", "FAKE_SOURCE", product_id, pump_id)

        # Non-existent pump -> Rejected
        with self.assertRaises(NotFoundError):
            fuel_price_service.validate_price_input(100.0, "INR", "PUMP_VERIFIED", product_id, "non-existent-pump")

        # Non-existent product -> Rejected
        with self.assertRaises(NotFoundError):
            fuel_price_service.validate_price_input(100.0, "INR", "PUMP_VERIFIED", "non-existent-prod", pump_id)

    # ─── 2. Fetch Pump Prices & Priority Ordering ───────────────
    def test_get_pump_prices(self):
        res = self.client.get("/api/v1/pumps/pump-hp-annanagar/fuel-prices")
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertTrue(data.get("available"))
        prices = data.get("prices", [])
        self.assertGreaterEqual(len(prices), 2)

        # Verify items have required schema fields
        first = prices[0]
        self.assertIn("fuelType", first)
        self.assertIn("pricePerLitre", first)
        self.assertIn("source", first)
        self.assertIn("verifiedAt", first)
        self.assertIn("isIndicative", first)
        self.assertIn("isStale", first)
        self.assertIn("unit", first)

    # ─── 3. Price History Immutability ──────────────────────────
    def test_price_history_immutability(self):
        pump_id = "pump-hp-annanagar"
        product_id = "prod-petrol"

        # Check initial history count
        initial_history = fuel_price_repository.get_price_history(pump_id, product_id, limit=1000)
        init_len = len(initial_history)

        # Update price to 101.50
        user = {"id": "user-owner-demo", "name": "Suresh Kumar", "role": "owner", "pumpId": pump_id}
        fuel_price_service.update_pump_price(pump_id, product_id, 101.50, user)

        # History must append, not overwrite
        new_history = fuel_price_repository.get_price_history(pump_id, product_id, limit=1000)
        self.assertEqual(len(new_history), init_len + 1)
        latest_hist = new_history[0]
        self.assertEqual(latest_hist["newPrice"], 101.50)
        self.assertEqual(latest_hist["changedBy"], "user-owner-demo")

        # Restore price to 100.75
        fuel_price_service.update_pump_price(pump_id, product_id, 100.75, user)
        restored_history = fuel_price_repository.get_price_history(pump_id, product_id, limit=1000)
        self.assertEqual(len(restored_history), init_len + 2)


    # ─── 4. Caching & Invalidation ──────────────────────────────
    def test_price_cache_invalidation(self):
        pump_id = "pump-iocl-tnagar"
        # First call populates cache
        res1 = fuel_price_service.get_pump_prices(pump_id)
        self.assertIsNotNone(fuel_price_cache_service.get(pump_id))

        # Invalidate
        fuel_price_cache_service.invalidate(pump_id)
        self.assertIsNone(fuel_price_cache_service.get(pump_id))

    # ─── 5. Booking Price Snapshot ──────────────────────────────
    def test_booking_price_snapshot(self):
        from datetime import datetime, timedelta, timezone
        pump_id = "pump-hp-annanagar"
        future_date = (datetime.now(timezone(timedelta(hours=5, minutes=30))).date() + timedelta(days=6)).strftime("%Y-%m-%d")
        db = get_db()
        db.execute("DELETE FROM slots WHERE pumpId = ? AND date = ?", (pump_id, future_date))
        db.commit()
        booking = booking_service.create_booking({

            "pump": {"id": pump_id, "name": "HP Station", "prices": {"petrol": 100.75}},
            "date": future_date,
            "timeSlot": "09:00 AM – 09:15 AM",
            "fuelType": "petrol",
            "estimatedAmount": 1500,
            "vehicleNumber": "TN 01 AB 1234"
        })
        booking_id = booking["id"]

        # Verify permanent snapshot in DB
        snapshot = fuel_price_repository.get_snapshot_for_booking(booking_id)
        self.assertIsNotNone(snapshot)
        self.assertEqual(snapshot["bookingId"], booking_id)
        self.assertGreater(snapshot["pricePerUnit"], 0)
        self.assertEqual(snapshot["currency"], "INR")

    # ─── 6. Nearby Pumps Combined Endpoint ──────────────────────
    def test_nearby_pumps_endpoint(self):
        res = self.client.get("/api/v1/pumps/nearby?lat=13.0827&lng=80.2707&radiusKm=20")
        self.assertEqual(res.status_code, 200)
        pumps = res.json()
        self.assertIsInstance(pumps, list)
        self.assertGreaterEqual(len(pumps), 1)
        
        # Verify first pump contains combined info and prices
        p = pumps[0]
        self.assertIn("id", p)
        self.assertIn("name", p)
        self.assertIn("distanceKm", p)
        self.assertIn("fuelPrices", p)
        self.assertIsInstance(p["fuelPrices"], list)

    # ─── 7. Admin Verification & Overrides ──────────────────────
    def test_admin_actions_and_audit_logs(self):
        # Admin login
        admin_login = self.client.post("/api/auth/demo-login", json={"role": "admin"}).json()
        token = admin_login["accessToken"]

        # Admin lists fuel prices
        res = self.client.get("/api/v1/admin/fuel-prices", headers={"Authorization": f"Bearer {token}"})
        self.assertEqual(res.status_code, 200)
        all_prices = res.json()
        self.assertGreaterEqual(len(all_prices), 1)

        target_price = all_prices[0]
        price_id = target_price["priceId"]

        # Admin overrides price
        override_res = self.client.post(
            f"/api/v1/admin/fuel-prices/{price_id}/override",
            json={"pricePerUnit": 102.50, "reason": "Government Excise Adjustment"},
            headers={"Authorization": f"Bearer {token}"}
        )
        self.assertEqual(override_res.status_code, 200)

        # Verify audit log was created
        audit_res = self.client.get("/api/v1/admin/fuel-prices/audit-logs", headers={"Authorization": f"Bearer {token}"})
        self.assertEqual(audit_res.status_code, 200)
        logs = audit_res.json()
        self.assertGreaterEqual(len(logs), 1)
        self.assertEqual(logs[0]["action"], "ADMIN_OVERRIDE")


if __name__ == "__main__":
    unittest.main()
