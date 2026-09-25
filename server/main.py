# server/main.py — FuelSlot Cloud-Ready Modular Monolith Application Bootstrap
from contextlib import asynccontextmanager
from datetime import datetime, timezone
import time
from typing import Any
import uvicorn
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from server.config import config
from server.utils.logger import create_logger

# Database
from server.database.connection import get_db, close_db
from server.database.migrations.migration_001_initial_schema import up as migration_001
from server.database.migrations.migration_002_users_auth import up as migration_002
from server.database.migrations.migration_003_slots_table import up as migration_003
from server.database.migrations.migration_004_fuel_prices import up as migration_004
from server.database.migrations.migration_005_payments import up as migration_005
from server.database.migrations.migration_006_cloud_ready import up as migration_006
from server.database.seed import seed_database

# Middleware
from server.middleware.idempotency import IdempotencyMiddleware
from server.middleware.rate_limiter import RateLimiterMiddleware
from server.middleware.request_logger import RequestLoggerMiddleware
from server.middleware.metrics import PrometheusMetricsMiddleware, metrics_router
from server.middleware.error_handler import register_error_handlers

# Routes
from server.health import router as health_router
from server.modules.auth.auth_routes import router as auth_router
from server.modules.pumps.pump_routes import router as pump_router
from server.modules.bookings.booking_routes import router as booking_router
from server.modules.payments.payment_routes import router as payment_router
from server.modules.slots.slot_routes import router as slot_router
from server.modules.staff.staff_routes import router as staff_router
from server.modules.notifications.notification_routes import router as notification_router
from server.modules.settlements.settlement_routes import router as settlement_router
from server.modules.admin.admin_routes import router as admin_router
from server.modules.fuel_prices.fuel_price_routes import router as fuel_price_router
from server.modules.fuel_prices.fuel_price_sync_service import fuel_price_sync_service

# Events
from server.events.handlers.on_booking_created import register_booking_created_handler
from server.events.handlers.on_booking_completed import register_booking_completed_handler
from server.events.handlers.on_booking_cancelled import register_booking_cancelled_handler
from server.events.handlers.on_pump_approved import register_pump_approved_handler
from server.events.handlers.on_slot_updated import register_slot_updated_handler
from server.events.handlers.on_fuel_price_updated import register_fuel_price_updated_handler
from server.events.handlers.on_payment_verified import register_payment_verified_handler
from server.events.handlers.on_payment_failed import register_payment_failed_handler

# Background Jobs
from server.jobs.job_queue import register_job, start_all_jobs, stop_all_jobs
from server.jobs.expire_bookings_job import expire_bookings_handler
from server.jobs.daily_settlement_job import daily_settlement_handler
from server.jobs.outbox_processor import process_outbox_events

# WebSocket
from server.websocket.ws_server import router as ws_router
from server.websocket.channels import get_connected_count

log = create_logger("Server")
start_time = time.time()


@asynccontextmanager
async def lifespan(app: FastAPI):
    # ─── Database Initialization & Migrations ───────────────────
    db = get_db()
    migration_001(db)
    migration_002(db)
    migration_003(db)
    migration_004(db)
    migration_005(db)
    migration_006(db)

    # Seed demo data if pumps table is empty or fuel_products table is empty
    cursor = db.execute("SELECT COUNT(*) as count FROM fuel_products")
    row = cursor.fetchone()
    if not row or row["count"] == 0:
        seed_database(db)

    # ─── Event Handlers ─────────────────────────────────────────
    register_booking_created_handler()
    register_booking_completed_handler()
    register_booking_cancelled_handler()
    register_pump_approved_handler()
    register_slot_updated_handler()
    register_fuel_price_updated_handler()
    register_payment_verified_handler()
    register_payment_failed_handler()

    # ─── Background Jobs & Outbox Worker ────────────────────────
    register_job("expire_bookings", expire_bookings_handler, config.BOOKING_EXPIRY_INTERVAL_SECONDS)
    register_job("daily_settlement", daily_settlement_handler, config.SETTLEMENT_INTERVAL_SECONDS)
    register_job("daily_fuel_price_sync", fuel_price_sync_service.run_daily_sync, 86400)
    register_job("outbox_processor", process_outbox_events, config.OUTBOX_PROCESS_INTERVAL_SECONDS)
    start_all_jobs()

    log.info(f"FuelSlot Cloud-Ready Server v2.0.0 running on port {config.PORT} [{config.APP_ENV}]")
    log.info(f"Authoritative DB: {'PostgreSQL' if config.is_postgres else 'SQLite (WAL)'}")
    log.info(f"API endpoints ready at http://localhost:{config.PORT}/api/")
    log.info(f"Prometheus metrics ready at http://localhost:{config.PORT}/metrics")
    log.info(f"WebSocket cluster ready at ws://localhost:{config.PORT}/ws")
    log.info(f"Demo mode: {'ENABLED' if config.DEMO_MODE else 'DISABLED'}")

    yield

    # ─── Graceful Shutdown ──────────────────────────────────────
    log.info("Initiating graceful shutdown sequence...")
    stop_all_jobs()
    close_db()
    log.info("Server shutdown completed safely")


app = FastAPI(
    title="FuelSlot Backend API",
    version="2.0.0",
    description="FuelSlot high-concurrency express forecourt reservation engine",
    lifespan=lifespan
)

# ─── Global Middleware Pipeline ─────────────────────────────
# 1. CORS Middleware
if config.is_production:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=config.allowed_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["*"],
    )
else:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"]
    )

# 2. Observability & Idempotency Pipeline
app.add_middleware(PrometheusMetricsMiddleware)
app.add_middleware(IdempotencyMiddleware)
app.add_middleware(RateLimiterMiddleware)
app.add_middleware(RequestLoggerMiddleware)
register_error_handlers(app)

# ─── API Routes (v1, default, and Observability) ─────────────
app.include_router(metrics_router)
app.include_router(health_router, prefix="/api")
app.include_router(fuel_price_router, prefix="/api/v1")
app.include_router(fuel_price_router, prefix="/api")
app.include_router(auth_router, prefix="/api")
app.include_router(pump_router, prefix="/api")
app.include_router(booking_router, prefix="/api")
app.include_router(payment_router, prefix="/api")
app.include_router(slot_router, prefix="/api")
app.include_router(staff_router, prefix="/api")
app.include_router(notification_router, prefix="/api")
app.include_router(settlement_router, prefix="/api")
app.include_router(admin_router, prefix="/api")

# ─── WebSocket Routes ───────────────────────────────────────
app.include_router(ws_router)


if __name__ == "__main__":
    uvicorn.run("server.main:app", host="0.0.0.0", port=config.PORT, reload=True)
