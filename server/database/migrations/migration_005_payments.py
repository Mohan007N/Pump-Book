# server/database/migrations/migration_005_payments.py — Payment Transactions Schema
import sqlite3


def up(db: sqlite3.Connection) -> None:
    db.executescript("""
    -- Payment Transactions (Razorpay integration)
    CREATE TABLE IF NOT EXISTS payment_transactions (
      id TEXT PRIMARY KEY,
      bookingId TEXT NOT NULL,
      razorpayOrderId TEXT,
      razorpayPaymentId TEXT,
      razorpaySignature TEXT,
      amount REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'INR',
      status TEXT NOT NULL DEFAULT 'CREATED',
      method TEXT,
      refundId TEXT,
      refundAmount REAL,
      refundStatus TEXT,
      errorCode TEXT,
      errorDescription TEXT,
      webhookVerified INTEGER NOT NULL DEFAULT 0,
      metadata TEXT,
      createdAt TEXT DEFAULT (datetime('now')),
      updatedAt TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (bookingId) REFERENCES bookings(id) ON DELETE CASCADE
    );

    -- Indexes for efficient lookups
    CREATE INDEX IF NOT EXISTS idx_payment_transactions_bookingId
      ON payment_transactions(bookingId);
    CREATE INDEX IF NOT EXISTS idx_payment_transactions_razorpayOrderId
      ON payment_transactions(razorpayOrderId);
    CREATE INDEX IF NOT EXISTS idx_payment_transactions_status
      ON payment_transactions(status);
    CREATE INDEX IF NOT EXISTS idx_payment_transactions_createdAt
      ON payment_transactions(createdAt);
    """)

    # Add razorpayOrderId column to bookings table if not present
    columns = [row[1] for row in db.execute("PRAGMA table_info(bookings)").fetchall()]
    if "razorpayOrderId" not in columns:
        db.execute("ALTER TABLE bookings ADD COLUMN razorpayOrderId TEXT")

    db.commit()
