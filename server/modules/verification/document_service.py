# server/modules/verification/document_service.py
# Secure private document upload/retrieval outside public web directories
import hashlib
import os
from pathlib import Path
import re
from typing import Any
import uuid

from server.config import config
from server.database.connection import get_db, now_utc_iso
from server.modules.verification.storage_provider import get_storage_backend
from server.utils.errors import ForbiddenError, NotFoundError, ValidationError
from server.utils.helpers import generate_id

ALLOWED_DOC_TYPES = {
    "PESO_LICENSE",
    "DEALERSHIP_LETTER",
    "GST_CERTIFICATE",
    "OWNER_ID_PROOF",
    "STATION_PHOTO",
    "ADDITIONAL_INFO",
    "OTHER",
}

ALLOWED_MIME_TO_EXT = {
    "application/pdf": ".pdf",
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
}

ALLOWED_EXTENSIONS = {".pdf", ".jpg", ".jpeg", ".png", ".webp"}


def _sanitize_original_filename(name: str) -> str:
    base = Path(name or "document").name
    cleaned = re.sub(r"[^A-Za-z0-9._-]", "_", base)
    return cleaned[:120] or "document"


def _get_private_root() -> Path:
    root = Path(config.PRIVATE_UPLOAD_DIR).resolve()
    root.mkdir(parents=True, exist_ok=True)
    return root


class DocumentService:
    @staticmethod
    def save_application_document(
        application_id: str,
        uploaded_by: str,
        doc_type: str,
        original_filename: str,
        content_type: str,
        content_bytes: bytes,
    ) -> dict[str, Any]:
        clean_type = (doc_type or "OTHER").strip().upper()
        if clean_type not in ALLOWED_DOC_TYPES:
            raise ValidationError(f"Unsupported document category '{doc_type}'.")

        if not content_bytes:
            raise ValidationError("Uploaded document cannot be empty.")

        max_bytes = max(1024, int(config.MAX_DOCUMENT_BYTES or (5 * 1024 * 1024)))
        if len(content_bytes) > max_bytes:
            raise ValidationError(f"Document exceeds maximum allowed size of {max_bytes // (1024 * 1024)} MB.")

        safe_original = _sanitize_original_filename(original_filename)
        ext = Path(safe_original).suffix.lower()
        mime = (content_type or "").split(";")[0].strip().lower()

        if mime and mime in ALLOWED_MIME_TO_EXT:
            canonical_ext = ALLOWED_MIME_TO_EXT[mime]
        elif ext in ALLOWED_EXTENSIONS:
            canonical_ext = ext
            mime = {
                ".pdf": "application/pdf",
                ".jpg": "image/jpeg",
                ".jpeg": "image/jpeg",
                ".png": "image/png",
                ".webp": "image/webp",
            }[ext]
        else:
            raise ValidationError("Only PDF, JPG, PNG, and WEBP documents are accepted.")

        safe_app_dir = re.sub(r"[^A-Za-z0-9_-]", "", application_id)
        if not safe_app_dir:
            raise ValidationError("Invalid application ID.")

        stored_name = f"{uuid.uuid4().hex}{canonical_ext}"
        sha256_hex = hashlib.sha256(content_bytes).hexdigest()

        storage = get_storage_backend()
        stored_meta = storage.put_object(safe_app_dir, stored_name, content_bytes, mime)

        doc_id = generate_id("doc")
        now_iso = now_utc_iso()
        db = get_db()
        db.execute(
            """
            INSERT INTO station_documents (
                id, application_id, uploaded_by, doc_type, original_filename,
                stored_filename, mime_type, file_size, sha256_hash, storage_path,
                storage_backend, object_key, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                doc_id,
                application_id,
                uploaded_by,
                clean_type,
                safe_original,
                stored_name,
                mime,
                len(content_bytes),
                sha256_hex,
                stored_meta["storage_path"],
                stored_meta["storage_backend"],
                stored_meta["object_key"],
                now_iso,
            ),
        )
        db.commit()

        return {
            "id": doc_id,
            "applicationId": application_id,
            "docType": clean_type,
            "originalFilename": safe_original,
            "mimeType": mime,
            "fileSize": len(content_bytes),
            "sha256Hash": sha256_hex,
            "storageBackend": stored_meta["storage_backend"],
            "createdAt": now_iso,
        }

    @staticmethod
    def list_documents_for_application(application_id: str) -> list[dict[str, Any]]:
        rows = get_db().execute(
            """
            SELECT id, application_id, uploaded_by, doc_type, original_filename,
                   mime_type, file_size, sha256_hash, created_at
            FROM station_documents
            WHERE application_id = ?
            ORDER BY created_at DESC
            """,
            (application_id,),
        ).fetchall()
        return [
            {
                "id": r["id"],
                "applicationId": r["application_id"],
                "uploadedBy": r["uploaded_by"],
                "docType": r["doc_type"],
                "originalFilename": r["original_filename"],
                "mimeType": r["mime_type"],
                "fileSize": r["file_size"],
                "sha256Hash": r["sha256_hash"],
                "createdAt": r["created_at"],
            }
            for r in rows
        ]

    @staticmethod
    def get_document_file(application_id: str, doc_id: str, actor_user: dict[str, Any]) -> dict[str, Any]:
        from server.middleware.authorization import is_platform_operator

        safe_app = (application_id or "").strip()
        safe_doc = (doc_id or "").strip()
        if not re.fullmatch(r"[A-Za-z0-9_-]{3,80}", safe_app) or not re.fullmatch(r"[A-Za-z0-9_-]{3,80}", safe_doc):
            raise ValidationError("Invalid document or application identifier.")

        db = get_db()
        app_row = db.execute(
            "SELECT id, applicant_user_id FROM station_applications WHERE id = ?",
            (safe_app,),
        ).fetchone()
        if not app_row:
            raise NotFoundError("Station application", safe_app)

        actor_id = actor_user.get("userId") or actor_user.get("id")
        if not is_platform_operator(actor_user) and str(app_row["applicant_user_id"]) != str(actor_id):
            raise ForbiddenError("Access denied: Private verification documents cannot be accessed by unauthorized users.")

        doc_row = db.execute(
            "SELECT * FROM station_documents WHERE id = ? AND application_id = ?",
            (safe_doc, safe_app),
        ).fetchone()
        if not doc_row:
            raise NotFoundError("Verification document", safe_doc)

        doc = dict(doc_row)
        backend_name = (doc.get("storage_backend") or "local").strip().lower()
        object_key = doc.get("object_key")
        storage_path = doc.get("storage_path") or ""

        if backend_name == "local":
            local_storage = get_storage_backend("local")
            resolved_path = local_storage.get_local_path(storage_path, object_key)
            if not resolved_path:
                raise NotFoundError("Stored document file", safe_doc)
            return {
                "id": doc["id"],
                "originalFilename": doc["original_filename"],
                "mimeType": doc["mime_type"],
                "storageBackend": "local",
                "storagePath": str(resolved_path),
                "objectKey": object_key,
            }

        storage = get_storage_backend(backend_name)
        if not object_key:
            raise NotFoundError("Stored document object", safe_doc)
        storage.verify_object_exists(storage_path, object_key)
        return {
            "id": doc["id"],
            "originalFilename": doc["original_filename"],
            "mimeType": doc["mime_type"],
            "storageBackend": backend_name,
            "storagePath": storage_path,
            "objectKey": object_key,
            "presignedUrl": storage.generate_presigned_url(
                object_key=object_key,
                original_filename=doc["original_filename"],
                content_type=doc["mime_type"],
            ),
        }

    @staticmethod
    def read_document_bytes(doc_info: dict[str, Any]) -> bytes:
        backend_name = (doc_info.get("storageBackend") or "local").strip().lower()
        storage = get_storage_backend(backend_name)
        return storage.get_object_bytes(
            storage_path=doc_info.get("storagePath") or "",
            object_key=doc_info.get("objectKey"),
        )


document_service = DocumentService()

