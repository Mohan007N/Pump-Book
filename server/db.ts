import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PumpStation, Booking, StaffMember, NotificationItem, SettlementRecord } from '../src/types';
import { INITIAL_PUMPS, INITIAL_BOOKINGS, INITIAL_STAFF, INITIAL_NOTIFICATIONS, INITIAL_SETTLEMENTS } from '../src/services/mockData';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const dbPath = path.resolve(__dirname, 'fuelslot.db');

export const db = new DatabaseSync(dbPath);

// Initialize schema
export function initDb() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS pumps (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      brand TEXT NOT NULL,
      area TEXT NOT NULL,
      address TEXT NOT NULL,
      city TEXT NOT NULL,
      distanceKm REAL,
      rating REAL,
      totalReviews INTEGER,
      isOpen INTEGER,
      openHours TEXT,
      availableSlotsCount INTEGER,
      approxServiceTime TEXT,
      fuels TEXT NOT NULL,
      prices TEXT NOT NULL,
      amenities TEXT,
      imageUrl TEXT,
      phone TEXT,
      approvalStatus TEXT NOT NULL DEFAULT 'APPROVED'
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
      paymentMethod TEXT NOT NULL,
      paymentStatus TEXT NOT NULL,
      bookingStatus TEXT NOT NULL,
      qrPayload TEXT NOT NULL,
      createdAt TEXT NOT NULL,
      actualAmount REAL,
      actualLitres REAL,
      refundAmount REAL,
      completedAt TEXT,
      attendantName TEXT,
      timeline TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS staff (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      phone TEXT NOT NULL,
      role TEXT NOT NULL,
      assignedDispenser TEXT NOT NULL,
      shift TEXT NOT NULL,
      status TEXT NOT NULL,
      ratings REAL NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      timestamp TEXT NOT NULL,
      read INTEGER NOT NULL DEFAULT 0,
      type TEXT NOT NULL,
      bookingId TEXT
    );

    CREATE TABLE IF NOT EXISTS settlements (
      id TEXT PRIMARY KEY,
      date TEXT NOT NULL,
      pumpName TEXT NOT NULL,
      totalOrders INTEGER NOT NULL,
      grossAmount REAL NOT NULL,
      platformFee REAL NOT NULL,
      netPayout REAL NOT NULL,
      status TEXT NOT NULL,
      payoutUtr TEXT
    );
  `);

  // Check if seed data is needed
  const pumpCountStmt = db.prepare('SELECT COUNT(*) as count FROM pumps');
  const pumpCount = (pumpCountStmt.get() as { count: number }).count;

  if (pumpCount === 0) {
    seedDatabase();
  }
}

function seedDatabase() {
  console.log('[DB] Seeding initial data into SQLite...');

  // Seed Pumps
  const insertPump = db.prepare(`
    INSERT INTO pumps (
      id, name, brand, area, address, city, distanceKm, rating, totalReviews,
      isOpen, openHours, availableSlotsCount, approxServiceTime, fuels, prices,
      amenities, imageUrl, phone, approvalStatus
    ) VALUES (
      ?, ?, ?, ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?
    )
  `);

  for (const p of INITIAL_PUMPS) {
    insertPump.run(
      p.id,
      p.name,
      p.brand,
      p.area,
      p.address,
      p.city,
      p.distanceKm,
      p.rating,
      p.totalReviews,
      p.isOpen ? 1 : 0,
      p.openHours,
      p.availableSlotsCount,
      p.approxServiceTime,
      JSON.stringify(p.fuels),
      JSON.stringify(p.prices),
      JSON.stringify(p.amenities),
      p.imageUrl,
      p.phone,
      p.approvalStatus
    );
  }

  // Seed Bookings
  const insertBooking = db.prepare(`
    INSERT INTO bookings (
      id, pumpId, pumpName, pumpBrand, pumpAddress, customerId, customerName,
      customerPhone, vehicleNumber, date, timeSlot, fuelType, fuelRate,
      estimatedAmount, estimatedLitres, convenienceFee, totalPaid, paymentMethod,
      paymentStatus, bookingStatus, qrPayload, createdAt, actualAmount, actualLitres,
      refundAmount, completedAt, attendantName, timeline
    ) VALUES (
      ?, ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?
    )
  `);

  for (const b of INITIAL_BOOKINGS) {
    insertBooking.run(
      b.id,
      b.pumpId,
      b.pumpName,
      b.pumpBrand,
      b.pumpAddress,
      b.customerId || 'cust-demo',
      b.customerName,
      b.customerPhone,
      b.vehicleNumber,
      b.date,
      b.timeSlot,
      b.fuelType,
      b.fuelRate,
      b.estimatedAmount,
      b.estimatedLitres,
      b.convenienceFee,
      b.totalPaid,
      b.paymentMethod,
      b.paymentStatus,
      b.bookingStatus,
      b.qrPayload,
      b.createdAt,
      b.actualAmount ?? null,
      b.actualLitres ?? null,
      b.refundAmount ?? null,
      b.completedAt ?? null,
      b.attendantName ?? null,
      JSON.stringify(b.timeline)
    );
  }

  // Seed Staff
  const insertStaff = db.prepare(`
    INSERT INTO staff (id, name, phone, role, assignedDispenser, shift, status, ratings)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const s of INITIAL_STAFF) {
    insertStaff.run(
      s.id,
      s.name,
      s.phone,
      s.role,
      s.assignedDispenser,
      s.shift,
      s.status,
      s.ratings
    );
  }

  // Seed Notifications
  const insertNotification = db.prepare(`
    INSERT INTO notifications (id, title, message, timestamp, read, type, bookingId)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  for (const n of INITIAL_NOTIFICATIONS) {
    insertNotification.run(
      n.id,
      n.title,
      n.message,
      n.timestamp,
      n.read ? 1 : 0,
      n.type,
      n.bookingId ?? null
    );
  }

  // Seed Settlements
  const insertSettlement = db.prepare(`
    INSERT INTO settlements (id, date, pumpName, totalOrders, grossAmount, platformFee, netPayout, status, payoutUtr)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const st of INITIAL_SETTLEMENTS) {
    insertSettlement.run(
      st.id,
      st.date,
      st.pumpName,
      st.totalOrders,
      st.grossAmount,
      st.platformFee,
      st.netPayout,
      st.status,
      st.payoutUtr ?? null
    );
  }

  console.log('[DB] Seeding completed successfully.');
}

// Model accessors
export const pumpRepository = {
  findAll(status?: string): PumpStation[] {
    let sql = 'SELECT * FROM pumps';
    const params: any[] = [];
    if (status) {
      sql += ' WHERE approvalStatus = ?';
      params.push(status);
    }
    const rows = db.prepare(sql).all(...params) as any[];
    return rows.map(r => ({
      ...r,
      isOpen: Boolean(r.isOpen),
      fuels: JSON.parse(r.fuels),
      prices: JSON.parse(r.prices),
      amenities: JSON.parse(r.amenities),
    }));
  },

  findById(id: string): PumpStation | null {
    const row = db.prepare('SELECT * FROM pumps WHERE id = ?').get(id) as any;
    if (!row) return null;
    return {
      ...row,
      isOpen: Boolean(row.isOpen),
      fuels: JSON.parse(row.fuels),
      prices: JSON.parse(row.prices),
      amenities: JSON.parse(row.amenities),
    };
  },

  create(p: Partial<PumpStation>): PumpStation {
    const id = p.id || `pump-${Date.now()}`;
    const newPump: PumpStation = {
      id,
      name: p.name || 'New Fuel Station',
      brand: (p.brand as any) || 'HP',
      area: p.area || 'City Center',
      address: p.address || 'Express Highway, Chennai',
      city: p.city || 'Chennai',
      distanceKm: p.distanceKm || 3.5,
      rating: 5.0,
      totalReviews: 1,
      isOpen: p.isOpen !== undefined ? p.isOpen : true,
      openHours: p.openHours || '24 Hours Open',
      availableSlotsCount: p.availableSlotsCount || 16,
      approxServiceTime: '6-8 mins',
      fuels: p.fuels || ['petrol', 'diesel'],
      prices: p.prices || {
        petrol: 100.75,
        diesel: 92.34,
        premium: 108.50,
        cng: 86.50,
      },
      amenities: p.amenities || ['Air Gauge', 'Clean Restrooms', 'Digital Payment'],
      imageUrl: p.imageUrl || 'https://images.unsplash.com/photo-1545454675-3531b543be5d?auto=format&fit=crop&w=800&q=80',
      phone: p.phone || '+91 98400 00000',
      approvalStatus: p.approvalStatus || 'PENDING',
    };

    db.prepare(`
      INSERT INTO pumps (
        id, name, brand, area, address, city, distanceKm, rating, totalReviews,
        isOpen, openHours, availableSlotsCount, approxServiceTime, fuels, prices,
        amenities, imageUrl, phone, approvalStatus
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      newPump.id,
      newPump.name,
      newPump.brand,
      newPump.area,
      newPump.address,
      newPump.city,
      newPump.distanceKm,
      newPump.rating,
      newPump.totalReviews,
      newPump.isOpen ? 1 : 0,
      newPump.openHours,
      newPump.availableSlotsCount,
      newPump.approxServiceTime,
      JSON.stringify(newPump.fuels),
      JSON.stringify(newPump.prices),
      JSON.stringify(newPump.amenities),
      newPump.imageUrl,
      newPump.phone,
      newPump.approvalStatus
    );

    return newPump;
  },

  updateStatus(id: string, status: 'APPROVED' | 'REJECTED'): boolean {
    const result = db.prepare('UPDATE pumps SET approvalStatus = ? WHERE id = ?').run(status, id);
    return result.changes > 0;
  },
};

export const bookingRepository = {
  findAll(): Booking[] {
    const rows = db.prepare('SELECT * FROM bookings ORDER BY createdAt DESC').all() as any[];
    return rows.map(r => ({
      ...r,
      timeline: JSON.parse(r.timeline),
    }));
  },

  findById(id: string): Booking | null {
    const row = db.prepare('SELECT * FROM bookings WHERE id = ? COLLATE NOCASE').get(id) as any;
    if (!row) return null;
    return {
      ...row,
      timeline: JSON.parse(row.timeline),
    };
  },

  create(booking: Booking): Booking {
    db.prepare(`
      INSERT INTO bookings (
        id, pumpId, pumpName, pumpBrand, pumpAddress, customerId, customerName,
        customerPhone, vehicleNumber, date, timeSlot, fuelType, fuelRate,
        estimatedAmount, estimatedLitres, convenienceFee, totalPaid, paymentMethod,
        paymentStatus, bookingStatus, qrPayload, createdAt, actualAmount, actualLitres,
        refundAmount, completedAt, attendantName, timeline
      ) VALUES (
        ?, ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?
      )
    `).run(
      booking.id,
      booking.pumpId,
      booking.pumpName,
      booking.pumpBrand,
      booking.pumpAddress,
      booking.customerId,
      booking.customerName,
      booking.customerPhone,
      booking.vehicleNumber,
      booking.date,
      booking.timeSlot,
      booking.fuelType,
      booking.fuelRate,
      booking.estimatedAmount,
      booking.estimatedLitres,
      booking.convenienceFee,
      booking.totalPaid,
      booking.paymentMethod,
      booking.paymentStatus,
      booking.bookingStatus,
      booking.qrPayload,
      booking.createdAt,
      booking.actualAmount ?? null,
      booking.actualLitres ?? null,
      booking.refundAmount ?? null,
      booking.completedAt ?? null,
      booking.attendantName ?? null,
      JSON.stringify(booking.timeline)
    );

    return booking;
  },

  updateStatus(id: string, status: string, additional?: Partial<Booking>): Booking | null {
    const existing = this.findById(id);
    if (!existing) return null;

    const updatedTimeline = existing.timeline.map(t => {
      if (t.status.toUpperCase() === status.toUpperCase()) {
        return { ...t, completed: true, time: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }) };
      }
      return t;
    });

    const fieldsToUpdate: string[] = ['bookingStatus = ?', 'timeline = ?'];
    const values: any[] = [status, JSON.stringify(updatedTimeline)];

    if (additional?.actualAmount !== undefined) {
      fieldsToUpdate.push('actualAmount = ?');
      values.push(additional.actualAmount);
    }
    if (additional?.actualLitres !== undefined) {
      fieldsToUpdate.push('actualLitres = ?');
      values.push(additional.actualLitres);
    }
    if (additional?.refundAmount !== undefined) {
      fieldsToUpdate.push('refundAmount = ?');
      values.push(additional.refundAmount);
    }
    if (additional?.completedAt !== undefined) {
      fieldsToUpdate.push('completedAt = ?');
      values.push(additional.completedAt);
    }
    if (additional?.attendantName !== undefined) {
      fieldsToUpdate.push('attendantName = ?');
      values.push(additional.attendantName);
    }

    values.push(id);
    db.prepare(`UPDATE bookings SET ${fieldsToUpdate.join(', ')} WHERE id = ? COLLATE NOCASE`).run(...values);

    return this.findById(id);
  },
};

export const staffRepository = {
  findAll(): StaffMember[] {
    return db.prepare('SELECT * FROM staff ORDER BY name ASC').all() as StaffMember[];
  },

  create(staff: StaffMember): StaffMember {
    db.prepare(`
      INSERT INTO staff (id, name, phone, role, assignedDispenser, shift, status, ratings)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      staff.id,
      staff.name,
      staff.phone,
      staff.role,
      staff.assignedDispenser,
      staff.shift,
      staff.status,
      staff.ratings
    );
    return staff;
  },

  delete(id: string): boolean {
    const result = db.prepare('DELETE FROM staff WHERE id = ?').run(id);
    return result.changes > 0;
  },
};

export const notificationRepository = {
  findAll(): NotificationItem[] {
    const rows = db.prepare('SELECT * FROM notifications ORDER BY timestamp DESC').all() as any[];
    return rows.map(r => ({
      ...r,
      read: Boolean(r.read),
    }));
  },

  markAsRead(id: string): boolean {
    const result = db.prepare('UPDATE notifications SET read = 1 WHERE id = ?').run(id);
    return result.changes > 0;
  },

  markAllAsRead(): boolean {
    const result = db.prepare('UPDATE notifications SET read = 1').run();
    return result.changes > 0;
  },

  create(n: NotificationItem): NotificationItem {
    db.prepare(`
      INSERT INTO notifications (id, title, message, timestamp, read, type, bookingId)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      n.id,
      n.title,
      n.message,
      n.timestamp,
      n.read ? 1 : 0,
      n.type,
      n.bookingId ?? null
    );
    return n;
  },
};

export const settlementRepository = {
  findAll(): SettlementRecord[] {
    return db.prepare('SELECT * FROM settlements ORDER BY date DESC').all() as SettlementRecord[];
  },
};
