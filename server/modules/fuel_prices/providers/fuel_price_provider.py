# server/modules/fuel_prices/providers/fuel_price_provider.py — Abstract Provider Interface
from abc import ABC, abstractmethod
from typing import Any, Optional


class FuelPriceProvider(ABC):
    name: str = "AbstractProvider"
    is_configured: bool = False

    @abstractmethod
    def get_pump_prices(self, pump_id: str) -> list[dict[str, Any]]:
        """Fetch latest verified prices for a specific pump."""
        pass

    @abstractmethod
    def get_area_prices(self, city: str, area: Optional[str] = None) -> list[dict[str, Any]]:
        """Fetch area/city benchmark indicative prices."""
        pass

    @abstractmethod
    def sync_prices(self) -> dict[str, Any]:
        """Execute scheduled batch synchronization across pumps."""
        pass
