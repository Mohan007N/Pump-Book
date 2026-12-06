# server/modules/fuel_prices/fuel_price_service.py — Core Fuel Price Business Engine
from datetime import datetime, timezone, timedelta
import math
from typing import Any, Optional

from server.database.repositories.fuel_price_repository import fuel_price_repository
from server.database.repositories.pump_repository import pump_repository
from server.modules.fuel_prices.fuel_price_cache_service import fuel_price_cache_service
from server.events.event_bus import event_bus
from server.websocket.channels import ws_broadcast
from server.utils.errors import ValidationError, NotFoundError, ForbiddenError
from server.utils.logger import create_logger

log = create_logger("FuelPriceService")

# Maximum duration before a verified price is considered stale (24 hours)
MAX_PRICE_FRESHNESS_HOURS = 24

ALLOWED_SOURCES = {
    "OMC_API",
    "THIRD_PARTY_API",
    "PUMP_VERIFIED",
    "ADMIN_VERIFIED",
    "AREA_INDICATIVE",
}

ALLOWED_CURRENCIES = {"INR", "USD"}


def _is_price_stale(verified_at_str: Optional[str]) -> bool:
    if not verified_at_str:
        return True
    try:
        # Parse ISO or SQLite datetime
        clean_str = verified_at_str.replace("Z", "+00:00")
        if "T" in clean_str:
            dt = datetime.fromisoformat(clean_str)
        else:
            dt = datetime.strptime(clean_str, "%Y-%m-%d %H:%M:%S").replace(tzinfo=timezone.utc)
        
        now = datetime.now(timezone.utc)
        return (now - dt) > timedelta(hours=MAX_PRICE_FRESHNESS_HOURS)
    except Exception:
        return True


def _haversine_distance(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    # Earth radius in kilometers
    r = 6371.0
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    delta_phi = math.radians(lat2 - lat1)
    delta_lambda = math.radians(lon2 - lon1)

    a = math.sin(delta_phi / 2.0) ** 2 + \
        math.cos(phi1) * math.cos(phi2) * math.sin(delta_lambda / 2.0) ** 2
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))
    return round(r * c, 1)


class FuelPriceService:
    @staticmethod
    def validate_price_input(price: Any, currency: str, source: str, product_id: str, pump_id: str) -> float:
        # Check pump
        pump = pump_repository.find_by_id(pump_id)
        if not pump:
            raise NotFoundError(f"Petrol pump station '{pump_id}' does not exist")

        # Check fuel product
        product = fuel_price_repository.get_product_by_id(product_id)
        if not product:
            raise NotFoundError(f"Fuel product '{product_id}' does not exist")

        # Check numeric price
        try:
            val = float(price)
        except (ValueError, TypeError):
            raise ValidationError("Fuel price must be a valid numeric value")

        if math.isnan(val) or math.isinf(val):
            raise ValidationError("Fuel price cannot be NaN or Infinity")

        if val <= 0:
            raise ValidationError("Fuel price must be strictly greater than 0.00")

        if val > 500.0:
            raise ValidationError("Fuel price exceeds reasonable range limit (₹500/unit)")

        if currency not in ALLOWED_CURRENCIES:
            raise ValidationError(f"Invalid currency '{currency}'. Allowed currencies: {', '.join(ALLOWED_CURRENCIES)}")

        if source not in ALLOWED_SOURCES:
            raise ValidationError(f"Invalid price source '{source}'. Allowed sources: {', '.join(ALLOWED_SOURCES)}")

        return round(val, 2)

    @staticmethod
    def get_pump_prices(pump_id: str) -> dict[str, Any]:
        # Check pump existence
        pump = pump_repository.find_by_id(pump_id)
        if not pump:
            raise NotFoundError(f"Pump station '{pump_id}' not found")

        # 1. Check Cache
        cached = fuel_price_cache_service.get(pump_id)
        if cached is not None:
            return {"available": True, "pumpId": pump_id, "pumpName": pump["name"], "prices": cached}

        # 2. Query Repository
        db_prices = fuel_price_repository.get_prices_for_pump(pump_id)
        if not db_prices:
            return {
                "available": False,
                "pumpId": pump_id,
                "pumpName": pump["name"],
                "reason": "PRICE_SOURCE_UNAVAILABLE",
                "message": "Price unavailable for this station",
                "prices": []
            }

        # 3. Format items with freshness and priority
        formatted = []
        for p in db_prices:
            is_stale = _is_price_stale(p.get("verifiedAt"))
            formatted.append({
                "priceId": p["priceId"],
                "fuelProductId": p["fuelProductId"],
                "fuelType": p["fuelCategory"],
                "productName": p["productName"],
                "brand": p["productBrand"],
                "unit": p["unit"],
                "pricePerLitre": p["pricePerUnit"],
                "currency": p["currency"],
                "source": p["source"],
                "sourceReference": p.get("sourceReference"),
                "verifiedAt": p.get("verifiedAt"),
                "isIndicative": bool(p.get("isIndicative")),
                "isStale": is_stale,
                "displayStatus": "Price update pending" if is_stale else "Verified"
            })

        # 4. Save to Cache
        fuel_price_cache_service.set(pump_id, formatted, ttl=300)

        return {
            "available": len(formatted) > 0,
            "pumpId": pump_id,
            "pumpName": pump["name"],
            "prices": formatted
        }

    @staticmethod
    def get_price_history(pump_id: str, product_id: Optional[str] = None, limit: int = 50) -> list[dict[str, Any]]:
        pump = pump_repository.find_by_id(pump_id)
        if not pump:
            raise NotFoundError(f"Pump station '{pump_id}' not found")
        return fuel_price_repository.get_price_history(pump_id, product_id, limit)

    @staticmethod
    def update_pump_price(
        pump_id: str,
        product_id: str,
        price: Any,
        user: dict[str, Any],
        source: str = "PUMP_VERIFIED",
        currency: str = "INR",
        source_reference: Optional[str] = None
    ) -> dict[str, Any]:
        # Authorization check (owner of this pump or platform_operator / super_admin)
        from server.middleware.authorization import assert_pump_access, get_normalized_role, is_platform_operator
        user_role = get_normalized_role(user)
        if user_role != "owner" and not is_platform_operator(user):
            raise ForbiddenError("Only station owners or platform operators can update fuel prices")
        if user_role == "owner":
            assert_pump_access(user, pump_id, allow_operator=False)

        # Validate input
        clean_price = FuelPriceService.validate_price_input(price, currency, source, product_id, pump_id)

        # Get old price for audit log
        existing_prices = fuel_price_repository.get_prices_for_pump(pump_id)
        old_val = None
        for p in existing_prices:
            if p["fuelProductId"] == product_id:
                old_val = str(p["pricePerUnit"])
                break

        # Upsert in DB & append to history
        updated = fuel_price_repository.upsert_price(
            pump_id=pump_id,
            fuel_product_id=product_id,
            price_per_unit=clean_price,
            currency=currency,
            source=source,
            changed_by=user.get("id", "unknown_user"),
            source_reference=source_reference or f"Updated by {user.get('name', 'Owner')}"
        )

        # Invalidate Cache
        fuel_price_cache_service.invalidate(pump_id)

        # Audit Log
        action_name = "ADMIN_OVERRIDE" if is_platform_operator(user) else "OWNER_UPDATE"
        fuel_price_repository.create_audit_log(
            user_id=user.get("id"),
            action=action_name,
            pump_id=pump_id,
            fuel_product_id=product_id,
            old_value=old_val,
            new_value=str(clean_price),
            source=source
        )

        # Publish Event & Real-Time WebSocket broadcast
        event_payload = {
            "pumpId": pump_id,
            "fuelProductId": product_id,
            "pricePerUnit": clean_price,
            "source": source,
            "updatedAt": datetime.now(timezone.utc).isoformat(),
            "updatedBy": user.get("name")
        }
        event_bus.emit("fuel-price.updated", event_payload)

        # Direct channel broadcast
        ws_broadcast(f"pumps:{pump_id}", {
            "type": "FUEL_PRICE_UPDATED",
            "data": event_payload
        })
        ws_broadcast("prices:all", {
            "type": "FUEL_PRICE_UPDATED",
            "data": event_payload
        })

        log.info(f"Price updated for {pump_id} {product_id}: INR {clean_price} by {user.get('id')}")
        return updated

    @staticmethod
    def admin_verify_price(price_id: str, user: dict[str, Any], approve: bool = True) -> dict[str, Any]:
        from server.middleware.authorization import is_platform_operator
        if not is_platform_operator(user):
            raise ForbiddenError("Only platform administrators can verify or reject fuel prices")

        price = fuel_price_repository.get_price_by_id(price_id)
        if not price:
            raise NotFoundError(f"Fuel price record '{price_id}' not found")

        pump_id = price["pumpId"]
        product_id = price["fuelProductId"]
        new_source = "ADMIN_VERIFIED" if approve else "PUMP_VERIFIED"

        updated = fuel_price_repository.upsert_price(
            pump_id=pump_id,
            fuel_product_id=product_id,
            price_per_unit=price["pricePerUnit"],
            currency=price["currency"],
            source=new_source,
            changed_by=user.get("id", "admin"),
            source_reference=f"Admin {'Verified' if approve else 'Flagged'} by {user.get('name', 'Admin')}"
        )

        fuel_price_cache_service.invalidate(pump_id)

        action = "ADMIN_VERIFY" if approve else "ADMIN_REJECT"
        fuel_price_repository.create_audit_log(
            user_id=user.get("id"),
            action=action,
            pump_id=pump_id,
            fuel_product_id=product_id,
            old_value=price["source"],
            new_value=new_source,
            source=new_source
        )

        return updated

    @staticmethod
    def get_nearby_pumps_with_prices(
        lat: Optional[float] = None,
        lng: Optional[float] = None,
        radius_km: float = 10.0,
        city: Optional[str] = None
    ) -> list[dict[str, Any]]:
        """Returns approved partner pumps with verified fuel prices, optionally filtered by real coordinates."""
        approved_pumps = pump_repository.find_all("APPROVED")

        results = []
        has_user_coords = lat is not None and lng is not None

        for p in approved_pumps:
            if city and city.lower() not in (p.get("city") or "").lower():
                continue

            pump_lat = p.get("latitude")
            pump_lng = p.get("longitude")
            if has_user_coords:
                if pump_lat is None or pump_lng is None:
                    continue
                dist = _haversine_distance(float(lat), float(lng), float(pump_lat), float(pump_lng))
                if dist > radius_km:
                    continue
            else:
                dist = None

            price_data = FuelPriceService.get_pump_prices(p["id"])
            results.append({
                "id": p["id"],
                "name": p["name"],
                "brand": p["brand"],
                "area": p.get("area", ""),
                "address": p.get("address", ""),
                "city": p.get("city", ""),
                "state": p.get("state", ""),
                "latitude": pump_lat,
                "longitude": pump_lng,
                "distanceKm": dist,
                "rating": p.get("rating"),
                "isOpen": bool(p.get("isOpen", True)),
                "isPartner": True,
                "bookingAvailable": True,
                "availableSlotsCount": p.get("availableSlotsCount", 0),
                "approxServiceTime": p.get("approxServiceTime", "6-8 mins"),
                "imageUrl": p.get("imageUrl"),
                "fuelPrices": price_data.get("prices", []),
                "pricesAvailable": price_data.get("available", False)
            })

        if has_user_coords:
            results.sort(key=lambda x: x["distanceKm"] if x["distanceKm"] is not None else 9999.0)
        else:
            results.sort(key=lambda x: x["name"])
        return results


fuel_price_service = FuelPriceService()
