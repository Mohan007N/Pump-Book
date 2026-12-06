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
from server.database.connection import (
    begin_request_db_scope,
    close_db,
    end_request_db_scope,
    get_db,
    init_db_pool,
    release_thread_db,
)
from server.database.migrations import run_all_migrations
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
from server.modules.geolocation.geolocation_routes import router as geolocation_router
from server.modules.forecourt.forecourt_routes import router as forecourt_router
from server.modules.verification.verification_routes import (
    owner_router as station_applications_router,
    admin_router as super_admin_router,
)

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
    # ─── Production Configuration Validation ───────────────────
    config.validate_production_config()

    # ─── Database Initialization & Controlled Migrations ────────
    init_db_pool()
    db = get_db()
    if config.AUTO_MIGRATE_ON_STARTUP:
        run_all_migrations(db)

        # Seed reference fuel_products catalog always if missing; seed demo data ONLY when demo mode is allowed
        from server.database.seed import ensure_super_admin_bootstrap, seed_fuel_products_catalog
        cursor = db.execute("SELECT COUNT(*) as count FROM fuel_products")
        row = cursor.fetchone()
        if not row or row["count"] == 0:
            if config.demo_mode_allowed:
                seed_database(db)
            else:
                seed_fuel_products_catalog(db)
        ensure_super_admin_bootstrap(db)
    else:
        log.info("AUTO_MIGRATE_ON_STARTUP=false; skipping per-worker migrations and seeding")
    release_thread_db()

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
    if config.should_start_background_jobs:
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
    log.info(f"Demo mode: {'ENABLED' if config.demo_mode_allowed else 'DISABLED'}")

    yield

    # ─── Graceful Shutdown ──────────────────────────────────────
    log.info("Initiating graceful shutdown sequence...")
    if config.should_start_background_jobs:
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

# 2. Observability, DB Pool Scope & Idempotency Pipeline
class DbSessionCleanupMiddleware:
    """ASGI middleware ensuring any pooled DB connection checked out during an HTTP request is returned."""
    def __init__(self, asgi_app):
        self.app = asgi_app

    async def __call__(self, scope, receive, send):
        if scope["type"] not in ("http", "websocket"):
            await self.app(scope, receive, send)
            return
        holder, token = begin_request_db_scope()
        had_error = False
        try:
            await self.app(scope, receive, send)
        except BaseException:
            had_error = True
            raise
        finally:
            end_request_db_scope(holder, token, error=had_error)


app.add_middleware(PrometheusMetricsMiddleware)
app.add_middleware(IdempotencyMiddleware)
app.add_middleware(RateLimiterMiddleware)
app.add_middleware(RequestLoggerMiddleware)
# Registered last so it executes outermost, covering IdempotencyMiddleware, routes, streaming, and WS scopes.
app.add_middleware(DbSessionCleanupMiddleware)
register_error_handlers(app)

# ─── API Routes (v1, default, and Observability) ─────────────
app.include_router(metrics_router)
app.include_router(health_router, prefix="/api")
app.include_router(auth_router, prefix="/api")
app.include_router(fuel_price_router, prefix="/api/v1")
app.include_router(pump_router, prefix="/api")
app.include_router(pump_router, prefix="/api/v1")
app.include_router(fuel_price_router, prefix="/api")
app.include_router(booking_router, prefix="/api/v1")
app.include_router(booking_router, prefix="/api")
app.include_router(payment_router, prefix="/api/v1")
app.include_router(payment_router, prefix="/api")
app.include_router(slot_router, prefix="/api")
app.include_router(staff_router, prefix="/api")
app.include_router(notification_router, prefix="/api")
app.include_router(settlement_router, prefix="/api")
app.include_router(admin_router, prefix="/api")
app.include_router(geolocation_router, prefix="/api")
app.include_router(forecourt_router, prefix="/api")
app.include_router(station_applications_router, prefix="/api")
app.include_router(super_admin_router, prefix="/api")

# ─── WebSocket Routes ───────────────────────────────────────
app.include_router(ws_router)


# ─── Root & API Index Endpoints (Prevents '{"detail":"Not Found"}') ─
from fastapi import Request
from fastapi.responses import HTMLResponse, JSONResponse, Response

@app.get("/favicon.ico", include_in_schema=False)
async def favicon() -> Response:
    return Response(status_code=204)


@app.get("/api", include_in_schema=False)
@app.get("/api/", include_in_schema=False)
async def api_index() -> dict[str, Any]:
    """FuelSlot REST API Directory"""
    return {
        "service": "FuelSlot Backend API",
        "version": "2.0.0",
        "status": "online",
        "environment": config.APP_ENV,
        "docs": "/docs",
        "redoc": "/redoc",
        "health": "/api/health",
        "metrics": "/metrics",
        "endpoints": {
            "pumps": "/api/pumps",
            "pumps_with_prices": "/api/pumps/with-prices",
            "fuel_prices": "/api/fuel-prices",
            "bookings": "/api/bookings",
            "slots": "/api/slots",
            "auth": "/api/auth",
            "payments": "/api/payments",
            "notifications": "/api/notifications",
            "staff": "/api/staff",
            "settlements": "/api/settlements",
            "admin": "/api/admin",
        },
        "websocket": "/ws",
    }


@app.get("/", include_in_schema=False)
async def root_index(request: Request) -> Any:
    """Root endpoint welcoming browser visitors and API clients."""
    accept = request.headers.get("accept", "")
    if "text/html" in accept:
        html_content = f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>FuelSlot API v2.0.0 — Engine Active</title>
  <style>
    * {{ box-sizing: border-box; margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif; }}
    body {{ background: #0f172a; color: #f8fafc; min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 24px; }}
    .card {{ background: #1e293b; border: 1px solid #334155; border-radius: 20px; max-width: 640px; width: 100%; padding: 36px; box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.5); }}
    .header {{ display: flex; align-items: center; justify-content: space-between; margin-bottom: 24px; }}
    .brand {{ display: flex; align-items: center; gap: 14px; }}
    .logo {{ width: 44px; height: 44px; border-radius: 12px; background: linear-gradient(135deg, #2563eb, #4f46e5); display: flex; align-items: center; justify-content: center; font-size: 22px; color: white; font-weight: bold; box-shadow: 0 4px 14px rgba(37, 99, 235, 0.4); }}
    .title {{ font-size: 22px; font-weight: 800; letter-spacing: -0.5px; color: #ffffff; }}
    .subtitle {{ font-size: 13px; color: #94a3b8; margin-top: 2px; }}
    .badge {{ display: inline-flex; align-items: center; gap: 6px; padding: 6px 12px; border-radius: 9999px; background: rgba(16, 185, 129, 0.15); border: 1px solid rgba(16, 185, 129, 0.3); color: #34d399; font-size: 12px; font-weight: 700; }}
    .pulse {{ width: 8px; height: 8px; border-radius: 50%; background: #10b981; box-shadow: 0 0 10px #10b981; }}
    .description {{ font-size: 14px; line-height: 1.6; color: #cbd5e1; margin-bottom: 28px; }}
    .btn-grid {{ display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px; margin-bottom: 28px; }}
    .btn {{ display: flex; align-items: center; justify-content: center; gap: 8px; padding: 12px 18px; border-radius: 12px; font-size: 13px; font-weight: 700; text-decoration: none; transition: all 0.15s ease; }}
    .btn-primary {{ background: #2563eb; color: #ffffff; box-shadow: 0 4px 12px rgba(37, 99, 235, 0.3); }}
    .btn-primary:hover {{ background: #1d4ed8; }}
    .btn-secondary {{ background: #334155; color: #f1f5f9; border: 1px solid #475569; }}
    .btn-secondary:hover {{ background: #475569; }}
    .endpoints {{ background: #0f172a; border-radius: 12px; padding: 16px; border: 1px solid #1e293b; }}
    .endpoints-title {{ font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; font-weight: 700; color: #64748b; margin-bottom: 10px; }}
    .row {{ display: flex; justify-content: space-between; font-size: 12px; padding: 6px 0; border-bottom: 1px solid #1e293b; font-family: monospace; }}
    .row:last-child {{ border-bottom: none; }}
    .row a {{ color: #60a5fa; text-decoration: none; }}
    .row a:hover {{ text-decoration: underline; }}
    .tag {{ color: #34d399; font-weight: 600; }}
  </style>
</head>
<body>
  <div class="card">
    <div class="header">
      <div class="brand">
        <div class="logo">⚡</div>
        <div>
          <div class="title">FuelSlot API</div>
          <div class="subtitle">Cloud-Ready Forecourt Engine v2.0.0</div>
        </div>
      </div>
      <span class="badge"><span class="pulse"></span>Online</span>
    </div>
    <p class="description">
      The backend service is actively running and healthy. You can explore the interactive API documentation, inspect OpenAPI contracts, or launch the React frontend web application.
    </p>
    <div class="btn-grid">
      <a href="http://localhost:5173" class="btn btn-primary" target="_blank">🌐 Open Frontend Web App</a>
      <a href="/docs" class="btn btn-secondary" target="_blank">📖 Interactive Swagger Docs</a>
      <a href="/api/health" class="btn btn-secondary" target="_blank">💓 Health Probe</a>
      <a href="/metrics" class="btn btn-secondary" target="_blank">📊 Prometheus Metrics</a>
    </div>
    <div class="endpoints">
      <div class="endpoints-title">Core API Endpoints</div>
      <div class="row"><span>Stations & Forecourts</span><a href="/api/pumps">/api/pumps</a></div>
      <div class="row"><span>Verified Fuel Prices</span><a href="/api/fuel-prices">/api/fuel-prices</a></div>
      <div class="row"><span>Forecourt Slots</span><a href="/api/slots">/api/slots</a></div>
      <div class="row"><span>Express Bookings</span><a href="/api/bookings">/api/bookings</a></div>
      <div class="row"><span>WebSocket Cluster</span><span class="tag">ws://localhost:8000/ws</span></div>
    </div>
  </div>
</body>
</html>"""
        return HTMLResponse(content=html_content, status_code=200)

    return {
        "service": "FuelSlot Backend API",
        "version": "2.0.0",
        "status": "online",
        "environment": config.APP_ENV,
        "docs": "/docs",
        "health": "/api/health",
        "api": "/api",
        "frontend": "http://localhost:5173",
        "websocket": "/ws",
    }



if __name__ == "__main__":
    uvicorn.run("server.main:app", host="0.0.0.0", port=config.PORT, reload=True)
