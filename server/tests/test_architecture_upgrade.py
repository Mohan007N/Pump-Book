# server/tests/test_architecture_upgrade.py — Automated Concurrency, Idempotency & Architecture Tests
import concurrent.futures
import json
import time
import unittest
from fastapi.testclient import TestClient

from server.main import app
from server.config import config
from server.database.connection import get_db
from server.database.migrations.migration_001_initial_schema import up as mig1
from server.database.migrations.migration_002_users_auth import up as mig2
from server.database.migrations.migration_003_slots_table import up as mig3
from server.database.migrations.migration_004_fuel_prices import up as mig4
from server.database.migrations.migration_005_payments import up as mig5
from server.database.migrations.migration_006_cloud_ready import up as mig6
from server.database.seed import seed_database
from server.database.repositories.slot_repository import slot_repository
from server.database.repositories.booking_repository import booking_repository
from server.database.repositories.financial_ledger_repository import financial_ledger_repository
from server.modules.bookings.booking_service import booking_service
from server.infrastructure.outbox_service import outbox_service
from server.utils.circuit_breaker import CircuitBreaker, CircuitState, CircuitBreakerOpenError


class TestArchitectureUpgrade(unittest.TestCase):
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

        # Log in customer
        login_res = cls.client.post("/api/auth/demo-login", json={"role": "customer"})
        assert login_res.status_code == 200
        cls.token = login_res.json()["accessToken"]
        cls.headers = {"Authorization": f"Bearer {cls.token}"}

    # ─── 1. Concurrency: 100 Simultaneous Requests for Capacity 1 ──
    def test_concurrency_capacity_one(self):
        pump_id = "pump-hp-annanagar"
        date_str = "2026-12-01"
        time_slot = "08:00 AM – 08:15 AM"

        db = get_db()
        db.execute("DELETE FROM slots WHERE pumpId = ? AND date = ?", (pump_id, date_str))
        db.execute("DELETE FROM bookings WHERE pumpId = ? AND date = ?", (pump_id, date_str))
        # Initialize slot with exact capacity = 1
        db.execute(
            """
            INSERT INTO slots (id, pumpId, date, timeWindow, slotGroup, capacity, bookedCount, status, version)
            VALUES (?, ?, ?, ?, 'morning', 1, 0, 'AVAILABLE', 0)
            """,
            (f"slot-{pump_id}-{date_str}-cap1", pump_id, date_str, time_slot)
        )
        db.commit()

        success_count = 0
        conflict_count = 0

        def _book(user_idx: int):
            booking_payload = {
                "pump": {
                    "id": pump_id,
                    "name": "HP Station",
                    "brand": "HP",
                    "address": "Anna Nagar",
                    "prices": {"petrol": 100.0}
                },
                "date": date_str,
                "timeSlot": time_slot,
                "fuelType": "petrol",
                "estimatedAmount": 500,
                "customerName": f"Driver {user_idx}",
                "customerPhone": f"+91 90000 {user_idx:05d}",
                "vehicleNumber": f"TN 01 CC {user_idx:04d}",
                "paymentMethod": "UPI"
            }
            try:
                res = booking_service.create_booking(booking_payload)
                return "SUCCESS", res
            except Exception as e:
                return "CONFLICT", str(e)

        # Run 100 concurrent booking requests
        with concurrent.futures.ThreadPoolExecutor(max_workers=20) as executor:
            futures = [executor.submit(_book, i) for i in range(100)]
            results = [f.result() for f in concurrent.futures.as_completed(futures)]

        for status, _ in results:
            if status == "SUCCESS":
                success_count += 1
            else:
                conflict_count += 1

        self.assertEqual(success_count, 1, f"Expected exactly 1 booking for capacity 1, got {success_count}")
        self.assertEqual(conflict_count, 99, f"Expected 99 rejected bookings, got {conflict_count}")

        # Verify DB bookedCount is strictly 1
        slot = slot_repository.find_slot(pump_id, date_str, time_slot)
        self.assertEqual(slot["bookedCount"], 1)

    # ─── 2. Concurrency: 100 Simultaneous Requests for Capacity 5 ──
    def test_concurrency_capacity_five(self):
        pump_id = "pump-hp-annanagar"
        date_str = "2026-12-02"
        time_slot = "09:00 AM – 09:15 AM"

        db = get_db()
        db.execute("DELETE FROM slots WHERE pumpId = ? AND date = ?", (pump_id, date_str))
        db.execute("DELETE FROM bookings WHERE pumpId = ? AND date = ?", (pump_id, date_str))
        # Initialize slot with exact capacity = 5
        db.execute(
            """
            INSERT INTO slots (id, pumpId, date, timeWindow, slotGroup, capacity, bookedCount, status, version)
            VALUES (?, ?, ?, ?, 'morning', 5, 0, 'AVAILABLE', 0)
            """,
            (f"slot-{pump_id}-{date_str}-cap5", pump_id, date_str, time_slot)
        )
        db.commit()

        success_count = 0
        conflict_count = 0

        def _book(user_idx: int):
            booking_payload = {
                "pump": {
                    "id": pump_id,
                    "name": "HP Station",
                    "brand": "HP",
                    "address": "Anna Nagar",
                    "prices": {"petrol": 100.0}
                },
                "date": date_str,
                "timeSlot": time_slot,
                "fuelType": "petrol",
                "estimatedAmount": 500,
                "customerName": f"Driver {user_idx}",
                "customerPhone": f"+91 90001 {user_idx:05d}",
                "vehicleNumber": f"TN 02 DD {user_idx:04d}",
                "paymentMethod": "UPI"
            }
            try:
                res = booking_service.create_booking(booking_payload)
                return "SUCCESS", res
            except Exception as e:
                return "CONFLICT", str(e)

        # Run 100 concurrent booking requests
        with concurrent.futures.ThreadPoolExecutor(max_workers=20) as executor:
            futures = [executor.submit(_book, i) for i in range(100)]
            results = [f.result() for f in concurrent.futures.as_completed(futures)]

        for status, _ in results:
            if status == "SUCCESS":
                success_count += 1
            else:
                conflict_count += 1

        self.assertEqual(success_count, 5, f"Expected exactly 5 bookings for capacity 5, got {success_count}")
        self.assertEqual(conflict_count, 95, f"Expected 95 rejected bookings, got {conflict_count}")

        slot = slot_repository.find_slot(pump_id, date_str, time_slot)
        self.assertEqual(slot["bookedCount"], 5)

    # ─── 3. HTTP Idempotency Key Middleware ─────────────────────
    def test_http_idempotency_key_replay(self):
        pump_id = "pump-hp-annanagar"
        date_str = "2026-12-05"
        time_slot = "10:00 AM – 10:15 AM"

        db = get_db()
        db.execute("DELETE FROM slots WHERE pumpId = ? AND date = ?", (pump_id, date_str))
        db.execute("DELETE FROM bookings WHERE pumpId = ? AND date = ?", (pump_id, date_str))
        db.commit()

        idempotency_key = f"idem-key-test-{int(time.time() * 1000)}"
        headers = {**self.headers, "Idempotency-Key": idempotency_key}

        payload = {
            "pump": {
                "id": pump_id,
                "name": "HP Station",
                "brand": "HP",
                "address": "Anna Nagar",
                "prices": {"petrol": 100.0}
            },
            "date": date_str,
            "timeSlot": time_slot,
            "fuelType": "petrol",
            "estimatedAmount": 500,
            "vehicleNumber": "TN 05 EE 5555",
            "paymentMethod": "UPI"
        }

        # Request 1: creates the booking
        res1 = self.client.post("/api/bookings", json=payload, headers=headers)
        self.assertEqual(res1.status_code, 201)
        booking1 = res1.json()
        b_id1 = booking1["id"]

        # Request 2: identical Idempotency-Key
        res2 = self.client.post("/api/bookings", json=payload, headers=headers)
        self.assertEqual(res2.status_code, 201)
        self.assertEqual(res2.headers.get("X-Idempotent-Replay"), "true")
        booking2 = res2.json()

        # Must return the exact same booking ID rather than creating a duplicate
        self.assertEqual(b_id1, booking2["id"])

    # ─── 4. Circuit Breaker State Transitions ───────────────────
    def test_circuit_breaker_transitions(self):
        cb = CircuitBreaker("test_provider", failure_threshold=3, recovery_timeout=0.2)
        self.assertEqual(cb.state, CircuitState.CLOSED)

        def failing_call():
            raise RuntimeError("Provider HTTP 500 error")

        # 1. Trigger failures up to threshold
        for _ in range(3):
            with self.assertRaises(RuntimeError):
                cb.call(failing_call)

        # 2. Circuit must now be OPEN
        self.assertEqual(cb.state, CircuitState.OPEN)

        # 3. Requests must be immediately rejected with CircuitBreakerOpenError
        with self.assertRaises(CircuitBreakerOpenError):
            cb.call(lambda: "success")

        # 4. Wait for recovery timeout
        time.sleep(0.3)

        # 5. Probe request in HALF_OPEN recovers circuit to CLOSED
        res = cb.call(lambda: "recovered")
        self.assertEqual(res, "recovered")
        self.assertEqual(cb.state, CircuitState.CLOSED)

    # ─── 5. Outbox Pattern Event Recording & Querying ───────────
    def test_outbox_pattern_lifecycle(self):
        db = get_db()
        db.execute("DELETE FROM outbox_events WHERE aggregate_id = 'FS-TEST-OUTBOX-1'")
        db.commit()

        test_event_id = outbox_service.record_event(
            db=db,
            event_type="booking.created",
            aggregate_type="booking",
            aggregate_id="FS-TEST-OUTBOX-1",
            payload={"test": True, "amount": 500}
        )
        self.assertTrue(test_event_id.startswith("outbox-"))

        # Verify event exists in PENDING state
        pending = outbox_service.get_pending_events(db, limit=500)
        found = any(e["id"] == test_event_id for e in pending)
        self.assertTrue(found)

        # Mark published
        outbox_service.mark_published(db, test_event_id)

        # Verify no longer in pending list
        pending_after = outbox_service.get_pending_events(db, limit=500)
        self.assertFalse(any(e["id"] == test_event_id for e in pending_after))

    # ─── 6. Immutable Double-Entry Financial Ledger ─────────────
    def test_financial_ledger_entries(self):
        import uuid
        test_booking_id = f"FS-LDG-{uuid.uuid4().hex[:8]}"
        tx_id = f"tx-test-{uuid.uuid4().hex[:8]}"
        entry = financial_ledger_repository.record_entry(
            transaction_id=tx_id,
            entry_type="PUMP_PAYABLE",
            account_from="CUSTOMER_ESCROW",
            account_to="PUMP_pump-hp-annanagar",
            amount_rupees=850.50,
            booking_id=test_booking_id,
            pump_id="pump-hp-annanagar",
            description="Dispenser delivery reconciliation"
        )
        self.assertIsNotNone(entry["id"])
        self.assertEqual(entry["amount"], 850.50)
        self.assertEqual(entry["amountPaise"], 85050)

        # Query entries for booking
        entries = financial_ledger_repository.get_entries_for_booking(test_booking_id)
        self.assertEqual(len(entries), 1)
        self.assertEqual(entries[0]["transactionId"], tx_id)

    # ─── 7. Prometheus Metrics & Observability ──────────────────
    def test_prometheus_metrics_endpoint(self):
        res = self.client.get("/metrics")
        self.assertEqual(res.status_code, 200)
        body = res.text
        self.assertIn("fuelslot_http_requests_total", body)
        self.assertIn("fuelslot_active_ws_connections", body)
        self.assertIn("fuelslot_circuit_breaker_state", body)

    # ─── 8. Health, Readiness, and Liveness Probes ──────────────
    def test_probes(self):
        # Liveness must return 200 alive
        live_res = self.client.get("/api/health/live")
        self.assertEqual(live_res.status_code, 200)
        self.assertEqual(live_res.json()["status"], "alive")

        # Readiness must verify database connectivity
        ready_res = self.client.get("/api/health/ready")
        self.assertEqual(ready_res.status_code, 200)
        self.assertEqual(ready_res.json()["status"], "ready")

        # Overall health check
        health_res = self.client.get("/api/health")
        self.assertEqual(health_res.status_code, 200)
        data = health_res.json()
        self.assertEqual(data["status"], "ok")
        self.assertIn("database", data)
        self.assertIn("circuitBreakers", data)
        self.assertIn("system", data)


if __name__ == "__main__":
    unittest.main()
