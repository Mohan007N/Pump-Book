# server/tests/test_phase_e_forecourt_outbox.py — Phase E Forecourt Bay Monitoring & Outbox Worker Tests
import unittest
from fastapi.testclient import TestClient

from server.main import app
from server.database.connection import get_db
from server.database.migrations import run_all_migrations
from server.database.seed import seed_database
from server.infrastructure.outbox_service import outbox_service
from server.modules.auth.auth_service import create_active_session, generate_access_token


class TestPhaseEForecourtOutbox(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)
        self.db = get_db()
        run_all_migrations(self.db)
        seed_database(self.db)
        self.pump_id = "pump-hp-annanagar"
        owner_row = self.db.execute("SELECT * FROM users WHERE id = 'user-owner-demo'").fetchone()
        if owner_row:
            owner_dict = dict(owner_row)
            session_id = create_active_session(owner_dict["id"], "PhaseETest", "127.0.0.1")
            owner_token = generate_access_token({
                "userId": owner_dict["id"],
                "email": owner_dict.get("email") or "",
                "name": owner_dict["name"],
                "role": owner_dict["role"],
                "pumpId": owner_dict.get("pumpId"),
                "sessionId": session_id,
            })
        else:
            owner_token = generate_access_token({
                "userId": "user-owner-phasee",
                "phone": "+91 98401 00001",
                "role": "owner",
                "name": "Owner",
            })

        op_token = generate_access_token({
            "userId": "user-operator-phasee",
            "phone": "+91 90000 00099",
            "role": "platform_operator",
            "name": "Platform Operator",
        })
        self.owner_headers = {"Authorization": f"Bearer {owner_token}"}
        self.operator_headers = {"Authorization": f"Bearer {op_token}"}

    # ─── 1. WebSocket Subscriptions & Handshake ───────────────────
    def test_websocket_forecourt_subscriptions(self):
        with self.client.websocket_connect("/ws", headers=self.operator_headers) as ws:
            # Welcome handshake
            welcome = ws.receive_json()
            self.assertEqual(welcome["type"], "CONNECTED")

            # Ping-Pong
            ws.send_json({"type": "ping"})
            pong = ws.receive_json()
            self.assertEqual(pong["type"], "pong")

            # Subscribe to pump forecourt channel
            ws.send_json({"type": "subscribe", "channel": f"forecourt:{self.pump_id}"})
            sub_resp = ws.receive_json()
            self.assertEqual(sub_resp["type"], "SUBSCRIBED")
            self.assertEqual(sub_resp["channel"], f"forecourt:{self.pump_id}")

            # Subscribe to global forecourt channel
            ws.send_json({"type": "subscribe", "channel": "forecourt:all"})
            sub_all = ws.receive_json()
            self.assertEqual(sub_all["type"], "SUBSCRIBED")
            self.assertEqual(sub_all["channel"], "forecourt:all")

            # Unsubscribe
            ws.send_json({"type": "unsubscribe", "channel": "forecourt:all"})
            unsub_resp = ws.receive_json()
            self.assertEqual(unsub_resp["type"], "UNSUBSCRIBED")
            self.assertEqual(unsub_resp["channel"], "forecourt:all")

    # ─── 2. Station Manager Forecourt Bay Grid API ────────────────
    def test_get_station_bays_and_kpis(self):
        # Unauthenticated must be rejected (403)
        anon_res = self.client.get(f"/api/forecourt/bays/{self.pump_id}")
        self.assertEqual(anon_res.status_code, 403)

        # 1. Fetch bays as authorized station owner
        res = self.client.get(f"/api/forecourt/bays/{self.pump_id}", headers=self.owner_headers)
        self.assertEqual(res.status_code, 200)
        bays = res.json()
        self.assertIsInstance(bays, list)
        self.assertGreaterEqual(len(bays), 4)

        # Verify bay properties
        bay1 = bays[0]
        self.assertEqual(bay1["id"], "bay-1")
        self.assertEqual(bay1["bayNumber"], 1)
        self.assertIn("telemetry", bay1)
        self.assertIn("turnaround", bay1)
        self.assertIn("assignedAttendant", bay1)
        self.assertIn("flowRate", bay1["telemetry"])
        self.assertIn("slaStatus", bay1["turnaround"])

        # 2. Fetch Forecourt KPIs
        kpi_res = self.client.get(f"/api/forecourt/kpis/{self.pump_id}", headers=self.owner_headers)
        self.assertEqual(kpi_res.status_code, 200)
        kpis = kpi_res.json()
        self.assertEqual(kpis["pumpId"], self.pump_id)
        self.assertIn("totalBays", kpis)
        self.assertIn("occupiedBays", kpis)
        self.assertIn("avgTurnaroundMinutes", kpis)
        self.assertIn("currentFlowRateLitresPerMin", kpis)

    def test_bay_actions_and_telemetry(self):
        # 1. Update telemetry
        tel_res = self.client.post(
            f"/api/forecourt/bays/{self.pump_id}/bay-1/telemetry",
            headers=self.owner_headers,
            json={
                "flowRate": 19.2,
                "dispensedLitres": 14.5,
                "dispensedAmount": 1460.85,
                "nozzleStatus": "DISPENSING"
            }
        )
        self.assertEqual(tel_res.status_code, 200)
        updated_bay = tel_res.json()
        self.assertEqual(updated_bay["status"], "DISPENSING")
        self.assertEqual(updated_bay["telemetry"]["flowRate"], 19.2)
        self.assertEqual(updated_bay["telemetry"]["dispensedLitres"], 14.5)

        # 2. Engage maintenance lock
        act_res = self.client.post(
            f"/api/forecourt/bays/{self.pump_id}/bay-1/action",
            headers=self.owner_headers,
            json={"action": "MAINTENANCE", "notes": "Nozzle flow meter re-calibration"}
        )
        self.assertEqual(act_res.status_code, 200)
        maint_bay = act_res.json()
        self.assertEqual(maint_bay["status"], "MAINTENANCE")

        # 3. Release bay back to standby ready
        rel_res = self.client.post(
            f"/api/forecourt/bays/{self.pump_id}/bay-1/action",
            headers=self.owner_headers,
            json={"action": "RELEASE"}
        )
        self.assertEqual(rel_res.status_code, 200)
        rel_bay = rel_res.json()
        self.assertEqual(rel_bay["status"], "AVAILABLE")

    # ─── 3. Outbox Worker Dispatch & Auto-Flush ───────────────────
    def test_outbox_worker_dispatch_flow(self):
        # 1. Check outbox status (platform_operator only)
        status_res = self.client.get("/api/forecourt/outbox/status", headers=self.operator_headers)
        self.assertEqual(status_res.status_code, 200)
        status_data = status_res.json()
        self.assertIn("stats", status_data)
        self.assertEqual(status_data["workerStatus"], "ACTIVE_CRON")

        # 2. Record outbox events (booking.created and fuel.completed)
        evt_created_id = outbox_service.record_event(
            db=self.db,
            event_type="booking.created",
            aggregate_type="booking",
            aggregate_id="bk-test-phase-e-01",
            payload={
                "pumpId": self.pump_id,
                "bookingId": "bk-test-phase-e-01",
                "slotBay": "Bay 1",
                "booking": {
                    "id": "bk-test-phase-e-01",
                    "pumpId": self.pump_id,
                    "customerName": "Phase E Driver",
                    "vehicleNumber": "TN 09 E 2026",
                    "fuelType": "Petrol (MS)",
                    "litres": 25.0,
                    "estimatedAmount": 2500,
                    "slotBay": "Bay 1"
                }
            }
        )
        self.assertTrue(evt_created_id.startswith("outbox-"))

        evt_fuel_id = outbox_service.record_event(
            db=self.db,
            event_type="fuel.completed",
            aggregate_type="booking",
            aggregate_id="bk-test-phase-e-01",
            payload={
                "pumpId": self.pump_id,
                "bookingId": "bk-test-phase-e-01",
                "slotBay": "Bay 1",
                "actual": 24.5,
                "refundAmount": 50,
                "booking": {
                    "id": "bk-test-phase-e-01",
                    "pumpId": self.pump_id,
                    "actualAmount": 2450,
                    "slotBay": "Bay 1"
                }
            }
        )
        self.assertTrue(evt_fuel_id.startswith("outbox-"))

        # 3. Flush outbox events via REST endpoint (drain any backlog from prior tests too)
        total_processed = 0
        for _ in range(10):
            flush_res = self.client.post("/api/forecourt/outbox/flush", headers=self.operator_headers)
            self.assertEqual(flush_res.status_code, 200)
            flush_data = flush_res.json()
            self.assertTrue(flush_data["success"])
            total_processed += int(flush_data.get("processedCount") or 0)
            if flush_data.get("processedCount", 0) == 0:
                break
        self.assertGreaterEqual(total_processed, 2)

        # 4. Verify recent outbox events list shows published status
        events_res = self.client.get("/api/forecourt/outbox/events?limit=50", headers=self.operator_headers)
        self.assertEqual(events_res.status_code, 200)
        events = events_res.json()
        self.assertIsInstance(events, list)
        self.assertGreater(len(events), 0)

        # Find our flushed event
        matched = [e for e in events if e["id"] in (evt_created_id, evt_fuel_id)]
        self.assertEqual(len(matched), 2)
        for e in matched:
            self.assertEqual(e["status"], "PUBLISHED")
            self.assertIsNotNone(e["processedAt"])


if __name__ == "__main__":
    unittest.main()
