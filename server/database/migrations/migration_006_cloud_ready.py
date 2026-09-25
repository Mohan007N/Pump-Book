# server/database/migrations/migration_006_cloud_ready.py
# Schema upgrade for Outbox Pattern, Idempotency, Financial Ledger, and Cloud-Ready Indexes
from datetime import datetime, timezone
import json
from typing import Any


def up(db: Any) -> None:
    # ─── 1. Outbox Pattern Table ─────────────────────────────────
    db.execute("""
    CREATE TABLE IF NOT EXISTS outbox_events (
      id TEXT PRIMARY KEY,
      event_type TEXT NOT NULL,
      aggregate_type TEXT NOT NULL,
      aggregate_id TEXT NOT NULL,
      payload TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'PENDING',
      attempts INTEGER NOT NULL DEFAULT 0,
      error TEXT,
      createdAt TEXT NOT NULL,
      processedAt TEXT
    );
    """)

    # ─── 2. Distributed Idempotency Table ────────────────────────
    db.execute("""
    CREATE TABLE IF NOT EXISTS idempotency_keys (
      key TEXT PRIMARY KEY,
      scope TEXT NOT NULL,
      requestPath TEXT NOT NULL,
      requestHash TEXT,
      statusCode INTEGER NOT NULL,
      responseBody TEXT NOT NULL,
      createdAt TEXT NOT NULL,
      expiresAt TEXT NOT NULL
    );
    """)

    # ─── 3. Immutable Double-Entry Financial Ledger ──────────────
    db.execute("""
    CREATE TABLE IF NOT EXISTS financial_ledger (
      id TEXT PRIMARY KEY,
      transactionId TEXT NOT NULL,
      bookingId TEXT,
      pumpId TEXT,
      entryType TEXT NOT NULL,
      accountFrom TEXT NOT NULL,
      accountTo TEXT NOT NULL,
      amount REAL NOT NULL,
      amountPaise INTEGER NOT NULL,
      currency TEXT NOT NULL DEFAULT 'INR',
      description TEXT,
      metadata TEXT,
      createdAt TEXT NOT NULL
    );
    """)

    # ─── 4. Performance & High-Concurrency Indexes ───────────────
    indexes = [
        "CREATE INDEX IF NOT EXISTS idx_outbox_status_created ON outbox_events(status, createdAt)",
        "CREATE INDEX IF NOT EXISTS idx_outbox_aggregate ON outbox_events(aggregate_type, aggregate_id)",
        "CREATE INDEX IF NOT EXISTS idx_idempotency_expires ON idempotency_keys(expiresAt)",
        "CREATE INDEX IF NOT EXISTS idx_idempotency_scope ON idempotency_keys(scope)",
        "CREATE INDEX IF NOT EXISTS idx_ledger_tx ON financial_ledger(transactionId)",
        "CREATE INDEX IF NOT EXISTS idx_ledger_booking ON financial_ledger(bookingId)",
        "CREATE INDEX IF NOT EXISTS idx_ledger_pump ON financial_ledger(pumpId)",
        "CREATE INDEX IF NOT EXISTS idx_ledger_type ON financial_ledger(entryType)",
        "CREATE INDEX IF NOT EXISTS idx_slots_pump_date_slot ON slots(pumpId, date, timeSlot)",
        "CREATE INDEX IF NOT EXISTS idx_bookings_lookup ON bookings(pumpId, date, timeSlot, bookingStatus)",
    ]

    for idx_stmt in indexes:
        try:
            db.execute(idx_stmt)
        except Exception:
            # Handle if table/index exists or engine-specific index handling
            pass

    if hasattr(db, "commit"):
        db.commit()
