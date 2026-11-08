# server/modules/pumps/pump_routes.py
from typing import Any, Optional
from fastapi import APIRouter, Depends, Query, status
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
    distanceKm: Optional[float] = 3.5
    openHours: Optional[str] = "24 Hours Open"
    availableSlotsCount: Optional[int] = 16
    approxServiceTime: Optional[str] = "6-8 mins"
    fuels: Optional[list[str]] = ["petrol", "diesel"]
    prices: Optional[dict[str, float]] = None
    amenities: Optional[list[str]] = []
    imageUrl: Optional[str] = ""
    phone: Optional[str] = ""


class UpdateStatusRequest(BaseModel):
    status: str


@router.get("")
async def list_pumps(
    status: Optional[str] = None,
    _user: Any = Depends(get_optional_user)
) -> list[dict[str, Any]]:
    return pump_service.list_pumps(status)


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


@router.get("/nearby")
async def get_nearby_pumps(
    lat: float = Query(..., description="Latitude"),
    lng: float = Query(..., description="Longitude"),
    radiusKm: float = Query(5.0, description="Radius in kilometers"),
    fuelType: Optional[str] = Query(None, description="petrol, diesel, cng, ev"),
    isOpen: Optional[str] = Query(None, description="true/false"),
    limit: Optional[int] = Query(None, description="Max results to return"),
    _user: Any = Depends(get_optional_user)
) -> list[dict[str, Any]]:
    is_open_bool = None
    if isOpen is not None:
        is_open_bool = isOpen.lower() in ("true", "1")

    return pump_service.get_nearby(
        lat=lat,
        lng=lng,
        radius_km=radiusKm,
        fuel_type=fuelType,
        is_open=is_open_bool,
        limit=limit
    )


@router.get("/{pump_id}")
async def get_pump(
    pump_id: str,
    _user: Any = Depends(get_optional_user)
) -> dict[str, Any]:
    return pump_service.get_pump_by_id(pump_id)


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
    _user: Any = Depends(require_roles("platform_operator", "admin"))
) -> dict[str, Any]:
    return pump_service.update_status(pump_id, req.status)
