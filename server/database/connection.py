# server/database/connection.py — Dual SQLite & PostgreSQL Database Engine
from contextlib import contextmanager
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
_pg_engine = None
_wal_initialized = False


def get_db_path() -> str:
    path = config.DB_PATH
    if not os.path.isabs(path):
        path = os.path.abspath(os.path.join(os.getcwd(), path))
    return path


class PostgresRow:
    """Wrapper providing dict-like access matching sqlite3.Row."""
    def __init__(self, data: dict[str, Any]):
        self._data = data

    def __getitem__(self, key: Any) -> Any:
        if isinstance(key, int):
            return list(self._data.values())[key]
        return self._data[key]

    def get(self, key: str, default: Any = None) -> Any:
        return self._data.get(key, default)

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

    def __contains__(self, key: str) -> bool:
        return key in self._data


class PostgresCursorWrapper:
    """Wraps cursor results to produce dict-compatible rows."""
    def __init__(self, raw_cursor: Any):
        self._raw = raw_cursor

    def fetchone(self) -> Optional[PostgresRow]:
        row = self._raw.fetchone()
        if row is None:
            return None
        if hasattr(row, "_mapping"):
            return PostgresRow(dict(row._mapping))
        if isinstance(row, dict):
            return PostgresRow(row)
        return row

    def fetchall(self) -> list[PostgresRow]:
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
        return getattr(self._raw, "rowcount", -1)


class PostgresConnectionWrapper:
    """Adapter ensuring identical interface between SQLite and PostgreSQL."""
    def __init__(self, raw_conn: Any):
        self._conn = raw_conn

    def execute(self, sql: str, params: Any = None) -> PostgresCursorWrapper:
        # Convert SQLite '?' placeholders to PostgreSQL '%s' if necessary
        formatted_sql = sql
        if params is not None and "?" in sql:
            formatted_sql = re.sub(r"\?", "%s", sql)

        cur = self._conn.cursor()
        if params is not None:
            if isinstance(params, (list, tuple)):
                cur.execute(formatted_sql, params)
            elif isinstance(params, dict):
                cur.execute(formatted_sql, params)
            else:
                cur.execute(formatted_sql, (params,))
        else:
            cur.execute(formatted_sql)
        return PostgresCursorWrapper(cur)

    def executescript(self, sql_script: str) -> None:
        cur = self._conn.cursor()
        cur.execute(sql_script)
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


def get_db() -> Any:
    """Returns a thread-local database connection (SQLite or PostgreSQL)."""
    if not hasattr(_local, "conn") or _local.conn is None:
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
def transaction() -> Generator[Any, None, None]:
    """Context manager for atomic database transactions with rollback on error."""
    db = get_db()
    try:
        yield db
        db.commit()
    except Exception as exc:
        db.rollback()
        log.error(f"Transaction rolled back due to error: {exc}")
        raise
