# server/jobs/job_queue.py — Async background job queue runner with Redis leader locks
import asyncio
from typing import Callable, Optional
from server.infrastructure.redis_client import redis_client
from server.utils.logger import create_logger

log = create_logger("JobQueue")


class Job:
    def __init__(self, name: str, handler: Callable, interval_seconds: int):
        self.name = name
        self.handler = handler
        self.interval_seconds = interval_seconds
        self.task: Optional[asyncio.Task] = None
        self.running = False


_jobs: dict[str, Job] = {}


def register_job(name: str, handler: Callable, interval_seconds: int) -> None:
    _jobs[name] = Job(name, handler, interval_seconds)
    log.info(f"Job registered: {name}", {"interval": f"{interval_seconds}s"})


async def run_with_leader_lock(job_name: str, handler: Callable, lock_ttl: float = 30.0) -> bool:
    """
    Execute a scheduled handler only if this worker acquires the distributed lock.
    In production, Redis availability is mandatory for distributed leader election
    so multi-worker instances never fall back to process-local locks.
    """
    from server.config import config

    lock_key = f"leader:{job_name}"
    require_dist = bool(config.is_production)
    token = redis_client.acquire_lock(
        lock_key,
        timeout_seconds=max(5.0, lock_ttl),
        require_distributed=require_dist,
    )
    if not token:
        log.debug(f"Skipping job '{job_name}'; distributed leader lock unavailable or held by another worker")
        return False

    try:
        if asyncio.iscoroutinefunction(handler):
            await handler()
        else:
            handler()
        return True
    finally:
        redis_client.release_lock(lock_key, token, require_distributed=require_dist)


async def _run_job_loop(job: Job) -> None:
    # Run once after a brief startup delay (3 seconds)
    await asyncio.sleep(3)
    lock_ttl = min(300.0, max(10.0, float(job.interval_seconds) * 0.9))
    while job.running:
        try:
            await run_with_leader_lock(job.name, job.handler, lock_ttl=lock_ttl)
        except Exception as err:
            log.error(f"Job '{job.name}' failed", {"error": str(err)})

        try:
            await asyncio.sleep(job.interval_seconds)
        except asyncio.CancelledError:
            break


def start_all_jobs() -> None:
    for name, job in _jobs.items():
        if not job.running:
            job.running = True
            job.task = asyncio.create_task(_run_job_loop(job))
            log.info(f"Job started: {name}")


def stop_all_jobs() -> None:
    for name, job in _jobs.items():
        if job.running:
            job.running = False
            if job.task:
                job.task.cancel()
            log.info(f"Job stopped: {name}")
