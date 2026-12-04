# server/modules/pumps/pump_routes.py
from typing import Any, Optional
from fastapi import APIRouter, Depends, Query, Response, status
from pydantic import BaseModel
from server.modules.pumps.pump_service import pump_service
from server.middleware.auth import get_optional_user, require_roles

router = APIRouter(prefix="/pumps", tags=["pumps"])


class RegisterPumpRequest(BaseModel):
    name: str
    brand: str
    area: str
    address: str
    city: str
    state: Optional[str] = None
    country: Optional[str] = "India"
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    distanceKm: Optional[float] = None
    openHours: Optional[str] = "06:00 AM - 11:00 PM"
    slotCapacity: Optional[int] = 4
    availableSlotsCount: Optional[int] = 16
    approxServiceTime: Optional[str] = "6-8 mins"
    fuels: Optional[list[str]] = ["petrol", "diesel"]
    prices: Optional[dict[str, float]] = None
    amenities: Optional[list[str]] = []
    imageUrl: Optional[str] = ""
    phone: Optional[str] = ""
    businessName: Optional[str] = None
    gstin: Optional[str] = None
    licenseNumber: Optional[str] = None
    documents: Optional[list[str]] = None


class UpdateStatusRequest(BaseModel):
    status: str
    reason: Optional[str] = None


@router.get("")
async def list_pumps(
    status: Optional[str] = None,
    user: Any = Depends(get_optional_user)
) -> list[dict[str, Any]]:
    return pump_service.list_pumps(status, user=user)


@router.get("/mine")
async def list_my_pumps(
    user: Any = Depends(require_roles("owner", "admin", "platform_operator"))
) -> list[dict[str, Any]]:
    uid = user.get("userId") or user.get("id")
    if not uid:
        return []
    return pump_service.list_owner_pumps(uid)


@router.get("/search")
async def search_pumps(
    brand: Optional[str] = None,
    fuelType: Optional[str] = None,
    isOpen: Optional[str] = None,
    city: Optional[str] = None,
    _user: Any = Depends(get_optional_user)
) -> list[dict[str, Any]]:
    is_open_bool = None
    if isOpen is not None:
        is_open_bool = isOpen.lower() in ("true", "1")

    return pump_service.search({
        "brand": brand,
        "fuelType": fuelType,
        "isOpen": is_open_bool,
        "city": city
    })


@router.get("/discover")
async def discover_nearby_pumps(
    lat: float = Query(..., ge=-90, le=90, description="Latitude"),
    lng: float = Query(..., ge=-180, le=180, description="Longitude"),
    radiusKm: float = Query(5.0, ge=0.5, le=50.0, description="Radius in kilometers"),
    fuelType: Optional[str] = Query(None, description="petrol, diesel, cng, ev"),
    isOpen: Optional[str] = Query(None, description="true/false"),
    includeExternal: bool = Query(True, description="Include external stations (discovery only)"),
    limit: Optional[int] = Query(None, description="Max results to return"),
    _user: Any = Depends(get_optional_user),
) -> dict[str, Any]:
    is_open_bool = None
    if isOpen is not None:
        is_open_bool = isOpen.lower() in ("true", "1")

    return pump_service.get_nearby_with_meta(
        lat=lat,
        lng=lng,
        radius_km=radiusKm,
        fuel_type=fuelType,
        is_open=is_open_bool,
        limit=limit,
        include_external=includeExternal,
    )


@router.get("/nearby")
async def get_nearby_pumps(
    response: Response,
    lat: float = Query(..., ge=-90, le=90, description="Latitude"),
    lng: float = Query(..., ge=-180, le=180, description="Longitude"),
    radiusKm: float = Query(5.0, ge=0.5, le=50.0, description="Radius in kilometers"),
    fuelType: Optional[str] = Query(None, description="petrol, diesel, cng, ev"),
    isOpen: Optional[str] = Query(None, description="true/false"),
    includeExternal: bool = Query(True, description="Include external stations (discovery only)"),
    includeMeta: bool = Query(False, description="Include discovery diagnostics envelope"),
    limit: Optional[int] = Query(None, description="Max results to return"),
    _user: Any = Depends(get_optional_user)
) -> Any:
    is_open_bool = None
    if isOpen is not None:
        is_open_bool = isOpen.lower() in ("true", "1")

    result = pump_service.get_nearby_with_meta(
        lat=lat,
        lng=lng,
        radius_km=radiusKm,
        fuel_type=fuelType,
        is_open=is_open_bool,
        limit=limit,
        include_external=includeExternal,
    )
    diag = result.get("diagnostics") or {}
    response.headers["X-Discovery-Google-Status"] = str((diag.get("googlePlaces") or {}).get("status") or "UNKNOWN")
    response.headers["X-Discovery-OSM-Status"] = str((diag.get("openStreetMap") or {}).get("status") or "UNKNOWN")
    response.headers["X-Discovery-Degraded"] = "true" if diag.get("degraded") else "false"
    if includeMeta:
        return result
    return result["stations"]


@router.get("/{pump_id}")
async def get_pump(
    pump_id: str,
    user: Any = Depends(get_optional_user)
) -> dict[str, Any]:
    return pump_service.get_pump_by_id(pump_id, user=user)


@router.post("", status_code=status.HTTP_201_CREATED)
async def register_pump(
    req: RegisterPumpRequest,
    user: Any = Depends(require_roles("owner", "admin", "platform_operator"))
) -> dict[str, Any]:
    data = req.model_dump()
    if user.get("role") == "owner":
        data["ownerId"] = user.get("userId")
    pump = pump_service.register_pump(data)
    if user.get("role") == "owner" and user.get("userId"):
        from server.database.repositories.user_repository import user_repository
        user_repository.update(user["userId"], {"pumpId": pump["id"]})
    return pump


@router.patch("/{pump_id}/status")
async def update_status(
    pump_id: str,
    req: UpdateStatusRequest,
    user: Any = Depends(require_roles("platform_operator", "admin"))
) -> dict[str, Any]:
    return pump_service.update_status(
        pump_id,
        req.status,
        reason=req.reason,
        reviewer_id=user.get("userId"),
    )
