# server/config.py — Centralized environment configuration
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

    # Background Jobs
    BOOKING_EXPIRY_INTERVAL_SECONDS: int = 5 * 60  # 5 minutes
    SETTLEMENT_INTERVAL_SECONDS: int = 60 * 60  # 1 hour

    # WebSocket
    WS_HEARTBEAT_INTERVAL_SECONDS: int = 30

    # Logging
    LOG_LEVEL: str = os.getenv("LOG_LEVEL", "INFO")

    # Demo Mode
    DEMO_MODE: bool = os.getenv("DEMO_MODE", "true").lower() not in ("false", "0", "no")

config = Settings()
