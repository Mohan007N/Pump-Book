# server/tests/test_db_ownership.py — Phase 3 DB Dialect & Endpoint Ownership Tests
import os
import sys
import unittest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "../..")))

from fastapi.testclient import TestClient

from server.database.connection import (
    PostgresRow,
    _translate_sql_for_postgres,
    get_db,
)
from server.database.migrations import run_all_migrations
from server.database.repositories.booking_repository import booking_repository
from server.main import app
from server.modules.auth.auth_service import (
    create_active_session,
    generate_access_token,
    hash_password,
)


class TestPhase3DbIntegrityAndOwnership(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        db = get_db()
        run_all_migrations(db)
        cls.client = TestClient(app)

    def test_postgres_dialect_translation_and_row_canonicalization(self):
        sql = "INSERT OR IGNORE INTO slots (id, pumpId) VALUES (?, ?)"
        pg_sql = _translate_sql_for_postgres(sql)
        self.assertIn("INSERT INTO slots", pg_sql)
        self.assertIn("ON CONFLICT DO NOTHING", pg_sql)

        nocase_sql = _translate_sql_for_postgres("SELECT * FROM bookings WHERE id = ? COLLATE NOCASE")
        self.assertNotIn("COLLATE NOCASE", nocase_sql)

        ts_sql = _translate_sql_for_postgres("UPDATE users SET lastLoginAt = datetime('now') WHERE id = ?")
        self.assertIn("CURRENT_TIMESTAMP", ts_sql)

        pg_row = PostgresRow({
            "id": "b-1",
            "pumpid": "pump-1",
            "bookingstatus": "CONFIRMED",
            "priceperunit": 102.5,
        })
        self.assertEqual(pg_row["pumpId"], "pump-1")
        self.assertEqual(pg_row["pumpid"], "pump-1")
        self.assertEqual(pg_row["bookingStatus"], "CONFIRMED")
        self.assertEqual(dict(pg_row)["pricePerUnit"], 102.5)

    def _issue_token_for_user(self, uid: str) -> str:
        db = get_db()
        user = dict(db.execute("SELECT * FROM users WHERE id = ?", (uid,)).fetchone())
        session_id = create_active_session(uid, "TestSuite", "127.0.0.1")
        return generate_access_token({
            "userId": user["id"],
            "email": user.get("email") or "",
            "name": user["name"],
            "role": user["role"],
            "pumpId": user.get("pumpId"),
            "sessionId": session_id,
        })

    def _register_and_login(self, name: str, phone: str, role: str = "customer", pump_id: str | None = None):
        db = get_db()
        db.execute("DELETE FROM refresh_tokens WHERE userId IN (SELECT id FROM users WHERE phone = ?)", (phone,))
        db.execute("DELETE FROM user_sessions WHERE user_id IN (SELECT id FROM users WHERE phone = ?)", (phone,))
        db.execute("DELETE FROM users WHERE phone = ?", (phone,))
        db.commit()

        from server.utils.helpers import generate_id
        uid = generate_id("usr")
        db.execute(
            "INSERT INTO users (id, name, phone, passwordHash, role, pumpId, isActive) VALUES (?, ?, ?, ?, ?, ?, 1)",
            (uid, name, phone, hash_password("StrongPass123!"), role, pump_id),
        )
        db.commit()
        return uid, self._issue_token_for_user(uid)

    def test_booking_ownership_and_cross_station_isolation(self):
        db = get_db()
        # Ensure two distinct stations & owners exist
        owner_a_id, _ = self._register_and_login("Owner A", "9100000011", "owner")
        owner_b_id, _ = self._register_and_login("Owner B", "9100000012", "owner")

        pump_a = "pump-phase3-a"
        pump_b = "pump-phase3-b"
        for pid, oid in ((pump_a, owner_a_id), (pump_b, owner_b_id)):
            db.execute(
                """
                INSERT INTO pumps (id, name, brand, area, address, city, fuels, prices, approvalStatus, ownerId, isOpen)
                VALUES (?, ?, 'HP', 'Test', 'Addr', 'City', '["Petrol"]', '{"Petrol": 100.0}', 'APPROVED', ?, 1)
                ON CONFLICT(id) DO UPDATE SET ownerId = excluded.ownerId, approvalStatus = 'APPROVED'
                """,
                (pid, f"Station {pid}", oid),
            )
        db.execute("UPDATE users SET pumpId = ? WHERE id = ?", (pump_a, owner_a_id))
        db.execute("UPDATE users SET pumpId = ? WHERE id = ?", (pump_b, owner_b_id))
        db.commit()

        owner_a_tok = self._issue_token_for_user(owner_a_id)
        owner_b_tok = self._issue_token_for_user(owner_b_id)

        cust_a_id, cust_a_tok = self._register_and_login("Cust A", "9100000021", "customer")
        cust_b_id, cust_b_tok = self._register_and_login("Cust B", "9100000022", "customer")
        _, att_b_tok = self._register_and_login("Attendant B", "9100000032", "attendant", pump_b)

        booking_id = "FS-PHASE3-0001"
        db.execute("DELETE FROM bookings WHERE id = ?", (booking_id,))
        db.commit()
        booking_repository.create({
            "id": booking_id,
            "pumpId": pump_a,
            "pumpName": "Station A",
            "pumpBrand": "HP",
            "pumpAddress": "Addr A",
            "customerId": cust_a_id,
            "customerName": "Cust A",
            "customerPhone": "9100000021",
            "vehicleNumber": "TN01AA1111",
            "date": "2026-12-03",
            "timeSlot": "10:00 AM",
            "fuelType": "Petrol",
            "fuelRate": 100.0,
            "estimatedAmount": 500.0,
            "estimatedLitres": 5.0,
            "convenienceFee": 0.0,
            "totalPaid": 500.0,
            "paymentMethod": "UPI",
            "paymentStatus": "PAID",
            "bookingStatus": "CONFIRMED",
            "qrPayload": "test",
            "createdAt": "2026-12-02T12:00:00Z",
            "timeline": [],
        })

        # Cust B cannot read Cust A's booking directly or via query filter
        res_get = self.client.get(f"/api/bookings/{booking_id}", headers={"Authorization": f"Bearer {cust_b_tok}"})
        self.assertEqual(res_get.status_code, 403)

        res_list = self.client.get(f"/api/bookings?customerId={cust_a_id}", headers={"Authorization": f"Bearer {cust_b_tok}"})
        self.assertEqual(res_list.status_code, 403)

        res_cancel = self.client.post(f"/api/bookings/{booking_id}/cancel", headers={"Authorization": f"Bearer {cust_b_tok}"})
        self.assertEqual(res_cancel.status_code, 403)

        # Owner B and Attendant B cannot read, queue-view, or access forecourt bays of Station A
        res_owner_b = self.client.get(f"/api/bookings/{booking_id}", headers={"Authorization": f"Bearer {owner_b_tok}"})
        self.assertEqual(res_owner_b.status_code, 403)

        res_queue_b = self.client.get(f"/api/bookings/queue/{pump_a}", headers={"Authorization": f"Bearer {att_b_tok}"})
        self.assertEqual(res_queue_b.status_code, 403)

        res_bays_b = self.client.get(f"/api/forecourt/bays/{pump_a}", headers={"Authorization": f"Bearer {owner_b_tok}"})
        self.assertEqual(res_bays_b.status_code, 403)

        # Owner A & Customer A CAN access booking
        res_ok_cust = self.client.get(f"/api/bookings/{booking_id}", headers={"Authorization": f"Bearer {cust_a_tok}"})
        self.assertEqual(res_ok_cust.status_code, 200)
        res_ok_owner = self.client.get(f"/api/bookings/{booking_id}", headers={"Authorization": f"Bearer {owner_a_tok}"})
        self.assertEqual(res_ok_owner.status_code, 200)

        # Customer cannot access staff, settlements, or admin endpoints
        self.assertEqual(self.client.get("/api/staff", headers={"Authorization": f"Bearer {cust_a_tok}"}).status_code, 403)
        self.assertEqual(self.client.get("/api/settlements", headers={"Authorization": f"Bearer {cust_a_tok}"}).status_code, 403)
        self.assertEqual(self.client.get("/api/admin/metrics", headers={"Authorization": f"Bearer {cust_a_tok}"}).status_code, 403)


if __name__ == "__main__":
    unittest.main()
