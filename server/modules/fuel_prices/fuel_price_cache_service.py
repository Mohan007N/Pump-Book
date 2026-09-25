# server/modules/fuel_prices/fuel_price_cache_service.py — Multi-tier Fuel Price Caching
import json
import time
from typing import Any, Optional
from server.config import config
from server.infrastructure.redis_client import redis_client
from server.utils.logger import create_logger

log = create_logger("FuelPriceCache")


class FuelPriceCacheService:
    def __init__(self, default_ttl: int = 300):
        self.default_ttl = default_ttl
        self._memory_cache: dict[str, tuple[float, list[dict[str, Any]]]] = {}

    def _key(self, pump_id: str) -> str:
        return f"fuel-price:pump:{pump_id}"

    def get(self, pump_id: str) -> Optional[list[dict[str, Any]]]:
        key = self._key(pump_id)

        if redis_client.is_connected:
            data = redis_client.get_json(key)
            if data is not None:
                return data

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

        if redis_client.is_connected:
            redis_client.set_json(key, prices, ex=effective_ttl)

        # Set in memory
        self._memory_cache[pump_id] = (time.time() + effective_ttl, prices)

    def invalidate(self, pump_id: str) -> None:
        key = self._key(pump_id)
        if redis_client.is_connected:
            redis_client.delete(key)

        self._memory_cache.pop(pump_id, None)
        log.info(f"Invalidated price cache for pump {pump_id}")

    def clear(self) -> None:
        self._memory_cache.clear()


fuel_price_cache_service = FuelPriceCacheService()
