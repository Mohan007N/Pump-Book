# server/database/connection.py — Bounded PostgreSQL ConnectionPool + Dual SQLite Engine
from contextlib import contextmanager
from contextvars import ContextVar
from datetime import datetime, timezone
import os
import re
import sqlite3
import threading
import time
from typing import Any, Generator, Optional

from server.config import config
from server.utils.errors import ServiceUnavailableError
from server.utils.logger import create_logger

log = create_logger("Database")

_local = threading.local()
_all_connections: list[Any] = []
_conns_lock = threading.Lock()
_wal_initialized = False

_pg_pool: Any = None
_pool_lock = threading.Lock()

# Request / checkout-scoped DB holder (ensures pooled PG connections are returned after each scope)
_scoped_db_var: ContextVar[Optional[Any]] = ContextVar("fuelslot_scoped_db", default=None)
_txn_depth_var: ContextVar[int] = ContextVar("fuelslot_txn_depth", default=0)

# Canonical camelCase column registry so PostgreSQL lowercase dict_row keys match SQLite rows.
_CANONICAL_COLUMNS = [
    "pumpId", "pumpName", "pumpBrand", "pumpAddress", "customerId", "customerName",
    "customerPhone", "vehicleNumber", "vehicleType", "slotBay", "timeSlot", "fuelType",
    "fuelRate", "estimatedAmount", "estimatedLitres", "convenienceFee", "totalPaid",
    "paymentMethod", "paymentStatus", "bookingStatus", "qrPayload", "qrTokenHash",
    "qrRedeemedAt", "qrRedeemedBy", "createdAt", "updatedAt", "expiresAt",
    "actualAmount", "actualLitres", "refundAmount", "completedAt", "attendantName",
    "invoiceNumber", "razorpayOrderId", "razorpayPaymentId", "razorpaySignature",
    "refundId", "refundStatus", "errorCode", "errorDescription", "errorMessage",
    "webhookVerified", "bookingId", "userId", "passwordHash", "avatarUrl", "isActive",
    "lastLoginAt", "current_session_id", "last_login_at", "login_device", "deviceInfo",
    "ipAddress", "distanceKm", "totalReviews", "isOpen", "openHours",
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
    "googlePlaceId", "district", "pincode", "contactEmail", "ownerName", "ownerPhone",
    "applicationId", "isVerifiedPartner", "suspendedAt", "suspensionReason",
    "idempotencyKey", "paymentTransactionId", "gatewayRefundId",
]
_LOWER_TO_CANONICAL = {col.lower(): col for col in _CANONICAL_COLUMNS}


def _canonicalize_row(data: dict[str, Any]) -> dict[str, Any]:
    return {_LOWER_TO_CANONICAL.get(k.lower(), k): v for k, v in data.items()}


def _translate_sql_for_postgres(sql: str) -> str:
    """Translates compatible SQLite syntax idioms into PostgreSQL syntax."""
    translated = sql
    translated = re.sub(r"datetime\s*\(\s*'now'\s*\)", "CURRENT_TIMESTAMP", translated, flags=re.IGNORECASE)
    translated = re.sub(r"\s+COLLATE\s+NOCASE\b", "", translated, flags=re.IGNORECASE)
    translated = re.sub(r"\bMAX\s*\(\s*0\s*,", "GREATEST(0,", translated, flags=re.IGNORECASE)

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
    """Adapter ensuring identical interface between SQLite and PostgreSQL pooled connections."""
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
        if _txn_depth_var.get() > 0:
            return
        if hasattr(self._conn, "commit"):
            self._conn.commit()

    def force_commit(self) -> None:
        if hasattr(self._conn, "commit"):
            self._conn.commit()

    def rollback(self) -> None:
        if hasattr(self._conn, "rollback"):
            self._conn.rollback()

    def close(self) -> None:
        if hasattr(self._conn, "close"):
            self._conn.close()


class _TxnAwareConnectionProxy:
    """
    Lightweight proxy used inside `transaction()` so repository calls to `db.commit()`
    are deferred until the outermost transaction commits atomically.
    """
    def __init__(self, inner: Any):
        self._inner = inner

    def execute(self, sql: str, params: Any = None) -> Any:
        return self._inner.execute(sql, params) if params is not None else self._inner.execute(sql)

    def executemany(self, sql: str, seq_of_params: list[Any]) -> Any:
        return self._inner.executemany(sql, seq_of_params)

    def executescript(self, sql_script: str) -> Any:
        return self._inner.executescript(sql_script)

    def commit(self) -> None:
        # Commit is managed by the enclosing transaction() context manager
        return

    def rollback(self) -> None:
        if hasattr(self._inner, "rollback"):
            self._inner.rollback()

    def close(self) -> None:
        return

    def __getattr__(self, item: str) -> Any:
        return getattr(self._inner, item)


def _normalize_pg_conninfo() -> str:
    conn_str = config.DATABASE_URL
    if conn_str.startswith("postgresql+psycopg://"):
        conn_str = conn_str.replace("postgresql+psycopg://", "postgresql://", 1)
    return conn_str


def init_db_pool() -> Any:
    """Initialize bounded PostgreSQL ConnectionPool using psycopg_pool."""
    global _pg_pool
    if not config.is_postgres:
        return None
    if _pg_pool is not None:
        return _pg_pool

    with _pool_lock:
        if _pg_pool is not None:
            return _pg_pool

        from psycopg.rows import dict_row
        from psycopg_pool import ConnectionPool

        conninfo = _normalize_pg_conninfo()
        min_size = max(1, int(config.DB_POOL_MIN_SIZE))
        max_size = max(min_size, int(config.DB_POOL_MAX_SIZE))
        timeout = max(1.0, float(config.DB_POOL_TIMEOUT))

        pool = ConnectionPool(
            conninfo=conninfo,
            min_size=min_size,
            max_size=max_size,
            timeout=timeout,
            max_waiting=int(config.DB_POOL_MAX_WAITING),
            max_lifetime=float(config.DB_POOL_RECYCLE),
            max_idle=float(config.DB_POOL_MAX_IDLE),
            check=ConnectionPool.check_connection,
            open=True,
            kwargs={
                "row_factory": dict_row,
                "autocommit": False,
                "connect_timeout": max(2, int(timeout)),
            },
            name="fuelslot_pg_pool",
        )
        pool.wait(timeout=timeout)
        _pg_pool = pool
        log.info(
            "Initialized bounded PostgreSQL ConnectionPool",
            {"minSize": min_size, "maxSize": max_size, "timeout": timeout},
        )
        return _pg_pool


def close_db_pool() -> None:
    """Gracefully shut down the PostgreSQL ConnectionPool."""
    global _pg_pool
    with _pool_lock:
        if _pg_pool is not None:
            try:
                _pg_pool.close(timeout=5.0)
            except Exception as exc:
                log.warn(f"Note closing PostgreSQL pool: {exc}")
            finally:
                _pg_pool = None
            log.info("PostgreSQL ConnectionPool closed")


def get_pool_stats() -> dict[str, Any]:
    """Return runtime database pool statistics without fabricating live metrics."""
    if not config.is_postgres:
        return {
            "engine": "SQLite (WAL)",
            "pooled": False,
            "configuredMinSize": config.DB_POOL_MIN_SIZE,
            "configuredMaxSize": config.DB_POOL_MAX_SIZE,
        }
    if _pg_pool is None:
        return {
            "engine": "PostgreSQL",
            "pooled": True,
            "initialized": False,
            "configuredMinSize": config.DB_POOL_MIN_SIZE,
            "configuredMaxSize": config.DB_POOL_MAX_SIZE,
        }
    try:
        stats = _pg_pool.get_stats()
    except Exception:
        stats = {}
    return {
        "engine": "PostgreSQL",
        "pooled": True,
        "initialized": True,
        "minSize": getattr(_pg_pool, "min_size", config.DB_POOL_MIN_SIZE),
        "maxSize": getattr(_pg_pool, "max_size", config.DB_POOL_MAX_SIZE),
        "stats": stats,
    }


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


class _RequestScopeHolder:
    """Manages lazy checkout and guaranteed check-in for one request/scope."""
    def __init__(self):
        self.pg_ctx: Any = None
        self.conn: Optional[Any] = None

    def get_or_open(self) -> Any:
        if self.conn is not None:
            return self.conn
        if config.is_postgres:
            pool = init_db_pool()
            try:
                self.pg_ctx = pool.connection(timeout=float(config.DB_POOL_TIMEOUT))
                raw_conn = self.pg_ctx.__enter__()
            except Exception as exc:
                self.pg_ctx = None
                if "PoolTimeout" in type(exc).__name__:
                    raise ServiceUnavailableError(
                        "Database connection pool exhausted; please retry shortly."
                    ) from exc
                raise
            self.conn = PostgresConnectionWrapper(raw_conn)
            return self.conn
        self.conn = _get_thread_sqlite()
        return self.conn

    def release(self, error: bool = False) -> None:
        if self.pg_ctx is not None:
            try:
                if error and self.conn is not None:
                    try:
                        self.conn.rollback()
                    except Exception:
                        pass
                self.pg_ctx.__exit__(RuntimeError if error else None, None, None)
            finally:
                self.pg_ctx = None
                self.conn = None


def _get_thread_sqlite() -> sqlite3.Connection:
    conn = getattr(_local, "sqlite_conn", None)
    if conn is None:
        conn = _init_sqlite_connection()
        _local.sqlite_conn = conn
        with _conns_lock:
            _all_connections.append(conn)
    return conn


@contextmanager
def checkout_connection() -> Generator[Any, None, None]:
    """
    Explicitly check out a connection from the pool (or scoped holder) and guarantee return on exit.
    Intended for workers, tests, and scoped operations outside FastAPI HTTP requests.
    """
    existing = _scoped_db_var.get()
    if existing is not None:
        yield existing.get_or_open()
        return

    holder = _RequestScopeHolder()
    token = _scoped_db_var.set(holder)
    had_err = False
    try:
        yield holder.get_or_open()
    except Exception:
        had_err = True
        raise
    finally:
        try:
            holder.release(error=had_err)
        finally:
            _scoped_db_var.reset(token)


def begin_request_db_scope() -> tuple[_RequestScopeHolder, Any]:
    holder = _RequestScopeHolder()
    token = _scoped_db_var.set(holder)
    return holder, token


def end_request_db_scope(holder: _RequestScopeHolder, token: Any, error: bool = False) -> None:
    try:
        holder.release(error=error)
    finally:
        _scoped_db_var.reset(token)


def get_db() -> Any:
    """
    Return the active database connection:
    - If inside a transaction(), returns a proxy that defers commit() until transaction() exits.
    - If inside a request/checkout scope, checks out lazily from PostgreSQL ConnectionPool (no SELECT 1).
    - Outside request scope on PostgreSQL, returns a pooled thread-bound connection until closed/released.
    - On SQLite, returns thread-local WAL connection.
    """
    holder = _scoped_db_var.get()
    if holder is not None:
        conn = holder.get_or_open()
        return _TxnAwareConnectionProxy(conn) if _txn_depth_var.get() > 0 else conn

    if config.is_postgres:
        # Fallback for callers outside HTTP/transaction scope (e.g. startup migrations/seed)
        pg_holder = getattr(_local, "pg_holder", None)
        if pg_holder is None:
            pg_holder = _RequestScopeHolder()
            _local.pg_holder = pg_holder
        conn = pg_holder.get_or_open()
        return _TxnAwareConnectionProxy(conn) if _txn_depth_var.get() > 0 else conn

    conn = _get_thread_sqlite()
    return _TxnAwareConnectionProxy(conn) if _txn_depth_var.get() > 0 else conn


def release_thread_db() -> None:
    """Return any thread-held fallback PG connection back to the pool."""
    pg_holder = getattr(_local, "pg_holder", None)
    if pg_holder is not None:
        pg_holder.release(error=False)
        _local.pg_holder = None


def close_db() -> None:
    """Closes all active SQLite connections and PostgreSQL ConnectionPool."""
    release_thread_db()
    with _conns_lock:
        for c in _all_connections:
            try:
                c.close()
            except Exception:
                pass
        _all_connections.clear()
    if hasattr(_local, "sqlite_conn"):
        _local.sqlite_conn = None
    close_db_pool()
    log.info("Database connections closed")


def check_db_health() -> tuple[bool, float, str]:
    """Tests connectivity and latency via pool checkout (or SQLite WAL)."""
    start = time.perf_counter()
    try:
        with checkout_connection() as db:
            cursor = db.execute("SELECT 1")
            cursor.fetchone()
        latency_ms = round((time.perf_counter() - start) * 1000, 2)
        engine_type = "PostgreSQL (Pooled)" if config.is_postgres else "SQLite (WAL)"
        return True, latency_ms, f"{engine_type} connected"
    except Exception as exc:
        latency_ms = round((time.perf_counter() - start) * 1000, 2)
        return False, latency_ms, str(exc)


@contextmanager
def transaction(immediate: bool = False) -> Generator[Any, None, None]:
    """
    Reentrant atomic transaction context manager.
    Inner repository `db.commit()` calls are deferred until the outermost `transaction()` exits cleanly.
    On PostgreSQL outside an HTTP request, guarantees pooled connection checkout & check-in.
    """
    existing_holder = _scoped_db_var.get()
    created_holder: Optional[_RequestScopeHolder] = None
    scope_token: Any = None
    if existing_holder is None and config.is_postgres:
        created_holder = _RequestScopeHolder()
        scope_token = _scoped_db_var.set(created_holder)

    depth = _txn_depth_var.get()
    depth_token = _txn_depth_var.set(depth + 1)

    active_holder = existing_holder or created_holder
    raw_db = active_holder.get_or_open() if active_holder is not None else _get_thread_sqlite()

    if depth == 0 and immediate and not config.is_postgres:
        try:
            raw_db.execute("BEGIN IMMEDIATE")
        except sqlite3.OperationalError:
            pass

    had_error = False
    try:
        yield _TxnAwareConnectionProxy(raw_db)
        if depth == 0:
            if hasattr(raw_db, "force_commit"):
                raw_db.force_commit()
            elif hasattr(raw_db, "commit"):
                raw_db.commit()
    except Exception as exc:
        had_error = True
        if depth == 0:
            try:
                raw_db.rollback()
            except Exception:
                pass
            log.error(f"Transaction rolled back due to error: {exc}")
        raise
    finally:
        _txn_depth_var.reset(depth_token)
        if created_holder is not None:
            try:
                created_holder.release(error=had_error)
            finally:
                _scoped_db_var.reset(scope_token)
