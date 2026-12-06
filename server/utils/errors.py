# server/utils/errors.py — Custom exception classes matching HTTP status codes
from typing import Any, Optional


class AppError(Exception):
    def __init__(self, message: str, status_code: int = 500, code: str = "APP_ERROR", fields: Optional[dict[str, Any]] = None):
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.code = code
        self.fields = fields or {}


class NotFoundError(AppError):
    def __init__(self, resource: str, item_id: Optional[str] = None):
        msg = f"{resource} '{item_id}' not found" if item_id else f"{resource} not found"
        super().__init__(msg, 404, "NOT_FOUND")


class ValidationError(AppError):
    def __init__(self, message: str, fields: Optional[dict[str, str]] = None):
        super().__init__(message, 400, "VALIDATION_ERROR", fields)


class UnauthorizedError(AppError):
    def __init__(self, message: str = "Authentication required"):
        super().__init__(message, 401, "UNAUTHORIZED")


class ForbiddenError(AppError):
    def __init__(self, message: str = "Insufficient permissions"):
        super().__init__(message, 403, "FORBIDDEN")


class ConflictError(AppError):
    def __init__(self, message: str = "Resource conflict"):
        super().__init__(message, 409, "CONFLICT")


class RateLimitError(AppError):
    def __init__(self, retry_after_seconds: int = 60):
        super().__init__(f"Too many requests. Please retry after {retry_after_seconds} seconds.", 429, "RATE_LIMITED")


class PaymentConfigurationError(AppError):
    def __init__(self, message: str = "Payment gateway configuration error"):
        super().__init__(message, 503, "PAYMENT_CONFIG_ERROR")


class ServiceUnavailableError(AppError):
    def __init__(self, message: str = "Service temporarily unavailable"):
        super().__init__(message, 503, "SERVICE_UNAVAILABLE")


