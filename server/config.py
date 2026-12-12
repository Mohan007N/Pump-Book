# server/config.py — Centralized environment configuration
import multiprocessing
import os
from pathlib import Path
import secrets
import sys


def _load_local_env_files() -> None:
    """Load .env.local and .env from repo root without overriding explicit environment variables."""
    root_dir = Path(__file__).resolve().parent.parent
    for fname in (".env.local", ".env"):
        env_path = root_dir / fname
        if not env_path.is_file():
            continue
        try:
            with env_path.open("r", encoding="utf-8") as fh:
                for raw_line in fh:
                    line = raw_line.strip()
                    if not line or line.startswith("#") or "=" not in line:
                        continue
                    key, val = line.split("=", 1)
                    key = key.strip()
                    val = val.strip().strip('"').strip("'")
                    if key and key not in os.environ:
                        os.environ[key] = val
        except OSError:
            pass


_load_local_env_files()


_DEV_FALLBACK_JWT_SECRET = "fuelslot-local-dev-only-jwt-secret-change-in-prod"


_IS_TEST_RUNNER = any(
    mod in sys.modules for mod in ("pytest", "unittest", "fastapi.testclient", "starlette.testclient", "locust")
) or os.getenv("TESTING") == "1"


def _default_db_path() -> str:
    env_db = os.getenv("DB_PATH", "").strip()
    if env_db:
        return env_db
    if _IS_TEST_RUNNER and not os.getenv("DATABASE_URL", "").strip():
        import tempfile
        return os.path.join(tempfile.gettempdir(), f"fuelslot_test_{os.getpid()}.db")
    return "server/fuelslot.db"


class Settings:
    # ─── Server & Environment ───────────────────────────────────
    PORT: int = int(os.getenv("PORT", "8000"))
    APP_ENV: str = os.getenv("APP_ENV", os.getenv("ENVIRONMENT", os.getenv("NODE_ENV", "development"))).lower()
    NODE_ENV: str = APP_ENV
    ENVIRONMENT: str = APP_ENV

    @property
    def is_production(self) -> bool:
        return (
            (hasattr(self, "ENVIRONMENT") and str(self.ENVIRONMENT).lower() in ("production", "prod"))
            or (hasattr(self, "APP_ENV") and str(self.APP_ENV).lower() in ("production", "prod"))
            or (hasattr(self, "NODE_ENV") and str(self.NODE_ENV).lower() in ("production", "prod"))
        )

    @property
    def is_development(self) -> bool:
        return not self.is_production

    @property
    def is_testing(self) -> bool:
        for mod in ("pytest", "unittest", "fastapi.testclient", "starlette.testclient", "locust"):
            if mod in sys.modules:
                return True
        return (
            os.getenv("TESTING") == "1"
            or self.APP_ENV in ("test", "testing")
        )

    ENABLE_BACKGROUND_JOBS: bool = os.getenv("ENABLE_BACKGROUND_JOBS", "true").lower() not in ("false", "0", "no")
    AUTO_MIGRATE_ON_STARTUP: bool = os.getenv("AUTO_MIGRATE_ON_STARTUP", "true").lower() not in ("false", "0", "no")

    @property
    def should_start_background_jobs(self) -> bool:
        if not self.ENABLE_BACKGROUND_JOBS:
            return False
        if self.is_testing:
            return False
        return True

    # Demo Mode (off by default in normal runtime so fake sample data is never auto-seeded; strictly disabled in production)
    DEMO_MODE: bool = os.getenv("DEMO_MODE", "true" if _IS_TEST_RUNNER else "false").lower() not in ("false", "0", "no")

    @property
    def demo_mode_allowed(self) -> bool:
        if self.is_production:
            return False
        return self.DEMO_MODE

    # ─── Database Configuration ─────────────────────────────────
    # Supports SQLite (default local) or PostgreSQL (production) via DATABASE_URL
    DATABASE_URL: str = os.getenv("DATABASE_URL", "").strip()
    DB_PATH: str = _default_db_path()

    # Connection Pool Settings
    DB_POOL_SIZE: int = int(os.getenv("DB_POOL_SIZE", "10"))
    DB_MAX_OVERFLOW: int = int(os.getenv("DB_MAX_OVERFLOW", "20"))
    DB_POOL_MIN_SIZE: int = int(os.getenv("DB_POOL_MIN_SIZE", str(min(4, max(1, int(os.getenv("DB_POOL_SIZE", "10")))))))
    DB_POOL_MAX_SIZE: int = int(os.getenv("DB_POOL_MAX_SIZE", str(max(2, int(os.getenv("DB_POOL_SIZE", "10")) + int(os.getenv("DB_MAX_OVERFLOW", "20"))))))
    DB_POOL_TIMEOUT: float = float(os.getenv("DB_POOL_TIMEOUT", "30"))
    DB_POOL_RECYCLE: float = float(os.getenv("DB_POOL_RECYCLE", "1800"))
    DB_POOL_MAX_IDLE: float = float(os.getenv("DB_POOL_MAX_IDLE", "300"))
    DB_POOL_MAX_WAITING: int = int(os.getenv("DB_POOL_MAX_WAITING", "0"))

    @property
    def is_postgres(self) -> bool:
        return bool(self.DATABASE_URL and self.DATABASE_URL.lower().startswith(("postgres://", "postgresql://", "postgresql+psycopg://")))

    # ─── Redis Configuration ────────────────────────────────────
    REDIS_URL: str = os.getenv("REDIS_URL", "redis://localhost:6379/0").strip()
    REDIS_ENABLED: bool = os.getenv("REDIS_ENABLED", "true").lower() not in ("false", "0", "no")
    REDIS_CONNECT_TIMEOUT: float = float(os.getenv("REDIS_CONNECT_TIMEOUT", "2.0"))
    REDIS_SOCKET_TIMEOUT: float = float(os.getenv("REDIS_SOCKET_TIMEOUT", "2.0"))
    REDIS_SSL_CERT_REQS: str = os.getenv("REDIS_SSL_CERT_REQS", "required").strip().lower()

    # ─── RabbitMQ Configuration ─────────────────────────────────
    RABBITMQ_URL: str = os.getenv("RABBITMQ_URL", "amqp://guest:guest@localhost:5672/").strip()
    RABBITMQ_ENABLED: bool = os.getenv("RABBITMQ_ENABLED", "true").lower() not in ("false", "0", "no")
    RABBITMQ_CONNECT_TIMEOUT: float = float(os.getenv("RABBITMQ_CONNECT_TIMEOUT", "3.0"))

    # ─── Google Maps Configuration ──────────────────────────────
    GOOGLE_MAPS_API_KEY: str = os.getenv("GOOGLE_MAPS_API_KEY", "").strip()

    # ─── JWT Authentication ─────────────────────────────────────
    _raw_jwt_secret: str = os.getenv("JWT_SECRET", "").strip()
    JWT_SECRET: str = _raw_jwt_secret or _DEV_FALLBACK_JWT_SECRET
    JWT_REFRESH_SECRET: str = os.getenv("JWT_REFRESH_SECRET", "").strip() or JWT_SECRET
    JWT_ALGORITHM: str = "HS256"
    JWT_ACCESS_EXPIRY_SECONDS: int = int(os.getenv("JWT_ACCESS_EXPIRE", os.getenv("JWT_ACCESS_EXPIRY_SECONDS", str(24 * 3600))))
    JWT_REFRESH_EXPIRY_SECONDS: int = int(os.getenv("JWT_REFRESH_EXPIRE", os.getenv("JWT_REFRESH_EXPIRY_SECONDS", str(7 * 24 * 3600))))

    # ─── OTP & Auth Hardening ───────────────────────────────────
    OTP_EXPIRY_SECONDS: int = int(os.getenv("OTP_EXPIRY_SECONDS", "300"))
    OTP_MAX_ATTEMPTS: int = int(os.getenv("OTP_MAX_ATTEMPTS", "5"))
    OTP_RESEND_COOLDOWN_SECONDS: int = int(os.getenv("OTP_RESEND_COOLDOWN_SECONDS", "30"))
    OTP_RATE_LIMIT_MAX: int = int(os.getenv("OTP_RATE_LIMIT_MAX", "3"))
    OTP_RATE_LIMIT_WINDOW_SECONDS: int = int(os.getenv("OTP_RATE_LIMIT_WINDOW_SECONDS", "300"))
    LOGIN_MAX_ATTEMPTS: int = int(os.getenv("LOGIN_MAX_ATTEMPTS", "5"))
    LOGIN_LOCKOUT_SECONDS: int = int(os.getenv("LOGIN_LOCKOUT_SECONDS", "900"))

    # ─── Rate Limiting ──────────────────────────────────────────
    RATE_LIMIT_ENABLED: bool = os.getenv("RATE_LIMIT_ENABLED", "true").lower() not in ("false", "0", "no")
    RATE_LIMIT_WINDOW_SECONDS: int = int(os.getenv("RATE_LIMIT_WINDOW_SECONDS", "60"))
    RATE_LIMIT_MAX_GENERAL: int = int(os.getenv("RATE_LIMIT_MAX_GENERAL", "100"))
    RATE_LIMIT_MAX_AUTH: int = int(os.getenv("RATE_LIMIT_MAX_AUTH", "10"))
    RATE_LIMIT_MAX_BOOKING: int = int(os.getenv("RATE_LIMIT_MAX_BOOKING", "30"))
    RATE_LIMIT_MAX_PAYMENT: int = int(os.getenv("RATE_LIMIT_MAX_PAYMENT", "20"))
    RATE_LIMIT_MAX_QR: int = int(os.getenv("RATE_LIMIT_MAX_QR", "60"))
    RATE_LIMIT_MAX_ADMIN: int = int(os.getenv("RATE_LIMIT_MAX_ADMIN", "120"))

    # ─── Idempotency ────────────────────────────────────────────
    IDEMPOTENCY_EXPIRY_SECONDS: int = int(os.getenv("IDEMPOTENCY_EXPIRY_SECONDS", str(24 * 3600)))

    # ─── Circuit Breaker ────────────────────────────────────────
    CB_FAILURE_THRESHOLD: int = int(os.getenv("CB_FAILURE_THRESHOLD", "5"))
    CB_RECOVERY_TIMEOUT: float = float(os.getenv("CB_RECOVERY_TIMEOUT", "30.0"))

    # ─── Background Jobs & Schedules ────────────────────────────
    BOOKING_EXPIRY_INTERVAL_SECONDS: int = int(os.getenv("BOOKING_EXPIRY_INTERVAL_SECONDS", "300"))
    SETTLEMENT_INTERVAL_SECONDS: int = int(os.getenv("SETTLEMENT_INTERVAL_SECONDS", "3600"))
    OUTBOX_PROCESS_INTERVAL_SECONDS: float = float(os.getenv("OUTBOX_PROCESS_INTERVAL_SECONDS", "1.0"))

    # ─── WebSocket ──────────────────────────────────────────────
    WS_HEARTBEAT_INTERVAL_SECONDS: int = int(os.getenv("WS_HEARTBEAT_INTERVAL_SECONDS", "30"))

    # ─── Logging ────────────────────────────────────────────────
    LOG_LEVEL: str = os.getenv("LOG_LEVEL", "INFO")

    # ─── Gunicorn / Worker Concurrency ──────────────────────────
    WEB_CONCURRENCY: int = int(os.getenv("WEB_CONCURRENCY", str(min(8, max(2, multiprocessing.cpu_count())))))
    WORKERS: int = WEB_CONCURRENCY
    WORKER_CLASS: str = os.getenv("WORKER_CLASS", "uvicorn.workers.UvicornWorker")
    WORKER_CONNECTIONS: int = int(os.getenv("WORKER_CONNECTIONS", "1000"))
    MAX_REQUESTS: int = int(os.getenv("MAX_REQUESTS", "1000"))
    MAX_REQUESTS_JITTER: int = int(os.getenv("MAX_REQUESTS_JITTER", "50"))
    TIMEOUT: int = int(os.getenv("TIMEOUT", "30"))
    KEEPALIVE: int = int(os.getenv("KEEPALIVE", "5"))

    # ─── CORS ───────────────────────────────────────────────────
    CORS_ALLOWED_ORIGINS: str = os.getenv("CORS_ALLOWED_ORIGINS", os.getenv("CORS_ORIGINS", "")).strip()

    @property
    def allowed_origins(self) -> list[str]:
        if self.CORS_ALLOWED_ORIGINS:
            return [o.strip().rstrip("/") for o in self.CORS_ALLOWED_ORIGINS.split(",") if o.strip()]
        if self.is_production:
            return ["https://fuelslot.app", "https://api.fuelslot.app"]
        return [
            "http://localhost:5173",
            "http://localhost:3000",
            "http://127.0.0.1:5173",
            "http://127.0.0.1:3000",
            "http://localhost:5000",
            "http://localhost:8000",
        ]

    # Backward compatibility with existing references
    @property
    def ALLOWED_ORIGINS(self) -> list[str]:
        return self.allowed_origins

    # ─── Razorpay Payment Gateway ───────────────────────────────
    RAZORPAY_KEY_ID: str = os.getenv("RAZORPAY_KEY_ID", "").strip()
    RAZORPAY_KEY_SECRET: str = os.getenv("RAZORPAY_KEY_SECRET", "").strip()
    RAZORPAY_WEBHOOK_SECRET: str = os.getenv("RAZORPAY_WEBHOOK_SECRET", "").strip()
    PAYMENT_MODE: str = os.getenv("PAYMENT_MODE", "test")  # "test" or "live"
    PAYMENT_CURRENCY: str = "INR"

    @property
    def is_razorpay_configured(self) -> bool:
        return bool(self.RAZORPAY_KEY_ID and self.RAZORPAY_KEY_SECRET)

    # ─── Authentication Mode (Modular: password by default, OTP optional) ─
    AUTH_PROVIDER: str = os.getenv("AUTH_PROVIDER", "password").lower().strip()
    OTP_ENABLED: bool = os.getenv("OTP_ENABLED", "false").lower() in ("true", "1", "yes")
    LOGIN_BRUTE_FORCE_ENABLED: bool = os.getenv("LOGIN_BRUTE_FORCE_ENABLED", "true").lower() not in ("false", "0", "no")

    # ─── SMS / OTP Gateway (Optional: only required when OTP_ENABLED=true) ─
    SMS_PROVIDER: str = os.getenv("SMS_PROVIDER", "auto").lower()  # "fast2sms", "msg91", "twilio", "console"
    FAST2SMS_API_KEY: str = os.getenv("FAST2SMS_API_KEY", "").strip()
    MSG91_AUTH_KEY: str = os.getenv("MSG91_AUTH_KEY", "").strip()
    MSG91_TEMPLATE_ID: str = os.getenv("MSG91_TEMPLATE_ID", "").strip()
    TWILIO_ACCOUNT_SID: str = os.getenv("TWILIO_ACCOUNT_SID", "").strip()
    TWILIO_AUTH_TOKEN: str = os.getenv("TWILIO_AUTH_TOKEN", "").strip()
    TWILIO_PHONE_NUMBER: str = os.getenv("TWILIO_PHONE_NUMBER", "").strip()

    @property
    def is_sms_configured(self) -> bool:
        return bool(
            self.FAST2SMS_API_KEY
            or self.MSG91_AUTH_KEY
            or (self.TWILIO_ACCOUNT_SID and self.TWILIO_AUTH_TOKEN)
        )

    # ─── Slot Scheduling & Timezone ─────────────────────────────
    DEFAULT_TIMEZONE: str = os.getenv("DEFAULT_TIMEZONE", "Asia/Kolkata").strip() or "Asia/Kolkata"
    SLOT_DURATION_MINUTES: int = int(os.getenv("SLOT_DURATION_MINUTES", "15"))
    BOOKING_CUTOFF_MINUTES: int = int(os.getenv("BOOKING_CUTOFF_MINUTES", "0"))
    STATION_DISCOVERY_CACHE_SECONDS: int = int(os.getenv("STATION_DISCOVERY_CACHE_SECONDS", "120"))

    # ─── Maps & Geolocation ────────────────────────────────────
    OVERPASS_API_URL: str = os.getenv("OVERPASS_API_URL", "https://overpass-api.de/api/interpreter").strip()

    # ─── Single Device Session Policy & Admin Provisioning ──────
    ENFORCE_SINGLE_DEVICE: bool = os.getenv("ENFORCE_SINGLE_DEVICE", "true").lower() not in ("false", "0", "no")
    PRIVATE_UPLOAD_DIR: str = os.getenv("PRIVATE_UPLOAD_DIR", "server/private_uploads/station_docs").strip()
    MAX_DOCUMENT_BYTES: int = int(os.getenv("MAX_DOCUMENT_BYTES", str(5 * 1024 * 1024)))
    DOCUMENT_STORAGE_BACKEND: str = os.getenv("DOCUMENT_STORAGE_BACKEND", "local").strip().lower()
    S3_BUCKET_NAME: str = os.getenv("S3_BUCKET_NAME", "").strip()
    S3_REGION: str = os.getenv("S3_REGION", "ap-south-1").strip()
    S3_ENDPOINT_URL: str = os.getenv("S3_ENDPOINT_URL", "").strip()
    S3_ACCESS_KEY_ID: str = os.getenv("S3_ACCESS_KEY_ID", "").strip()
    S3_SECRET_ACCESS_KEY: str = os.getenv("S3_SECRET_ACCESS_KEY", "").strip()
    S3_KEY_PREFIX: str = os.getenv("S3_KEY_PREFIX", "private/station-docs").strip().strip("/")
    S3_PRESIGNED_URL_TTL_SECONDS: int = int(os.getenv("S3_PRESIGNED_URL_TTL_SECONDS", "300"))
    S3_SSE_ALGORITHM: str = os.getenv("S3_SSE_ALGORITHM", "AES256").strip()
    SUPER_ADMIN_EMAIL: str = os.getenv("SUPER_ADMIN_EMAIL", "").strip().lower()
    SUPER_ADMIN_PASSWORD: str = os.getenv("SUPER_ADMIN_PASSWORD", "").strip()
    SUPER_ADMIN_NAME: str = os.getenv("SUPER_ADMIN_NAME", "FuelSlot Super Admin").strip()

    def validate_gateway_for_production(self) -> None:
        """Fail fast if production environment lacks valid Razorpay credentials."""
        if self.is_production and not self.is_razorpay_configured:
            raise RuntimeError(
                "CRITICAL SECURITY CONFIGURATION ERROR: Running in production environment, "
                "but RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET are not configured! "
                "Mock/demo fallback payments are strictly disabled in production."
            )
        if self.is_production and (
            self.RAZORPAY_KEY_ID.startswith("rzp_test_demo")
            or self.RAZORPAY_KEY_SECRET == "mock_secret_key"
            or "replace_with" in self.RAZORPAY_KEY_ID.lower()
            or "replace_with" in self.RAZORPAY_KEY_SECRET.lower()
        ):
            raise RuntimeError(
                "CRITICAL SECURITY CONFIGURATION ERROR: Production cannot use placeholder Razorpay keys."
            )
        if self.is_production and self.PAYMENT_MODE.lower() == "live":
            if (
                not self.RAZORPAY_WEBHOOK_SECRET
                or self.RAZORPAY_WEBHOOK_SECRET.startswith("whsec_demo")
                or "replace_with" in self.RAZORPAY_WEBHOOK_SECRET.lower()
            ):
                raise RuntimeError(
                    "CRITICAL SECURITY CONFIGURATION ERROR: Live payment mode requires a valid RAZORPAY_WEBHOOK_SECRET."
                )

    def validate_production_config(self) -> None:
        """Fail fast on startup when mandatory production secrets or databases are missing."""
        if not self.is_production:
            return
        if self.DEMO_MODE:
            raise RuntimeError(
                "CRITICAL SECURITY CONFIGURATION ERROR: DEMO_MODE must be 'false' in production."
            )
        self.validate_gateway_for_production()
        if (
            not self._raw_jwt_secret
            or len(self._raw_jwt_secret) < 32
            or "replace_with" in self._raw_jwt_secret.lower()
            or self._raw_jwt_secret == _DEV_FALLBACK_JWT_SECRET
        ):
            raise RuntimeError(
                "CRITICAL SECURITY CONFIGURATION ERROR: Production requires a strong JWT_SECRET (>= 32 chars)."
            )
        if not self.is_postgres:
            raise RuntimeError(
                "CRITICAL DATABASE CONFIGURATION ERROR: Production requires PostgreSQL via DATABASE_URL."
            )
        if "*" in self.allowed_origins:
            raise RuntimeError(
                "CRITICAL SECURITY CONFIGURATION ERROR: Wildcard '*' is forbidden in CORS_ALLOWED_ORIGINS in production."
            )
        if self.DOCUMENT_STORAGE_BACKEND == "s3" and not self.S3_BUCKET_NAME:
            raise RuntimeError(
                "CRITICAL STORAGE CONFIGURATION ERROR: S3_BUCKET_NAME is required when DOCUMENT_STORAGE_BACKEND=s3."
            )


config = Settings()
