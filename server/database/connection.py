# server/database/connection.py — Dual SQLite & PostgreSQL Database Engine
from contextlib import contextmanager
from datetime import datetime, timezone
import os
import re
import sqlite3
import threading
import time
from typing import Any, Generator, Optional
from server.config import config
from server.utils.logger import create_logger

log = create_logger("Database")

_local = threading.local()
_all_connections: list[Any] = []
_conns_lock = threading.Lock()
_wal_initialized = False

# Canonical camelCase column registry so PostgreSQL lowercase dict_row keys match SQLite rows.
_CANONICAL_COLUMNS = [
    "pumpId", "pumpName", "pumpBrand", "pumpAddress", "customerId", "customerName",
    "customerPhone", "vehicleNumber", "timeSlot", "fuelType", "fuelRate",
    "estimatedAmount", "estimatedLitres", "convenienceFee", "totalPaid",
    "paymentMethod", "paymentStatus", "bookingStatus", "qrPayload", "qrTokenHash",
    "qrRedeemedAt", "qrRedeemedBy", "createdAt", "updatedAt", "expiresAt",
    "actualAmount", "actualLitres", "refundAmount", "completedAt", "attendantName",
    "invoiceNumber", "razorpayOrderId", "razorpayPaymentId", "razorpaySignature",
    "refundId", "refundStatus", "errorCode", "errorDescription", "webhookVerified",
    "bookingId", "userId", "passwordHash", "avatarUrl", "isActive", "lastLoginAt",
    "current_session_id", "last_login_at", "login_device", "deviceInfo", "ipAddress",
    "expiresAt", "distanceKm", "totalReviews", "isOpen", "openHours",
    "availableSlotsCount", "approxServiceTime", "imageUrl", "approvalStatus",
    "ownerId", "businessDetails", "submittedAt", "reviewedAt", "rejectionReason",
    "slotCapacity", "timeWindow", "slotGroup", "bookedCount", "assignedDispenser",
    "invitedBy", "totalOrders", "grossAmount", "platformFee", "netPayout",
    "payoutUtr", "fuelProductId", "productName", "productBrand", "fuelCategory",
    "priceId", "pricePerUnit", "sourceReference", "effectiveFrom", "effectiveUntil",
    "verifiedAt", "isIndicative", "oldPrice", "newPrice", "changedBy", "changedAt",
    "capturedAt", "oldValue", "newValue", "transactionId", "entryType",
    "accountFrom", "accountTo", "amountPaise", "event_type", "aggregate_type",
    "aggregate_id", "processedAt", "requestPath", "requestHash", "statusCode",
    "responseBody", "phoneDigits", "otpHash", "expiresAtEpoch", "attempts",
    "maxAttempts", "resendAvailableAt", "consumedAt", "eventId", "eventType",
    "orderId", "paymentId", "receivedAt", "businessName", "gstin", "licenseNumber",
    "documentsJson", "submittedBy", "reviewedBy", "reviewNotes", "createdAtIso",
]
_LOWER_TO_CANONICAL = {col.lower(): col for col in _CANONICAL_COLUMNS}


def _canonicalize_row(data: dict[str, Any]) -> dict[str, Any]:
    return {_LOWER_TO_CANONICAL.get(k.lower(), k): v for k, v in data.items()}


def _translate_sql_for_postgres(sql: str) -> str:
    """Translates compatible SQLite syntax idioms into PostgreSQL syntax."""
    translated = sql
    translated = re.sub(r"datetime\s*\(\s*'now'\s*\)", "CURRENT_TIMESTAMP", translated, flags=re.IGNORECASE)
    translated = re.sub(r"\s+COLLATE\s+NOCASE\b", "", translated, flags=re.IGNORECASE)

    # Translate `INSERT OR IGNORE INTO table ... VALUES (...)` -> `INSERT INTO table ... VALUES (...) ON CONFLICT DO NOTHING`
    if re.search(r"INSERT\s+OR\s+IGNORE\s+INTO", translated, flags=re.IGNORECASE):
        translated = re.sub(r"INSERT\s+OR\s+IGNORE\s+INTO", "INSERT INTO", translated, flags=re.IGNORECASE)
        if "ON CONFLICT" not in translated.upper():
            translated = translated.rstrip().rstrip(";") + " ON CONFLICT DO NOTHING"

    return translated


def get_db_path() -> str:
    path = config.DB_PATH
    if not os.path.isabs(path):
        path = os.path.abspath(os.path.join(os.getcwd(), path))
    return path


class PostgresRow:
    """Wrapper providing case-insensitive, sqlite3.Row-compatible dict/index access."""
    def __init__(self, data: dict[str, Any]):
        self._data = _canonicalize_row(data)
        self._lower_map = {k.lower(): k for k in self._data}

    def __getitem__(self, key: Any) -> Any:
        if isinstance(key, int):
            return list(self._data.values())[key]
        if key in self._data:
            return self._data[key]
        canonical = self._lower_map.get(str(key).lower())
        if canonical is not None:
            return self._data[canonical]
        raise KeyError(key)

    def get(self, key: str, default: Any = None) -> Any:
        if key in self._data:
            return self._data[key]
        canonical = self._lower_map.get(str(key).lower())
        if canonical is not None:
            return self._data[canonical]
        return default

    def keys(self):
        return self._data.keys()

    def values(self):
        return self._data.values()

    def items(self):
        return self._data.items()

    def __iter__(self):
        return iter(self._data)

    def __len__(self):
        return len(self._data)

    def __contains__(self, key: Any) -> bool:
        return key in self._data or str(key).lower() in self._lower_map


class PostgresCursorWrapper:
    """Wraps cursor results to produce dict-compatible rows."""
    def __init__(self, raw_cursor: Any, synthetic_rows: Optional[list[dict[str, Any]]] = None):
        self._raw = raw_cursor
        self._synthetic_rows = [PostgresRow(r) for r in synthetic_rows] if synthetic_rows is not None else None
        self._synthetic_idx = 0

    def fetchone(self) -> Optional[PostgresRow]:
        if self._synthetic_rows is not None:
            if self._synthetic_idx >= len(self._synthetic_rows):
                return None
            row = self._synthetic_rows[self._synthetic_idx]
            self._synthetic_idx += 1
            return row

        row = self._raw.fetchone()
        if row is None:
            return None
        if hasattr(row, "_mapping"):
            return PostgresRow(dict(row._mapping))
        if isinstance(row, dict):
            return PostgresRow(row)
        return row

    def fetchall(self) -> list[PostgresRow]:
        if self._synthetic_rows is not None:
            rows = self._synthetic_rows[self._synthetic_idx:]
            self._synthetic_idx = len(self._synthetic_rows)
            return rows

        rows = self._raw.fetchall()
        result = []
        for r in rows:
            if hasattr(r, "_mapping"):
                result.append(PostgresRow(dict(r._mapping)))
            elif isinstance(r, dict):
                result.append(PostgresRow(r))
            else:
                result.append(r)
        return result

    @property
    def rowcount(self) -> int:
        if self._synthetic_rows is not None:
            return len(self._synthetic_rows)
        return getattr(self._raw, "rowcount", -1)


class PostgresConnectionWrapper:
    """Adapter ensuring identical interface between SQLite and PostgreSQL."""
    def __init__(self, raw_conn: Any):
        self._conn = raw_conn

    def _prepare_sql(self, sql: str, params: Any = None) -> str:
        formatted_sql = _translate_sql_for_postgres(sql)
        if params is not None and "?" in formatted_sql:
            formatted_sql = re.sub(r"\?", "%s", formatted_sql)
        return formatted_sql

    def execute(self, sql: str, params: Any = None) -> PostgresCursorWrapper:
        pragma_match = re.match(r"^\s*PRAGMA\s+table_info\s*\(\s*([A-Za-z0-9_]+)\s*\)\s*;?\s*$", sql, flags=re.IGNORECASE)
        if pragma_match:
            table_name = pragma_match.group(1).lower()
            cur = self._conn.cursor()
            cur.execute(
                """
                SELECT ordinal_position - 1 AS cid, column_name AS name, data_type AS type
                FROM information_schema.columns
                WHERE table_schema = current_schema() AND table_name = %s
                ORDER BY ordinal_position ASC
                """,
                (table_name,),
            )
            raw_rows = cur.fetchall()
            synthetic = []
            for r in raw_rows:
                row_dict = dict(r._mapping) if hasattr(r, "_mapping") else dict(r)
                col_name = row_dict.get("name", "")
                canonical_name = _LOWER_TO_CANONICAL.get(str(col_name).lower(), col_name)
                synthetic.append({
                    "cid": row_dict.get("cid", 0),
                    "name": canonical_name,
                    "type": row_dict.get("type", "text"),
                })
            return PostgresCursorWrapper(cur, synthetic_rows=synthetic)

        formatted_sql = self._prepare_sql(sql, params)
        cur = self._conn.cursor()
        if params is not None:
            if isinstance(params, (list, tuple, dict)):
                cur.execute(formatted_sql, params)
            else:
                cur.execute(formatted_sql, (params,))
        else:
            cur.execute(formatted_sql)
        return PostgresCursorWrapper(cur)

    def executemany(self, sql: str, seq_of_params: list[Any]) -> PostgresCursorWrapper:
        formatted_sql = self._prepare_sql(sql, seq_of_params[0] if seq_of_params else None)
        cur = self._conn.cursor()
        cur.executemany(formatted_sql, seq_of_params)
        return PostgresCursorWrapper(cur)

    def executescript(self, sql_script: str) -> None:
        translated = _translate_sql_for_postgres(sql_script)
        statements = [stmt.strip() for stmt in translated.split(";") if stmt.strip()]
        cur = self._conn.cursor()
        for stmt in statements:
            cur.execute(stmt)
        self.commit()

    def commit(self) -> None:
        if hasattr(self._conn, "commit"):
            self._conn.commit()

    def rollback(self) -> None:
        if hasattr(self._conn, "rollback"):
            self._conn.rollback()

    def close(self) -> None:
        if hasattr(self._conn, "close"):
            self._conn.close()


def _init_postgres_connection():
    """Initializes a PostgreSQL connection using psycopg or psycopg2."""
    try:
        import psycopg
        from psycopg.rows import dict_row

        # Clean URL format if needed
        conn_str = config.DATABASE_URL
        if conn_str.startswith("postgresql+psycopg://"):
            conn_str = conn_str.replace("postgresql+psycopg://", "postgresql://")

        raw_conn = psycopg.connect(
            conn_str,
            row_factory=dict_row,
            autocommit=False,
            connect_timeout=config.DB_POOL_TIMEOUT,
        )
        return PostgresConnectionWrapper(raw_conn)
    except ImportError:
        try:
            import psycopg2
            import psycopg2.extras

            conn_str = config.DATABASE_URL
            if conn_str.startswith("postgresql+psycopg://"):
                conn_str = conn_str.replace("postgresql+psycopg://", "postgresql://")

            raw_conn = psycopg2.connect(
                conn_str,
                cursor_factory=psycopg2.extras.RealDictCursor,
                connect_timeout=config.DB_POOL_TIMEOUT,
            )
            return PostgresConnectionWrapper(raw_conn)
        except Exception as e:
            log.error(f"PostgreSQL connection initialization failed: {e}")
            raise


def _init_sqlite_connection() -> sqlite3.Connection:
    """Initializes a high-concurrency SQLite connection."""
    global _wal_initialized
    db_path = get_db_path()
    os.makedirs(os.path.dirname(db_path), exist_ok=True)
    conn = sqlite3.connect(db_path, timeout=30.0, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA busy_timeout = 30000")
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA synchronous = NORMAL")
    if not _wal_initialized:
        try:
            conn.execute("PRAGMA journal_mode = WAL")
            _wal_initialized = True
        except Exception:
            pass
    return conn


def now_utc_iso() -> str:
    """Returns canonical UTC ISO-8601 timestamp string."""
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def row_lock_clause() -> str:
    """Returns FOR UPDATE clause on PostgreSQL for row-level locking."""
    return " FOR UPDATE" if config.is_postgres else ""


def get_db() -> Any:
    """Returns a thread-local database connection (SQLite or PostgreSQL)."""
    conn = getattr(_local, "conn", None)
    if conn is not None and config.is_postgres:
        # Verify pooled PG connection is still healthy and not left in aborted txn state
        try:
            raw = getattr(conn, "_conn", None)
            if raw is not None and getattr(raw, "closed", 0):
                conn = None
            else:
                conn.execute("SELECT 1").fetchone()
        except Exception:
            try:
                conn.rollback()
            except Exception:
                conn = None

    if conn is None:
        if config.is_postgres:
            conn = _init_postgres_connection()
            log.info("Initialized PostgreSQL pooled connection")
        else:
            conn = _init_sqlite_connection()

        _local.conn = conn
        with _conns_lock:
            _all_connections.append(conn)

    return _local.conn


def close_db() -> None:
    """Closes all active database connections."""
    with _conns_lock:
        for c in _all_connections:
            try:
                c.close()
            except Exception:
                pass
        _all_connections.clear()
    if hasattr(_local, "conn"):
        _local.conn = None
    log.info("Database connections closed")


def check_db_health() -> tuple[bool, float, str]:
    """Tests connectivity and latency to the authoritative database."""
    start = time.perf_counter()
    try:
        db = get_db()
        cursor = db.execute("SELECT 1")
        cursor.fetchone()
        latency_ms = round((time.perf_counter() - start) * 1000, 2)
        engine_type = "PostgreSQL" if config.is_postgres else "SQLite (WAL)"
        return True, latency_ms, f"{engine_type} connected"
    except Exception as exc:
        latency_ms = round((time.perf_counter() - start) * 1000, 2)
        return False, latency_ms, str(exc)


@contextmanager
def transaction(immediate: bool = False) -> Generator[Any, None, None]:
    """Context manager for atomic database transactions with rollback on error."""
    db = get_db()
    if immediate and not config.is_postgres:
        try:
            db.execute("BEGIN IMMEDIATE")
        except sqlite3.OperationalError:
            pass
    try:
        yield db
        db.commit()
    except Exception as exc:
        try:
            db.rollback()
        except Exception:
            pass
        log.error(f"Transaction rolled back due to error: {exc}")
        raise
