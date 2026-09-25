import os
import sqlite3
import threading
from typing import Optional
from server.config import config
from server.utils.logger import create_logger

log = create_logger("Database")

_local = threading.local()
_all_connections: list[sqlite3.Connection] = []
_conns_lock = threading.Lock()


def get_db_path() -> str:
    path = config.DB_PATH
    if not os.path.isabs(path):
        path = os.path.abspath(os.path.join(os.getcwd(), path))
    return path


def get_db() -> sqlite3.Connection:
    if not hasattr(_local, "conn") or _local.conn is None:
        db_path = get_db_path()
        os.makedirs(os.path.dirname(db_path), exist_ok=True)
        conn = sqlite3.connect(db_path, timeout=30.0, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA journal_mode = WAL")
        conn.execute("PRAGMA foreign_keys = ON")
        conn.execute("PRAGMA busy_timeout = 30000")
        conn.execute("PRAGMA synchronous = NORMAL")
        _local.conn = conn
        with _conns_lock:
            _all_connections.append(conn)
    return _local.conn


def close_db() -> None:
    with _conns_lock:
        for c in _all_connections:
            try:
                c.close()
            except Exception:
                pass
        _all_connections.clear()
    if hasattr(_local, "conn"):
        _local.conn = None
    log.info("SQLite connections closed")

