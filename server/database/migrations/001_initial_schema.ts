// server/database/migrations/001_initial_schema.ts — Core tables
import { DatabaseSync } from 'node:sqlite';

export function up(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS pumps (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      brand TEXT NOT NULL,
      area TEXT NOT NULL,
      address TEXT NOT NULL,
      city TEXT NOT NULL,
      distanceKm REAL,
      rating REAL DEFAULT 5.0,
      totalReviews INTEGER DEFAULT 0,
      isOpen INTEGER DEFAULT 1,
      openHours TEXT,
      availableSlotsCount INTEGER DEFAULT 16,
      approxServiceTime TEXT DEFAULT '6-8 mins',
      fuels TEXT NOT NULL,
      prices TEXT NOT NULL,
      amenities TEXT,
      imageUrl TEXT,
      phone TEXT,
      approvalStatus TEXT NOT NULL DEFAULT 'APPROVED',
      createdAt TEXT DEFAULT (datetime('now')),
      updatedAt TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS bookings (
      id TEXT PRIMARY KEY,
      pumpId TEXT NOT NULL,
      pumpName TEXT NOT NULL,
      pumpBrand TEXT NOT NULL,
      pumpAddress TEXT NOT NULL,
      customerId TEXT,
      customerName TEXT NOT NULL,
      customerPhone TEXT NOT NULL,
      vehicleNumber TEXT NOT NULL,
      date TEXT NOT NULL,
      timeSlot TEXT NOT NULL,
      fuelType TEXT NOT NULL,
      fuelRate REAL NOT NULL,
      estimatedAmount REAL NOT NULL,
      estimatedLitres REAL NOT NULL,
      convenienceFee REAL NOT NULL,
      totalPaid REAL NOT NULL,
      paymentMethod TEXT NOT NULL DEFAULT 'UPI',
      paymentStatus TEXT NOT NULL DEFAULT 'PAID',
      bookingStatus TEXT NOT NULL DEFAULT 'CONFIRMED',
      qrPayload TEXT NOT NULL,
      createdAt TEXT NOT NULL,
      actualAmount REAL,
      actualLitres REAL,
      refundAmount REAL,
      completedAt TEXT,
      attendantName TEXT,
      timeline TEXT NOT NULL,
      FOREIGN KEY (pumpId) REFERENCES pumps(id)
    );

    CREATE TABLE IF NOT EXISTS staff (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      phone TEXT NOT NULL,
      role TEXT NOT NULL,
      assignedDispenser TEXT NOT NULL,
      shift TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      ratings REAL DEFAULT 4.5,
      pumpId TEXT,
      createdAt TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      userId TEXT,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      timestamp TEXT NOT NULL,
      read INTEGER NOT NULL DEFAULT 0,
      type TEXT NOT NULL DEFAULT 'system',
      bookingId TEXT
    );

    CREATE TABLE IF NOT EXISTS settlements (
      id TEXT PRIMARY KEY,
      date TEXT NOT NULL,
      pumpName TEXT NOT NULL,
      pumpId TEXT,
      totalOrders INTEGER NOT NULL,
      grossAmount REAL NOT NULL,
      platformFee REAL NOT NULL,
      netPayout REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'PENDING',
      payoutUtr TEXT,
      createdAt TEXT DEFAULT (datetime('now'))
    );

    -- Indexes for common queries
    CREATE INDEX IF NOT EXISTS idx_bookings_pumpId ON bookings(pumpId);
    CREATE INDEX IF NOT EXISTS idx_bookings_customerId ON bookings(customerId);
    CREATE INDEX IF NOT EXISTS idx_bookings_status ON bookings(bookingStatus);
    CREATE INDEX IF NOT EXISTS idx_bookings_date ON bookings(date);
    CREATE INDEX IF NOT EXISTS idx_pumps_status ON pumps(approvalStatus);
    CREATE INDEX IF NOT EXISTS idx_notifications_userId ON notifications(userId);
  `);
}
