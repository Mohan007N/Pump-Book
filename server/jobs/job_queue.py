# server/jobs/job_queue.py — Async background job queue runner
import asyncio
from typing import Callable, Optional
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


async def _run_job_loop(job: Job) -> None:
    # Run once after a brief startup delay (3 seconds)
    await asyncio.sleep(3)
    while job.running:
        try:
            if asyncio.iscoroutinefunction(job.handler):
                await job.handler()
            else:
                job.handler()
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
