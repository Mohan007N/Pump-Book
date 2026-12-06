# server/modules/verification/station_application_service.py
# Station Registration, Google Places Claim, Duplicate Pre-check, Super Admin Verification & Activation
import json
from typing import Any, Optional

from server.config import config
from server.database.connection import get_db, now_utc_iso
from server.database.repositories.pump_repository import pump_repository
from server.events.event_bus import event_bus
from server.middleware.authorization import is_platform_operator
from server.modules.notifications.notification_service import notification_service
from server.modules.verification.document_service import document_service
from server.modules.verification.duplicate_detection_service import (
    duplicate_detection_service,
    normalize_place_id,
)
from server.utils.errors import ConflictError, ForbiddenError, NotFoundError, ValidationError
from server.utils.helpers import generate_id, now_in_timezone
from server.utils.logger import create_logger

log = create_logger("StationVerificationService")

APPLICATION_TYPE_NEW = "NEW_REGISTRATION"
APPLICATION_TYPE_CLAIM = "EXISTING_STATION_CLAIM"

STATUS_PENDING_REVIEW = "PENDING_REVIEW"
STATUS_UNDER_REVIEW = "UNDER_REVIEW"
STATUS_INFO_REQUIRED = "ADDITIONAL_INFORMATION_REQUIRED"
STATUS_APPROVED = "APPROVED"
STATUS_REJECTED = "REJECTED"
STATUS_WITHDRAWN = "WITHDRAWN"

ACTIVE_APPLICATION_STATUSES = {
    STATUS_PENDING_REVIEW,
    STATUS_UNDER_REVIEW,
    STATUS_INFO_REQUIRED,
    STATUS_APPROVED,
}


def _generate_application_id() -> str:
    import random
    now = now_in_timezone(config.DEFAULT_TIMEZONE)
    return f"APP-{now.strftime('%Y%m%d')}-{random.randint(100000, 999999)}"


def _safe_json_loads(raw: Any, default: Any) -> Any:
    if raw is None or raw == "":
        return default
    if not isinstance(raw, str):
        return raw
    try:
        return json.loads(raw)
    except Exception:
        return default


def _deserialize_application(row: Any, include_details: bool = False) -> dict[str, Any]:
    d = dict(row)
    docs = document_service.list_documents_for_application(d["id"])
    result: dict[str, Any] = {
        "id": d["id"],
        "applicationType": d["application_type"],
        "applicantUserId": d["applicant_user_id"],
        "stationId": d.get("station_id"),
        "googlePlaceId": d.get("google_place_id"),
        "externalStationId": d.get("external_station_id"),
        "externalSource": d.get("external_source"),
        "stationName": d["station_name"],
        "brand": d["brand"],
        "address": d["address"],
        "area": d.get("area") or "",
        "city": d["city"],
        "district": d.get("district") or "",
        "state": d.get("state") or "",
        "pincode": d.get("pincode") or "",
        "latitude": float(d["latitude"]),
        "longitude": float(d["longitude"]),
        "contactNumber": d["contact_number"],
        "officialEmail": d.get("official_email") or "",
        "ownerName": d["owner_name"],
        "ownerPhone": d["owner_phone"],
        "ownerEmail": d.get("owner_email") or "",
        "openHours": d.get("open_hours") or "06:00 AM - 11:00 PM",
        "fuels": _safe_json_loads(d.get("fuels_json"), ["petrol", "diesel"]),
        "slotCapacity": int(d.get("slot_capacity") or 4),
        "businessDetails": _safe_json_loads(d.get("business_details_json"), {}),
        "authorityConfirmed": bool(d.get("authority_confirmed")),
        "correctionNotes": d.get("correction_notes") or "",
        "originalExternalSnapshot": _safe_json_loads(d.get("original_external_snapshot_json"), None),
        "duplicateWarnings": _safe_json_loads(d.get("duplicate_warnings_json"), []),
        "status": d["status"],
        "submittedAt": d["submitted_at"],
        "updatedAt": d["updated_at"],
        "reviewedAt": d.get("reviewed_at"),
        "reviewedBy": d.get("reviewed_by"),
        "reviewNotes": d.get("review_notes") or "",
        "rejectionReason": d.get("rejection_reason") or "",
        "additionalInfoRequest": d.get("additional_info_request") or "",
        "documents": docs,
        "documentCount": len(docs),
    }
    if include_details:
        result["auditHistory"] = StationApplicationService.get_audit_history(d["id"])
        if d.get("station_id"):
            result["linkedStation"] = pump_repository.find_by_id(d["station_id"])
    return result


class StationApplicationService:
    @staticmethod
    def _record_audit(
        db: Any,
        application_id: str,
        actor_user: dict[str, Any],
        action: str,
        previous_status: Optional[str],
        new_status: str,
        notes: Optional[str] = None,
        station_id: Optional[str] = None,
        metadata: Optional[dict[str, Any]] = None,
    ) -> None:
        actor_id = str(actor_user.get("userId") or actor_user.get("id") or "system")
        actor_role = str(actor_user.get("role") or "system")
        db.execute(
            """
            INSERT INTO station_verification_audit_logs (
                id, application_id, station_id, actor_user_id, actor_role, action,
                previous_status, new_status, notes, metadata_json, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                generate_id("aud"),
                application_id,
                station_id,
                actor_id,
                actor_role,
                action,
                previous_status,
                new_status,
                notes or "",
                json.dumps(metadata) if metadata else None,
                now_utc_iso(),
            ),
        )

    @staticmethod
    def _notify_owner(user_id: str, title: str, message: str, notif_type: str = "system") -> None:
        try:
            notification_service.create_notification({
                "userId": user_id,
                "title": title,
                "message": message,
                "type": notif_type,
            })
        except Exception as exc:
            log.warn(f"Notification creation skipped: {exc}")

    @staticmethod
    def get_audit_history(application_id: str) -> list[dict[str, Any]]:
        rows = get_db().execute(
            """
            SELECT * FROM station_verification_audit_logs
            WHERE application_id = ?
            ORDER BY created_at DESC
            """,
            (application_id,),
        ).fetchall()
        results: list[dict[str, Any]] = []
        for row in rows:
            r = dict(row)
            results.append({
                "id": r["id"],
                "applicationId": r["application_id"],
                "stationId": r.get("station_id"),
                "actorUserId": r["actor_user_id"],
                "actorRole": r["actor_role"],
                "action": r["action"],
                "previousStatus": r.get("previous_status"),
                "newStatus": r["new_status"],
                "notes": r.get("notes") or "",
                "metadata": _safe_json_loads(r.get("metadata_json"), None),
                "createdAt": r["created_at"],
            })
        return results

    @staticmethod
    def _validate_common_fields(data: dict[str, Any]) -> tuple[float, float]:
        required = [
            ("stationName", "Petrol bunk / station name is required."),
            ("brand", "Brand / company name is required."),
            ("address", "Complete station address is required."),
            ("city", "City is required."),
            ("contactNumber", "Station contact number is required."),
            ("ownerName", "Owner full name is required."),
            ("ownerPhone", "Owner contact number is required."),
        ]
        for field, msg in required:
            if not str(data.get(field) or "").strip():
                raise ValidationError(msg)

        if not data.get("authorityConfirmed"):
            raise ValidationError("You must confirm the authorization declaration before submitting.")

        try:
            lat = float(data["latitude"])
            lng = float(data["longitude"])
        except (KeyError, TypeError, ValueError) as exc:
            raise ValidationError("Valid station GPS latitude and longitude are required.") from exc

        if not (-90.0 <= lat <= 90.0) or not (-180.0 <= lng <= 180.0):
            raise ValidationError("Coordinates out of valid geographic bounds.")
        return lat, lng

    @staticmethod
    def submit_new_registration(owner_user: dict[str, Any], data: dict[str, Any]) -> dict[str, Any]:
        owner_id = str(owner_user.get("userId") or owner_user.get("id") or "")
        if not owner_id:
            raise ForbiddenError("Authenticated owner session is required.")

        lat, lng = StationApplicationService._validate_common_fields(data)
        norm_place_id = normalize_place_id(data.get("googlePlaceId"))

        dup = duplicate_detection_service.check_duplicates(
            station_name=str(data["stationName"]).strip(),
            address=str(data["address"]).strip(),
            latitude=lat,
            longitude=lng,
            google_place_id=norm_place_id or None,
        )
        if dup["hasBlockingDuplicate"]:
            raise ConflictError(dup["blockingReason"] or "An active registration or approved station already exists for this location.")

        app_id = _generate_application_id()
        now_iso = now_utc_iso()
        fuels = data.get("fuels") or ["petrol", "diesel"]
        slot_cap = max(1, min(30, int(data.get("slotCapacity") or 4)))
        business_details = {
            "businessName": str(data.get("businessName") or data["stationName"]).strip(),
            "gstin": str(data.get("gstin") or "").strip(),
            "licenseNumber": str(data.get("licenseNumber") or "").strip(),
            "dealershipCode": str(data.get("dealershipCode") or "").strip(),
            "bankAccountLast4": str(data.get("bankAccountLast4") or "").strip(),
            "ifscCode": str(data.get("ifscCode") or "").strip(),
            "upiId": str(data.get("upiId") or "").strip(),
        }

        db = get_db()
        try:
            db.execute(
                """
                INSERT INTO station_applications (
                    id, application_type, applicant_user_id, station_id, google_place_id,
                    external_station_id, external_source, station_name, brand, address, area,
                    city, district, state, pincode, latitude, longitude, contact_number,
                    official_email, owner_name, owner_phone, owner_email, open_hours,
                    fuels_json, slot_capacity, business_details_json, authority_confirmed,
                    correction_notes, original_external_snapshot_json, duplicate_warnings_json,
                    status, submitted_at, updated_at
                ) VALUES (?, ?, ?, NULL, ?, NULL, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, '', NULL, ?, 'PENDING_REVIEW', ?, ?)
                """,
                (
                    app_id,
                    APPLICATION_TYPE_NEW,
                    owner_id,
                    norm_place_id or None,
                    str(data["stationName"]).strip(),
                    str(data["brand"]).strip(),
                    str(data["address"]).strip(),
                    str(data.get("area") or data["city"]).strip(),
                    str(data["city"]).strip(),
                    str(data.get("district") or "").strip(),
                    str(data.get("state") or "").strip(),
                    str(data.get("pincode") or "").strip(),
                    lat,
                    lng,
                    str(data["contactNumber"]).strip(),
                    str(data.get("officialEmail") or "").strip(),
                    str(data["ownerName"]).strip(),
                    str(data["ownerPhone"]).strip(),
                    str(data.get("ownerEmail") or owner_user.get("email") or "").strip(),
                    str(data.get("openHours") or "06:00 AM - 11:00 PM").strip(),
                    json.dumps(fuels),
                    slot_cap,
                    json.dumps(business_details),
                    json.dumps(dup["warnings"]),
                    now_iso,
                    now_iso,
                ),
            )
            StationApplicationService._record_audit(
                db=db,
                application_id=app_id,
                actor_user=owner_user,
                action="SUBMITTED",
                previous_status=None,
                new_status=STATUS_PENDING_REVIEW,
                notes="New petrol bunk registration submitted for platform verification.",
            )
            db.commit()
        except Exception as exc:
            msg = str(exc).lower()
            if "unique" in msg or "constraint" in msg or "duplicate" in msg:
                raise ConflictError("An active registration already exists for this station.") from exc
            raise

        StationApplicationService._notify_owner(
            owner_id,
            "Station Application Submitted",
            f"Application {app_id} for {str(data['stationName']).strip()} is now PENDING_REVIEW.",
        )
        return StationApplicationService.get_application_detail(app_id, owner_user)

    @staticmethod
    def submit_existing_claim(owner_user: dict[str, Any], data: dict[str, Any]) -> dict[str, Any]:
        owner_id = str(owner_user.get("userId") or owner_user.get("id") or "")
        if not owner_id:
            raise ForbiddenError("Authenticated owner session is required.")

        raw_place_id = data.get("googlePlaceId") or data.get("externalStationId")
        norm_place_id = normalize_place_id(raw_place_id)
        if not norm_place_id:
            raise ValidationError(
                "A valid Google Place ID from station discovery is required to claim an existing petrol bunk."
            )

        lat, lng = StationApplicationService._validate_common_fields(data)

        # Reject if an APPROVED/PENDING/SUSPENDED partner pump already holds this Google Place ID
        existing_pump = pump_repository.find_by_google_place_id(norm_place_id)
        if existing_pump:
            raise ConflictError(
                f"This Google Places station is already registered on FuelSlot (status: {existing_pump.get('approvalStatus')}). "
                "Duplicate claims are not permitted."
            )

        dup = duplicate_detection_service.check_duplicates(
            station_name=str(data["stationName"]).strip(),
            address=str(data["address"]).strip(),
            latitude=lat,
            longitude=lng,
            google_place_id=norm_place_id,
        )
        if dup["hasBlockingDuplicate"]:
            raise ConflictError(
                dup["blockingReason"] or "This station already has an active claim or partner registration."
            )

        original_snapshot = data.get("originalExternalSnapshot") or {
            "externalStationId": data.get("externalStationId") or f"place-{norm_place_id}",
            "googlePlaceId": norm_place_id,
            "name": data.get("originalName") or data["stationName"],
            "address": data.get("originalAddress") or data["address"],
            "latitude": data.get("originalLatitude", lat),
            "longitude": data.get("originalLongitude", lng),
            "sourceType": data.get("externalSource") or "GOOGLE_PLACES",
        }

        # Track corrections transparently for audit history
        corrections: list[str] = []
        if original_snapshot.get("name") and str(original_snapshot["name"]).strip() != str(data["stationName"]).strip():
            corrections.append(f"Name updated: '{original_snapshot['name']}' -> '{data['stationName']}'")
        if original_snapshot.get("address") and str(original_snapshot["address"]).strip() != str(data["address"]).strip():
            corrections.append("Station address updated from Google Places listing")
        if data.get("correctionNotes"):
            corrections.append(str(data["correctionNotes"]).strip())
        correction_summary = "; ".join(corrections)

        app_id = _generate_application_id()
        now_iso = now_utc_iso()
        fuels = data.get("fuels") or ["petrol", "diesel"]
        slot_cap = max(1, min(30, int(data.get("slotCapacity") or 4)))
        business_details = {
            "businessName": str(data.get("businessName") or data["stationName"]).strip(),
            "gstin": str(data.get("gstin") or "").strip(),
            "licenseNumber": str(data.get("licenseNumber") or "").strip(),
            "dealershipCode": str(data.get("dealershipCode") or "").strip(),
            "bankAccountLast4": str(data.get("bankAccountLast4") or "").strip(),
            "ifscCode": str(data.get("ifscCode") or "").strip(),
            "upiId": str(data.get("upiId") or "").strip(),
        }

        db = get_db()
        try:
            db.execute(
                """
                INSERT INTO station_applications (
                    id, application_type, applicant_user_id, station_id, google_place_id,
                    external_station_id, external_source, station_name, brand, address, area,
                    city, district, state, pincode, latitude, longitude, contact_number,
                    official_email, owner_name, owner_phone, owner_email, open_hours,
                    fuels_json, slot_capacity, business_details_json, authority_confirmed,
                    correction_notes, original_external_snapshot_json, duplicate_warnings_json,
                    status, submitted_at, updated_at
                ) VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, 'PENDING_REVIEW', ?, ?)
                """,
                (
                    app_id,
                    APPLICATION_TYPE_CLAIM,
                    owner_id,
                    norm_place_id,
                    str(data.get("externalStationId") or f"place-{norm_place_id}").strip(),
                    str(data.get("externalSource") or "GOOGLE_PLACES").strip(),
                    str(data["stationName"]).strip(),
                    str(data["brand"]).strip(),
                    str(data["address"]).strip(),
                    str(data.get("area") or data["city"]).strip(),
                    str(data["city"]).strip(),
                    str(data.get("district") or "").strip(),
                    str(data.get("state") or "").strip(),
                    str(data.get("pincode") or "").strip(),
                    lat,
                    lng,
                    str(data["contactNumber"]).strip(),
                    str(data.get("officialEmail") or "").strip(),
                    str(data["ownerName"]).strip(),
                    str(data["ownerPhone"]).strip(),
                    str(data.get("ownerEmail") or owner_user.get("email") or "").strip(),
                    str(data.get("openHours") or "06:00 AM - 11:00 PM").strip(),
                    json.dumps(fuels),
                    slot_cap,
                    json.dumps(business_details),
                    correction_summary,
                    json.dumps(original_snapshot),
                    json.dumps(dup["warnings"]),
                    now_iso,
                    now_iso,
                ),
            )
            StationApplicationService._record_audit(
                db=db,
                application_id=app_id,
                actor_user=owner_user,
                action="SUBMITTED",
                previous_status=None,
                new_status=STATUS_PENDING_REVIEW,
                notes=f"Existing Google Places station claim submitted (Place ID: {norm_place_id}).",
                metadata={"corrections": corrections, "googlePlaceId": norm_place_id},
            )
            db.commit()
        except Exception as exc:
            msg = str(exc).lower()
            if "unique" in msg or "constraint" in msg or "duplicate" in msg:
                raise ConflictError("Another active claim already exists for this Google Places petrol bunk.") from exc
            raise

        StationApplicationService._notify_owner(
            owner_id,
            "Station Claim Submitted",
            f"Claim {app_id} for {str(data['stationName']).strip()} is queued as PENDING_REVIEW.",
        )
        return StationApplicationService.get_application_detail(app_id, owner_user)

    @staticmethod
    def list_owner_applications(owner_user: dict[str, Any]) -> list[dict[str, Any]]:
        owner_id = str(owner_user.get("userId") or owner_user.get("id") or "")
        rows = get_db().execute(
            """
            SELECT * FROM station_applications
            WHERE applicant_user_id = ?
            ORDER BY submitted_at DESC
            """,
            (owner_id,),
        ).fetchall()
        return [_deserialize_application(r, include_details=True) for r in rows]

    @staticmethod
    def get_application_detail(application_id: str, actor_user: dict[str, Any]) -> dict[str, Any]:
        row = get_db().execute(
            "SELECT * FROM station_applications WHERE id = ?",
            (application_id,),
        ).fetchone()
        if not row:
            raise NotFoundError("Station application", application_id)

        actor_id = str(actor_user.get("userId") or actor_user.get("id") or "")
        if not is_platform_operator(actor_user) and str(row["applicant_user_id"]) != actor_id:
            raise ForbiddenError("Access denied: You cannot view another owner's station application.")

        return _deserialize_application(row, include_details=True)

    @staticmethod
    def upload_document(
        application_id: str,
        actor_user: dict[str, Any],
        doc_type: str,
        filename: str,
        content_type: str,
        content_bytes: bytes,
    ) -> dict[str, Any]:
        db = get_db()
        row = db.execute("SELECT * FROM station_applications WHERE id = ?", (application_id,)).fetchone()
        if not row:
            raise NotFoundError("Station application", application_id)
        app_row = dict(row)

        actor_id = str(actor_user.get("userId") or actor_user.get("id") or "")
        if not is_platform_operator(actor_user) and str(app_row["applicant_user_id"]) != actor_id:
            raise ForbiddenError("Access denied: You can only upload documents to your own application.")

        doc = document_service.save_application_document(
            application_id=application_id,
            uploaded_by=actor_id,
            doc_type=doc_type,
            original_filename=filename,
            content_type=content_type,
            content_bytes=content_bytes,
        )
        StationApplicationService._record_audit(
            db=db,
            application_id=application_id,
            actor_user=actor_user,
            action="DOCUMENT_UPLOADED",
            previous_status=app_row["status"],
            new_status=app_row["status"],
            notes=f"Uploaded {doc['docType']} document: {doc['originalFilename']}",
            station_id=app_row.get("station_id"),
        )
        db.commit()
        return doc

    @staticmethod
    def resubmit_additional_info(
        application_id: str,
        owner_user: dict[str, Any],
        response_notes: str,
        updates: Optional[dict[str, Any]] = None,
    ) -> dict[str, Any]:
        db = get_db()
        row = db.execute("SELECT * FROM station_applications WHERE id = ?", (application_id,)).fetchone()
        if not row:
            raise NotFoundError("Station application", application_id)
        app_row = dict(row)

        owner_id = str(owner_user.get("userId") or owner_user.get("id") or "")
        if str(app_row["applicant_user_id"]) != owner_id:
            raise ForbiddenError("Access denied: Only the applicant owner can update this application.")

        cur_status = app_row["status"]
        if cur_status not in (STATUS_INFO_REQUIRED, STATUS_PENDING_REVIEW, STATUS_UNDER_REVIEW):
            raise ValidationError(f"Application in '{cur_status}' status cannot be resubmitted.")

        clean_notes = (response_notes or "").strip()
        if cur_status == STATUS_INFO_REQUIRED and not clean_notes:
            raise ValidationError("Please provide response details when submitting requested information.")

        updates = updates or {}
        now_iso = now_utc_iso()
        new_status = STATUS_UNDER_REVIEW if cur_status == STATUS_INFO_REQUIRED else cur_status

        business_details = _safe_json_loads(app_row.get("business_details_json"), {})
        for bkey in ("businessName", "gstin", "licenseNumber", "dealershipCode", "upiId"):
            if bkey in updates and updates[bkey] is not None:
                business_details[bkey] = str(updates[bkey]).strip()

        db.execute(
            """
            UPDATE station_applications
            SET station_name = ?,
                address = ?,
                contact_number = ?,
                open_hours = ?,
                business_details_json = ?,
                correction_notes = ?,
                status = ?,
                updated_at = ?
            WHERE id = ?
            """,
            (
                str(updates.get("stationName") or app_row["station_name"]).strip(),
                str(updates.get("address") or app_row["address"]).strip(),
                str(updates.get("contactNumber") or app_row["contact_number"]).strip(),
                str(updates.get("openHours") or app_row.get("open_hours") or "06:00 AM - 11:00 PM").strip(),
                json.dumps(business_details),
                clean_notes or app_row.get("correction_notes") or "",
                new_status,
                now_iso,
                application_id,
            ),
        )
        StationApplicationService._record_audit(
            db=db,
            application_id=application_id,
            actor_user=owner_user,
            action="RESUBMITTED",
            previous_status=cur_status,
            new_status=new_status,
            notes=clean_notes or "Applicant updated additional verification details.",
        )
        db.commit()

        StationApplicationService._notify_owner(
            owner_id,
            "Additional Information Submitted",
            f"Your response for {app_row['station_name']} ({application_id}) has returned to review.",
        )
        return StationApplicationService.get_application_detail(application_id, owner_user)

    @staticmethod
    def withdraw_application(application_id: str, owner_user: dict[str, Any], reason: Optional[str] = None) -> dict[str, Any]:
        db = get_db()
        row = db.execute("SELECT * FROM station_applications WHERE id = ?", (application_id,)).fetchone()
        if not row:
            raise NotFoundError("Station application", application_id)
        app_row = dict(row)

        owner_id = str(owner_user.get("userId") or owner_user.get("id") or "")
        if str(app_row["applicant_user_id"]) != owner_id:
            raise ForbiddenError("Access denied: You can only withdraw your own application.")

        cur_status = app_row["status"]
        if cur_status not in (STATUS_PENDING_REVIEW, STATUS_UNDER_REVIEW, STATUS_INFO_REQUIRED):
            raise ValidationError(f"Application in '{cur_status}' status cannot be withdrawn.")

        now_iso = now_utc_iso()
        db.execute(
            "UPDATE station_applications SET status = ?, review_notes = ?, updated_at = ? WHERE id = ?",
            (STATUS_WITHDRAWN, (reason or "Withdrawn by applicant").strip(), now_iso, application_id),
        )
        StationApplicationService._record_audit(
            db=db,
            application_id=application_id,
            actor_user=owner_user,
            action="WITHDRAWN",
            previous_status=cur_status,
            new_status=STATUS_WITHDRAWN,
            notes=(reason or "Application withdrawn by owner.").strip(),
        )
        db.commit()
        return StationApplicationService.get_application_detail(application_id, owner_user)

    # ─── Super Admin Verification Endpoints ────────────────────────
    @staticmethod
    def get_admin_summary() -> dict[str, Any]:
        db = get_db()
        app_counts = {"PENDING_REVIEW": 0, "UNDER_REVIEW": 0, "ADDITIONAL_INFORMATION_REQUIRED": 0, "APPROVED": 0, "REJECTED": 0, "WITHDRAWN": 0}
        rows = db.execute("SELECT status, COUNT(*) as cnt FROM station_applications GROUP BY status").fetchall()
        total = 0
        for r in rows:
            st = str(r["status"] or "")
            cnt = int(r["cnt"] or 0)
            app_counts[st] = cnt
            total += cnt

        pump_counts = pump_repository.count_by_status()
        return {
            "totalApplications": total,
            "pendingReview": app_counts[STATUS_PENDING_REVIEW],
            "underReview": app_counts[STATUS_UNDER_REVIEW],
            "additionalInfoRequired": app_counts[STATUS_INFO_REQUIRED],
            "approved": app_counts[STATUS_APPROVED],
            "rejected": app_counts[STATUS_REJECTED],
            "withdrawn": app_counts[STATUS_WITHDRAWN],
            "activePartnerStations": int(pump_counts.get("APPROVED", 0)),
            "suspendedStations": int(pump_counts.get("SUSPENDED", 0)),
        }

    @staticmethod
    def list_admin_applications(
        status_filter: Optional[str] = None,
        application_type: Optional[str] = None,
        search: Optional[str] = None,
    ) -> list[dict[str, Any]]:
        sql = "SELECT * FROM station_applications WHERE 1=1"
        params: list[Any] = []
        if status_filter and status_filter.upper() != "ALL":
            sql += " AND status = ?"
            params.append(status_filter.upper())
        if application_type and application_type.upper() != "ALL":
            sql += " AND application_type = ?"
            params.append(application_type.upper())
        if search:
            like = f"%{search.strip()}%"
            sql += " AND (LOWER(station_name) LIKE LOWER(?) OR LOWER(owner_name) LIKE LOWER(?) OR LOWER(id) LIKE LOWER(?) OR LOWER(city) LIKE LOWER(?))"
            params.extend([like, like, like, like])
        sql += " ORDER BY submitted_at DESC"
        rows = get_db().execute(sql, tuple(params)).fetchall()
        return [_deserialize_application(r, include_details=True) for r in rows]

    @staticmethod
    def start_review(application_id: str, admin_user: dict[str, Any], notes: Optional[str] = None) -> dict[str, Any]:
        db = get_db()
        row = db.execute("SELECT * FROM station_applications WHERE id = ?", (application_id,)).fetchone()
        if not row:
            raise NotFoundError("Station application", application_id)
        app_row = dict(row)

        cur_status = app_row["status"]
        if cur_status not in (STATUS_PENDING_REVIEW, STATUS_INFO_REQUIRED):
            raise ValidationError(f"Cannot start review from '{cur_status}' status.")

        admin_id = str(admin_user.get("userId") or admin_user.get("id") or "")
        if str(app_row["applicant_user_id"]) == admin_id:
            raise ForbiddenError("Security violation: Applicant cannot review their own station application.")

        now_iso = now_utc_iso()
        db.execute(
            "UPDATE station_applications SET status = ?, reviewed_by = ?, review_notes = ?, updated_at = ? WHERE id = ?",
            (STATUS_UNDER_REVIEW, admin_id, (notes or "Document review started").strip(), now_iso, application_id),
        )
        StationApplicationService._record_audit(
            db=db,
            application_id=application_id,
            actor_user=admin_user,
            action="START_REVIEW",
            previous_status=cur_status,
            new_status=STATUS_UNDER_REVIEW,
            notes=(notes or "Verification team started reviewing application.").strip(),
        )
        db.commit()

        StationApplicationService._notify_owner(
            str(app_row["applicant_user_id"]),
            "Station Verification Started",
            f"Our team is now reviewing documents for {app_row['station_name']} ({application_id}).",
        )
        return StationApplicationService.get_application_detail(application_id, admin_user)

    @staticmethod
    def request_additional_info(application_id: str, admin_user: dict[str, Any], message: str) -> dict[str, Any]:
        clean_msg = (message or "").strip()
        if len(clean_msg) < 5:
            raise ValidationError("A detailed reason/request note (at least 5 characters) is required.")

        db = get_db()
        row = db.execute("SELECT * FROM station_applications WHERE id = ?", (application_id,)).fetchone()
        if not row:
            raise NotFoundError("Station application", application_id)
        app_row = dict(row)

        cur_status = app_row["status"]
        if cur_status not in (STATUS_PENDING_REVIEW, STATUS_UNDER_REVIEW):
            raise ValidationError(f"Cannot request additional info from '{cur_status}' status.")

        admin_id = str(admin_user.get("userId") or admin_user.get("id") or "")
        if str(app_row["applicant_user_id"]) == admin_id:
            raise ForbiddenError("Applicant cannot review their own station application.")

        now_iso = now_utc_iso()
        db.execute(
            """
            UPDATE station_applications
            SET status = ?, reviewed_by = ?, review_notes = ?, additional_info_request = ?, updated_at = ?
            WHERE id = ?
            """,
            (STATUS_INFO_REQUIRED, admin_id, clean_msg, clean_msg, now_iso, application_id),
        )
        StationApplicationService._record_audit(
            db=db,
            application_id=application_id,
            actor_user=admin_user,
            action="REQUEST_ADDITIONAL_INFO",
            previous_status=cur_status,
            new_status=STATUS_INFO_REQUIRED,
            notes=clean_msg,
        )
        db.commit()

        StationApplicationService._notify_owner(
            str(app_row["applicant_user_id"]),
            "Action Required: Additional Station Documents Needed",
            f"{app_row['station_name']} ({application_id}): {clean_msg}",
            notif_type="alert",
        )
        return StationApplicationService.get_application_detail(application_id, admin_user)

    @staticmethod
    def approve_application(
        application_id: str,
        admin_user: dict[str, Any],
        review_notes: Optional[str] = None,
    ) -> dict[str, Any]:
        db = get_db()
        row = db.execute("SELECT * FROM station_applications WHERE id = ?", (application_id,)).fetchone()
        if not row:
            raise NotFoundError("Station application", application_id)
        app_row = dict(row)

        admin_id = str(admin_user.get("userId") or admin_user.get("id") or "")
        if str(app_row["applicant_user_id"]) == admin_id:
            raise ForbiddenError("Security violation: Owner cannot approve their own station application.")

        cur_status = app_row["status"]
        if cur_status not in (STATUS_PENDING_REVIEW, STATUS_UNDER_REVIEW, STATUS_INFO_REQUIRED):
            raise ValidationError(f"Application in '{cur_status}' status cannot be approved.")

        norm_place_id = normalize_place_id(app_row.get("google_place_id"))
        if norm_place_id:
            existing_place_pump = pump_repository.find_by_google_place_id(norm_place_id)
            if existing_place_pump and existing_place_pump["id"] != app_row.get("station_id"):
                raise ConflictError(
                    f"Google Place ID '{norm_place_id}' is already linked to partner station '{existing_place_pump['id']}'."
                )

        now_iso = now_utc_iso()
        fuels = _safe_json_loads(app_row.get("fuels_json"), ["petrol", "diesel"])
        business_details = _safe_json_loads(app_row.get("business_details_json"), {})
        notes_text = (review_notes or "Verified ownership and station authorization.").strip()

        # Create official partner pump (or update existing linked station safely without duplication)
        station_id = app_row.get("station_id")
        if station_id and pump_repository.find_by_id(station_id):
            pump_repository.update_status(station_id, "APPROVED", reason=notes_text)
        else:
            pump_created = pump_repository.create({
                "name": app_row["station_name"],
                "brand": app_row["brand"],
                "area": app_row.get("area") or app_row["city"],
                "address": app_row["address"],
                "city": app_row["city"],
                "district": app_row.get("district") or "",
                "state": app_row.get("state") or "",
                "pincode": app_row.get("pincode") or "",
                "country": "India",
                "timezone": config.DEFAULT_TIMEZONE,
                "latitude": float(app_row["latitude"]),
                "longitude": float(app_row["longitude"]),
                "phone": app_row["contact_number"],
                "contactEmail": app_row.get("official_email") or "",
                "ownerName": app_row["owner_name"],
                "ownerPhone": app_row["owner_phone"],
                "openHours": app_row.get("open_hours") or "06:00 AM - 11:00 PM",
                "fuels": fuels,
                "prices": {},
                "slotCapacity": int(app_row.get("slot_capacity") or 4),
                "ownerId": app_row["applicant_user_id"],
                "googlePlaceId": norm_place_id or None,
                "applicationId": application_id,
                "businessDetails": business_details,
                "approvalStatus": "APPROVED",
                "isOpen": True,
            })
            station_id = pump_created["id"]

        # Link owner user profile pumpId if empty (multi-pump owners use pumps.ownerId)
        try:
            owner_row = db.execute("SELECT pumpId FROM users WHERE id = ?", (app_row["applicant_user_id"],)).fetchone()
            if owner_row and not owner_row["pumpId"]:
                db.execute("UPDATE users SET pumpId = ? WHERE id = ?", (station_id, app_row["applicant_user_id"]))
        except Exception:
            pass

        db.execute(
            """
            UPDATE station_applications
            SET status = ?, station_id = ?, reviewed_at = ?, reviewed_by = ?, review_notes = ?, updated_at = ?
            WHERE id = ?
            """,
            (STATUS_APPROVED, station_id, now_iso, admin_id, notes_text, now_iso, application_id),
        )
        StationApplicationService._record_audit(
            db=db,
            application_id=application_id,
            actor_user=admin_user,
            action="APPROVED",
            previous_status=cur_status,
            new_status=STATUS_APPROVED,
            notes=notes_text,
            station_id=station_id,
            metadata={"googlePlaceId": norm_place_id or None},
        )
        db.commit()

        pump = pump_repository.find_by_id(station_id)
        if pump:
            event_bus.emit("pump.approved", {"pump": pump})

        StationApplicationService._notify_owner(
            str(app_row["applicant_user_id"]),
            "Station Approved – Live on FuelSlot!",
            f"{app_row['station_name']} ({application_id}) is now an APPROVED FuelSlot partner station.",
        )
        return StationApplicationService.get_application_detail(application_id, admin_user)

    @staticmethod
    def reject_application(application_id: str, admin_user: dict[str, Any], reason: str) -> dict[str, Any]:
        clean_reason = (reason or "").strip()
        if len(clean_reason) < 5:
            raise ValidationError("A clear rejection reason (at least 5 characters) is required.")

        db = get_db()
        row = db.execute("SELECT * FROM station_applications WHERE id = ?", (application_id,)).fetchone()
        if not row:
            raise NotFoundError("Station application", application_id)
        app_row = dict(row)

        admin_id = str(admin_user.get("userId") or admin_user.get("id") or "")
        if str(app_row["applicant_user_id"]) == admin_id:
            raise ForbiddenError("Applicant cannot reject their own application.")

        cur_status = app_row["status"]
        if cur_status not in (STATUS_PENDING_REVIEW, STATUS_UNDER_REVIEW, STATUS_INFO_REQUIRED):
            raise ValidationError(f"Application in '{cur_status}' status cannot be rejected.")

        now_iso = now_utc_iso()
        if app_row.get("station_id"):
            pump_repository.update_status(app_row["station_id"], "REJECTED", reason=clean_reason)

        db.execute(
            """
            UPDATE station_applications
            SET status = ?, reviewed_at = ?, reviewed_by = ?, rejection_reason = ?, review_notes = ?, updated_at = ?
            WHERE id = ?
            """,
            (STATUS_REJECTED, now_iso, admin_id, clean_reason, clean_reason, now_iso, application_id),
        )
        StationApplicationService._record_audit(
            db=db,
            application_id=application_id,
            actor_user=admin_user,
            action="REJECTED",
            previous_status=cur_status,
            new_status=STATUS_REJECTED,
            notes=clean_reason,
            station_id=app_row.get("station_id"),
        )
        db.commit()

        StationApplicationService._notify_owner(
            str(app_row["applicant_user_id"]),
            "Station Application Rejected",
            f"Your application {application_id} for {app_row['station_name']} was rejected: {clean_reason}",
            notif_type="alert",
        )
        return StationApplicationService.get_application_detail(application_id, admin_user)

    @staticmethod
    def suspend_station(station_id: str, admin_user: dict[str, Any], reason: str) -> dict[str, Any]:
        clean_reason = (reason or "").strip()
        if len(clean_reason) < 5:
            raise ValidationError("A suspension reason (at least 5 characters) is required.")

        pump = pump_repository.find_by_id(station_id)
        if not pump:
            raise NotFoundError("Pump station", station_id)

        prev_status = (pump.get("approvalStatus") or "APPROVED").upper()
        pump_repository.update_status(station_id, "SUSPENDED", reason=clean_reason)

        db = get_db()
        app_id = pump.get("applicationId") or station_id
        StationApplicationService._record_audit(
            db=db,
            application_id=app_id,
            actor_user=admin_user,
            action="SUSPENDED",
            previous_status=prev_status,
            new_status="SUSPENDED",
            notes=clean_reason,
            station_id=station_id,
        )
        db.commit()

        if pump.get("ownerId"):
            StationApplicationService._notify_owner(
                str(pump["ownerId"]),
                "Partner Station Suspended",
                f"{pump['name']} has been suspended from accepting new bookings: {clean_reason}",
                notif_type="alert",
            )
        return pump_repository.find_by_id(station_id)  # type: ignore

    @staticmethod
    def reinstate_station(station_id: str, admin_user: dict[str, Any], notes: Optional[str] = None) -> dict[str, Any]:
        pump = pump_repository.find_by_id(station_id)
        if not pump:
            raise NotFoundError("Pump station", station_id)

        prev_status = (pump.get("approvalStatus") or "").upper()
        if prev_status != "SUSPENDED":
            raise ValidationError(f"Only SUSPENDED stations can be reinstated (current status: {prev_status}).")

        clean_notes = (notes or "Station reinstated by platform Super Admin.").strip()
        pump_repository.update_status(station_id, "APPROVED", reason=clean_notes)

        db = get_db()
        app_id = pump.get("applicationId") or station_id
        StationApplicationService._record_audit(
            db=db,
            application_id=app_id,
            actor_user=admin_user,
            action="REINSTATED",
            previous_status=prev_status,
            new_status="APPROVED",
            notes=clean_notes,
            station_id=station_id,
        )
        db.commit()

        if pump.get("ownerId"):
            StationApplicationService._notify_owner(
                str(pump["ownerId"]),
                "Partner Station Reinstated",
                f"{pump['name']} is active again and open for customer FuelSlot bookings.",
            )
        return pump_repository.find_by_id(station_id)  # type: ignore


station_application_service = StationApplicationService()
