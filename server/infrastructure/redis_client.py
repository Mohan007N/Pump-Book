# server/infrastructure/redis_client.py — Resilient Distributed Redis Client
import json
import threading
import time
import uuid
from typing import Any, Callable, Optional
from server.config import config
from server.utils.logger import create_logger

log = create_logger("RedisClient")


class RedisClient:
    def __init__(self):
        self._client = None
        self._pubsub_thread = None
        self._is_connected = False
        self._local_fallback_cache: dict[str, tuple[Any, float]] = {}
        self._local_lock = threading.Lock()
        self._last_attempt = 0.0
        self._init_client()

    @staticmethod
    def _redacted_url() -> str:
        raw = config.REDIS_URL or ""
        if "@" in raw and "://" in raw:
            scheme, rest = raw.split("://", 1)
            host_part = rest.split("@", 1)[1]
            return f"{scheme}://***@{host_part}"
        return raw

    def _init_client(self) -> None:
        if not config.REDIS_ENABLED:
            return
        now = time.time()
        if now - self._last_attempt < 30.0:
            return
        self._last_attempt = now

        try:
            import redis
            kwargs: dict[str, Any] = {
                "decode_responses": True,
                "socket_connect_timeout": float(config.REDIS_CONNECT_TIMEOUT),
                "socket_timeout": float(config.REDIS_SOCKET_TIMEOUT),
                "retry_on_timeout": False,
                "health_check_interval": 30,
            }
            if (config.REDIS_URL or "").lower().startswith("rediss://"):
                kwargs["ssl_cert_reqs"] = config.REDIS_SSL_CERT_REQS or "required"

            self._client = redis.Redis.from_url(config.REDIS_URL, **kwargs)
            self._client.ping()
            self._is_connected = True
            log.info(f"Connected to Redis at {self._redacted_url()}")
        except Exception as e:
            self._is_connected = False
            self._client = None
            log.info(f"Redis unavailable at {self._redacted_url()} ({type(e).__name__}); operating in resilient in-memory mode")

    def _maybe_reconnect(self) -> bool:
        if not config.REDIS_ENABLED:
            return False
        if self._is_connected and self._client is not None:
            return True
        if time.time() - self._last_attempt >= 30.0:
            self._init_client()
        return bool(self._is_connected and self._client is not None)

    @property
    def is_connected(self) -> bool:
        if not self._maybe_reconnect():
            return False
        try:
            self._client.ping()
            self._is_connected = True
            return True
        except Exception:
            self._is_connected = False
            return False

    def check_health(self) -> tuple[bool, float, str]:
        """Health probe returning (status, latency_ms, message)."""
        if not config.REDIS_ENABLED:
            return True, 0.0, "disabled (in-memory mode)"
        if not self._maybe_reconnect():
            return False, 0.0, "offline"
        start = time.perf_counter()
        try:
            self._client.ping()
            latency_ms = round((time.perf_counter() - start) * 1000, 2)
            return True, latency_ms, "connected"
        except Exception as exc:
            self._is_connected = False
            latency_ms = round((time.perf_counter() - start) * 1000, 2)
            return False, latency_ms, str(exc)

    # ─── Cache Operations with Automatic Fallback ───────────────

    def get(self, key: str) -> Optional[str]:
        if self._maybe_reconnect() and self._client:
            try:
                return self._client.get(key)
            except Exception as e:
                log.debug(f"Redis GET failed for {key}: {e}")
                self._is_connected = False

        # In-memory fallback
        with self._local_lock:
            entry = self._local_fallback_cache.get(key)
            if entry:
                val, expires_at = entry
                if expires_at == 0 or expires_at > time.time():
                    return str(val)
                self._local_fallback_cache.pop(key, None)
        return None

    def get_json(self, key: str) -> Optional[Any]:
        val = self.get(key)
        if not val:
            return None
        try:
            return json.loads(val)
        except Exception:
            return None

    def set(self, key: str, value: str, ex: Optional[int] = None) -> bool:
        if self._maybe_reconnect() and self._client:
            try:
                self._client.set(key, value, ex=ex)
                return True
            except Exception as e:
                log.debug(f"Redis SET failed for {key}: {e}")
                self._is_connected = False

        # In-memory fallback
        with self._local_lock:
            expires_at = time.time() + ex if ex else 0
            self._local_fallback_cache[key] = (value, expires_at)
        return True

    def set_json(self, key: str, data: Any, ex: Optional[int] = None) -> bool:
        try:
            serialized = json.dumps(data)
            return self.set(key, serialized, ex=ex)
        except Exception as e:
            log.error(f"Failed to serialize JSON for key {key}: {e}")
            return False

    def delete(self, key: str) -> bool:
        if self._is_connected and self._client:
            try:
                self._client.delete(key)
                return True
            except Exception:
                self._is_connected = False

        with self._local_lock:
            self._local_fallback_cache.pop(key, None)
        return True

    def delete_prefix(self, prefix: str) -> int:
        count = 0
        if self._is_connected and self._client:
            try:
                keys = self._client.keys(f"{prefix}*")
                if keys:
                    count = self._client.delete(*keys)
                return count
            except Exception:
                self._is_connected = False

        with self._local_lock:
            to_remove = [k for k in self._local_fallback_cache if k.startswith(prefix)]
            for k in to_remove:
                self._local_fallback_cache.pop(k, None)
                count += 1
        return count

    # ─── Distributed Locking ────────────────────────────────────

    def acquire_lock(
        self,
        lock_name: str,
        timeout_seconds: float = 10.0,
        require_distributed: bool = False,
    ) -> Optional[str]:
        """
        Acquires a distributed lock using Redis SET NX EX.
        When require_distributed=True, returns None if Redis is unavailable instead of
        falling back to a process-local lock.
        """
        import secrets
        token = secrets.token_hex(16)
        key = f"lock:{lock_name}"

        if self._maybe_reconnect() and self._client:
            try:
                acquired = self._client.set(key, token, nx=True, ex=int(timeout_seconds))
                if acquired:
                    return token
                return None
            except Exception:
                self._is_connected = False

        if require_distributed:
            log.warn(f"Distributed Redis unavailable; refusing local fallback lock for '{lock_name}'")
            return None

        # In-memory lock fallback (dev/single-process mode only)
        with self._local_lock:
            entry = self._local_fallback_cache.get(key)
            now = time.time()
            if entry and entry[1] > now:
                return None
            self._local_fallback_cache[key] = (token, now + timeout_seconds)
            return token

    def release_lock(
        self,
        lock_name: str,
        token: str,
        require_distributed: bool = False,
    ) -> bool:
        """Safely releases a lock only if the token matches."""
        key = f"lock:{lock_name}"
        if self._maybe_reconnect() and self._client:
            try:
                # Lua script for atomic unlock
                script = """
                if redis.call("get", KEYS[1]) == ARGV[1] then
                    return redis.call("del", KEYS[1])
                else
                    return 0
                end
                """
                res = self._client.eval(script, 1, key, token)
                return bool(res)
            except Exception:
                self._is_connected = False

        if require_distributed:
            return False

        with self._local_lock:
            entry = self._local_fallback_cache.get(key)
            if entry and entry[0] == token:
                self._local_fallback_cache.pop(key, None)
                return True
        return False

    # ─── Distributed Pub/Sub for WebSockets ─────────────────────

    def publish(self, channel: str, message: str) -> bool:
        """Publishes an event to a Redis Pub/Sub channel."""
        if self._is_connected and self._client:
            try:
                self._client.publish(channel, message)
                return True
            except Exception as e:
                log.debug(f"Redis publish failed: {e}")
                self._is_connected = False
        return False

    def subscribe_async(
        self,
        channel_pattern: str,
        handler: Callable[[str, str], None],
        on_disconnect: Optional[Callable[[], None]] = None,
    ) -> None:
        """Subscribes to channels matching pattern in at most one background daemon thread."""
        if not self._maybe_reconnect() or not self._client:
            return
        with self._local_lock:
            if self._pubsub_thread and self._pubsub_thread.is_alive():
                return
            client_ref = self._client

            def _listener():
                pubsub = None
                try:
                    pubsub = client_ref.pubsub()
                    pubsub.psubscribe(channel_pattern)
                    for item in pubsub.listen():
                        if item and item.get("type") == "pmessage":
                            chan = item.get("channel")
                            data = item.get("data")
                            if chan and data:
                                handler(chan, data)
                except Exception as e:
                    log.debug(f"Pub/sub listener exited: {e}")
                    self._is_connected = False
                finally:
                    if pubsub is not None:
                        try:
                            pubsub.close()
                        except Exception:
                            pass
                    with self._local_lock:
                        self._pubsub_thread = None
                    if on_disconnect:
                        try:
                            on_disconnect()
                        except Exception:
                            pass

            t = threading.Thread(target=_listener, daemon=True, name="redis-ws-pubsub")
            self._pubsub_thread = t
            t.start()

    # ─── Distributed Rate Limiting ──────────────────────────────

    def rate_limit(self, key: str, max_requests: int, window_seconds: int) -> tuple[bool, float]:
        """
        Sliding window rate limiter using Redis sorted sets (ZSET).
        Returns (is_rate_limited, retry_after_seconds).
        """
        now = time.time()
        redis_key = f"ratelimit:{key}"

        if self._maybe_reconnect() and self._client:
            try:
                member = f"{now}:{uuid.uuid4().hex[:8]}"
                pipe = self._client.pipeline()
                window_start = now - window_seconds
                pipe.zremrangebyscore(redis_key, "-inf", window_start)
                pipe.zcard(redis_key)
                pipe.zadd(redis_key, {member: now})
                pipe.expire(redis_key, int(window_seconds))
                results = pipe.execute()

                current_count = int(results[1])
                if current_count >= max_requests:
                    # Exceeded limit; estimate retry time cleanly
                    return True, float(max(1, int(window_seconds)))
                return False, 0.0
            except Exception as e:
                log.debug(f"Redis rate limit failed: {e}")
                self._is_connected = False

        # In-memory fallback
        with self._local_lock:
            entry = self._local_fallback_cache.get(redis_key)
            if not entry or entry[1] < now:
                self._local_fallback_cache[redis_key] = (1, now + window_seconds)
                return False, 0.0

            count, reset_at = entry
            if count >= max_requests:
                return True, max(1.0, reset_at - now)

            self._local_fallback_cache[redis_key] = (count + 1, reset_at)
            return False, 0.0


redis_client = RedisClient()
