# server/database/repositories/fuel_price_repository.py — Fuel Price Data Access Object
from typing import Any, Optional
from server.database.connection import get_db, now_utc_iso
from server.utils.helpers import generate_id


class FuelPriceRepository:
    @staticmethod
    def get_prices_for_pump(pump_id: str) -> list[dict[str, Any]]:
        cursor = get_db().execute("""
            SELECT 
              fp.id as priceId,
              fp.pumpId,
              fp.fuelProductId,
              prod.name as productName,
              prod.brand as productBrand,
              prod.category as fuelCategory,
              prod.unit,
              fp.pricePerUnit,
              fp.currency,
              fp.source,
              fp.sourceReference,
              fp.effectiveFrom,
              fp.effectiveUntil,
              fp.verifiedAt,
              fp.isIndicative,
              fp.updatedAt
            FROM fuel_prices fp
            JOIN fuel_products prod ON fp.fuelProductId = prod.id
            WHERE fp.pumpId = ? AND prod.isActive = 1
            ORDER BY 
              CASE fp.source 
                WHEN 'OMC_API' THEN 1 
                WHEN 'THIRD_PARTY_API' THEN 2 
                WHEN 'PUMP_VERIFIED' THEN 3 
                WHEN 'ADMIN_VERIFIED' THEN 4 
                WHEN 'AREA_INDICATIVE' THEN 5 
                ELSE 6 
              END ASC,
              prod.category ASC
        """, (pump_id,))
        return [dict(row) for row in cursor.fetchall()]

    @staticmethod
    def get_price_by_id(price_id: str) -> Optional[dict[str, Any]]:
        cursor = get_db().execute("""
            SELECT 
              fp.*,
              prod.name as productName,
              prod.brand as productBrand,
              prod.category as fuelCategory,
              prod.unit
            FROM fuel_prices fp
            JOIN fuel_products prod ON fp.fuelProductId = prod.id
            WHERE fp.id = ?
        """, (price_id,))
        row = cursor.fetchone()
        return dict(row) if row else None

    @staticmethod
    def get_price_history(pump_id: str, fuel_product_id: Optional[str] = None, limit: int = 50) -> list[dict[str, Any]]:
        db = get_db()
        if fuel_product_id:
            cursor = db.execute("""
                SELECT 
                  h.*,
                  prod.name as productName,
                  prod.category as fuelCategory,
                  prod.unit
                FROM fuel_price_history h
                JOIN fuel_products prod ON h.fuelProductId = prod.id
                WHERE h.pumpId = ? AND h.fuelProductId = ?
                ORDER BY h.changedAt DESC, h.id DESC
                LIMIT ?
            """, (pump_id, fuel_product_id, limit))
        else:
            cursor = db.execute("""
                SELECT 
                  h.*,
                  prod.name as productName,
                  prod.category as fuelCategory,
                  prod.unit
                FROM fuel_price_history h
                JOIN fuel_products prod ON h.fuelProductId = prod.id
                WHERE h.pumpId = ?
                ORDER BY h.changedAt DESC, h.id DESC
                LIMIT ?
            """, (pump_id, limit))
        return [dict(row) for row in cursor.fetchall()]

    @staticmethod
    def upsert_price(
        pump_id: str,
        fuel_product_id: str,
        price_per_unit: float,
        currency: str = "INR",
        source: str = "PUMP_VERIFIED",
        changed_by: str = "system",
        source_reference: Optional[str] = None,
        is_indicative: int = 0
    ) -> dict[str, Any]:
        db = get_db()
        # 1. Check existing price
        cursor = db.execute(
            "SELECT id, pricePerUnit FROM fuel_prices WHERE pumpId = ? AND fuelProductId = ?",
            (pump_id, fuel_product_id)
        )
        existing = cursor.fetchone()
        old_price = existing["pricePerUnit"] if existing else None
        price_id = existing["id"] if existing else generate_id("fp")

        from datetime import datetime, timezone
        now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

        # 2. Insert or replace in fuel_prices
        db.execute("""
            INSERT INTO fuel_prices (
              id, pumpId, fuelProductId, pricePerUnit, currency, source,
              sourceReference, effectiveFrom, verifiedAt, isIndicative, updatedAt
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(pumpId, fuelProductId) DO UPDATE SET
              pricePerUnit = excluded.pricePerUnit,
              currency = excluded.currency,
              source = excluded.source,
              sourceReference = excluded.sourceReference,
              verifiedAt = excluded.verifiedAt,
              isIndicative = excluded.isIndicative,
              updatedAt = excluded.updatedAt
        """, (
            price_id, pump_id, fuel_product_id, price_per_unit, currency,
            source, source_reference, now_iso, now_iso, is_indicative, now_iso
        ))

        # 3. Append to fuel_price_history
        history_id = generate_id("fph")
        db.execute("""
            INSERT INTO fuel_price_history (
              id, pumpId, fuelProductId, oldPrice, newPrice, currency,
              source, changedBy, sourceReference, changedAt
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            history_id, pump_id, fuel_product_id, old_price, price_per_unit,
            currency, source, changed_by, source_reference, now_iso
        ))

        db.commit()
        return FuelPriceRepository.get_price_by_id(price_id)  # type: ignore

    @staticmethod
    def get_fuel_products(active_only: bool = True) -> list[dict[str, Any]]:
        db = get_db()
        if active_only:
            cursor = db.execute("SELECT * FROM fuel_products WHERE isActive = 1 ORDER BY category ASC, name ASC")
        else:
            cursor = db.execute("SELECT * FROM fuel_products ORDER BY category ASC, name ASC")
        return [dict(row) for row in cursor.fetchall()]

    @staticmethod
    def get_product_by_id(product_id: str) -> Optional[dict[str, Any]]:
        cursor = get_db().execute("SELECT * FROM fuel_products WHERE id = ?", (product_id,))
        row = cursor.fetchone()
        return dict(row) if row else None

    @staticmethod
    def get_product_by_category(category: str) -> Optional[dict[str, Any]]:
        cursor = get_db().execute("SELECT * FROM fuel_products WHERE category = ? AND isActive = 1 LIMIT 1", (category.upper(),))
        row = cursor.fetchone()
        return dict(row) if row else None

    @staticmethod
    def create_price_snapshot(
        booking_id: str,
        fuel_product_id: str,
        price_per_unit: float,
        currency: str = "INR",
        source: str = "PUMP_VERIFIED"
    ) -> dict[str, Any]:
        db = get_db()
        snapshot_id = generate_id("fps")
        now = now_utc_iso()
        db.execute("""
            INSERT INTO booking_fuel_price_snapshots (
              id, bookingId, fuelProductId, pricePerUnit, currency, source, capturedAt
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(bookingId) DO UPDATE SET
              fuelProductId = excluded.fuelProductId,
              pricePerUnit = excluded.pricePerUnit,
              currency = excluded.currency,
              source = excluded.source,
              capturedAt = excluded.capturedAt
        """, (snapshot_id, booking_id, fuel_product_id, price_per_unit, currency, source, now))
        db.commit()
        cursor = db.execute("SELECT * FROM booking_fuel_price_snapshots WHERE bookingId = ?", (booking_id,))
        return dict(cursor.fetchone())

    @staticmethod
    def get_snapshot_for_booking(booking_id: str) -> Optional[dict[str, Any]]:
        cursor = get_db().execute("""
            SELECT s.*, p.name as productName, p.category as fuelCategory, p.unit
            FROM booking_fuel_price_snapshots s
            JOIN fuel_products p ON s.fuelProductId = p.id
            WHERE s.bookingId = ?
        """, (booking_id,))
        row = cursor.fetchone()
        return dict(row) if row else None

    @staticmethod
    def create_audit_log(
        user_id: Optional[str],
        action: str,
        pump_id: str,
        fuel_product_id: Optional[str] = None,
        old_value: Optional[str] = None,
        new_value: Optional[str] = None,
        source: Optional[str] = None
    ) -> None:
        db = get_db()
        audit_id = generate_id("log")
        db.execute("""
            INSERT INTO price_audit_logs (
              id, userId, action, pumpId, fuelProductId, oldValue, newValue, source, timestamp
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (audit_id, user_id, action, pump_id, fuel_product_id, old_value, new_value, source, now_utc_iso()))
        db.commit()

    @staticmethod
    def get_audit_logs(pump_id: Optional[str] = None, limit: int = 100) -> list[dict[str, Any]]:
        db = get_db()
        if pump_id:
            cursor = db.execute("""
                SELECT * FROM price_audit_logs WHERE pumpId = ? ORDER BY timestamp DESC LIMIT ?
            """, (pump_id, limit))
        else:
            cursor = db.execute("""
                SELECT * FROM price_audit_logs ORDER BY timestamp DESC LIMIT ?
            """, (limit,))
        return [dict(row) for row in cursor.fetchall()]

    @staticmethod
    def admin_get_fuel_prices(
        pump_id: Optional[str] = None,
        city: Optional[str] = None,
        brand: Optional[str] = None,
        category: Optional[str] = None,
        source: Optional[str] = None
    ) -> list[dict[str, Any]]:
        sql = """
            SELECT 
              fp.id as priceId,
              fp.pumpId,
              p.name as pumpName,
              p.city,
              p.brand as pumpBrand,
              fp.fuelProductId,
              prod.name as productName,
              prod.category as fuelCategory,
              prod.unit,
              fp.pricePerUnit,
              fp.currency,
              fp.source,
              fp.sourceReference,
              fp.effectiveFrom,
              fp.verifiedAt,
              fp.isIndicative,
              fp.updatedAt
            FROM fuel_prices fp
            JOIN pumps p ON fp.pumpId = p.id
            JOIN fuel_products prod ON fp.fuelProductId = prod.id
            WHERE 1=1
        """
        params = []
        if pump_id:
            sql += " AND fp.pumpId = ?"
            params.append(pump_id)
        if city:
            sql += " AND p.city LIKE ?"
            params.append(f"%{city}%")
        if brand:
            sql += " AND p.brand = ?"
            params.append(brand)
        if category:
            sql += " AND prod.category = ?"
            params.append(category.upper())
        if source:
            sql += " AND fp.source = ?"
            params.append(source)

        sql += " ORDER BY p.name ASC, prod.category ASC"
        cursor = get_db().execute(sql, tuple(params))
        return [dict(row) for row in cursor.fetchall()]


fuel_price_repository = FuelPriceRepository()
