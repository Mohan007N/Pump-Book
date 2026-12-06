# server/jobs/worker.py — Dedicated scheduled job runner entrypoint
"""Runs scheduled background maintenance tasks with distributed Redis leader locking."""
import asyncio
import signal

from server.config import config
from server.database.connection import checkout_connection, close_db, init_db_pool
from server.database.migrations import run_all_migrations
from server.jobs.daily_settlement_job import daily_settlement_handler
from server.jobs.expire_bookings_job import expire_bookings_handler
from server.jobs.job_queue import register_job, start_all_jobs, stop_all_jobs
from server.modules.fuel_prices.fuel_price_sync_service import fuel_price_sync_service
from server.utils.logger import create_logger

log = create_logger("SchedulerWorker")


async def run_scheduler() -> None:
    config.validate_production_config()
    init_db_pool()
    if config.AUTO_MIGRATE_ON_STARTUP:
        with checkout_connection() as db:
            run_all_migrations(db)

    register_job("expire_bookings", expire_bookings_handler, config.BOOKING_EXPIRY_INTERVAL_SECONDS)
    register_job("daily_settlement", daily_settlement_handler, config.SETTLEMENT_INTERVAL_SECONDS)
    register_job("daily_price_sync", fuel_price_sync_service.run_daily_sync, 86400)

    start_all_jobs()
    log.info("FuelSlot dedicated scheduler worker started")

    stop_event = asyncio.Event()
    loop = asyncio.get_running_loop()
    for sig in (signal.SIGINT, signal.SIGTERM):
        try:
            loop.add_signal_handler(sig, stop_event.set)
        except NotImplementedError:
            # Windows event loop does not implement add_signal_handler
            signal.signal(sig, lambda *_args: stop_event.set())

    try:
        await stop_event.wait()
    finally:
        stop_all_jobs()
        close_db()
        log.info("FuelSlot dedicated scheduler worker stopped")


if __name__ == "__main__":
    asyncio.run(run_scheduler())
