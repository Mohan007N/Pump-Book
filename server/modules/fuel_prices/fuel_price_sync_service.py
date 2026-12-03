# server/modules/fuel_prices/fuel_price_sync_service.py — Daily Price Synchronization Worker
from datetime import datetime, timezone
from typing import Any, Optional

from server.modules.fuel_prices.providers.fuel_price_provider import FuelPriceProvider
from server.modules.fuel_prices.providers.mock_provider import MockFuelPriceProvider
from server.database.repositories.fuel_price_repository import fuel_price_repository
from server.database.repositories.pump_repository import pump_repository
from server.modules.fuel_prices.fuel_price_cache_service import fuel_price_cache_service
from server.events.event_bus import event_bus
from server.utils.logger import create_logger

log = create_logger("FuelPriceSyncWorker")


class FuelPriceSyncService:
    def __init__(self, provider: Optional[FuelPriceProvider] = None):
        # Default to None / disabled until real authorized provider is injected
        # In test / dev mode, MockFuelPriceProvider can be explicitly passed
        self.provider = provider

    def run_daily_sync(self) -> dict[str, Any]:
        """
        Scheduled execution worker:
        Polls an explicitly configured, authorized fuel price feed provider.
        Never fabricates or overwrites station-specific owner prices with a global benchmark.
        """
        if not self.provider or not getattr(self.provider, "is_configured", False):
            log.info("Fuel price sync skipped: no external authorized price feed provider configured.")
            return {
                "status": "SKIPPED_NO_PROVIDER",
                "provider": None,
                "syncedPrices": 0,
                "errors": 0,
                "message": "No external fuel price feed configured; stations use owner-verified prices.",
                "timestamp": datetime.now(timezone.utc).isoformat(),
            }

        log.info(f"Starting daily fuel price synchronization via provider '{self.provider.name}'...")
        pumps = pump_repository.find_all("APPROVED")
        synced_count = 0
        error_count = 0

        for pump in pumps:
            try:
                pump_id = pump["id"]
                external_prices = self.provider.get_pump_prices(pump_id) or []

                for item in external_prices:
                    price = item.get("pricePerUnit")
                    product_id = item.get("fuelProductId")
                    source = item.get("source", "OMC_API")

                    if price and float(price) > 0 and product_id:
                        fuel_price_repository.upsert_price(
                            pump_id=pump_id,
                            fuel_product_id=product_id,
                            price_per_unit=round(float(price), 2),
                            currency=item.get("currency", "INR"),
                            source=source,
                            changed_by="sync_worker",
                            source_reference=item.get("sourceReference") or f"Synced from {self.provider.name}",
                            is_indicative=int(item.get("isIndicative", False)),
                        )
                        fuel_price_cache_service.invalidate(pump_id)
                        synced_count += 1

                if external_prices:
                    event_bus.emit("fuel-price.updated", {
                        "pumpId": pump_id,
                        "updatedAt": datetime.now(timezone.utc).isoformat(),
                        "source": self.provider.name,
                    })
            except Exception as e:
                log.warn(f"Failed to sync prices for pump {pump['id']}", {"error": str(e)})
                error_count += 1

        log.info(f"Price synchronization completed. Updated: {synced_count}, Errors: {error_count}")
        return {
            "status": "COMPLETED",
            "provider": self.provider.name,
            "syncedPrices": synced_count,
            "errors": error_count,
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }


# By default in production, provider is unconfigured/disabled to prevent fake live claims
fuel_price_sync_service = FuelPriceSyncService(provider=None)
