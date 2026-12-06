# server/tests/test_phase6_infrastructure.py
# Phase 6 Production Infrastructure Validation Tests:
#   - Production config fail-fast rules (PG, JWT, Demo lockout, Wildcard CORS rejection, S3 bucket, Razorpay)
#   - Controlled migration runner (`server.database.migrate`) & Cron CLI (`server.jobs.run_once`)
#   - Redis TLS / redacted logging / connected vs disconnected fallback + auto-reconnect
#   - WebSocket Origin allowlist in production & X-Request-ID correlation header
#   - Health / Liveness / Readiness (`200` vs `503`) & S3 private storage SSE + auth checks
import os
import sys
import unittest
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

from fastapi.testclient import TestClient

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "../..")))

from server.config import Settings, config
from server.database.migrate import run_controlled_migration
from server.infrastructure.redis_client import RedisClient
from server.jobs.run_once import run_cron_job
from server.main import app
from server.modules.verification.storage_provider import S3PrivateStorage
from server.tests.test_phase2_database_foundation import isolated_sqlite_db
from server.utils.errors import NotFoundError
from server.websocket.ws_server import _is_ws_origin_allowed


class Phase6InfrastructureTests(unittest.TestCase):
    def _make_prod_settings(self, **overrides) -> Settings:
        s = Settings()
        s.APP_ENV = "production"
        s.ENVIRONMENT = "production"
        s.NODE_ENV = "production"
        s.DEMO_MODE = False
        s.DATABASE_URL = "postgresql://user:pass@dpg-internal/fuelslot"
        s._raw_jwt_secret = "a" * 64
        s.JWT_SECRET = s._raw_jwt_secret
        s.CORS_ALLOWED_ORIGINS = "https://fuelslot.vercel.app"
        s.RAZORPAY_KEY_ID = "rzp_test_realkey123"
        s.RAZORPAY_KEY_SECRET = "rzp_secret_valid123"
        s.PAYMENT_MODE = "test"
        s.DOCUMENT_STORAGE_BACKEND = "local"
        s.S3_BUCKET_NAME = ""
        for k, v in overrides.items():
            setattr(s, k, v)
        return s

    def test_production_config_validation_rules(self):
        # Valid configuration passes cleanly
        ok_cfg = self._make_prod_settings()
        ok_cfg.validate_production_config()

        # Rejects SQLite in production
        with self.assertRaises(RuntimeError):
            self._make_prod_settings(DATABASE_URL="").validate_production_config()

        # Rejects DEMO_MODE=true in production
        with self.assertRaises(RuntimeError):
            self._make_prod_settings(DEMO_MODE=True).validate_production_config()

        # Rejects wildcard CORS in production
        with self.assertRaises(RuntimeError):
            self._make_prod_settings(CORS_ALLOWED_ORIGINS="https://fuelslot.vercel.app,*").validate_production_config()

        # Rejects S3 backend without bucket name
        with self.assertRaises(RuntimeError):
            self._make_prod_settings(DOCUMENT_STORAGE_BACKEND="s3", S3_BUCKET_NAME="").validate_production_config()

        # Accepts S3 backend when bucket is configured
        s3_ok = self._make_prod_settings(DOCUMENT_STORAGE_BACKEND="s3", S3_BUCKET_NAME="fuelslot-private-docs")
        s3_ok.validate_production_config()

    def test_controlled_migration_and_cron_cli(self):
        with isolated_sqlite_db() as (_db, _tmpdir):
            self.assertEqual(run_controlled_migration(check_only=True), 0)
            self.assertEqual(run_controlled_migration(check_only=False), 0)
            self.assertEqual(run_cron_job("expire_bookings"), 0)
            self.assertEqual(run_cron_job("daily_settlement"), 0)

    def test_redis_tls_redaction_and_resilient_fallback(self):
        prev_url = config.REDIS_URL
        prev_enabled = config.REDIS_ENABLED
        try:
            # Disconnected mode falls back cleanly
            config.REDIS_ENABLED = True
            config.REDIS_URL = "rediss://default:supersecretpassword@red-singapore:6379"
            client = RedisClient()
            self.assertIn("***", client._redacted_url())
            self.assertNotIn("supersecretpassword", client._redacted_url())
            self.assertTrue(client.set("p6:test:key", "ok", ex=30))
            self.assertEqual(client.get("p6:test:key"), "ok")
            tok = client.acquire_lock("p6:lock", timeout_seconds=5.0)
            self.assertIsNotNone(tok)
            self.assertTrue(client.release_lock("p6:lock", tok))
            limited, _ = client.rate_limit("p6:rl", max_requests=2, window_seconds=60)
            self.assertFalse(limited)

            # Connected mode uses TLS ssl_cert_reqs & pipeline when available
            fake_redis = MagicMock()
            fake_redis.ping.return_value = True
            fake_redis.get.return_value = "from-redis"
            pipe = MagicMock()
            pipe.execute.return_value = [1, 1, 1, True]
            fake_redis.pipeline.return_value = pipe

            import redis as redis_pkg
            with patch.object(redis_pkg.Redis, "from_url", return_value=fake_redis) as from_url_mock:
                client._last_attempt = 0.0
                client._init_client()
                self.assertTrue(client._is_connected)
                call_kwargs = from_url_mock.call_args.kwargs
                self.assertIn("ssl_cert_reqs", call_kwargs)
                self.assertEqual(client.get("k1"), "from-redis")
                is_lim, _ = client.rate_limit("k2", max_requests=5, window_seconds=60)
                self.assertFalse(is_lim)
        finally:
            config.REDIS_URL = prev_url
            config.REDIS_ENABLED = prev_enabled

    def test_health_readiness_request_id_and_ws_origin(self):
        with isolated_sqlite_db() as (_db, _tmpdir):
            client = TestClient(app)

            # Liveness probe always returns alive + X-Request-ID correlation header
            live = client.get("/api/health/live", headers={"X-Request-ID": "req-phase6-abc"})
            self.assertEqual(live.status_code, 200)
            self.assertEqual(live.json()["status"], "alive")
            self.assertEqual(live.headers.get("X-Request-ID"), "req-phase6-abc")

            # Readiness returns 200 when DB healthy, 503 when DB disconnected
            ready = client.get("/api/health/ready")
            self.assertEqual(ready.status_code, 200)
            self.assertEqual(ready.json()["status"], "ready")

            with patch("server.health.check_db_health", return_value=(False, 0.0, "PG offline")):
                not_ready = client.get("/api/health/ready")
                self.assertEqual(not_ready.status_code, 503)
                self.assertEqual(not_ready.json()["status"], "not_ready")

        # WebSocket Origin check in production
        prev_env = config.APP_ENV
        prev_env2 = config.ENVIRONMENT
        prev_cors = config.CORS_ALLOWED_ORIGINS
        try:
            config.APP_ENV = "production"
            config.ENVIRONMENT = "production"
            config.CORS_ALLOWED_ORIGINS = "https://fuelslot.vercel.app"

            ok_ws = SimpleNamespace(headers={"origin": "https://fuelslot.vercel.app"})
            bad_ws = SimpleNamespace(headers={"origin": "https://evil.example.com"})
            self.assertTrue(_is_ws_origin_allowed(ok_ws))
            self.assertFalse(_is_ws_origin_allowed(bad_ws))
        finally:
            config.APP_ENV = prev_env
            config.ENVIRONMENT = prev_env2
            config.CORS_ALLOWED_ORIGINS = prev_cors

    def test_s3_private_storage_security_and_sse(self):
        prev_bucket = config.S3_BUCKET_NAME
        prev_sse = config.S3_SSE_ALGORITHM
        try:
            config.S3_BUCKET_NAME = "fuelslot-test-bucket"
            config.S3_SSE_ALGORITHM = "AES256"
            mock_s3 = MagicMock()
            storage = S3PrivateStorage(client=mock_s3)

            res = storage.put_object("APP-123", "license.pdf", b"%PDF-1.4", "application/pdf")
            self.assertEqual(res["storage_backend"], "s3")
            put_kw = mock_s3.put_object.call_args.kwargs
            self.assertEqual(put_kw["ServerSideEncryption"], "AES256")
            self.assertTrue(put_kw["Key"].startswith(f"{config.S3_KEY_PREFIX}/APP-123/"))

            # Reject traversal in object_key
            with self.assertRaises(NotFoundError):
                storage.get_object_bytes("", "../secrets.txt")

            # Bound presigned URL TTL to <= 900s
            url = storage.generate_presigned_url(res["object_key"], "license.pdf", "application/pdf", expires_in=99999)
            self.assertEqual(mock_s3.generate_presigned_url.call_args.kwargs["ExpiresIn"], 900)
            self.assertIsNotNone(url)

            # Failed S3 upload must propagate error cleanly without returning migrated metadata
            mock_s3.put_object.side_effect = RuntimeError("Simulated S3 upload failure")
            with self.assertRaises(RuntimeError):
                storage.put_object("APP-123", "retry.pdf", b"%PDF-1.4", "application/pdf")
        finally:
            config.S3_BUCKET_NAME = prev_bucket
            config.S3_SSE_ALGORITHM = prev_sse

    def test_redis_distributed_lock_policy_concurrency_and_rate_limit_degradation(self):
        import asyncio
        import concurrent.futures
        from starlette.requests import Request
        from starlette.responses import Response
        from server.infrastructure.redis_client import redis_client
        from server.jobs.job_queue import run_with_leader_lock
        from server.middleware.rate_limiter import RateLimiterMiddleware, store as rl_store

        prev_env = config.APP_ENV
        prev_env2 = config.ENVIRONMENT
        prev_node = config.NODE_ENV
        prev_workers = config.WORKERS
        prev_rl_auth = config.RATE_LIMIT_MAX_AUTH
        prev_client = redis_client._client
        prev_conn = redis_client._is_connected
        prev_enabled = config.REDIS_ENABLED
        try:
            config.APP_ENV = "production"
            config.ENVIRONMENT = "production"
            config.NODE_ENV = "production"
            config.REDIS_ENABLED = True
            config.WORKERS = 2
            config.RATE_LIMIT_MAX_AUTH = 10

            # 1. Production with Redis down MUST NOT acquire process-local leader locks
            redis_client._client = None
            redis_client._is_connected = False
            redis_client._last_attempt = 1e18
            ran_flags = []

            async def _run_job():
                return await run_with_leader_lock("p61_test_job", lambda: ran_flags.append(True), lock_ttl=10.0)

            acquired_in_prod = asyncio.run(_run_job())
            self.assertFalse(acquired_in_prod)
            self.assertEqual(ran_flags, [])

            # 2. Simulate atomic Redis SET NX + ownership token + concurrent cron exclusivity
            lock_map: dict[str, str] = {}

            def _fake_set(key, val, nx=False, ex=None):
                if nx and key in lock_map:
                    return False
                lock_map[key] = val
                return True

            def _fake_eval(_script, _nkeys, key, tok):
                if lock_map.get(key) == tok:
                    del lock_map[key]
                    return 1
                return 0

            fake_r = MagicMock()
            fake_r.set.side_effect = _fake_set
            fake_r.eval.side_effect = _fake_eval
            fake_r.ping.return_value = True
            redis_client._client = fake_r
            redis_client._is_connected = True

            # Wrong token cannot release another worker's lock
            tok_a = redis_client.acquire_lock("job:alpha", timeout_seconds=30.0, require_distributed=True)
            self.assertIsNotNone(tok_a)
            self.assertFalse(redis_client.release_lock("job:alpha", "wrong-token", require_distributed=True))
            self.assertIsNone(redis_client.acquire_lock("job:alpha", timeout_seconds=30.0, require_distributed=True))
            # Simulated TTL expiry releases lock so crashed worker cannot wedge future runs
            lock_map.clear()
            tok_b = redis_client.acquire_lock("job:alpha", timeout_seconds=30.0, require_distributed=True)
            self.assertIsNotNone(tok_b)
            self.assertTrue(redis_client.release_lock("job:alpha", tok_b, require_distributed=True))

            # Concurrent lock contention -> only 1 winner at a time when held
            with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
                toks = list(pool.map(
                    lambda _: redis_client.acquire_lock("job:race", timeout_seconds=10.0, require_distributed=True),
                    range(4),
                ))
            winners = [t for t in toks if t is not None]
            self.assertEqual(len(winners), 1)

            # 3. WebSocket cluster reports degraded when Redis offline & recovers cleanly on reconnect check
            from server.websocket.channels import manager as ws_mgr
            redis_client._client = None
            redis_client._is_connected = False
            redis_client._last_attempt = 1e18
            ws_mgr._redis_subscribed = False
            degraded_status = ws_mgr.get_cluster_status()
            self.assertTrue(degraded_status["degraded"])
            self.assertEqual(degraded_status["mode"], "degraded_local_only")

            # 4. Production restrictive local fallback rate limiter tightens auth quota per worker (ceil(10/2)=5)
            rl_store.stores.clear()
            mw = RateLimiterMiddleware(app)

            async def _invoke_auth(idx: int):
                scope = {
                    "type": "http",
                    "method": "POST",
                    "path": "/api/auth/login",
                    "headers": [],
                    "client": ("203.0.113.55", 12345),
                }
                req = Request(scope)
                return await mw.dispatch(req, lambda _r: asyncio.sleep(0, result=Response("ok", 200)))

            statuses = []
            modes = []
            for i in range(6):
                resp = asyncio.run(_invoke_auth(i))
                statuses.append(resp.status_code)
                modes.append(resp.headers.get("X-RateLimit-Mode"))
            self.assertEqual(statuses[:5], [200, 200, 200, 200, 200])
            self.assertEqual(statuses[5], 429)
            self.assertTrue(all(m == "degraded-local" for m in modes))
        finally:
            config.APP_ENV = prev_env
            config.ENVIRONMENT = prev_env2
            config.NODE_ENV = prev_node
            config.WORKERS = prev_workers
            config.RATE_LIMIT_MAX_AUTH = prev_rl_auth
            redis_client._client = prev_client
            redis_client._is_connected = prev_conn
            config.REDIS_ENABLED = prev_enabled

    def test_super_admin_bootstrap_idempotent_non_overwriting_and_fail_visible(self):
        from server.database.seed import ensure_super_admin_bootstrap
        from server.modules.auth.auth_service import hash_password

        with isolated_sqlite_db() as (db, _tmpdir):
            prev_email = config.SUPER_ADMIN_EMAIL
            prev_pwd = config.SUPER_ADMIN_PASSWORD
            prev_env = config.APP_ENV
            prev_env2 = config.ENVIRONMENT
            try:
                # 1. Misconfigured bootstrap fails visibly in production
                config.APP_ENV = "production"
                config.ENVIRONMENT = "production"
                config.SUPER_ADMIN_EMAIL = "root@fuelslot.example"
                config.SUPER_ADMIN_PASSWORD = "short"
                with self.assertRaises(RuntimeError):
                    ensure_super_admin_bootstrap(db)

                # 2. First bootstrap creates single super_admin with hashed password
                config.SUPER_ADMIN_PASSWORD = "InitialStrongPassword!99"
                ensure_super_admin_bootstrap(db)
                row1 = db.execute(
                    "SELECT id, role, passwordHash FROM users WHERE LOWER(email) = LOWER(?)",
                    ("root@fuelslot.example",),
                ).fetchone()
                self.assertIsNotNone(row1)
                self.assertEqual(row1["role"], "super_admin")

                # 3. Rotate password manually and re-run bootstrap -> existing password MUST NOT be overwritten
                rotated_hash = hash_password("RotatedSuperPass!999")
                db.execute("UPDATE users SET passwordHash = ? WHERE id = ?", (rotated_hash, row1["id"]))
                db.commit()
                config.SUPER_ADMIN_PASSWORD = "DifferentNewPassword!111"
                ensure_super_admin_bootstrap(db)
                row2 = db.execute("SELECT id, passwordHash FROM users WHERE LOWER(email) = LOWER(?)", ("root@fuelslot.example",)).fetchall()
                self.assertEqual(len(row2), 1)
                self.assertEqual(row2[0]["passwordHash"], rotated_hash)
            finally:
                config.SUPER_ADMIN_EMAIL = prev_email
                config.SUPER_ADMIN_PASSWORD = prev_pwd
                config.APP_ENV = prev_env
                config.ENVIRONMENT = prev_env2


if __name__ == "__main__":
    unittest.main()

