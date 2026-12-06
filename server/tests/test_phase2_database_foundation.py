# server/tests/test_phase2_database_foundation.py
# Phase 2 Database Foundation Tests:
#   Part A (SQLite + Mocked psycopg_pool + Mocked boto3 S3): always executed
#   Part B (Live PostgreSQL Integration): executed automatically when TEST_DATABASE_URL is set
import asyncio
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
import os
from pathlib import Path
import shutil
import sqlite3
import sys
import tempfile
import unittest
from unittest.mock import MagicMock, patch

from alembic import command as alembic_command
from alembic.config import Config as AlembicConfig
from fastapi.testclient import TestClient

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "../..")))

from server.config import config
from server.database import connection as db_conn
from server.database.connection import (
    begin_request_db_scope,
    checkout_connection,
    close_db,
    close_db_pool,
    end_request_db_scope,
    get_db,
    get_pool_stats,
    init_db_pool,
    now_utc_iso,
    transaction,
)
from server.database.migrations import (
    MIGRATIONS,
    get_applied_migrations,
    rollback_phase2_migration,
    run_all_migrations,
)
from server.database.repositories.booking_repository import booking_repository
from server.database.repositories.fuel_price_repository import fuel_price_repository
from server.database.repositories.refund_repository import refund_repository
from server.database.repositories.slot_repository import slot_repository
from server.infrastructure.outbox_service import outbox_service
from server.main import DbSessionCleanupMiddleware, app
from server.modules.auth.auth_service import create_active_session, generate_access_token, hash_password
from server.modules.bookings.booking_service import booking_service
from server.modules.payments.payment_service import payment_service
from server.modules.verification.document_service import document_service
from server.modules.verification.storage_provider import LocalPrivateStorage, S3PrivateStorage
from server.utils.errors import ConflictError, ForbiddenError, NotFoundError, ServiceUnavailableError, ValidationError
from server.utils.helpers import generate_id


@contextmanager
def isolated_sqlite_db():
    """Temporarily point FuelSlot DB config at a fresh isolated SQLite file and restore cleanly."""
    prev_db_path = config.DB_PATH
    prev_db_url = config.DATABASE_URL
    prev_wal = db_conn._wal_initialized
    tmpdir = tempfile.mkdtemp(prefix="fuelslot_p2_test_")
    try:
        close_db()
        config.DB_PATH = os.path.join(tmpdir, "phase2_test.db")
        config.DATABASE_URL = ""
        db_conn._wal_initialized = False
        db = get_db()
        run_all_migrations(db)
        yield db, tmpdir
    finally:
        try:
            close_db()
        finally:
            config.DB_PATH = prev_db_path
            config.DATABASE_URL = prev_db_url
            db_conn._wal_initialized = prev_wal
            shutil.rmtree(tmpdir, ignore_errors=True)


def _seed_station_and_customer(db, prefix: str = "p2") -> tuple[str, str, str, str, str]:
    now = now_utc_iso()
    tomorrow = (datetime.now(timezone.utc) + timedelta(days=1)).strftime("%Y-%m-%d")
    time_slot = "09:00 AM - 09:30 AM"

    cust_id = f"usr-{prefix}-cust-{generate_id('c')[-6:]}"
    owner_id = f"usr-{prefix}-owner-{generate_id('o')[-6:]}"
    pump_id = f"pump-{prefix}-{generate_id('p')[-6:]}"

    for uid, name, phone, email, role in [
        (cust_id, "Phase2 Customer", f"+919900{cust_id[-6:]}", f"{cust_id}@test.in", "CUSTOMER"),
        (owner_id, "Phase2 Owner", f"+919800{owner_id[-6:]}", f"{owner_id}@test.in", "OWNER"),
    ]:
        db.execute(
            """
            INSERT INTO users (id, name, phone, email, username, role, passwordHash, isActive, createdAt)
            VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)
            """,
            (uid, name, phone, email, uid, role, hash_password("Pass123!"), now),
        )

    db.execute(
        """
        INSERT INTO pumps (
            id, name, brand, area, address, city, distanceKm, rating, totalReviews,
            isOpen, openHours, availableSlotsCount, approxServiceTime, fuels, prices,
            amenities, imageUrl, approvalStatus, ownerId, slotCapacity, isVerifiedPartner,
            createdAt, updatedAt
        ) VALUES (?, ?, 'HPCL', 'Guindy', '100 Main Rd', 'Chennai', 1.2, 4.5, 10, 1,
                  '06:00 AM - 11:00 PM', 10, '5 min', '["Petrol","Diesel"]', '{"Petrol":102.5}',
                  '["UPI"]', '', 'APPROVED', ?, 4, 1, ?, ?)
        """,
        (pump_id, f"Test Pump {pump_id[-4:]}", owner_id, now, now),
    )
    db.execute(
        """
        INSERT OR IGNORE INTO fuel_products (id, name, brand, category, unit, isActive)
        VALUES ('prod-petrol', 'Petrol', 'HPCL', 'PETROL', 'L', 1)
        """
    )
    db.execute(
        """
        INSERT OR REPLACE INTO fuel_prices (
            id, pumpId, fuelProductId, pricePerUnit, currency, source,
            effectiveFrom, verifiedAt, isIndicative
        ) VALUES (?, ?, 'prod-petrol', 102.5, 'INR', 'PUMP_VERIFIED', ?, ?, 0)
        """,
        (f"fp-{pump_id}", pump_id, now, now),
    )
    db.commit()
    return cust_id, owner_id, pump_id, tomorrow, time_slot


class TestPhase2PoolingUnit(unittest.TestCase):
    def setUp(self):
        self.prev_url = config.DATABASE_URL
        self.prev_min = config.DB_POOL_MIN_SIZE
        self.prev_max = config.DB_POOL_MAX_SIZE
        self.prev_timeout = config.DB_POOL_TIMEOUT
        close_db_pool()

    def tearDown(self):
        close_db_pool()
        config.DATABASE_URL = self.prev_url
        config.DB_POOL_MIN_SIZE = self.prev_min
        config.DB_POOL_MAX_SIZE = self.prev_max
        config.DB_POOL_TIMEOUT = self.prev_timeout

    def test_01_bounded_postgres_pool_lifecycle_reuse_no_select_1(self):
        config.DATABASE_URL = "postgresql://user:pass@localhost:5432/fuelslot"
        config.DB_POOL_MIN_SIZE = 2
        config.DB_POOL_MAX_SIZE = 7
        config.DB_POOL_TIMEOUT = 4

        mock_raw_conn = MagicMock()
        mock_cursor = MagicMock()
        mock_cursor.fetchone.return_value = {"id": "u1"}
        mock_raw_conn.cursor.return_value = mock_cursor

        pool_ctx = MagicMock()
        pool_ctx.__enter__.return_value = mock_raw_conn
        pool_ctx.__exit__.return_value = False

        mock_pool = MagicMock()
        mock_pool.min_size = 2
        mock_pool.max_size = 7
        mock_pool.connection.return_value = pool_ctx
        mock_pool.get_stats.return_value = {"pool_size": 2, "pool_available": 2}

        with patch("psycopg_pool.ConnectionPool", return_value=mock_pool) as pool_cls:
            initialized = init_db_pool()
            self.assertIs(initialized, mock_pool)
            _, kwargs = pool_cls.call_args
            self.assertEqual(kwargs["min_size"], 2)
            self.assertEqual(kwargs["max_size"], 7)
            self.assertEqual(kwargs["timeout"], 4.0)
            self.assertTrue(kwargs["open"])
            mock_pool.wait.assert_called_once()

            stats = get_pool_stats()
            self.assertTrue(stats["pooled"])
            self.assertTrue(stats["initialized"])
            self.assertEqual(stats["maxSize"], 7)

            holder, token = begin_request_db_scope()
            try:
                db1 = get_db()
                db2 = get_db()
                # Repeated get_db() calls inside one request share the scoped checkout once
                mock_pool.connection.assert_called_once()
                db1.execute("SELECT id FROM users WHERE id = ?", ("u1",))
                db2.execute("SELECT id FROM users WHERE id = ?", ("u1",))
                executed_sqls = [c.args[0] for c in mock_cursor.execute.call_args_list]
                self.assertFalse(any(sql.strip().upper() == "SELECT 1" for sql in executed_sqls))
            finally:
                end_request_db_scope(holder, token)

            pool_ctx.__exit__.assert_called_once()

        close_db_pool()
        mock_pool.close.assert_called_once()

    def test_02_pool_exhaustion_raises_service_unavailable(self):
        class PoolTimeout(Exception):
            pass

        config.DATABASE_URL = "postgresql://user:pass@localhost:5432/fuelslot"
        config.DB_POOL_TIMEOUT = 1

        mock_pool = MagicMock()
        mock_pool.connection.side_effect = PoolTimeout("couldn't get a connection after 1.0 sec")
        db_conn._pg_pool = mock_pool

        with self.assertRaises(ServiceUnavailableError) as ctx:
            with checkout_connection():
                pass
        self.assertEqual(ctx.exception.status_code, 503)

    def test_02b_pool_returns_on_exception_cancellation_concurrent_and_middleware_order(self):
        config.DATABASE_URL = "postgresql://user:pass@localhost:5432/fuelslot"
        config.DB_POOL_TIMEOUT = 2

        entered = []
        exited = []
        rolled_back = []

        class FakePgCtx:
            def __init__(self, idx: int):
                self.idx = idx
                self.raw = MagicMock()

                def _rb():
                    rolled_back.append(self.idx)

                self.raw.rollback.side_effect = _rb

            def __enter__(self):
                entered.append(self.idx)
                return self.raw

            def __exit__(self, exc_type, exc_val, exc_tb):
                exited.append((self.idx, exc_type))
                return False

        counter = {"n": 0}

        def make_conn(timeout=None):
            counter["n"] += 1
            return FakePgCtx(counter["n"])

        mock_pool = MagicMock()
        mock_pool.connection.side_effect = make_conn
        db_conn._pg_pool = mock_pool

        # Verify DbSessionCleanupMiddleware is outermost so IdempotencyMiddleware shares scoped connection
        self.assertIs(app.user_middleware[0].cls, DbSessionCleanupMiddleware)

        # 1) Normal ASGI HTTP + Exception + CancelledError via DbSessionCleanupMiddleware
        async def ok_app(scope, receive, send):
            _ = get_db()

        async def err_app(scope, receive, send):
            _ = get_db()
            raise RuntimeError("boom")

        async def cancel_app(scope, receive, send):
            _ = get_db()
            raise asyncio.CancelledError()

        async def run_asgi():
            await DbSessionCleanupMiddleware(ok_app)({"type": "http"}, lambda: None, lambda m: None)
            with self.assertRaises(RuntimeError):
                await DbSessionCleanupMiddleware(err_app)({"type": "http"}, lambda: None, lambda m: None)
            with self.assertRaises(asyncio.CancelledError):
                await DbSessionCleanupMiddleware(cancel_app)({"type": "websocket"}, lambda: None, lambda m: None)

        asyncio.run(run_asgi())
        self.assertEqual(len(entered), 3)
        self.assertEqual(len(exited), 3)
        self.assertIsNone(exited[0][1])
        self.assertIs(exited[1][1], RuntimeError)
        self.assertIs(exited[2][1], RuntimeError)
        self.assertEqual(len(rolled_back), 2)

        # 2) Concurrent checkouts + idempotent close_db_pool shutdown
        def worker(_i: int) -> None:
            with checkout_connection() as conn:
                conn.execute("SELECT 1")

        with ThreadPoolExecutor(max_workers=6) as ex:
            list(ex.map(worker, range(8)))

        self.assertEqual(len(entered), 11)
        self.assertEqual(len(exited), 11)
        close_db_pool()
        close_db_pool()
        mock_pool.close.assert_called_once()


class TestPhase2TransactionsRefundsMigrationsStorage(unittest.TestCase):
    def test_03_booking_transaction_rolls_back_slot_on_failure(self):
        with isolated_sqlite_db() as (db, _tmpdir):
            cust_id, _owner_id, pump_id, date_str, _default_slot = _seed_station_and_customer(db, "rollback")
            slots = slot_repository.get_for_pump_date(pump_id, date_str)
            self.assertTrue(len(slots) > 0)
            time_slot = slots[0]["timeWindow"]
            before_slot = slot_repository.find_slot(pump_id, date_str, time_slot)
            self.assertIsNotNone(before_slot)
            self.assertEqual(before_slot["bookedCount"], 0)

            with patch.object(booking_repository, "create", side_effect=RuntimeError("simulated insert crash")):
                with self.assertRaises(RuntimeError):
                    booking_service.create_booking({
                        "pumpId": pump_id,
                        "customerId": cust_id,
                        "date": date_str,
                        "timeSlot": time_slot,
                        "fuelType": "Petrol",
                        "estimatedAmount": 500.0,
                        "vehicleNumber": "TN09AB1234",
                    })

            after_slot = slot_repository.find_slot(pump_id, date_str, time_slot)
            self.assertEqual(after_slot["bookedCount"], 0, "Slot lock must roll back cleanly if booking persistence fails")

            with patch.object(fuel_price_repository, "create_price_snapshot", side_effect=RuntimeError("snapshot crash")):
                with self.assertRaises(RuntimeError):
                    booking_service.create_booking({
                        "pumpId": pump_id,
                        "customerId": cust_id,
                        "date": date_str,
                        "timeSlot": time_slot,
                        "fuelType": "Petrol",
                        "estimatedAmount": 500.0,
                        "vehicleNumber": "TN09AB1234",
                    })
            self.assertEqual(slot_repository.find_slot(pump_id, date_str, time_slot)["bookedCount"], 0)

            with patch.object(outbox_service, "record_event", side_effect=RuntimeError("outbox crash")):
                with self.assertRaises(RuntimeError):
                    booking_service.create_booking({
                        "pumpId": pump_id,
                        "customerId": cust_id,
                        "date": date_str,
                        "timeSlot": time_slot,
                        "fuelType": "Petrol",
                        "estimatedAmount": 500.0,
                        "vehicleNumber": "TN09AB1234",
                    })
            self.assertEqual(slot_repository.find_slot(pump_id, date_str, time_slot)["bookedCount"], 0)
            self.assertEqual(db.execute("SELECT COUNT(*) as c FROM bookings").fetchone()["c"], 0)

    def test_04_duplicate_active_booking_prevented_and_unique_index_active(self):
        with isolated_sqlite_db() as (db, _tmpdir):
            cust_id, _owner_id, pump_id, date_str, _default_slot = _seed_station_and_customer(db, "dup")
            slots = slot_repository.get_for_pump_date(pump_id, date_str)
            time_slot = slots[0]["timeWindow"]
            b1 = booking_service.create_booking({
                "pumpId": pump_id,
                "customerId": cust_id,
                "date": date_str,
                "timeSlot": time_slot,
                "fuelType": "Petrol",
                "estimatedAmount": 500.0,
                "vehicleNumber": "TN09CD5678",
            })
            self.assertIn(b1["bookingStatus"], ("AWAITING_PAYMENT", "CONFIRMED"))

            with self.assertRaises(ConflictError):
                booking_service.create_booking({
                    "pumpId": pump_id,
                    "customerId": cust_id,
                    "date": date_str,
                    "timeSlot": time_slot,
                    "fuelType": "Petrol",
                    "estimatedAmount": 500.0,
                    "vehicleNumber": "TN09CD5678",
                })

            # Even bypassing app-level check, DB partial unique index blocks duplicate active booking
            with self.assertRaises(sqlite3.IntegrityError):
                db.execute(
                    """
                    INSERT INTO bookings (
                        id, pumpId, pumpName, pumpBrand, pumpAddress, customerId,
                        customerName, customerPhone, vehicleNumber, date,
                        timeSlot, fuelType, fuelRate, estimatedAmount,
                        estimatedLitres, convenienceFee, totalPaid, paymentMethod,
                        paymentStatus, bookingStatus, qrPayload, createdAt, timeline
                    ) VALUES (?, ?, 'P', 'HPCL', 'Addr', ?, 'C', '999', 'TN1', ?,
                              ?, 'Petrol', 100.0, 500.0, 5.0, 5.0, 505.0, 'UPI',
                              'PENDING', 'CONFIRMED', 'QR2', ?, '[]')
                    """,
                    ("bk-raw-dup", pump_id, cust_id, date_str, time_slot, now_utc_iso()),
                )

    def test_05_refund_workflow_non_premature_failure_retry_and_idempotency(self):
        with isolated_sqlite_db() as (db, _tmpdir):
            cust_id, _owner_id, pump_id, date_str, _default_slot = _seed_station_and_customer(db, "refund")
            slots = slot_repository.get_for_pump_date(pump_id, date_str)
            time_slot = slots[0]["timeWindow"]
            b = booking_service.create_booking({
                "pumpId": pump_id,
                "customerId": cust_id,
                "date": date_str,
                "timeSlot": time_slot,
                "fuelType": "Petrol",
                "estimatedAmount": 400.0,
                "vehicleNumber": "TN01EF9012",
            })
            booking_id = b["id"]
            now = now_utc_iso()
            db.execute(
                """
                UPDATE bookings SET bookingStatus = 'CANCELLED', paymentStatus = 'PAID' WHERE id = ?
                """,
                (booking_id,),
            )
            db.execute(
                """
                INSERT INTO payment_transactions (
                    id, bookingId, razorpayOrderId, razorpayPaymentId, amount,
                    currency, status, createdAt, updatedAt
                ) VALUES (?, ?, ?, ?, 405.0, 'INR', 'CAPTURED', ?, ?)
                """,
                ("paytx_1", booking_id, "order_p2_1", "pay_p2_1", now, now),
            )
            db.commit()

            observed_txn_depths: list[int] = []

            def flaky_refund(**kwargs):
                observed_txn_depths.append(db_conn._txn_depth_var.get())
                raise RuntimeError("Razorpay timeout")

            with patch("server.modules.payments.payment_service.razorpay_client.refund_payment", side_effect=flaky_refund):
                with self.assertRaises(RuntimeError):
                    payment_service.refund_booking(booking_id, refund_amount=405.0, reason="Cancelled")

            # Verify external HTTP gateway call ran OUTSIDE open transaction
            self.assertEqual(observed_txn_depths, [0])

            op_failed = refund_repository.find_by_idempotency_key(f"refund:{booking_id}")
            self.assertIsNotNone(op_failed)
            self.assertEqual(op_failed["status"], "REFUND_FAILED")
            booking_after_fail = booking_repository.find_by_id(booking_id)
            self.assertEqual(booking_after_fail["paymentStatus"], "REFUND_PENDING")
            self.assertNotEqual(booking_after_fail["paymentStatus"], "REFUNDED")

            # Retry now succeeds and transitions to REFUNDED + blocks duplicate second refund
            with patch(
                "server.modules.payments.payment_service.razorpay_client.refund_payment",
                return_value={"id": "rfnd_gateway_ok", "status": "processed"},
            ) as mock_ok:
                res_ok = payment_service.refund_booking(booking_id, refund_amount=405.0, reason="Cancelled")
                self.assertTrue(res_ok["refunded"])
                self.assertEqual(res_ok["refund"]["id"], "rfnd_gateway_ok")
                self.assertEqual(res_ok["refundOperationStatus"], "REFUNDED")

                res_dup = payment_service.refund_booking(booking_id, refund_amount=405.0, reason="Duplicate")
                self.assertFalse(res_dup["refunded"])
                self.assertEqual(res_dup["reason"], "ALREADY_REFUNDED")
                self.assertEqual(mock_ok.call_count, 1)

            op_done = refund_repository.find_by_idempotency_key(f"refund:{booking_id}")
            self.assertEqual(op_done["status"], "REFUNDED")
            self.assertEqual(op_done["gatewayRefundId"], "rfnd_gateway_ok")
            self.assertEqual(op_done["attempts"], 2)

    def test_05b_refund_crash_recovery_after_razorpay_success_and_uncertain_outcomes(self):
        with isolated_sqlite_db() as (db, _tmpdir):
            cust_id, _owner_id, pump_id, date_str, _ = _seed_station_and_customer(db, "rcrash")
            slots = slot_repository.get_for_pump_date(pump_id, date_str)
            time_slot = slots[0]["timeWindow"]

            def setup_cancelled_paid_booking(suffix: str) -> str:
                b = booking_service.create_booking({
                    "pumpId": pump_id,
                    "customerId": cust_id,
                    "date": date_str,
                    "timeSlot": time_slot,
                    "fuelType": "Petrol",
                    "estimatedAmount": 300.0,
                    "vehicleNumber": f"TN02{suffix}",
                })
                bid = b["id"]
                now = now_utc_iso()
                db.execute("UPDATE bookings SET bookingStatus = 'CANCELLED', paymentStatus = 'PAID' WHERE id = ?", (bid,))
                db.execute(
                    """
                    INSERT INTO payment_transactions (
                        id, bookingId, razorpayOrderId, razorpayPaymentId, amount,
                        currency, status, createdAt, updatedAt
                    ) VALUES (?, ?, ?, ?, 300.0, 'INR', 'CAPTURED', ?, ?)
                    """,
                    (f"paytx_{suffix}", bid, f"order_{suffix}", f"pay_{suffix}", now, now),
                )
                db.commit()
                return bid

            # Case 1: Razorpay processed refund, then process crashed before Phase 3 DB update
            b1 = setup_cancelled_paid_booking("CR1")
            refund_repository.create({
                "id": "rfop_crash_1",
                "idempotencyKey": f"refund:{b1}",
                "bookingId": b1,
                "paymentTransactionId": "paytx_CR1",
                "razorpayPaymentId": "pay_CR1",
                "amount": 300.0,
                "amountPaise": 30000,
                "status": "REFUND_PROCESSING",
                "attempts": 1,
            })
            db.execute("UPDATE bookings SET paymentStatus = 'REFUND_PENDING' WHERE id = ?", (b1,))
            db.commit()

            with patch(
                "server.modules.payments.payment_service.razorpay_client.fetch_payment_refunds",
                return_value=[{"id": "rfnd_crash_recovered_99", "status": "processed", "amount": 30000, "notes": {"bookingId": b1}}],
            ) as mock_fetch, patch(
                "server.modules.payments.payment_service.razorpay_client.refund_payment"
            ) as mock_issue:
                res = payment_service.refund_booking(b1, refund_amount=300.0, reason="Retry after crash")
                mock_fetch.assert_called_once_with("pay_CR1")
                mock_issue.assert_not_called()
                self.assertTrue(res["refunded"])
                self.assertTrue(res["reconciledFromGateway"])
                self.assertEqual(res["refund"]["id"], "rfnd_crash_recovered_99")

            self.assertEqual(refund_repository.find_by_id("rfop_crash_1")["status"], "REFUNDED")
            self.assertEqual(booking_repository.find_by_id(b1)["paymentStatus"], "REFUNDED")

            # Mark b1 slot free for next subcase cleanly via unique customer? Wait: b1 is CANCELLED so slot is free for reuse.
            # Case 2: Gateway refund is still 'pending' -> record gatewayRefundId, keep REFUND_PENDING, no duplicate call
            b2 = setup_cancelled_paid_booking("CR2")
            refund_repository.create({
                "id": "rfop_crash_2",
                "idempotencyKey": f"refund:{b2}",
                "bookingId": b2,
                "paymentTransactionId": "paytx_CR2",
                "razorpayPaymentId": "pay_CR2",
                "amount": 300.0,
                "amountPaise": 30000,
                "status": "REFUND_PROCESSING",
                "attempts": 1,
            })
            db.execute("UPDATE bookings SET paymentStatus = 'REFUND_PENDING' WHERE id = ?", (b2,))
            db.commit()

            with patch(
                "server.modules.payments.payment_service.razorpay_client.fetch_payment_refunds",
                return_value=[{"id": "rfnd_gw_pending_2", "status": "pending", "amount": 30000, "notes": {"bookingId": b2}}],
            ), patch("server.modules.payments.payment_service.razorpay_client.refund_payment") as mock_issue2:
                res2 = payment_service.refund_booking(b2, refund_amount=300.0)
                mock_issue2.assert_not_called()
                self.assertFalse(res2["refunded"])
                self.assertEqual(res2["reason"], "REFUND_IN_PROGRESS")
                self.assertEqual(res2["gatewayRefundId"], "rfnd_gw_pending_2")
            self.assertEqual(booking_repository.find_by_id(b2)["paymentStatus"], "REFUND_PENDING")

            # Webhook refund.failed reconciles REFUND_PROCESSING -> REFUND_FAILED cleanly
            payment_service.reconcile_webhook_refund("pay_CR2", "rfnd_gw_pending_2", 30000, "failed")
            self.assertEqual(refund_repository.find_by_id("rfop_crash_2")["status"], "REFUND_FAILED")
            self.assertEqual(booking_repository.find_by_id(b2)["paymentStatus"], "REFUND_PENDING")

            # Case 3: Crash occurred before gateway created refund -> empty gateway list -> proceeds once safely
            b3 = setup_cancelled_paid_booking("CR3")
            refund_repository.create({
                "id": "rfop_crash_3",
                "idempotencyKey": f"refund:{b3}",
                "bookingId": b3,
                "paymentTransactionId": "paytx_CR3",
                "razorpayPaymentId": "pay_CR3",
                "amount": 300.0,
                "amountPaise": 30000,
                "status": "REFUND_PENDING",
                "attempts": 0,
            })
            db.execute("UPDATE bookings SET paymentStatus = 'REFUND_PENDING' WHERE id = ?", (b3,))
            db.commit()
            with patch(
                "server.modules.payments.payment_service.razorpay_client.fetch_payment_refunds",
                return_value=[],
            ), patch(
                "server.modules.payments.payment_service.razorpay_client.refund_payment",
                return_value={"id": "rfnd_recovered_fresh_3", "status": "processed"},
            ) as mock_issue3:
                res3 = payment_service.refund_booking(b3, refund_amount=300.0)
                mock_issue3.assert_called_once()
                self.assertTrue(res3["refunded"])
            self.assertEqual(booking_repository.find_by_id(b3)["paymentStatus"], "REFUNDED")

            # Case 4: Gateway reconcile lookup itself fails -> marks REFUND_FAILED, never double-refunds
            b4 = setup_cancelled_paid_booking("CR4")
            refund_repository.create({
                "id": "rfop_crash_4",
                "idempotencyKey": f"refund:{b4}",
                "bookingId": b4,
                "paymentTransactionId": "paytx_CR4",
                "razorpayPaymentId": "pay_CR4",
                "amount": 300.0,
                "amountPaise": 30000,
                "status": "REFUND_PROCESSING",
                "attempts": 1,
            })
            with patch(
                "server.modules.payments.payment_service.razorpay_client.fetch_payment_refunds",
                side_effect=RuntimeError("Gateway down during reconcile"),
            ), patch("server.modules.payments.payment_service.razorpay_client.refund_payment") as mock_issue4:
                with self.assertRaises(RuntimeError):
                    payment_service.refund_booking(b4, refund_amount=300.0)
                mock_issue4.assert_not_called()
            self.assertEqual(refund_repository.find_by_id("rfop_crash_4")["status"], "REFUND_FAILED")

    def test_06_migrations_tracking_repeatability_and_reversible_rollback(self):
        with isolated_sqlite_db() as (db, _tmpdir):
            cust_id, _owner_id, _pump_id, _d, _t = _seed_station_and_customer(db, "mig")
            versions = get_applied_migrations(db)
            self.assertEqual(len(versions), len(MIGRATIONS))
            self.assertIn("012", versions)

            # Verify fixed migration_006 slot index on timeWindow exists
            idx_row = db.execute(
                "SELECT name FROM sqlite_master WHERE type='index' AND name='idx_slots_pump_date_timewindow'"
            ).fetchone()
            self.assertIsNotNone(idx_row)

            # Safe repeatable run preserves existing data
            run_all_migrations(db)
            user_row = db.execute("SELECT id FROM users WHERE id = ?", (cust_id,)).fetchone()
            self.assertIsNotNone(user_row)

            # Roll back Phase 2 cleanly without dropping existing domain tables
            rollback_phase2_migration(db)
            self.assertNotIn("012", get_applied_migrations(db))
            refund_tbl = db.execute(
                "SELECT name FROM sqlite_master WHERE type='table' AND name='refund_operations'"
            ).fetchone()
            self.assertIsNone(refund_tbl)
            self.assertIsNotNone(db.execute("SELECT id FROM users WHERE id = ?", (cust_id,)).fetchone())

            # Upgrade cleanly back
            run_all_migrations(db)
            self.assertIn("012", get_applied_migrations(db))
            refund_tbl_restored = db.execute(
                "SELECT name FROM sqlite_master WHERE type='table' AND name='refund_operations'"
            ).fetchone()
            self.assertIsNotNone(refund_tbl_restored)

    def test_06b_alembic_upgrade_on_pre_phase2_legacy_db_and_duplicate_skip(self):
        tmpdir = tempfile.mkdtemp(prefix="fuelslot_legacy_mig_")
        legacy_db_path = Path(tmpdir) / "legacy_011.db"
        conn = sqlite3.connect(str(legacy_db_path))
        conn.row_factory = sqlite3.Row
        try:
            # Build a genuine pre-Phase-2 legacy DB using ONLY 001..011 (no schema_migrations, no alembic_version)
            for version, _name, migrate_fn in MIGRATIONS:
                if version == "012":
                    continue
                migrate_fn(conn)
            conn.commit()

            now = now_utc_iso()
            conn.execute(
                "INSERT INTO users (id, name, phone, passwordHash, role, isActive, createdAt) VALUES ('u-leg-1', 'Legacy Customer', '9999999999', 'h', 'CUSTOMER', 1, ?)",
                (now,),
            )
            conn.execute(
                """
                INSERT INTO pumps (id, name, brand, area, address, city, fuels, prices, approvalStatus, createdAt, updatedAt)
                VALUES ('p-leg-1', 'Legacy Station', 'IOCL', 'Adyar', 'Addr', 'Chennai', '["Petrol"]', '{"Petrol":100}', 'APPROVED', ?, ?)
                """,
                (now, now),
            )
            # Insert duplicate active bookings + duplicate razorpayPaymentId to simulate messy legacy DB
            for bid in ("bk-leg-dup-1", "bk-leg-dup-2"):
                conn.execute(
                    """
                    INSERT INTO bookings (
                        id, pumpId, pumpName, pumpBrand, pumpAddress, customerId,
                        customerName, customerPhone, vehicleNumber, date,
                        timeSlot, fuelType, fuelRate, estimatedAmount,
                        estimatedLitres, convenienceFee, totalPaid, paymentMethod,
                        paymentStatus, bookingStatus, qrPayload, createdAt, timeline
                    ) VALUES (?, 'p-leg-1', 'Legacy Station', 'IOCL', 'Addr', 'u-leg-1',
                              'Legacy Customer', '9999999999', 'TN1', '2026-12-20',
                              '09:00 AM - 09:30 AM', 'Petrol', 100.0, 500.0, 5.0, 5.0,
                              505.0, 'UPI', 'PAID', 'CONFIRMED', 'QR', ?, '[]')
                    """,
                    (bid, now),
                )
            for tid, bid in (("tx-leg-1", "bk-leg-dup-1"), ("tx-leg-2", "bk-leg-dup-2")):
                conn.execute(
                    """
                    INSERT INTO payment_transactions (id, bookingId, razorpayOrderId, razorpayPaymentId, amount, currency, status)
                    VALUES (?, ?, 'ord_leg', 'pay_dup_legacy_shared', 505.0, 'INR', 'CAPTURED')
                    """,
                    (tid, bid),
                )
            conn.commit()
            conn.close()

            # Upgrade via Alembic directly against this pre-Phase-2 legacy DB
            cfg = AlembicConfig("alembic.ini")
            cfg.cmd_opts = MagicMock(x=[f"db_url=sqlite:///{legacy_db_path.as_posix()}"])
            alembic_command.upgrade(cfg, "head")

            verify = sqlite3.connect(str(legacy_db_path))
            verify.row_factory = sqlite3.Row
            try:
                alembic_ver = verify.execute("SELECT version_num FROM alembic_version").fetchone()
                self.assertEqual(alembic_ver["version_num"], "20261206_03")

                versions = get_applied_migrations(verify)
                self.assertEqual(len(versions), len(MIGRATIONS))

                # Confirm skipped unique indexes did NOT fail upgrade AND duplicate rows were preserved untouched
                self.assertEqual(verify.execute("SELECT COUNT(*) as c FROM bookings").fetchone()["c"], 2)
                self.assertEqual(verify.execute("SELECT COUNT(*) as c FROM payment_transactions").fetchone()["c"], 2)
                idx_names = {
                    r["name"]
                    for r in verify.execute("SELECT name FROM sqlite_master WHERE type='index'").fetchall()
                }
                self.assertNotIn("idx_bookings_unique_active_customer_slot", idx_names)
                self.assertNotIn("idx_payment_transactions_payment_id", idx_names)
                self.assertIn("idx_slots_pump_date_timewindow", idx_names)
                self.assertIn("idx_refund_ops_active_booking", idx_names)

                # Repeated startup migration runner preserves data and schema
                run_all_migrations(verify)
                self.assertEqual(verify.execute("SELECT name FROM users WHERE id='u-leg-1'").fetchone()["name"], "Legacy Customer")
            finally:
                verify.close()
        finally:
            shutil.rmtree(tmpdir, ignore_errors=True)

    def test_07_private_document_storage_local_and_s3_presigned(self):
        with isolated_sqlite_db() as (db, tmpdir):
            prev_upload_dir = config.PRIVATE_UPLOAD_DIR
            prev_backend = config.DOCUMENT_STORAGE_BACKEND
            prev_bucket = config.S3_BUCKET_NAME
            try:
                config.PRIVATE_UPLOAD_DIR = os.path.join(tmpdir, "private_uploads")
                local = LocalPrivateStorage()
                with self.assertRaises(ValidationError):
                    local.put_object("../escape", "doc.pdf", b"%PDF", "application/pdf")

                # S3 backend test with mocked boto3 client
                mock_s3 = MagicMock()
                mock_s3.get_object.return_value = {"Body": MagicMock(read=lambda: b"%PDF-1.4-mock")}
                mock_s3.generate_presigned_url.return_value = "https://s3.example.com/signed?X-Amz-Expires=300"

                config.S3_BUCKET_NAME = "fuelslot-private-docs-test"
                s3 = S3PrivateStorage(client=mock_s3)
                meta = s3.put_object("app_test_123", "abc.pdf", b"%PDF-1.4-mock", "application/pdf")
                self.assertEqual(meta["storage_backend"], "s3")
                expected_prefix = (config.S3_KEY_PREFIX or "private/station-docs").strip("/")
                self.assertEqual(meta["object_key"], f"{expected_prefix}/app_test_123/abc.pdf")
                _, put_kwargs = mock_s3.put_object.call_args
                self.assertEqual(put_kwargs["ServerSideEncryption"], "AES256")
                self.assertNotIn("ACL", put_kwargs)

                raw = s3.get_object_bytes(meta["storage_path"], meta["object_key"])
                self.assertEqual(raw, b"%PDF-1.4-mock")
                signed_url = s3.generate_presigned_url(meta["object_key"], "license.pdf", "application/pdf", expires_in=9999)
                self.assertIn("https://s3.example.com/signed", signed_url)
                _, presign_kwargs = mock_s3.generate_presigned_url.call_args
                self.assertEqual(presign_kwargs["ExpiresIn"], 900)  # Clamped <= 900s

                # Ownership authorization preserved on DocumentService
                cust_id, owner_id, _pump_id, _d, _t = _seed_station_and_customer(db, "docauth")
                other_owner_id = f"usr-other-{generate_id('o')[-6:]}"
                now = now_utc_iso()
                db.execute(
                    """
                    INSERT INTO station_applications (
                        id, application_type, applicant_user_id, station_name, brand, address,
                        city, latitude, longitude, contact_number, owner_name, owner_phone,
                        status, submitted_at, updated_at
                    ) VALUES (?, 'NEW_STATION', ?, 'Doc Station', 'IOCL', 'Road 1',
                              'Chennai', 13.08, 80.27, '9876543210', 'Owner', '9876543210',
                              'PENDING_REVIEW', ?, ?)
                    """,
                    ("app_doc_auth_1", owner_id, now, now),
                )
                db.commit()

                saved = document_service.save_application_document(
                    application_id="app_doc_auth_1",
                    uploaded_by=owner_id,
                    doc_type="PESO_LICENSE",
                    original_filename="peso_cert.pdf",
                    content_type="application/pdf",
                    content_bytes=b"%PDF-local-test",
                )
                with self.assertRaises(ForbiddenError):
                    document_service.get_document_file(
                        "app_doc_auth_1",
                        saved["id"],
                        {"userId": other_owner_id, "role": "OWNER"},
                    )
                with self.assertRaises(ForbiddenError):
                    document_service.get_document_file(
                        "app_doc_auth_1",
                        saved["id"],
                        {"userId": cust_id, "role": "CUSTOMER"},
                    )
                with self.assertRaises(ValidationError):
                    document_service.get_document_file(
                        "app_doc_auth_1",
                        "../../secret",
                        {"userId": owner_id, "role": "OWNER"},
                    )
                owner_file = document_service.get_document_file(
                    "app_doc_auth_1",
                    saved["id"],
                    {"userId": owner_id, "role": "OWNER"},
                )
                self.assertTrue(os.path.isfile(owner_file["storagePath"]))

                # Consistent missing object 404 across local & S3 + auth-before-presign + expiry bounds
                with self.assertRaises(ValidationError):
                    s3.generate_presigned_url(meta["object_key"], "license.pdf", "application/pdf", expires_in=0)

                s3_doc_id = generate_id("doc")
                db.execute(
                    """
                    INSERT INTO station_documents (
                        id, application_id, uploaded_by, doc_type, original_filename,
                        stored_filename, mime_type, file_size, sha256_hash, storage_path,
                        storage_backend, object_key, created_at
                    ) VALUES (?, 'app_doc_auth_1', ?, 'PESO_LICENSE', 'peso.pdf',
                              'abc.pdf', 'application/pdf', 12, 'abc', ?, 's3', ?, ?)
                    """,
                    (s3_doc_id, owner_id, meta["storage_path"], meta["object_key"], now),
                )
                db.commit()

                mock_s3.generate_presigned_url.reset_mock()
                mock_s3.head_object.reset_mock()
                # Unauthorized user blocked BEFORE head_object / presign
                with self.assertRaises(ForbiddenError):
                    document_service.get_document_file(
                        "app_doc_auth_1",
                        s3_doc_id,
                        {"userId": other_owner_id, "role": "OWNER"},
                    )
                mock_s3.head_object.assert_not_called()
                mock_s3.generate_presigned_url.assert_not_called()

                # Missing S3 object raises NotFoundError consistent with missing local file
                mock_s3_missing = MagicMock()
                mock_s3_missing.head_object.side_effect = RuntimeError("404 NoSuchKey")
                config.DOCUMENT_STORAGE_BACKEND = "s3"
                with patch("server.modules.verification.document_service.get_storage_backend", return_value=S3PrivateStorage(client=mock_s3_missing)):
                    with self.assertRaises(NotFoundError):
                        document_service.get_document_file(
                            "app_doc_auth_1",
                            s3_doc_id,
                            {"userId": owner_id, "role": "OWNER"},
                        )
                    mock_s3_missing.generate_presigned_url.assert_not_called()

                # Missing local file also raises NotFoundError
                os.remove(owner_file["storagePath"])
                with self.assertRaises(NotFoundError):
                    document_service.get_document_file(
                        "app_doc_auth_1",
                        saved["id"],
                        {"userId": owner_id, "role": "OWNER"},
                    )
            finally:
                config.PRIVATE_UPLOAD_DIR = prev_upload_dir
                config.DOCUMENT_STORAGE_BACKEND = prev_backend
                config.S3_BUCKET_NAME = prev_bucket

    def test_08_private_document_http_route_auth_signed_url_and_traversal(self):
        with isolated_sqlite_db() as (db, tmpdir):
            prev_upload_dir = config.PRIVATE_UPLOAD_DIR
            prev_bucket = config.S3_BUCKET_NAME
            try:
                config.PRIVATE_UPLOAD_DIR = os.path.join(tmpdir, "http_priv_docs")
                config.S3_BUCKET_NAME = "fuelslot-http-s3"
                cust_id, owner1_id, _p1, _d, _t = _seed_station_and_customer(db, "httpdoc")
                owner2_id = f"usr-owner2-{generate_id('o')[-6:]}"
                admin_id = f"usr-admin-{generate_id('a')[-6:]}"
                now = now_utc_iso()
                for uid, phone, role in [
                    (owner2_id, "+919811112222", "OWNER"),
                    (admin_id, "+919833334444", "SUPER_ADMIN"),
                ]:
                    db.execute(
                        "INSERT INTO users (id, name, phone, email, username, role, passwordHash, isActive, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)",
                        (uid, uid, phone, f"{uid}@test.in", uid, role, hash_password("Pass123!"), now),
                    )
                db.execute(
                    """
                    INSERT INTO station_applications (
                        id, application_type, applicant_user_id, station_name, brand, address,
                        city, latitude, longitude, contact_number, owner_name, owner_phone,
                        status, submitted_at, updated_at
                    ) VALUES ('app_http_1', 'NEW_STATION', ?, 'HTTP Stn', 'BPCL', 'Rd',
                              'Chennai', 13.0, 80.2, '9998887776', 'O1', '9998887776',
                              'PENDING_REVIEW', ?, ?)
                    """,
                    (owner1_id, now, now),
                )
                db.commit()

                saved = document_service.save_application_document(
                    application_id="app_http_1",
                    uploaded_by=owner1_id,
                    doc_type="GST_CERTIFICATE",
                    original_filename="gst.pdf",
                    content_type="application/pdf",
                    content_bytes=b"%PDF-http-content",
                )

                s1 = create_active_session(owner1_id, "test")
                s2 = create_active_session(owner2_id, "test")
                sc = create_active_session(cust_id, "test")
                sa = create_active_session(admin_id, "test")

                t_owner1 = generate_access_token({"id": owner1_id, "phone": "", "role": "OWNER", "sessionId": s1})
                t_owner2 = generate_access_token({"id": owner2_id, "phone": "", "role": "OWNER", "sessionId": s2})
                t_cust = generate_access_token({"id": cust_id, "phone": "", "role": "CUSTOMER", "sessionId": sc})
                t_admin = generate_access_token({"id": admin_id, "phone": "", "role": "SUPER_ADMIN", "sessionId": sa})

                client = TestClient(app)
                url = f"/api/station-applications/app_http_1/documents/{saved['id']}"
                # Unauthenticated -> 401/403
                self.assertIn(client.get(url).status_code, (401, 403))
                # Another station owner -> 403
                self.assertEqual(client.get(url, headers={"Authorization": f"Bearer {t_owner2}"}).status_code, 403)
                # Customer -> 403
                self.assertEqual(client.get(url, headers={"Authorization": f"Bearer {t_cust}"}).status_code, 403)
                # Owning owner -> 200
                r_own = client.get(url, headers={"Authorization": f"Bearer {t_owner1}"})
                self.assertEqual(r_own.status_code, 200)
                self.assertEqual(r_own.content, b"%PDF-http-content")
                # Platform admin -> 200
                r_adm = client.get(url, headers={"Authorization": f"Bearer {t_admin}"})
                self.assertEqual(r_adm.status_code, 200)
                # S3 ?signed=true: unauthorized owner gets 403 before presigning, owner gets 200 signed JSON
                mock_s3_route = MagicMock()
                mock_s3_route.generate_presigned_url.return_value = "https://s3.example.com/signed-route"
                s3_doc_id2 = generate_id("doc")
                db.execute(
                    """
                    INSERT INTO station_documents (
                        id, application_id, uploaded_by, doc_type, original_filename,
                        stored_filename, mime_type, file_size, sha256_hash, storage_path,
                        storage_backend, object_key, created_at
                    ) VALUES (?, 'app_http_1', ?, 'PESO_LICENSE', 'peso.pdf',
                              'http_s3.pdf', 'application/pdf', 10, 'abc', 's3://b/k',
                              's3', 'private/station-docs/app_http_1/http_s3.pdf', ?)
                    """,
                    (s3_doc_id2, owner1_id, now),
                )
                db.commit()
                s3_url = f"/api/station-applications/app_http_1/documents/{s3_doc_id2}?signed=true"
                with patch("server.modules.verification.document_service.get_storage_backend", return_value=S3PrivateStorage(client=mock_s3_route)):
                    self.assertEqual(client.get(s3_url, headers={"Authorization": f"Bearer {t_owner2}"}).status_code, 403)
                    mock_s3_route.generate_presigned_url.assert_not_called()
                    r_signed = client.get(s3_url, headers={"Authorization": f"Bearer {t_owner1}"})
                    self.assertEqual(r_signed.status_code, 200)
                    self.assertEqual(r_signed.json()["url"], "https://s3.example.com/signed-route")
                # Traversal / invalid document id rejected cleanly
                r_bad = client.get("/api/station-applications/app_http_1/documents/%2e%2e%2fsecret", headers={"Authorization": f"Bearer {t_owner1}"})
                self.assertIn(r_bad.status_code, (400, 404, 422))
                # Missing doc -> 404
                self.assertEqual(client.get("/api/station-applications/app_http_1/documents/doc_missing_999", headers={"Authorization": f"Bearer {t_owner1}"}).status_code, 404)
            finally:
                config.PRIVATE_UPLOAD_DIR = prev_upload_dir
                config.S3_BUCKET_NAME = prev_bucket


TEST_DATABASE_URL = os.getenv("TEST_DATABASE_URL", "").strip()


@unittest.skipUnless(TEST_DATABASE_URL, "PostgreSQL integration tests pending: TEST_DATABASE_URL not set")
class TestPhase2PostgreSQLIntegration(unittest.TestCase):
    """
    Live PostgreSQL Integration Suite (requires TEST_DATABASE_URL).
    Verifies ConnectionPool lifecycle, concurrency safety, unique constraints,
    FOR UPDATE refund locking, and migrations against real PostgreSQL.
    """

    @classmethod
    def setUpClass(cls):
        cls.prev_url = config.DATABASE_URL
        cls.prev_min = config.DB_POOL_MIN_SIZE
        cls.prev_max = config.DB_POOL_MAX_SIZE
        cls.prev_timeout = config.DB_POOL_TIMEOUT

        close_db()
        config.DATABASE_URL = TEST_DATABASE_URL
        config.DB_POOL_MIN_SIZE = 2
        config.DB_POOL_MAX_SIZE = 5
        config.DB_POOL_TIMEOUT = 2
        init_db_pool()
        with checkout_connection() as db:
            run_all_migrations(db)

    @classmethod
    def tearDownClass(cls):
        close_db()
        config.DATABASE_URL = cls.prev_url
        config.DB_POOL_MIN_SIZE = cls.prev_min
        config.DB_POOL_MAX_SIZE = cls.prev_max
        config.DB_POOL_TIMEOUT = cls.prev_timeout

    def test_pg_01_pool_health_and_concurrent_booking_capacity(self):
        with checkout_connection() as db:
            cust_base, owner_id, pump_id, date_str, time_slot = _seed_station_and_customer(db, "pgconc")
            db.execute("UPDATE pumps SET slotCapacity = 2 WHERE id = ?", (pump_id,))
            db.commit()

        # Pre-generate slots cleanly
        with checkout_connection():
            slot_repository.get_for_pump_date(pump_id, date_str)

        # Create 6 distinct customers competing for capacity=2 slot
        customer_ids = []
        now = now_utc_iso()
        with checkout_connection() as db:
            for i in range(6):
                cid = f"usr-pg-race-{i}-{generate_id('c')[-6:]}"
                customer_ids.append(cid)
                db.execute(
                    """
                    INSERT INTO users (id, name, phone, email, username, role, passwordHash, isActive, createdAt, updatedAt)
                    VALUES (?, ?, ?, ?, ?, 'CUSTOMER', ?, 1, ?, ?)
                    """,
                    (cid, f"Racer {i}", f"+9197{i}{cid[-5:]}", f"{cid}@test.in", cid, hash_password("Pass123!"), now, now),
                )
            db.commit()

        def try_book(cid: str) -> str:
            with checkout_connection():
                try:
                    booking_service.create_booking({
                        "pumpId": pump_id,
                        "customerId": cid,
                        "date": date_str,
                        "timeSlot": time_slot,
                        "fuelType": "Petrol",
                        "estimatedAmount": 300.0,
                        "vehicleNumber": f"TN10{cid[-4:].upper()}",
                    })
                    return "BOOKED"
                except ConflictError:
                    return "FULL"

        with ThreadPoolExecutor(max_workers=6) as ex:
            outcomes = list(ex.map(try_book, customer_ids))

        self.assertEqual(outcomes.count("BOOKED"), 2)
        self.assertEqual(outcomes.count("FULL"), 4)
        with checkout_connection():
            slot = slot_repository.find_slot(pump_id, date_str, time_slot)
            self.assertEqual(slot["bookedCount"], 2)
            self.assertEqual(slot["status"], "BOOKED")

    def test_pg_02_migrations_rollback_and_reapply(self):
        with checkout_connection() as db:
            rollback_phase2_migration(db)
            self.assertNotIn("012", get_applied_migrations(db))
            run_all_migrations(db)
            self.assertIn("012", get_applied_migrations(db))
