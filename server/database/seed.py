# server/database/seed.py — Demo data seeder
import hashlib
import json
import os
import sqlite3
from server.utils.logger import create_logger

log = create_logger("Seeder")


def hash_password(password: str) -> str:
    salt = os.urandom(16).hex()
    key = hashlib.scrypt(password.encode("utf-8"), salt=salt.encode("utf-8"), n=16384, r=8, p=1, dklen=64).hex()
    return f"{salt}:{key}"


def seed_fuel_products_catalog(db: sqlite3.Connection) -> None:
    """Seed reference fuel products catalog only (safe for production)."""
    fuel_products = [
        ("prod-petrol", "Petrol (MS)", "Standard", "PETROL", "L", 1),
        ("prod-diesel", "Diesel (HSD)", "Standard", "DIESEL", "L", 1),
        ("prod-hp-power", "Power Petrol", "HP", "PREMIUM_PETROL", "L", 1),
        ("prod-iocl-xp95", "XP95 Premium", "IndianOil", "PREMIUM_PETROL", "L", 1),
        ("prod-bpcl-speed", "Speed Petrol", "Bharat Petroleum", "PREMIUM_PETROL", "L", 1),
        ("prod-shell-vpower", "V-Power", "Shell", "PREMIUM_PETROL", "L", 1),
        ("prod-cng", "CNG EcoFuel", "City Gas", "CNG", "kg", 1),
        ("prod-ev", "CCS2 DC Fast Charge", "Bharat EV", "EV_CHARGING", "kWh", 1),
    ]
    db.executemany("""
        INSERT OR IGNORE INTO fuel_products (id, name, brand, category, unit, isActive)
        VALUES (?, ?, ?, ?, ?, ?)
    """, fuel_products)
    db.commit()


def seed_database(db: sqlite3.Connection) -> None:
    log.info("Seeding initial data into SQLite...")

    # ─── Demo Users ────────────────────────────────────────────
    demo_password = hash_password("Demo@123")
    users = [
        ("user-customer-demo", "Mohan K.", "customer@fuelslot.in", "+91 98765 43210", demo_password, "customer"),
        ("user-attendant-demo", "Ramesh Babu", "attendant@fuelslot.in", "+91 98400 12345", demo_password, "attendant"),
        ("user-owner-demo", "Suresh Kumar", "owner@fuelslot.in", "+91 99000 11223", demo_password, "owner"),
        ("user-admin-demo", "FuelSlot Admin", "admin@fuelslot.in", "+91 90000 00001", demo_password, "admin"),
        ("user-superadmin-demo", "FuelSlot Super Admin", "superadmin@fuelslot.in", "+91 90000 00000", demo_password, "super_admin"),
    ]
    db.executemany(
        "INSERT OR IGNORE INTO users (id, name, email, phone, passwordHash, role) VALUES (?, ?, ?, ?, ?, ?)",
        users
    )

    # ─── Fuel Stations (Chennai) ───────────────────────────────
    pumps = [
        {
            "id": "pump-hp-annanagar", "name": "HP Fuel Station – Anna Nagar", "brand": "HP", "area": "Anna Nagar",
            "address": "2nd Avenue, Anna Nagar, Chennai – 600040", "city": "Chennai", "distanceKm": 1.2, "rating": 4.5,
            "totalReviews": 342, "isOpen": 1, "openHours": "24 Hours Open", "availableSlotsCount": 12,
            "approxServiceTime": "6-8 mins", "fuels": ["petrol", "diesel", "premium"],
            "prices": {"petrol": 100.75, "diesel": 92.34, "premium": 108.50},
            "amenities": ["Air Gauge", "Clean Restrooms", "Digital Payment", "EV Charging", "Loyalty Program", "Quick Mart"],
            "imageUrl": "https://images.unsplash.com/photo-1545454675-3531b543be5d?auto=format&fit=crop&w=800&q=80",
            "phone": "+91 98400 12345",
            "latitude": 13.0850, "longitude": 80.2101, "state": "Tamil Nadu", "country": "India", "timezone": "Asia/Kolkata"
        },
        {
            "id": "pump-iocl-tnagar", "name": "IndianOil – T. Nagar Hub", "brand": "IndianOil", "area": "T. Nagar",
            "address": "Usman Road, T. Nagar, Chennai – 600017", "city": "Chennai", "distanceKm": 3.5, "rating": 4.2,
            "totalReviews": 218, "isOpen": 1, "openHours": "06:00 AM – 10:00 PM", "availableSlotsCount": 8,
            "approxServiceTime": "5-7 mins", "fuels": ["petrol", "diesel", "premium"],
            "prices": {"petrol": 100.80, "diesel": 92.40, "premium": 109.10},
            "amenities": ["Air Gauge", "Digital Payment", "Clean Restrooms"],
            "imageUrl": "https://images.unsplash.com/photo-1567581697967-c1a5e6547e37?auto=format&fit=crop&w=800&q=80",
            "phone": "+91 98400 67890",
            "latitude": 13.0418, "longitude": 80.2341, "state": "Tamil Nadu", "country": "India", "timezone": "Asia/Kolkata"
        },
        {
            "id": "pump-bpcl-adyar", "name": "Bharat Petroleum – Adyar", "brand": "Bharat Petroleum", "area": "Adyar",
            "address": "Sardar Patel Road, Adyar, Chennai – 600020", "city": "Chennai", "distanceKm": 5.1, "rating": 4.7,
            "totalReviews": 567, "isOpen": 1, "openHours": "24 Hours Open", "availableSlotsCount": 16,
            "approxServiceTime": "4-6 mins", "fuels": ["petrol", "diesel", "premium", "cng"],
            "prices": {"petrol": 100.72, "diesel": 92.30, "premium": 108.40, "cng": 86.50},
            "amenities": ["Air Gauge", "Clean Restrooms", "Digital Payment", "EV Charging", "Quick Mart", "Loyalty Program", "Car Wash"],
            "imageUrl": "https://images.unsplash.com/photo-1581094288338-2314dddb7ece?auto=format&fit=crop&w=800&q=80",
            "phone": "+91 98400 11111",
            "latitude": 13.0012, "longitude": 80.2565, "state": "Tamil Nadu", "country": "India", "timezone": "Asia/Kolkata"
        },
        {
            "id": "pump-shell-omr", "name": "Shell – OMR Techpark", "brand": "Shell", "area": "OMR",
            "address": "Old Mahabalipuram Road, Perungudi, Chennai – 600096", "city": "Chennai", "distanceKm": 8.3, "rating": 4.8,
            "totalReviews": 891, "isOpen": 1, "openHours": "24 Hours Open", "availableSlotsCount": 20,
            "approxServiceTime": "5-7 mins", "fuels": ["petrol", "diesel", "premium"],
            "prices": {"petrol": 101.40, "diesel": 93.10, "premium": 111.00},
            "amenities": ["Air Gauge", "Clean Restrooms", "Digital Payment", "EV Charging", "Quick Mart", "Loyalty Program", "Car Wash", "Tyre Check"],
            "imageUrl": "https://images.unsplash.com/photo-1614064641938-3bbee52942c7?auto=format&fit=crop&w=800&q=80",
            "phone": "+91 98400 22222",
            "latitude": 12.9654, "longitude": 80.2461, "state": "Tamil Nadu", "country": "India", "timezone": "Asia/Kolkata"
        },
        {
            "id": "pump-hp-velachery", "name": "HP Fuel Hub – Velachery", "brand": "HP", "area": "Velachery",
            "address": "Velachery Main Road, Chennai – 600042", "city": "Chennai", "distanceKm": 6.7, "rating": 4.0,
            "totalReviews": 156, "isOpen": 0, "openHours": "06:00 AM – 11:00 PM", "availableSlotsCount": 6,
            "approxServiceTime": "8-10 mins", "fuels": ["petrol", "diesel"],
            "prices": {"petrol": 100.75, "diesel": 92.34},
            "amenities": ["Air Gauge", "Digital Payment"],
            "imageUrl": "https://images.unsplash.com/photo-1565793298595-6a879b1d9492?auto=format&fit=crop&w=800&q=80",
            "phone": "+91 98400 33333",
            "latitude": 12.9750, "longitude": 80.2200, "state": "Tamil Nadu", "country": "India", "timezone": "Asia/Kolkata"
        },
        {
            "id": "pump-iocl-tambaram", "name": "IndianOil Express – Tambaram", "brand": "IndianOil", "area": "Tambaram",
            "address": "GST Road, Tambaram, Chennai – 600045", "city": "Chennai", "distanceKm": 12.0, "rating": 4.3,
            "totalReviews": 289, "isOpen": 1, "openHours": "05:00 AM – 11:00 PM", "availableSlotsCount": 10,
            "approxServiceTime": "6-8 mins", "fuels": ["petrol", "diesel", "cng"],
            "prices": {"petrol": 100.70, "diesel": 92.28, "cng": 85.00},
            "amenities": ["Air Gauge", "Clean Restrooms", "Digital Payment", "CNG Station"],
            "imageUrl": "https://images.unsplash.com/photo-1613235788366-270e7ac489f3?auto=format&fit=crop&w=800&q=80",
            "phone": "+91 98400 44444",
            "latitude": 12.9249, "longitude": 80.1000, "state": "Tamil Nadu", "country": "India", "timezone": "Asia/Kolkata"
        },
        {
            "id": "pump-bpcl-central", "name": "Bharat Petroleum – Chennai Central Express", "brand": "Bharat Petroleum", "area": "Royapuram / Central",
            "address": "Wall Tax Road, Near Central Station, Royapuram, Chennai – 600079", "city": "Chennai", "distanceKm": 0.5, "rating": 4.6,
            "totalReviews": 412, "isOpen": 1, "openHours": "24 Hours Open", "availableSlotsCount": 18,
            "approxServiceTime": "4-6 mins", "fuels": ["petrol", "diesel", "premium"],
            "prices": {"petrol": 100.75, "diesel": 92.30, "premium": 108.45},
            "amenities": ["Air Gauge", "Clean Restrooms", "Digital Payment", "EV Charging", "Quick Mart"],
            "imageUrl": "https://images.unsplash.com/photo-1545454675-3531b543be5d?auto=format&fit=crop&w=800&q=80",
            "phone": "+91 98400 77777",
            "latitude": 13.0895, "longitude": 80.2739, "state": "Tamil Nadu", "country": "India", "timezone": "Asia/Kolkata"
        },
    ]

    for p in pumps:
        owner_id = "user-owner-demo" if p["id"] == "pump-hp-annanagar" else p.get("ownerId")
        db.execute("""
            INSERT OR IGNORE INTO pumps (
              id, name, brand, area, address, city, distanceKm, rating, totalReviews,
              isOpen, openHours, availableSlotsCount, approxServiceTime, fuels, prices,
              amenities, imageUrl, phone, approvalStatus, ownerId, latitude, longitude, state, country, timezone
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'APPROVED', ?, ?, ?, ?, ?, ?)
        """, (
            p["id"], p["name"], p["brand"], p["area"], p["address"], p["city"],
            p["distanceKm"], p["rating"], p["totalReviews"], p["isOpen"], p["openHours"],
            p["availableSlotsCount"], p["approxServiceTime"], json.dumps(p["fuels"]),
            json.dumps(p["prices"]), json.dumps(p["amenities"]), p["imageUrl"], p["phone"],
            owner_id,
            p.get("latitude", 13.0827), p.get("longitude", 80.2707),
            p.get("state", "Tamil Nadu"), p.get("country", "India"), p.get("timezone", "Asia/Kolkata")
        ))

    db.execute(
        "UPDATE users SET pumpId = 'pump-hp-annanagar' WHERE id IN ('user-owner-demo', 'user-attendant-demo') AND (pumpId IS NULL OR pumpId = '')"
    )

    # ─── Fuel Products Catalog ─────────────────────────────────
    fuel_products = [
        ("prod-petrol", "Petrol (MS)", "Standard", "PETROL", "L", 1),
        ("prod-diesel", "Diesel (HSD)", "Standard", "DIESEL", "L", 1),
        ("prod-hp-power", "Power Petrol", "HP", "PREMIUM_PETROL", "L", 1),
        ("prod-iocl-xp95", "XP95 Premium", "IndianOil", "PREMIUM_PETROL", "L", 1),
        ("prod-bpcl-speed", "Speed Petrol", "Bharat Petroleum", "PREMIUM_PETROL", "L", 1),
        ("prod-shell-vpower", "V-Power", "Shell", "PREMIUM_PETROL", "L", 1),
        ("prod-cng", "CNG EcoFuel", "City Gas", "CNG", "kg", 1),
        ("prod-ev", "CCS2 DC Fast Charge", "Bharat EV", "EV_CHARGING", "kWh", 1),
    ]
    db.executemany("""
        INSERT OR IGNORE INTO fuel_products (id, name, brand, category, unit, isActive)
        VALUES (?, ?, ?, ?, ?, ?)
    """, fuel_products)

    # ─── Pump-Specific Fuel Prices & History ───────────────────
    verified_time = "2026-09-20T06:02:00Z"
    pump_prices = [
        # HP Anna Nagar
        ("fp-hp-an-petrol", "pump-hp-annanagar", "prod-petrol", 100.75, "INR", "PUMP_VERIFIED", "HP-Forecourt-Bay-1", verified_time, 0),
        ("fp-hp-an-diesel", "pump-hp-annanagar", "prod-diesel", 92.34, "INR", "PUMP_VERIFIED", "HP-Forecourt-Bay-2", verified_time, 0),
        ("fp-hp-an-power", "pump-hp-annanagar", "prod-hp-power", 108.50, "INR", "PUMP_VERIFIED", "HP-Forecourt-Bay-3", verified_time, 0),
        # IOCL T. Nagar
        ("fp-iocl-tn-petrol", "pump-iocl-tnagar", "prod-petrol", 100.80, "INR", "PUMP_VERIFIED", "IOCL-Forecourt-Bay-1", verified_time, 0),
        ("fp-iocl-tn-diesel", "pump-iocl-tnagar", "prod-diesel", 92.40, "INR", "PUMP_VERIFIED", "IOCL-Forecourt-Bay-2", verified_time, 0),
        ("fp-iocl-tn-xp95", "pump-iocl-tnagar", "prod-iocl-xp95", 109.10, "INR", "PUMP_VERIFIED", "IOCL-Forecourt-Bay-3", verified_time, 0),
        # BPCL Adyar
        ("fp-bpcl-ad-petrol", "pump-bpcl-adyar", "prod-petrol", 100.72, "INR", "PUMP_VERIFIED", "BPCL-Adyar-Meter-1", verified_time, 0),
        ("fp-bpcl-ad-diesel", "pump-bpcl-adyar", "prod-diesel", 92.30, "INR", "PUMP_VERIFIED", "BPCL-Adyar-Meter-2", verified_time, 0),
        ("fp-bpcl-ad-speed", "pump-bpcl-adyar", "prod-bpcl-speed", 108.40, "INR", "PUMP_VERIFIED", "BPCL-Adyar-Meter-3", verified_time, 0),
        ("fp-bpcl-ad-cng", "pump-bpcl-adyar", "prod-cng", 86.50, "INR", "PUMP_VERIFIED", "BPCL-Adyar-CNG-1", verified_time, 0),
        # Shell OMR
        ("fp-shell-omr-petrol", "pump-shell-omr", "prod-petrol", 101.40, "INR", "PUMP_VERIFIED", "Shell-OMR-Bay-1", verified_time, 0),
        ("fp-shell-omr-diesel", "pump-shell-omr", "prod-diesel", 93.10, "INR", "PUMP_VERIFIED", "Shell-OMR-Bay-2", verified_time, 0),
        ("fp-shell-omr-vpower", "pump-shell-omr", "prod-shell-vpower", 111.00, "INR", "PUMP_VERIFIED", "Shell-OMR-Bay-3", verified_time, 0),
        # HP Velachery
        ("fp-hp-vel-petrol", "pump-hp-velachery", "prod-petrol", 100.75, "INR", "PUMP_VERIFIED", "HP-Velachery-Bay-1", verified_time, 0),
        ("fp-hp-vel-diesel", "pump-hp-velachery", "prod-diesel", 92.34, "INR", "PUMP_VERIFIED", "HP-Velachery-Bay-2", verified_time, 0),
        # IOCL Tambaram
        ("fp-iocl-tam-petrol", "pump-iocl-tambaram", "prod-petrol", 100.70, "INR", "PUMP_VERIFIED", "IOCL-Tam-Bay-1", verified_time, 0),
        ("fp-iocl-tam-diesel", "pump-iocl-tambaram", "prod-diesel", 92.28, "INR", "PUMP_VERIFIED", "IOCL-Tam-Bay-2", verified_time, 0),
        ("fp-iocl-tam-cng", "pump-iocl-tambaram", "prod-cng", 85.00, "INR", "PUMP_VERIFIED", "IOCL-Tam-CNG-1", verified_time, 0),
    ]
    db.executemany("""
        INSERT OR IGNORE INTO fuel_prices (
          id, pumpId, fuelProductId, pricePerUnit, currency, source, sourceReference, verifiedAt, isIndicative
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    """, pump_prices)

    # Seed initial history record for each price
    for p in pump_prices:
        db.execute("""
            INSERT OR IGNORE INTO fuel_price_history (
              id, pumpId, fuelProductId, oldPrice, newPrice, currency, source, changedBy, sourceReference, changedAt
            ) VALUES (?, ?, ?, NULL, ?, ?, ?, 'system-seeder', ?, ?)
        """, (f"hist-{p[0]}", p[1], p[2], p[3], p[4], p[5], p[6], p[7]))

    # ─── Demo Bookings ─────────────────────────────────────────
    bookings = [
        {
            "id": "FS-20260913-4821", "pumpId": "pump-hp-annanagar", "pumpName": "HP Fuel Station – Anna Nagar",
            "pumpBrand": "HP", "pumpAddress": "2nd Avenue, Anna Nagar, Chennai – 600040",
            "customerId": "user-customer-demo", "customerName": "Mohan K.", "customerPhone": "+91 98765 43210",
            "vehicleNumber": "TN 09 BX 4589", "date": "17 Sep 2026", "timeSlot": "10:00 AM – 10:15 AM",
            "fuelType": "petrol", "fuelRate": 102.86, "estimatedAmount": 2000, "estimatedLitres": 19.44,
            "convenienceFee": 15, "totalPaid": 2015, "paymentMethod": "UPI", "paymentStatus": "PAID",
            "bookingStatus": "CONFIRMED",
            "qrPayload": "FUELSLOT-PASS:FS-20260913-4821:pump-hp-annanagar:17 Sep 2026:10:00 AM – 10:15 AM:TN 09 BX 4589",
            "createdAt": "13 Sep 2026, 09:30 AM",
            "timeline": [
                {"status": "Booked", "time": "13 Sep 2026, 09:30 AM", "completed": True, "description": "Slot window reserved & prepaid"},
                {"status": "Payment Confirmed", "time": "13 Sep 2026, 09:30 AM", "completed": True, "description": "Prepaid ₹2,015 via UPI"},
                {"status": "QR Pass Generated", "time": "13 Sep 2026, 09:31 AM", "completed": True, "description": "Boarding pass ready for forecourt scan"},
                {"status": "Arriving at Station", "time": "—", "completed": False, "description": "Estimated arrival in 15 mins"},
                {"status": "Fueling", "time": "—", "completed": False, "description": "Dispenser Bay 1 active"},
                {"status": "Completed", "time": "—", "completed": False, "description": "Meter reconciled & receipt issued"},
            ],
        },
        {
            "id": "FS-20260912-6963", "pumpId": "pump-bpcl-adyar", "pumpName": "Bharat Petroleum – Adyar",
            "pumpBrand": "Bharat Petroleum", "pumpAddress": "Sardar Patel Road, Adyar, Chennai – 600020",
            "customerId": "user-customer-demo", "customerName": "Mohan K.", "customerPhone": "+91 98765 43210",
            "vehicleNumber": "TN 09 BX 4589", "date": "12 Sep 2026", "timeSlot": "02:30 PM – 02:45 PM",
            "fuelType": "diesel", "fuelRate": 94.10, "estimatedAmount": 3000, "estimatedLitres": 31.88,
            "convenienceFee": 15, "totalPaid": 3015, "paymentMethod": "UPI", "paymentStatus": "REFUNDED",
            "bookingStatus": "COMPLETED",
            "qrPayload": "FUELSLOT-PASS:FS-20260912-6963:pump-bpcl-adyar:12 Sep 2026:02:30 PM",
            "createdAt": "12 Sep 2026, 01:15 PM", "actualAmount": 2850, "actualLitres": 30.29, "refundAmount": 150,
            "completedAt": "12 Sep, 02:42 PM", "attendantName": "Ramesh Babu (Attendant)",
            "timeline": [
                {"status": "Booked", "time": "12 Sep 2026, 01:15 PM", "completed": True, "description": "Slot window reserved & prepaid"},
                {"status": "Payment Confirmed", "time": "12 Sep 2026, 01:15 PM", "completed": True, "description": "Prepaid ₹3,015 via UPI"},
                {"status": "QR Pass Generated", "time": "12 Sep 2026, 01:16 PM", "completed": True, "description": "Boarding pass ready for scan"},
                {"status": "Arriving at Station", "time": "12 Sep, 02:25 PM", "completed": True, "description": "Checked in at forecourt gate"},
                {"status": "Fueling", "time": "12 Sep, 02:32 PM", "completed": True, "description": "Dispensed 30.29L diesel via Bay 2"},
                {"status": "Completed", "time": "12 Sep, 02:42 PM", "completed": True, "description": "Refund ₹150 credited. Receipt generated."},
            ],
        },
    ]

    for b in bookings:
        db.execute("""
            INSERT OR IGNORE INTO bookings (
              id, pumpId, pumpName, pumpBrand, pumpAddress, customerId, customerName,
              customerPhone, vehicleNumber, date, timeSlot, fuelType, fuelRate,
              estimatedAmount, estimatedLitres, convenienceFee, totalPaid, paymentMethod,
              paymentStatus, bookingStatus, qrPayload, createdAt, actualAmount, actualLitres,
              refundAmount, completedAt, attendantName, timeline
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            b["id"], b["pumpId"], b["pumpName"], b["pumpBrand"], b["pumpAddress"],
            b["customerId"], b["customerName"], b["customerPhone"], b["vehicleNumber"],
            b["date"], b["timeSlot"], b["fuelType"], b["fuelRate"], b["estimatedAmount"],
            b["estimatedLitres"], b["convenienceFee"], b["totalPaid"], b["paymentMethod"],
            b["paymentStatus"], b["bookingStatus"], b["qrPayload"], b["createdAt"],
            b.get("actualAmount"), b.get("actualLitres"), b.get("refundAmount"),
            b.get("completedAt"), b.get("attendantName"), json.dumps(b["timeline"])
        ))

    # ─── Staff ─────────────────────────────────────────────────
    staff_data = [
        ("staff-demo-attendant", "Ramesh Babu", "+91 98400 12345", "Senior Attendant", "Bay 1 (Express)", "Morning (06:00 AM – 02:00 PM)", "ACTIVE", 4.9, "pump-hp-annanagar"),
        ("staff-001", "Ramesh Babu", "+91 98400 12001", "Senior Attendant", "Bay 1 (Express)", "Morning (06:00 AM – 02:00 PM)", "ACTIVE", 4.9, "pump-hp-annanagar"),
        ("staff-002", "Sunil Raj", "+91 98400 12002", "Dispenser Master", "Bay 2 (Regular)", "Morning (06:00 AM – 02:00 PM)", "ACTIVE", 4.7, "pump-hp-annanagar"),
        ("staff-003", "Kavitha M.", "+91 98400 12003", "Forecourt Cashier", "Payment Counter", "Afternoon (02:00 PM – 10:00 PM)", "ACTIVE", 4.8, "pump-hp-annanagar"),
        ("staff-004", "Muthu K.", "+91 98400 12004", "Senior Attendant", "Bay 3 (CNG)", "Night (10:00 PM – 06:00 AM)", "OFF_DUTY", 4.5, "pump-hp-annanagar"),
    ]
    db.executemany("""
        INSERT OR IGNORE INTO staff (id, name, phone, role, assignedDispenser, shift, status, ratings, pumpId)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    """, staff_data)

    # ─── Notifications ─────────────────────────────────────────
    notifications = [
        ("notif-001", "user-customer-demo", "Slot Reserved!", "Your fuel slot at HP Anna Nagar for 10:00 AM – 10:15 AM on 17 Sep is confirmed.", "13 Sep 2026, 09:30 AM", 0, "booking", "FS-20260913-4821"),
        ("notif-002", "user-customer-demo", "Fueling Completed & Receipt Ready", "Refueled ₹2,850 of diesel at Bharat Petroleum Adyar. Refund of ₹150 credited.", "12 Sep 2026, 02:42 PM", 1, "payment", "FS-20260912-6963"),
        ("notif-003", "user-customer-demo", "Booking Cancelled", "Your booking FS-20260911-1147 at Shell OMR has been cancelled. Full refund initiated.", "11 Sep 2026, 07:30 AM", 1, "booking", "FS-20260911-1147"),
        ("notif-004", None, "Welcome to FuelSlot!", "Book express fuel slots and skip the queue at 6+ partner stations in Chennai.", "10 Sep 2026, 10:00 AM", 1, "system", None),
        ("notif-005", None, "New Station Added", "Shell OMR Techpark is now live on FuelSlot with express fuel slots.", "09 Sep 2026, 03:00 PM", 1, "alert", None),
    ]
    db.executemany("""
        INSERT OR IGNORE INTO notifications (id, userId, title, message, timestamp, read, type, bookingId)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    """, notifications)

    # ─── Settlements ───────────────────────────────────────────
    settlements = [
        ("stl-001", "12 Sep 2026", "HP Fuel Station – Anna Nagar", "pump-hp-annanagar", 45, 157500, 7875, 149625, "SETTLED", "UTR202609120001"),
        ("stl-002", "12 Sep 2026", "Bharat Petroleum – Adyar", "pump-bpcl-adyar", 62, 223000, 11150, 211850, "SETTLED", "UTR202609120002"),
        ("stl-003", "13 Sep 2026", "HP Fuel Station – Anna Nagar", "pump-hp-annanagar", 38, 132000, 6600, 125400, "PROCESSING", None),
        ("stl-004", "13 Sep 2026", "Shell – OMR Techpark", "pump-shell-omr", 71, 298000, 14900, 283100, "PENDING", None),
    ]
    db.executemany("""
        INSERT OR IGNORE INTO settlements (id, date, pumpName, pumpId, totalOrders, grossAmount, platformFee, netPayout, status, payoutUtr)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    """, settlements)

    db.commit()
    log.info("Seeding completed successfully")


def ensure_super_admin_bootstrap(db: sqlite3.Connection) -> None:
    """Provision initial platform Super Admin safely without overwriting existing credentials."""
    from server.config import config
    from server.modules.auth.auth_service import hash_password
    from server.utils.helpers import generate_id

    email = config.SUPER_ADMIN_EMAIL
    password = config.SUPER_ADMIN_PASSWORD
    if not email and not password:
        return

    if bool(email) != bool(password) or len(password) < 8:
        msg = "Super Admin bootstrap misconfigured: both SUPER_ADMIN_EMAIL and a >=8 char SUPER_ADMIN_PASSWORD are required."
        log.error(msg)
        if config.is_production:
            raise RuntimeError(msg)
        return

    existing = db.execute("SELECT id, role FROM users WHERE LOWER(email) = LOWER(?)", (email,)).fetchone()
    if existing:
        existing_role = (existing["role"] or "").lower()
        if existing_role not in ("super_admin", "platform_operator", "admin"):
            log.warn(
                "Super Admin bootstrap skipped: email already belongs to a non-admin account (account preserved unchanged)",
                {"existingUserId": existing["id"], "role": existing_role},
            )
        else:
            log.info("Super Admin bootstrap skipped: existing Super Admin preserved without credential overwrite")
        return

    uid = generate_id("sadm")
    pw_hash = hash_password(password)
    db.execute(
        "INSERT INTO users (id, name, email, phone, passwordHash, role, isActive) VALUES (?, ?, ?, ?, ?, 'super_admin', 1)",
        (uid, config.SUPER_ADMIN_NAME or "FuelSlot Super Admin", email, "", pw_hash),
    )
    db.commit()
    log.info("Provisioned initial platform Super Admin account; rotate initial bootstrap password after first login", {"userId": uid})
