# Multi-stage production Dockerfile for FuelSlot Backend
# Stage 1: Build dependencies
FROM python:3.11-slim AS builder

WORKDIR /build

RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    curl \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir --user -r requirements.txt

# Stage 2: Runtime image
FROM python:3.11-slim AS runner

WORKDIR /app

# Install runtime dependencies (curl for container health probes)
RUN apt-get update && apt-get install -y --no-install-recommends \
    curl \
    && rm -rf /var/lib/apt/lists/*

# Security: Create and run under unprivileged non-root user
RUN groupadd -g 10001 appgroup && \
    useradd -u 10001 -g appgroup -s /bin/bash -m appuser

# Copy installed Python packages from builder stage
COPY --from=builder /root/.local /home/appuser/.local
ENV PATH=/home/appuser/.local/bin:$PATH
ENV PYTHONUNBUFFERED=1
ENV PYTHONDONTWRITEBYTECODE=1
ENV PORT=5000

# Copy application source code
COPY --chown=appuser:appgroup server/ ./server
COPY --chown=appuser:appgroup .oxlintrc.json README.md ./

# Create data directory for SQLite fallback or file uploads
RUN mkdir -p /app/data && chown -R appuser:appgroup /app/data

USER appuser

# Container Healthcheck (Liveness Probe using runtime PORT)
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD sh -c "curl -f http://localhost:${PORT:-5000}/api/health/live || exit 1"

EXPOSE 5000

# Graceful termination signal
STOPSIGNAL SIGTERM

# Default entrypoint: Production Gunicorn with Uvicorn workers
CMD ["gunicorn", "-c", "server/gunicorn_config.py", "server.main:app"]
