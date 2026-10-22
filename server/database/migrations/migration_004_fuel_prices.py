# server/database/migrations/migration_004_fuel_prices.py — Dynamic Fuel Price Schema
import sqlite3

def up(db: sqlite3.Connection) -> None:
    db.executescript("""
    -- 1. Fuel Products Catalog
    CREATE TABLE IF NOT EXISTS fuel_products (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      brand TEXT,
      category TEXT NOT NULL, -- PETROL, DIESEL, PREMIUM_PETROL, CNG, EV_CHARGING, OTHER
      unit TEXT NOT NULL DEFAULT 'L',
      isActive INTEGER NOT NULL DEFAULT 1,
      createdAt TEXT DEFAULT (datetime('now')),
      updatedAt TEXT DEFAULT (datetime('now'))
    );

    -- 2. Pump-Specific Fuel Prices
    CREATE TABLE IF NOT EXISTS fuel_prices (
      id TEXT PRIMARY KEY,
      pumpId TEXT NOT NULL,
      fuelProductId TEXT NOT NULL,
      pricePerUnit REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'INR',
      source TEXT NOT NULL, -- OMC_API, THIRD_PARTY_API, PUMP_VERIFIED, ADMIN_VERIFIED, AREA_INDICATIVE
      sourceReference TEXT,
      effectiveFrom TEXT NOT NULL DEFAULT (datetime('now')),
      effectiveUntil TEXT,
      verifiedAt TEXT,
      isIndicative INTEGER NOT NULL DEFAULT 0,
      createdAt TEXT DEFAULT (datetime('now')),
      updatedAt TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (pumpId) REFERENCES pumps(id) ON DELETE CASCADE,
      FOREIGN KEY (fuelProductId) REFERENCES fuel_products(id),
      UNIQUE(pumpId, fuelProductId)
    );

    -- 3. Fuel Price History (Append-only audit trail)
    CREATE TABLE IF NOT EXISTS fuel_price_history (
      id TEXT PRIMARY KEY,
      pumpId TEXT NOT NULL,
      fuelProductId TEXT NOT NULL,
      oldPrice REAL,
      newPrice REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'INR',
      source TEXT NOT NULL,
      changedBy TEXT,
      sourceReference TEXT,
      changedAt TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (pumpId) REFERENCES pumps(id) ON DELETE CASCADE,
      FOREIGN KEY (fuelProductId) REFERENCES fuel_products(id)
    );

    -- 4. Booking Fuel Price Snapshot (Captured permanently at booking creation)
    CREATE TABLE IF NOT EXISTS booking_fuel_price_snapshots (
      id TEXT PRIMARY KEY,
      bookingId TEXT NOT NULL UNIQUE,
      fuelProductId TEXT NOT NULL,
      pricePerUnit REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'INR',
      source TEXT NOT NULL,
      capturedAt TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (bookingId) REFERENCES bookings(id) ON DELETE CASCADE
    );

    -- 5. Price Audit Logs (All administrative / provider / owner modifications)
    CREATE TABLE IF NOT EXISTS price_audit_logs (
      id TEXT PRIMARY KEY,
      userId TEXT,
      action TEXT NOT NULL, -- OWNER_UPDATE, ADMIN_OVERRIDE, ADMIN_VERIFY, ADMIN_REJECT, PROVIDER_SYNC
      pumpId TEXT NOT NULL,
      fuelProductId TEXT,
      oldValue TEXT,
      newValue TEXT,
      source TEXT,
      timestamp TEXT DEFAULT (datetime('now'))
    );

    -- Indexes
    CREATE INDEX IF NOT EXISTS idx_fuel_prices_pumpId ON fuel_prices(pumpId);
    CREATE INDEX IF NOT EXISTS idx_fuel_prices_productId ON fuel_prices(fuelProductId);
    CREATE INDEX IF NOT EXISTS idx_fuel_price_history_pumpId ON fuel_price_history(pumpId);
    CREATE INDEX IF NOT EXISTS idx_fuel_price_history_changedAt ON fuel_price_history(changedAt);
    CREATE INDEX IF NOT EXISTS idx_price_audit_logs_pumpId ON price_audit_logs(pumpId);
    CREATE INDEX IF NOT EXISTS idx_price_audit_logs_timestamp ON price_audit_logs(timestamp);
    """)

    # Ensure pumps table has geospatial / location fields
    columns = [row[1] for row in db.execute("PRAGMA table_info(pumps)").fetchall()]
    if "latitude" not in columns:
        db.execute("ALTER TABLE pumps ADD COLUMN latitude REAL DEFAULT 13.0827")
    if "longitude" not in columns:
        db.execute("ALTER TABLE pumps ADD COLUMN longitude REAL DEFAULT 80.2707")
    if "state" not in columns:
        db.execute("ALTER TABLE pumps ADD COLUMN state TEXT DEFAULT 'Tamil Nadu'")
    if "country" not in columns:
        db.execute("ALTER TABLE pumps ADD COLUMN country TEXT DEFAULT 'India'")
    if "timezone" not in columns:
        db.execute("ALTER TABLE pumps ADD COLUMN timezone TEXT DEFAULT 'Asia/Kolkata'")

    # Set accurate coordinates for standard seeded stations
    station_coords = [
        (13.0850, 80.2101, "pump-hp-annanagar"),
        (13.0418, 80.2341, "pump-iocl-tnagar"),
        (13.0012, 80.2565, "pump-bpcl-adyar"),
        (12.9654, 80.2461, "pump-shell-omr"),
        (12.9750, 80.2200, "pump-hp-velachery"),
        (12.9249, 80.1000, "pump-iocl-tambaram"),
    ]
    for lat, lng, pid in station_coords:
        db.execute("UPDATE pumps SET latitude = ?, longitude = ? WHERE id = ? AND (latitude = 13.0827 OR latitude IS NULL)", (lat, lng, pid))

    db.commit()
