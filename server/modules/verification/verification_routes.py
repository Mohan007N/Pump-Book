# server/modules/verification/verification_routes.py
# REST routes for Owner Station Registration/Claiming & Super Admin Station Verification
from typing import Any, Optional
from fastapi import APIRouter, Depends, File, Form, Query, Response, UploadFile, status
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel

from server.config import config

from server.database.repositories.pump_repository import pump_repository
from server.middleware.auth import get_current_user, require_roles
from server.modules.geolocation.station_discovery_service import station_discovery_service
from server.modules.verification.document_service import document_service
from server.modules.verification.duplicate_detection_service import duplicate_detection_service
from server.modules.verification.station_application_service import station_application_service

owner_router = APIRouter(prefix="/station-applications", tags=["station-verification"])
admin_router = APIRouter(prefix="/super-admin", tags=["super-admin-verification"])


class StationApplicationPayload(BaseModel):
    stationName: str
    brand: str
    address: str
    area: Optional[str] = None
    city: str
    district: Optional[str] = None
    state: Optional[str] = None
    pincode: Optional[str] = None
    latitude: float
    longitude: float
    contactNumber: str
    officialEmail: Optional[str] = None
    ownerName: str
    ownerPhone: str
    ownerEmail: Optional[str] = None
    openHours: Optional[str] = "06:00 AM - 11:00 PM"
    fuels: Optional[list[str]] = ["petrol", "diesel"]
    slotCapacity: Optional[int] = 4
    businessName: Optional[str] = None
    gstin: Optional[str] = None
    licenseNumber: Optional[str] = None
    dealershipCode: Optional[str] = None
    bankAccountLast4: Optional[str] = None
    ifscCode: Optional[str] = None
    upiId: Optional[str] = None
    authorityConfirmed: bool = False
    googlePlaceId: Optional[str] = None
    externalStationId: Optional[str] = None
    externalSource: Optional[str] = "GOOGLE_PLACES"
    correctionNotes: Optional[str] = None
    originalName: Optional[str] = None
    originalAddress: Optional[str] = None
    originalLatitude: Optional[float] = None
    originalLongitude: Optional[float] = None
    originalExternalSnapshot: Optional[dict[str, Any]] = None


class DuplicateCheckPayload(BaseModel):
    stationName: str
    address: str
    latitude: float
    longitude: float
    googlePlaceId: Optional[str] = None


class ResubmitInfoPayload(BaseModel):
    responseNotes: str
    stationName: Optional[str] = None
    address: Optional[str] = None
    contactNumber: Optional[str] = None
    openHours: Optional[str] = None
    businessName: Optional[str] = None
    gstin: Optional[str] = None
    licenseNumber: Optional[str] = None
    dealershipCode: Optional[str] = None
    upiId: Optional[str] = None


class WithdrawPayload(BaseModel):
    reason: Optional[str] = None


class ReviewNotePayload(BaseModel):
    notes: Optional[str] = None


class ReasonRequiredPayload(BaseModel):
    reason: str


# ─── Owner & Authenticated Applicant Routes ────────────────────────

@owner_router.post("/check-duplicates")
async def check_duplicates(
    req: DuplicateCheckPayload,
    _user: Any = Depends(require_roles("owner")),
) -> dict[str, Any]:
    return duplicate_detection_service.check_duplicates(
        station_name=req.stationName,
        address=req.address,
        latitude=req.latitude,
        longitude=req.longitude,
        google_place_id=req.googlePlaceId,
    )


@owner_router.get("/discover-search")
async def search_discoverable_stations(
    q: str = Query(..., min_length=2),
    lat: Optional[float] = Query(None, ge=-90, le=90),
    lng: Optional[float] = Query(None, ge=-180, le=180),
    _user: Any = Depends(require_roles("owner")),
) -> dict[str, Any]:
    return station_discovery_service.search_external_stations_by_text(q, lat=lat, lng=lng)


@owner_router.post("/register", status_code=status.HTTP_201_CREATED)
async def register_new_station(
    req: StationApplicationPayload,
    user: dict[str, Any] = Depends(require_roles("owner")),
) -> dict[str, Any]:
    return station_application_service.submit_new_registration(user, req.model_dump())


@owner_router.post("/claim", status_code=status.HTTP_201_CREATED)
async def claim_existing_station(
    req: StationApplicationPayload,
    user: dict[str, Any] = Depends(require_roles("owner")),
) -> dict[str, Any]:
    return station_application_service.submit_existing_claim(user, req.model_dump())


@owner_router.get("/my")
async def list_my_applications(
    user: dict[str, Any] = Depends(require_roles("owner")),
) -> list[dict[str, Any]]:
    return station_application_service.list_owner_applications(user)


@owner_router.get("/{application_id}")
async def get_application(
    application_id: str,
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    return station_application_service.get_application_detail(application_id, user)


@owner_router.post("/{application_id}/documents", status_code=status.HTTP_201_CREATED)
async def upload_application_document(
    application_id: str,
    docType: str = Form("OTHER"),
    file: UploadFile = File(...),
    user: dict[str, Any] = Depends(require_roles("owner", "super_admin", "platform_operator", "admin")),
) -> dict[str, Any]:
    raw_bytes = await file.read()
    return station_application_service.upload_document(
        application_id=application_id,
        actor_user=user,
        doc_type=docType,
        filename=file.filename or "document",
        content_type=file.content_type or "",
        content_bytes=raw_bytes,
    )


@owner_router.get("/{application_id}/documents/{doc_id}")
async def download_application_document(
    application_id: str,
    doc_id: str,
    signed: bool = Query(False),
    user: dict[str, Any] = Depends(get_current_user),
):
    doc = document_service.get_document_file(application_id, doc_id, user)
    if signed and doc.get("presignedUrl"):
        return JSONResponse(
            content={
                "url": doc["presignedUrl"],
                "expiresIn": config.S3_PRESIGNED_URL_TTL_SECONDS,
                "originalFilename": doc["originalFilename"],
                "mimeType": doc["mimeType"],
            }
        )
    if doc.get("storageBackend") == "s3":
        content_bytes = document_service.read_document_bytes(doc)
        return Response(
            content=content_bytes,
            media_type=doc["mimeType"],
            headers={
                "Content-Disposition": f'inline; filename="{doc["originalFilename"]}"',
                "Cache-Control": "private, no-store",
            },
        )
    return FileResponse(
        path=doc["storagePath"],
        media_type=doc["mimeType"],
        filename=doc["originalFilename"],
    )


@owner_router.post("/{application_id}/resubmit")
async def resubmit_additional_info(
    application_id: str,
    req: ResubmitInfoPayload,
    user: dict[str, Any] = Depends(require_roles("owner")),
) -> dict[str, Any]:
    return station_application_service.resubmit_additional_info(
        application_id=application_id,
        owner_user=user,
        response_notes=req.responseNotes,
        updates=req.model_dump(exclude={"responseNotes"}, exclude_none=True),
    )


@owner_router.post("/{application_id}/withdraw")
async def withdraw_application(
    application_id: str,
    req: Optional[WithdrawPayload] = None,
    user: dict[str, Any] = Depends(require_roles("owner")),
) -> dict[str, Any]:
    return station_application_service.withdraw_application(
        application_id=application_id,
        owner_user=user,
        reason=req.reason if req else None,
    )


# ─── Super Admin Verification & Station Governance Routes ─────────

@admin_router.get("/summary")
async def get_verification_summary(
    _admin: dict[str, Any] = Depends(require_roles("super_admin", "platform_operator", "admin")),
) -> dict[str, Any]:
    return station_application_service.get_admin_summary()


@admin_router.get("/applications")
async def list_verification_applications(
    statusFilter: Optional[str] = Query(None, alias="status"),
    applicationType: Optional[str] = Query(None, alias="type"),
    search: Optional[str] = None,
    _admin: dict[str, Any] = Depends(require_roles("super_admin", "platform_operator", "admin")),
) -> list[dict[str, Any]]:
    return station_application_service.list_admin_applications(
        status_filter=statusFilter,
        application_type=applicationType,
        search=search,
    )


@admin_router.get("/applications/{application_id}")
async def get_admin_application_detail(
    application_id: str,
    admin_user: dict[str, Any] = Depends(require_roles("super_admin", "platform_operator", "admin")),
) -> dict[str, Any]:
    return station_application_service.get_application_detail(application_id, admin_user)


@admin_router.post("/applications/{application_id}/start-review")
async def admin_start_review(
    application_id: str,
    req: Optional[ReviewNotePayload] = None,
    admin_user: dict[str, Any] = Depends(require_roles("super_admin", "platform_operator", "admin")),
) -> dict[str, Any]:
    return station_application_service.start_review(
        application_id,
        admin_user,
        notes=req.notes if req else None,
    )


@admin_router.post("/applications/{application_id}/request-info")
async def admin_request_additional_info(
    application_id: str,
    req: ReasonRequiredPayload,
    admin_user: dict[str, Any] = Depends(require_roles("super_admin", "platform_operator", "admin")),
) -> dict[str, Any]:
    return station_application_service.request_additional_info(application_id, admin_user, req.reason)


@admin_router.post("/applications/{application_id}/approve")
async def admin_approve_application(
    application_id: str,
    req: Optional[ReviewNotePayload] = None,
    admin_user: dict[str, Any] = Depends(require_roles("super_admin", "platform_operator", "admin")),
) -> dict[str, Any]:
    return station_application_service.approve_application(
        application_id,
        admin_user,
        review_notes=req.notes if req else None,
    )


@admin_router.post("/applications/{application_id}/reject")
async def admin_reject_application(
    application_id: str,
    req: ReasonRequiredPayload,
    admin_user: dict[str, Any] = Depends(require_roles("super_admin", "platform_operator", "admin")),
) -> dict[str, Any]:
    return station_application_service.reject_application(application_id, admin_user, req.reason)


@admin_router.get("/stations")
async def list_managed_stations(
    statusFilter: Optional[str] = Query(None, alias="status"),
    _admin: dict[str, Any] = Depends(require_roles("super_admin", "platform_operator", "admin")),
) -> list[dict[str, Any]]:
    return pump_repository.find_all(statusFilter.upper() if statusFilter else None)


@admin_router.post("/stations/{station_id}/suspend")
async def admin_suspend_station(
    station_id: str,
    req: ReasonRequiredPayload,
    admin_user: dict[str, Any] = Depends(require_roles("super_admin", "platform_operator", "admin")),
) -> dict[str, Any]:
    return station_application_service.suspend_station(station_id, admin_user, req.reason)


@admin_router.post("/stations/{station_id}/reinstate")
async def admin_reinstate_station(
    station_id: str,
    req: Optional[ReviewNotePayload] = None,
    admin_user: dict[str, Any] = Depends(require_roles("super_admin", "platform_operator", "admin")),
) -> dict[str, Any]:
    return station_application_service.reinstate_station(
        station_id,
        admin_user,
        notes=req.notes if req else None,
    )

