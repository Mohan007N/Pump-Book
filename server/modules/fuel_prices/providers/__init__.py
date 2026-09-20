# server/modules/fuel_prices/providers/__init__.py
from server.modules.fuel_prices.providers.fuel_price_provider import FuelPriceProvider
from server.modules.fuel_prices.providers.mock_provider import MockFuelPriceProvider
from server.modules.fuel_prices.providers.omc_providers import (
    IndianOilProvider, BPCLProvider, HPCLProvider, ThirdPartyFuelProvider
)

__all__ = [
    "FuelPriceProvider",
    "MockFuelPriceProvider",
    "IndianOilProvider",
    "BPCLProvider",
    "HPCLProvider",
    "ThirdPartyFuelProvider",
]
