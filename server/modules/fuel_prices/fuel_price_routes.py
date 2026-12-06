# server/modules/fuel_prices/fuel_price_routes.py — Fuel Price API Endpoints
from typing import Any, Optional
from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field

from server.middleware.auth import get_current_user, require_roles
from server.middleware.authorization import assert_pump_access, is_platform_operator
from server.modules.fuel_prices.fuel_price_service import fuel_price_service
from server.database.repositories.fuel_price_repository import fuel_price_repository

router = APIRouter(tags=["Fuel Prices"])


class CreateFuelPriceRequest(BaseModel):
    fuelProductId: str
    pricePerUnit: float = Field(..., gt=0, description="Price per unit (e.g. litre/kg)")
    currency: str = Field(default="INR")
    source: str = Field(default="PUMP_VERIFIED")
    sourceReference: Optional[str] = None


class UpdateFuelPriceRequest(BaseModel):
    pricePerUnit: float = Field(..., gt=0)
    currency: Optional[str] = "INR"
    source: Optional[str] = "PUMP_VERIFIED"
    sourceReference: Optional[str] = None


class AdminOverrideRequest(BaseModel):
    pricePerUnit: float = Field(..., gt=0)
    reason: Optional[str] = None


# ─── Public / Customer Read Endpoints ─────────────────────────

@router.get("/pumps/{pump_id}/fuel-prices")
def get_pump_fuel_prices(pump_id: str):
    """Fetch current verified fuel prices for a specific station."""
    return fuel_price_service.get_pump_prices(pump_id)


@router.get("/pumps/{pump_id}/fuel-prices/history")
def get_pump_fuel_price_history(
    pump_id: str,
    fuelProductId: Optional[str] = Query(None),
    limit: int = Query(50, ge=1, le=100)
):
    """Fetch chronological price modification history for a station."""
    return fuel_price_service.get_price_history(pump_id, fuelProductId, limit)


@router.get("/fuel-products")
def get_fuel_products():
    """Fetch active fuel products catalog (MS, HSD, Premium, CNG, EV, etc.)."""
    return fuel_price_repository.get_fuel_products(active_only=True)


@router.get("/pumps/nearby")
def get_nearby_pumps_with_prices(
    lat: Optional[float] = Query(None),
    lng: Optional[float] = Query(None),
    radiusKm: float = Query(15.0, ge=1, le=100),
    city: Optional[str] = Query(None)
):
    """
    Optimized single roundtrip endpoint returning nearby stations + real-time verified prices.
    Eliminates N+1 client-side HTTP calls.
    """
    return fuel_price_service.get_nearby_pumps_with_prices(lat, lng, radiusKm, city)


# ─── Owner / Manager / Admin Mutation Endpoints ───────────────

@router.post("/pumps/{pump_id}/fuel-prices")
def create_pump_fuel_price(
    pump_id: str,
    req: CreateFuelPriceRequest,
    user: dict[str, Any] = Depends(require_roles(["owner", "admin", "platform_operator"]))
):
    """Owner / Platform Operator: Submit or update fuel price for station."""
    if not is_platform_operator(user):
        assert_pump_access(user, pump_id, allow_operator=False)

    return fuel_price_service.update_pump_price(
        pump_id=pump_id,
        product_id=req.fuelProductId,
        price=req.pricePerUnit,
        user=user,
        source=req.source,
        currency=req.currency,
        source_reference=req.sourceReference
    )


@router.patch("/pumps/{pump_id}/fuel-prices/{price_id}")
def update_pump_fuel_price(
    pump_id: str,
    price_id: str,
    req: UpdateFuelPriceRequest,
    user: dict[str, Any] = Depends(require_roles(["owner", "admin", "platform_operator"]))
):
    """Owner / Platform Operator: Update an existing fuel price."""
    from server.utils.errors import NotFoundError
    if not is_platform_operator(user):
        assert_pump_access(user, pump_id, allow_operator=False)

    price_record = fuel_price_repository.get_price_by_id(price_id)
    if not price_record or str(price_record.get("pumpId")) != str(pump_id):
        raise NotFoundError(f"Fuel price record '{price_id}' not found for station '{pump_id}'")

    return fuel_price_service.update_pump_price(
        pump_id=pump_id,
        product_id=price_record["fuelProductId"],
        price=req.pricePerUnit,
        user=user,
        source=req.source or "PUMP_VERIFIED",
        currency=req.currency or "INR",
        source_reference=req.sourceReference
    )


# ─── Admin Console Endpoints ─────────────────────────────────

@router.get("/admin/fuel-prices")
def admin_list_fuel_prices(
    pumpId: Optional[str] = Query(None),
    city: Optional[str] = Query(None),
    brand: Optional[str] = Query(None),
    category: Optional[str] = Query(None),
    source: Optional[str] = Query(None),
    user: dict[str, Any] = Depends(require_roles(["super_admin", "platform_operator", "admin"]))
):
    """Admin: Filter and inspect all fuel prices across stations."""
    return fuel_price_repository.admin_get_fuel_prices(
        pump_id=pumpId,
        city=city,
        brand=brand,
        category=category,
        source=source
    )


@router.post("/admin/fuel-prices/{price_id}/verify")
def admin_verify_fuel_price(
    price_id: str,
    user: dict[str, Any] = Depends(require_roles(["super_admin", "platform_operator", "admin"]))
):
    """Admin: Mark a price as verified."""
    return fuel_price_service.admin_verify_price(price_id, user, approve=True)


@router.post("/admin/fuel-prices/{price_id}/reject")
def admin_reject_fuel_price(
    price_id: str,
    user: dict[str, Any] = Depends(require_roles(["super_admin", "platform_operator", "admin"]))
):
    """Admin: Reject / flag price change."""
    return fuel_price_service.admin_verify_price(price_id, user, approve=False)


@router.post("/admin/fuel-prices/{price_id}/override")
def admin_override_fuel_price(
    price_id: str,
    req: AdminOverrideRequest,
    user: dict[str, Any] = Depends(require_roles(["super_admin", "platform_operator", "admin"]))
):
    """Admin: Force override price value with audit log."""
    price_record = fuel_price_repository.get_price_by_id(price_id)
    if not price_record:
        from server.utils.errors import NotFoundError
        raise NotFoundError(f"Fuel price record '{price_id}' not found")

    return fuel_price_service.update_pump_price(
        pump_id=price_record["pumpId"],
        product_id=price_record["fuelProductId"],
        price=req.pricePerUnit,
        user=user,
        source="ADMIN_VERIFIED",
        currency=price_record["currency"],
        source_reference=req.reason or "Admin Override"
    )


@router.get("/admin/fuel-prices/audit-logs")
def admin_get_price_audit_logs(
    pumpId: Optional[str] = Query(None),
    limit: int = Query(100, ge=1, le=500),
    user: dict[str, Any] = Depends(require_roles(["super_admin", "platform_operator", "admin"]))
):
    """Admin: Fetch complete audit log of price modifications."""
    return fuel_price_repository.get_audit_logs(pump_id=pumpId, limit=limit)
