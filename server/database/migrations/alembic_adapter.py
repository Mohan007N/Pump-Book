# server/database/migrations/alembic_adapter.py — Bridges SQLAlchemy Connection to FuelSlot migrations
import sqlite3
from typing import Any

from server.database.connection import PostgresConnectionWrapper


class AlembicMigrationDbAdapter:
    """Adapts SQLAlchemy's DBAPI connection to FuelSlot's migration interface without breaking outer transactions."""

    def __init__(self, inner_db: Any):
        self._db = inner_db

    def execute(self, sql: str, params: Any = None):
        return self._db.execute(sql) if params is None else self._db.execute(sql, params)

    def executemany(self, sql: str, seq_of_params: list[Any]):
        return self._db.executemany(sql, seq_of_params)

    def executescript(self, sql_script: str) -> None:
        for stmt in sql_script.split(";"):
            clean = stmt.strip()
            if clean and any(line.strip() and not line.strip().startswith("--") for line in clean.splitlines()):
                self._db.execute(clean)

    def commit(self) -> None:
        # Outer transaction commit is managed by Alembic's context.begin_transaction().
        return None


def get_migration_db(sa_connection: Any) -> AlembicMigrationDbAdapter:
    dbapi_conn = getattr(sa_connection, "connection", None)
    raw = (
        getattr(dbapi_conn, "driver_connection", None)
        or getattr(dbapi_conn, "dbapi_connection", None)
        or dbapi_conn
    )
    if sa_connection.dialect.name == "sqlite":
        raw.row_factory = sqlite3.Row
        return AlembicMigrationDbAdapter(raw)

    try:
        from psycopg.rows import dict_row
        if hasattr(raw, "row_factory"):
            raw.row_factory = dict_row
    except Exception:
        pass
    return AlembicMigrationDbAdapter(PostgresConnectionWrapper(raw))
