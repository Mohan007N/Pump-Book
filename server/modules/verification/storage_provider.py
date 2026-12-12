# server/modules/verification/storage_provider.py
# Pluggable private document storage: local private filesystem (dev) and S3-compatible private object storage (prod)
from abc import ABC, abstractmethod
from pathlib import Path
import re
from typing import Any, Optional

from server.config import config
from server.utils.errors import NotFoundError, ServiceUnavailableError, ValidationError


def sanitize_storage_segment(value: str, label: str = "identifier") -> str:
    clean = (value or "").strip()
    if not re.fullmatch(r"[A-Za-z0-9._-]{3,128}", clean) or ".." in clean or "/" in clean or "\\" in clean:
        raise ValidationError(f"Invalid storage {label}.")
    return clean


class PrivateStorageBackend(ABC):
    backend_name: str

    @abstractmethod
    def put_object(
        self,
        application_id: str,
        stored_filename: str,
        content_bytes: bytes,
        content_type: str,
    ) -> dict[str, str]:
        raise NotImplementedError

    @abstractmethod
    def get_object_bytes(self, storage_path: str, object_key: Optional[str] = None) -> bytes:
        raise NotImplementedError

    def get_local_path(self, storage_path: str, object_key: Optional[str] = None) -> Optional[Path]:
        return None

    def verify_object_exists(self, storage_path: str, object_key: Optional[str] = None) -> None:
        return None

    def generate_presigned_url(
        self,
        object_key: str,
        original_filename: str,
        content_type: str,
        expires_in: Optional[int] = None,
    ) -> Optional[str]:
        return None


class LocalPrivateStorage(PrivateStorageBackend):
    backend_name = "local"

    def _private_root(self) -> Path:
        root = Path(config.PRIVATE_UPLOAD_DIR).resolve()
        root.mkdir(parents=True, exist_ok=True)
        return root

    def put_object(
        self,
        application_id: str,
        stored_filename: str,
        content_bytes: bytes,
        content_type: str,
    ) -> dict[str, str]:
        safe_app = sanitize_storage_segment(application_id, "application ID")
        safe_name = sanitize_storage_segment(stored_filename, "filename")
        private_root = self._private_root()

        target_dir = (private_root / safe_app).resolve()
        if not target_dir.is_relative_to(private_root):
            raise ValidationError("Invalid storage directory path.")
        target_dir.mkdir(parents=True, exist_ok=True)

        file_path = (target_dir / safe_name).resolve()
        if not file_path.is_relative_to(target_dir):
            raise ValidationError("Invalid storage filename path.")

        with open(file_path, "wb") as fh:
            fh.write(content_bytes)

        return {
            "storage_backend": self.backend_name,
            "object_key": f"{safe_app}/{safe_name}",
            "storage_path": str(file_path),
        }

    def get_local_path(self, storage_path: str, object_key: Optional[str] = None) -> Optional[Path]:
        private_root = self._private_root()
        candidate: Optional[Path] = None
        if storage_path:
            p = Path(storage_path).resolve()
            if p.is_relative_to(private_root) and p.is_file():
                candidate = p
        if candidate is None and object_key:
            clean_key = object_key.strip().lstrip("/")
            if ".." not in clean_key and "\\" not in clean_key:
                p = (private_root / clean_key).resolve()
                if p.is_relative_to(private_root) and p.is_file():
                    candidate = p
        return candidate

    def get_object_bytes(self, storage_path: str, object_key: Optional[str] = None) -> bytes:
        path = self.get_local_path(storage_path, object_key)
        if not path:
            raise NotFoundError("Stored document file", object_key or "unknown")
        return path.read_bytes()


class S3PrivateStorage(PrivateStorageBackend):
    backend_name = "s3"

    def __init__(self, client: Any = None):
        self._explicit_client = client

    def _get_client(self) -> Any:
        if self._explicit_client is not None:
            return self._explicit_client
        if not config.S3_BUCKET_NAME:
            raise ServiceUnavailableError("Private S3 storage is selected, but S3_BUCKET_NAME is not configured.")
        try:
            import boto3
            from botocore.config import Config as BotoConfig
        except ImportError as exc:
            raise ServiceUnavailableError("boto3 is required when DOCUMENT_STORAGE_BACKEND=s3.") from exc

        kwargs: dict[str, Any] = {
            "region_name": config.S3_REGION,
            "config": BotoConfig(signature_version="s3v4"),
        }
        if config.S3_ENDPOINT_URL:
            kwargs["endpoint_url"] = config.S3_ENDPOINT_URL
        if config.S3_ACCESS_KEY_ID and config.S3_SECRET_ACCESS_KEY:
            kwargs["aws_access_key_id"] = config.S3_ACCESS_KEY_ID
            kwargs["aws_secret_access_key"] = config.S3_SECRET_ACCESS_KEY
        return boto3.client("s3", **kwargs)

    def _build_object_key(self, application_id: str, stored_filename: str) -> str:
        safe_app = sanitize_storage_segment(application_id, "application ID")
        safe_name = sanitize_storage_segment(stored_filename, "filename")
        prefix = (config.S3_KEY_PREFIX or "station-documents").strip("/")
        return f"{prefix}/{safe_app}/{safe_name}" if prefix else f"{safe_app}/{safe_name}"

    def _validate_object_key(self, object_key: Optional[str]) -> str:
        clean = (object_key or "").strip().lstrip("/")
        if not clean or ".." in clean or "\\" in clean:
            raise NotFoundError("Stored document object", "invalid-key")
        prefix = (config.S3_KEY_PREFIX or "station-documents").strip("/")
        if prefix and not clean.startswith(f"{prefix}/"):
            raise NotFoundError("Stored document object", clean)
        return clean

    def put_object(
        self,
        application_id: str,
        stored_filename: str,
        content_bytes: bytes,
        content_type: str,
    ) -> dict[str, str]:
        object_key = self._build_object_key(application_id, stored_filename)
        client = self._get_client()
        put_kwargs: dict[str, Any] = {
            "Bucket": config.S3_BUCKET_NAME,
            "Key": object_key,
            "Body": content_bytes,
            "ContentType": content_type,
        }
        if config.S3_SSE_ALGORITHM:
            put_kwargs["ServerSideEncryption"] = config.S3_SSE_ALGORITHM
        client.put_object(**put_kwargs)
        return {
            "storage_backend": self.backend_name,
            "object_key": object_key,
            "storage_path": f"s3://{config.S3_BUCKET_NAME}/{object_key}",
        }

    def verify_object_exists(self, storage_path: str, object_key: Optional[str] = None) -> None:
        clean_key = self._validate_object_key(object_key)
        client = self._get_client()
        try:
            client.head_object(Bucket=config.S3_BUCKET_NAME, Key=clean_key)
        except NotFoundError:
            raise
        except Exception as exc:
            raise NotFoundError("Stored document object", clean_key) from exc

    def get_object_bytes(self, storage_path: str, object_key: Optional[str] = None) -> bytes:
        clean_key = self._validate_object_key(object_key)
        client = self._get_client()
        try:
            resp = client.get_object(Bucket=config.S3_BUCKET_NAME, Key=clean_key)
            body = resp.get("Body")
            return body.read() if hasattr(body, "read") else bytes(body or b"")
        except NotFoundError:
            raise
        except Exception as exc:
            raise NotFoundError("Stored document object", clean_key) from exc

    def generate_presigned_url(
        self,
        object_key: str,
        original_filename: str,
        content_type: str,
        expires_in: Optional[int] = None,
    ) -> Optional[str]:
        clean_key = self._validate_object_key(object_key)
        if expires_in is not None and int(expires_in) <= 0:
            raise ValidationError("Presigned URL expiry duration must be positive.")
        raw_ttl = expires_in if expires_in is not None else (config.S3_PRESIGNED_URL_TTL_SECONDS or 300)
        ttl = max(60, min(900, int(raw_ttl)))
        client = self._get_client()
        safe_name = re.sub(r"[^A-Za-z0-9._-]", "_", original_filename or "document")
        return client.generate_presigned_url(
            "get_object",
            Params={
                "Bucket": config.S3_BUCKET_NAME,
                "Key": clean_key,
                "ResponseContentType": content_type,
                "ResponseContentDisposition": f'inline; filename="{safe_name}"',
            },
            ExpiresIn=ttl,
        )


def get_storage_backend(backend_override: Optional[str] = None, s3_client: Any = None) -> PrivateStorageBackend:
    mode = (backend_override or config.DOCUMENT_STORAGE_BACKEND or "local").strip().lower()
    if mode == "s3":
        return S3PrivateStorage(client=s3_client)
    return LocalPrivateStorage()

