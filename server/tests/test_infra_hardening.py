import asyncio
import os
import unittest
from unittest.mock import patch

from server.config import Settings, _DEV_FALLBACK_JWT_SECRET
from server.infrastructure.redis_client import redis_client
from server.jobs.job_queue import run_with_leader_lock


class TestInfraHardening(unittest.TestCase):
    def test_validate_production_config_rejects_insecure_defaults(self):
        # 1. DEMO_MODE enabled in production
        s = Settings()
        s.APP_ENV = "production"
        s.ENVIRONMENT = "production"
        s.NODE_ENV = "production"
        s.DEMO_MODE = True
        s._raw_jwt_secret = "a" * 64
        s.DATABASE_URL = "postgresql://user:pw@localhost:5432/fuelslot"
        s.RAZORPAY_KEY_ID = "rzp_test_realkey123"
        s.RAZORPAY_KEY_SECRET = "real_secret_key_123456"
        s.PAYMENT_MODE = "test"
        with self.assertRaises(RuntimeError) as ctx:
            s.validate_production_config()
        self.assertIn("DEMO_MODE", str(ctx.exception))

        # 2. Fallback or short JWT secret
        s = Settings()
        s.APP_ENV = "production"
        s.ENVIRONMENT = "production"
        s.NODE_ENV = "production"
        s._raw_jwt_secret = _DEV_FALLBACK_JWT_SECRET
        s.DEMO_MODE = False
        s.DATABASE_URL = "postgresql://user:pw@localhost:5432/fuelslot"
        s.RAZORPAY_KEY_ID = "rzp_test_realkey123"
        s.RAZORPAY_KEY_SECRET = "real_secret_key_123456"
        s.PAYMENT_MODE = "test"
        with self.assertRaises(RuntimeError) as ctx:
            s.validate_production_config()
        self.assertIn("JWT_SECRET", str(ctx.exception))

        # 3. Placeholder Razorpay secret
        s = Settings()
        s.APP_ENV = "production"
        s.ENVIRONMENT = "production"
        s.NODE_ENV = "production"
        s.DEMO_MODE = False
        s._raw_jwt_secret = "f" * 64
        s.DATABASE_URL = "postgresql://user:pw@localhost:5432/fuelslot"
        s.RAZORPAY_KEY_ID = "rzp_test_demo12345"
        s.RAZORPAY_KEY_SECRET = "mock_secret_key"
        s.PAYMENT_MODE = "test"
        with self.assertRaises(RuntimeError) as ctx:
            s.validate_production_config()
        self.assertIn("placeholder Razorpay keys", str(ctx.exception))

        # 4. SQLite disallowed in production
        s.RAZORPAY_KEY_ID = "rzp_test_realkey123"
        s.RAZORPAY_KEY_SECRET = "real_secret_key_123456"
        s.DATABASE_URL = ""
        with self.assertRaises(RuntimeError) as ctx:
            s.validate_production_config()
        self.assertIn("PostgreSQL", str(ctx.exception))

    def test_validate_production_config_passes_with_valid_config(self):
        s = Settings()
        s.APP_ENV = "production"
        s.ENVIRONMENT = "production"
        s.NODE_ENV = "production"
        s.DEMO_MODE = False
        s._raw_jwt_secret = "9" * 64
        s.DATABASE_URL = "postgresql://user:pw@db.internal:5432/fuelslot"
        s.RAZORPAY_KEY_ID = "rzp_test_realkey123"
        s.RAZORPAY_KEY_SECRET = "real_secret_key_123456"
        s.PAYMENT_MODE = "test"
        s.validate_production_config()

    def test_leader_lock_prevents_duplicate_concurrent_job_execution(self):
        calls = []

        def sample_job():
            calls.append("ran")

        # Hold the lock externally to simulate another worker replica
        held_token = redis_client.acquire_lock("leader:test_job_unique", timeout_seconds=10.0)
        self.assertIsNotNone(held_token)
        try:
            ran = asyncio.run(run_with_leader_lock("test_job_unique", sample_job, lock_ttl=10.0))
            self.assertFalse(ran)
            self.assertEqual(len(calls), 0)
        finally:
            redis_client.release_lock("leader:test_job_unique", held_token)

        # Once released, this worker acquires the lock, executes once, and releases it
        ran_after = asyncio.run(run_with_leader_lock("test_job_unique", sample_job, lock_ttl=10.0))
        self.assertTrue(ran_after)
        self.assertEqual(len(calls), 1)

        # Lock is released automatically so a subsequent run also acquires cleanly
        ran_second = asyncio.run(run_with_leader_lock("test_job_unique", sample_job, lock_ttl=10.0))
        self.assertTrue(ran_second)
        self.assertEqual(len(calls), 2)

    def test_leader_lock_releases_even_on_handler_exception(self):
        def failing_job():
            raise ValueError("boom")

        with self.assertRaises(ValueError):
            asyncio.run(run_with_leader_lock("test_failing_job", failing_job, lock_ttl=10.0))

        # Verify lock was cleaned up despite exception
        token = redis_client.acquire_lock("leader:test_failing_job", timeout_seconds=5.0)
        self.assertIsNotNone(token)
        redis_client.release_lock("leader:test_failing_job", token)


if __name__ == "__main__":
    unittest.main()
