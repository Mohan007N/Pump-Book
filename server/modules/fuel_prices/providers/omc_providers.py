# server/modules/fuel_prices/providers/omc_providers.py — Authorized Provider Interfaces
from typing import Any, Optional
from server.modules.fuel_prices.providers.fuel_price_provider import FuelPriceProvider


class IndianOilProvider(FuelPriceProvider):
    name: str = "IndianOilProvider"
    is_configured: bool = False  # Disabled until authorized OMC API credentials are provided

    def get_pump_prices(self, pump_id: str) -> list[dict[str, Any]]:
        raise NotImplementedError("IndianOil authorized API is not configured. Falling back to verified local data.")

    def get_area_prices(self, city: str, area: Optional[str] = None) -> list[dict[str, Any]]:
        raise NotImplementedError("IndianOil authorized API is not configured.")

    def sync_prices(self) -> dict[str, Any]:
        return {"status": "DISABLED", "reason": "Awaiting official IndianOil credentials"}


class BPCLProvider(FuelPriceProvider):
    name: str = "BPCLProvider"
    is_configured: bool = False  # Disabled until authorized OMC API credentials are provided

    def get_pump_prices(self, pump_id: str) -> list[dict[str, Any]]:
        raise NotImplementedError("BPCL authorized API is not configured. Falling back to verified local data.")

    def get_area_prices(self, city: str, area: Optional[str] = None) -> list[dict[str, Any]]:
        raise NotImplementedError("BPCL authorized API is not configured.")

    def sync_prices(self) -> dict[str, Any]:
        return {"status": "DISABLED", "reason": "Awaiting official BPCL credentials"}


class HPCLProvider(FuelPriceProvider):
    name: str = "HPCLProvider"
    is_configured: bool = False  # Disabled until authorized OMC API credentials are provided

    def get_pump_prices(self, pump_id: str) -> list[dict[str, Any]]:
        raise NotImplementedError("HPCL authorized API is not configured. Falling back to verified local data.")

    def get_area_prices(self, city: str, area: Optional[str] = None) -> list[dict[str, Any]]:
        raise NotImplementedError("HPCL authorized API is not configured.")

    def sync_prices(self) -> dict[str, Any]:
        return {"status": "DISABLED", "reason": "Awaiting official HPCL credentials"}


class ThirdPartyFuelProvider(FuelPriceProvider):
    name: str = "ThirdPartyFuelProvider"
    is_configured: bool = False  # Disabled until authorized commercial feed credentials are provided

    def get_pump_prices(self, pump_id: str) -> list[dict[str, Any]]:
        raise NotImplementedError("Third-party fuel pricing feed is not configured. Falling back to verified local data.")

    def get_area_prices(self, city: str, area: Optional[str] = None) -> list[dict[str, Any]]:
        raise NotImplementedError("Third-party fuel pricing feed is not configured.")

    def sync_prices(self) -> dict[str, Any]:
        return {"status": "DISABLED", "reason": "Awaiting official feed credentials"}
