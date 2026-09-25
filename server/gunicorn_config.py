# server/gunicorn_config.py — Production Gunicorn configuration for FuelSlot
# Usage: gunicorn -c server/gunicorn_config.py server.main:app
import multiprocessing
import os

# ─── Server Socket ─────────────────────────────────────────
bind = f"0.0.0.0:{os.getenv('PORT', '5000')}"
backlog = 2048

# ─── Worker Configuration ──────────────────────────────────
# Sensible default concurrency: cap default between 2 and 8 workers to prevent memory exhaustion
default_workers = min(8, max(2, multiprocessing.cpu_count()))
workers = int(os.getenv("WEB_CONCURRENCY", str(default_workers)))
worker_class = os.getenv("WORKER_CLASS", "uvicorn.workers.UvicornWorker")
worker_connections = int(os.getenv("WORKER_CONNECTIONS", "1000"))
timeout = int(os.getenv("TIMEOUT", "30"))
keepalive = int(os.getenv("KEEPALIVE", "5"))

# ─── Worker Recycling (prevent memory leaks) ───────────────
max_requests = int(os.getenv("MAX_REQUESTS", "1000"))
max_requests_jitter = int(os.getenv("MAX_REQUESTS_JITTER", "50"))

# ─── Graceful Handling ─────────────────────────────────────
graceful_timeout = int(os.getenv("GRACEFUL_TIMEOUT", "30"))
preload_app = False  # Each worker initializes its own DB connection pool

# ─── Logging ───────────────────────────────────────────────
accesslog = "-"
errorlog = "-"
loglevel = os.getenv("LOG_LEVEL", "info").lower()
access_log_format = '%(h)s %(l)s %(u)s %(t)s "%(r)s" %(s)s %(b)s "%(f)s" "%(a)s" in %(D)sμs'

# ─── Process Naming ────────────────────────────────────────
proc_name = "fuelslot"


# ─── Server Lifecycle Hooks ────────────────────────────────
def on_starting(server):
    """Called just before the master process is initialized."""
    server.log.info("FuelSlot Production Server starting...")
    server.log.info(f"  Workers: {workers}")
    server.log.info(f"  Bind: {bind}")
    server.log.info(f"  Worker class: {worker_class}")
    server.log.info(f"  Timeout: {timeout}s (graceful: {graceful_timeout}s)")


def post_fork(server, worker):
    """Called just after a worker has been forked."""
    server.log.info(f"Worker spawned (pid: {worker.pid})")


def pre_exec(server):
    """Called just before a new master process is forked."""
    server.log.info("Forked child, re-executing.")


def worker_exit(server, worker):
    """Called when a worker exits."""
    server.log.info(f"Worker exited (pid: {worker.pid})")
