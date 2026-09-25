# server/config.py — Centralized environment configuration
import multiprocessing
import os
import secrets

class Settings:
    # Server
    PORT: int = int(os.getenv("PORT", "5000"))
    NODE_ENV: str = os.getenv("NODE_ENV", "development")

    # Database
    DB_PATH: str = os.getenv("DB_PATH", "server/fuelslot.db")

    # JWT Authentication
    JWT_SECRET: str = os.getenv("JWT_SECRET", secrets.token_hex(32))
    JWT_ALGORITHM: str = "HS256"
    JWT_ACCESS_EXPIRY_SECONDS: int = 24 * 3600  # 24 hours
    JWT_REFRESH_EXPIRY_SECONDS: int = 7 * 24 * 3600  # 7 days

    # Rate Limiting
    RATE_LIMIT_WINDOW_SECONDS: int = 60
    RATE_LIMIT_MAX_GENERAL: int = 100
    RATE_LIMIT_MAX_AUTH: int = 10
    RATE_LIMIT_MAX_BOOKING: int = 30
    RATE_LIMIT_MAX_PAYMENT: int = 20

    # Background Jobs
    BOOKING_EXPIRY_INTERVAL_SECONDS: int = 5 * 60  # 5 minutes
    SETTLEMENT_INTERVAL_SECONDS: int = 60 * 60  # 1 hour

    # WebSocket
    WS_HEARTBEAT_INTERVAL_SECONDS: int = 30

    # Logging
    LOG_LEVEL: str = os.getenv("LOG_LEVEL", "INFO")

    # Demo Mode (strictly locked out in production)
    ENVIRONMENT: str = os.getenv("ENVIRONMENT", os.getenv("NODE_ENV", "development")).lower()
    DEMO_MODE: bool = os.getenv("DEMO_MODE", "true").lower() not in ("false", "0", "no")

    @property
    def is_production(self) -> bool:
        return self.ENVIRONMENT in ("production", "prod") or self.NODE_ENV.lower() in ("production", "prod")

    @property
    def demo_mode_allowed(self) -> bool:
        # Mock / Demo fallback can NEVER activate in production
        if self.is_production:
            return False
        return self.DEMO_MODE

    # ─── Production / Load Balancing ────────────────────────────
    WORKERS: int = int(os.getenv("WEB_CONCURRENCY", str(multiprocessing.cpu_count() * 2 + 1)))
    ALLOWED_ORIGINS: list[str] = os.getenv("ALLOWED_ORIGINS", "*").split(",")

    # ─── Razorpay Payment Gateway ──────────────────────────────
    RAZORPAY_KEY_ID: str = os.getenv("RAZORPAY_KEY_ID", "").strip()
    RAZORPAY_KEY_SECRET: str = os.getenv("RAZORPAY_KEY_SECRET", "").strip()
    RAZORPAY_WEBHOOK_SECRET: str = os.getenv("RAZORPAY_WEBHOOK_SECRET", "").strip()
    PAYMENT_MODE: str = os.getenv("PAYMENT_MODE", "test")  # "test" or "live"
    PAYMENT_CURRENCY: str = "INR"

    @property
    def is_razorpay_configured(self) -> bool:
        return bool(self.RAZORPAY_KEY_ID and self.RAZORPAY_KEY_SECRET)

    def validate_gateway_for_production(self) -> None:
        """Fail fast if production environment lacks valid Razorpay credentials."""
        if self.is_production and not self.is_razorpay_configured:
            raise RuntimeError(
                "CRITICAL SECURITY CONFIGURATION ERROR: Running in production environment, "
                "but RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET are not configured! "
                "Mock/demo fallback payments are strictly disabled in production."
            )

config = Settings()

