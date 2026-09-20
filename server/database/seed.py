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


def seed_database(db: sqlite3.Connection) -> None:
    log.info("Seeding initial data into SQLite...")

    # ─── Demo Users ────────────────────────────────────────────
    demo_password = hash_password("Demo@123")
    users = [
        ("user-customer-demo", "Mohan K.", "customer@fuelslot.in", "+91 98765 43210", demo_password, "customer"),
        ("user-attendant-demo", "Ramesh Babu", "attendant@fuelslot.in", "+91 98400 12345", demo_password, "attendant"),
        ("user-owner-demo", "Suresh Kumar", "owner@fuelslot.in", "+91 99000 11223", demo_password, "owner"),
        ("user-admin-demo", "FuelSlot Admin", "admin@fuelslot.in", "+91 90000 00001", demo_password, "admin"),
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
            "prices": {"petrol": 102.86, "diesel": 94.27, "premium": 110.50, "cng": 86.50},
            "amenities": ["Air Gauge", "Clean Restrooms", "Digital Payment", "EV Charging", "Loyalty Program", "Quick Mart"],
            "imageUrl": "https://images.unsplash.com/photo-1545454675-3531b543be5d?auto=format&fit=crop&w=800&q=80",
            "phone": "+91 98400 12345"
        },
        {
            "id": "pump-iocl-tnagar", "name": "IndianOil – T. Nagar Hub", "brand": "IndianOil", "area": "T. Nagar",
            "address": "Usman Road, T. Nagar, Chennai – 600017", "city": "Chennai", "distanceKm": 3.5, "rating": 4.2,
            "totalReviews": 218, "isOpen": 1, "openHours": "06:00 AM – 10:00 PM", "availableSlotsCount": 8,
            "approxServiceTime": "5-7 mins", "fuels": ["petrol", "diesel"],
            "prices": {"petrol": 101.50, "diesel": 93.80, "premium": 109.00, "cng": 85.00},
            "amenities": ["Air Gauge", "Digital Payment", "Clean Restrooms"],
            "imageUrl": "https://images.unsplash.com/photo-1567581697967-c1a5e6547e37?auto=format&fit=crop&w=800&q=80",
            "phone": "+91 98400 67890"
        },
        {
            "id": "pump-bpcl-adyar", "name": "Bharat Petroleum – Adyar", "brand": "Bharat Petroleum", "area": "Adyar",
            "address": "Sardar Patel Road, Adyar, Chennai – 600020", "city": "Chennai", "distanceKm": 5.1, "rating": 4.7,
            "totalReviews": 567, "isOpen": 1, "openHours": "24 Hours Open", "availableSlotsCount": 16,
            "approxServiceTime": "4-6 mins", "fuels": ["petrol", "diesel", "premium", "cng"],
            "prices": {"petrol": 102.50, "diesel": 94.10, "premium": 111.25, "cng": 86.50},
            "amenities": ["Air Gauge", "Clean Restrooms", "Digital Payment", "EV Charging", "Quick Mart", "Loyalty Program", "Car Wash"],
            "imageUrl": "https://images.unsplash.com/photo-1581094288338-2314dddb7ece?auto=format&fit=crop&w=800&q=80",
            "phone": "+91 98400 11111"
        },
        {
            "id": "pump-shell-omr", "name": "Shell – OMR Techpark", "brand": "Shell", "area": "OMR",
            "address": "Old Mahabalipuram Road, Perungudi, Chennai – 600096", "city": "Chennai", "distanceKm": 8.3, "rating": 4.8,
            "totalReviews": 891, "isOpen": 1, "openHours": "24 Hours Open", "availableSlotsCount": 20,
            "approxServiceTime": "5-7 mins", "fuels": ["petrol", "diesel", "premium"],
            "prices": {"petrol": 104.25, "diesel": 96.50, "premium": 115.00, "cng": 88.00},
            "amenities": ["Air Gauge", "Clean Restrooms", "Digital Payment", "EV Charging", "Quick Mart", "Loyalty Program", "Car Wash", "Tyre Check"],
            "imageUrl": "https://images.unsplash.com/photo-1614064641938-3bbee52942c7?auto=format&fit=crop&w=800&q=80",
            "phone": "+91 98400 22222"
        },
        {
            "id": "pump-hp-velachery", "name": "HP Fuel Hub – Velachery", "brand": "HP", "area": "Velachery",
            "address": "Velachery Main Road, Chennai – 600042", "city": "Chennai", "distanceKm": 6.7, "rating": 4.0,
            "totalReviews": 156, "isOpen": 0, "openHours": "06:00 AM – 11:00 PM", "availableSlotsCount": 6,
            "approxServiceTime": "8-10 mins", "fuels": ["petrol", "diesel"],
            "prices": {"petrol": 102.00, "diesel": 93.50, "premium": 109.50, "cng": 85.50},
            "amenities": ["Air Gauge", "Digital Payment"],
            "imageUrl": "https://images.unsplash.com/photo-1565793298595-6a879b1d9492?auto=format&fit=crop&w=800&q=80",
            "phone": "+91 98400 33333"
        },
        {
            "id": "pump-iocl-tambaram", "name": "IndianOil Express – Tambaram", "brand": "IndianOil", "area": "Tambaram",
            "address": "GST Road, Tambaram, Chennai – 600045", "city": "Chennai", "distanceKm": 12.0, "rating": 4.3,
            "totalReviews": 289, "isOpen": 1, "openHours": "05:00 AM – 11:00 PM", "availableSlotsCount": 10,
            "approxServiceTime": "6-8 mins", "fuels": ["petrol", "diesel", "cng"],
            "prices": {"petrol": 101.75, "diesel": 93.90, "premium": 109.25, "cng": 84.50},
            "amenities": ["Air Gauge", "Clean Restrooms", "Digital Payment", "CNG Station"],
            "imageUrl": "https://images.unsplash.com/photo-1613235788366-270e7ac489f3?auto=format&fit=crop&w=800&q=80",
            "phone": "+91 98400 44444"
        },
    ]

    for p in pumps:
        db.execute("""
            INSERT OR IGNORE INTO pumps (
              id, name, brand, area, address, city, distanceKm, rating, totalReviews,
              isOpen, openHours, availableSlotsCount, approxServiceTime, fuels, prices,
              amenities, imageUrl, phone, approvalStatus
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'APPROVED')
        """, (
            p["id"], p["name"], p["brand"], p["area"], p["address"], p["city"],
            p["distanceKm"], p["rating"], p["totalReviews"], p["isOpen"], p["openHours"],
            p["availableSlotsCount"], p["approxServiceTime"], json.dumps(p["fuels"]),
            json.dumps(p["prices"]), json.dumps(p["amenities"]), p["imageUrl"], p["phone"]
        ))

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
