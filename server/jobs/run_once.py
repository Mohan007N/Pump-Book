# server/jobs/run_once.py — One-shot Render Cron Job CLI runner
"""
Invoked by Render Cron Jobs (or Kubernetes CronJobs) to execute scheduled tasks safely once and exit:
  python -m server.jobs.run_once --job expire_bookings
  python -m server.jobs.run_once --job daily_settlement
  python -m server.jobs.run_once --job daily_price_sync
"""
import argparse
import sys

from server.config import config
from server.database.connection import checkout_connection, close_db, init_db_pool
from server.infrastructure.redis_client import redis_client
from server.jobs.daily_settlement_job import daily_settlement_handler
from server.jobs.expire_bookings_job import expire_bookings_handler
from server.modules.fuel_prices.fuel_price_sync_service import fuel_price_sync_service
from server.utils.logger import create_logger

log = create_logger("CronRunner")

JOBS = {
    "expire_bookings": expire_bookings_handler,
    "daily_settlement": daily_settlement_handler,
    "daily_price_sync": fuel_price_sync_service.run_daily_sync,
}


def run_cron_job(job_name: str) -> int:
    fn = JOBS.get(job_name)
    if not fn:
        raise ValueError(f"Unknown job '{job_name}'. Valid jobs: {', '.join(sorted(JOBS))}")

    config.validate_production_config()
    init_db_pool()
    lock_key = f"cron:{job_name}"
    require_dist = bool(config.is_production)
    token = redis_client.acquire_lock(lock_key, timeout_seconds=120.0, require_distributed=require_dist)
    if not token:
        log.warn(f"Skipping cron job '{job_name}'; distributed lock unavailable or held by another runner")
        close_db()
        return 0

    try:
        with checkout_connection():
            fn()
        log.info(f"Cron job '{job_name}' completed successfully")
        return 0
    finally:
        redis_client.release_lock(lock_key, token, require_distributed=require_dist)
        close_db()


def main() -> int:
    parser = argparse.ArgumentParser(description="FuelSlot scheduled cron job runner")
    parser.add_argument("--job", required=True, choices=sorted(JOBS.keys()), help="Job name to run")
    args = parser.parse_args()
    return run_cron_job(args.job)


if __name__ == "__main__":
    sys.exit(main())

