# server/modules/fuel_prices/fuel_price_cache_service.py — Multi-tier Fuel Price Caching
import json
import time
from typing import Any, Optional
from server.config import config
from server.utils.logger import create_logger

log = create_logger("FuelPriceCache")


class FuelPriceCacheService:
    def __init__(self, default_ttl: int = 300):
        self.default_ttl = default_ttl
        self._memory_cache: dict[str, tuple[float, list[dict[str, Any]]]] = {}
        self._redis_client = None

        # Optional Redis initialization if configured in environment
        redis_url = getattr(config, "REDIS_URL", None) or getattr(config, "REDIS_HOST", None)
        if redis_url:
            try:
                import redis
                self._redis_client = redis.from_url(redis_url, decode_responses=True)
                log.info("Connected to Redis cache for fuel pricing", {"url": redis_url})
            except Exception as e:
                log.warn("Redis unavailable, using in-memory TTL caching for fuel prices", {"error": str(e)})

    def _key(self, pump_id: str) -> str:
        return f"fuel-price:pump:{pump_id}"

    def get(self, pump_id: str) -> Optional[list[dict[str, Any]]]:
        key = self._key(pump_id)

        # Try Redis first if connected
        if self._redis_client:
            try:
                data = self._redis_client.get(key)
                if data:
                    return json.loads(data)
            except Exception as e:
                log.warn("Redis get error, checking in-memory cache", {"error": str(e)})

        # Fallback to local in-memory cache with expiry
        item = self._memory_cache.get(pump_id)
        if item:
            expire_at, data = item
            if time.time() < expire_at:
                return data
            else:
                self._memory_cache.pop(pump_id, None)

        return None

    def set(self, pump_id: str, prices: list[dict[str, Any]], ttl: Optional[int] = None) -> None:
        effective_ttl = ttl or self.default_ttl
        key = self._key(pump_id)

        # Set in Redis if available
        if self._redis_client:
            try:
                self._redis_client.setex(key, effective_ttl, json.dumps(prices))
            except Exception as e:
                log.warn("Redis set error", {"error": str(e)})

        # Set in memory
        self._memory_cache[pump_id] = (time.time() + effective_ttl, prices)

    def invalidate(self, pump_id: str) -> None:
        key = self._key(pump_id)
        if self._redis_client:
            try:
                self._redis_client.delete(key)
            except Exception as e:
                log.warn("Redis delete error", {"error": str(e)})

        self._memory_cache.pop(pump_id, None)
        log.info(f"Invalidated price cache for pump {pump_id}")

    def clear(self) -> None:
        self._memory_cache.clear()


fuel_price_cache_service = FuelPriceCacheService()
