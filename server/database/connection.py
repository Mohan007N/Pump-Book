# server/database/connection.py — SQLite connection with WAL mode
import os
import sqlite3
from typing import Optional
from server.config import config
from server.utils.logger import create_logger

log = create_logger("Database")

_db: Optional[sqlite3.Connection] = None


def get_db_path() -> str:
    path = config.DB_PATH
    if not os.path.isabs(path):
        path = os.path.abspath(os.path.join(os.getcwd(), path))
    return path


def get_db() -> sqlite3.Connection:
    global _db
    if _db is None:
        db_path = get_db_path()
        os.makedirs(os.path.dirname(db_path), exist_ok=True)
        _db = sqlite3.connect(db_path, check_same_thread=False)
        _db.row_factory = sqlite3.Row
        _db.execute("PRAGMA journal_mode = WAL")
        _db.execute("PRAGMA foreign_keys = ON")
        _db.execute("PRAGMA busy_timeout = 5000")
        log.info("SQLite connection established", {"path": db_path, "mode": "WAL"})
    return _db


def close_db() -> None:
    global _db
    if _db is not None:
        _db.close()
        _db = None
        log.info("SQLite connection closed")
