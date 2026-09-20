# server/modules/fuel_prices/providers/mock_provider.py — Development/Testing Provider
from datetime import datetime, timezone
from typing import Any, Optional
from server.modules.fuel_prices.providers.fuel_price_provider import FuelPriceProvider


class MockFuelPriceProvider(FuelPriceProvider):
    name: str = "MockFuelPriceProvider"
    is_configured: bool = True

    # Realistic mock prices strictly for local development and unit tests
    # Explicitly labeled as DEMO DATA, never as LIVE or OMC
    _PUMP_PRICES: dict[str, list[dict[str, Any]]] = {
        "pump-hp-annanagar": [
            {"productId": "prod-petrol", "price": 100.75, "currency": "INR", "source": "PUMP_VERIFIED"},
            {"productId": "prod-diesel", "price": 92.34, "currency": "INR", "source": "PUMP_VERIFIED"},
            {"productId": "prod-hp-power", "price": 108.50, "currency": "INR", "source": "PUMP_VERIFIED"},
        ],
        "pump-iocl-tnagar": [
            {"productId": "prod-petrol", "price": 100.80, "currency": "INR", "source": "PUMP_VERIFIED"},
            {"productId": "prod-diesel", "price": 92.40, "currency": "INR", "source": "PUMP_VERIFIED"},
            {"productId": "prod-iocl-xp95", "price": 109.10, "currency": "INR", "source": "PUMP_VERIFIED"},
        ],
        "pump-bpcl-adyar": [
            {"productId": "prod-petrol", "price": 100.72, "currency": "INR", "source": "PUMP_VERIFIED"},
            {"productId": "prod-diesel", "price": 92.30, "currency": "INR", "source": "PUMP_VERIFIED"},
            {"productId": "prod-bpcl-speed", "price": 108.40, "currency": "INR", "source": "PUMP_VERIFIED"},
            {"productId": "prod-cng", "price": 86.50, "currency": "INR", "source": "PUMP_VERIFIED"},
        ],
        "pump-shell-omr": [
            {"productId": "prod-petrol", "price": 101.40, "currency": "INR", "source": "PUMP_VERIFIED"},
            {"productId": "prod-diesel", "price": 93.10, "currency": "INR", "source": "PUMP_VERIFIED"},
            {"productId": "prod-shell-vpower", "price": 111.00, "currency": "INR", "source": "PUMP_VERIFIED"},
        ],
        "pump-hp-velachery": [
            {"productId": "prod-petrol", "price": 100.75, "currency": "INR", "source": "PUMP_VERIFIED"},
            {"productId": "prod-diesel", "price": 92.34, "currency": "INR", "source": "PUMP_VERIFIED"},
        ],
        "pump-iocl-tambaram": [
            {"productId": "prod-petrol", "price": 100.70, "currency": "INR", "source": "PUMP_VERIFIED"},
            {"productId": "prod-diesel", "price": 92.28, "currency": "INR", "source": "PUMP_VERIFIED"},
            {"productId": "prod-cng", "price": 85.00, "currency": "INR", "source": "PUMP_VERIFIED"},
        ],
    }

    def get_pump_prices(self, pump_id: str) -> list[dict[str, Any]]:
        prices = self._PUMP_PRICES.get(pump_id, [])
        now_iso = datetime.now(timezone.utc).isoformat()
        return [
            {
                "pumpId": pump_id,
                "fuelProductId": item["productId"],
                "pricePerUnit": item["price"],
                "currency": item["currency"],
                "source": item["source"],
                "sourceReference": "DEMO DATA — MockProvider",
                "verifiedAt": now_iso,
                "isIndicative": False,
                "isDemoData": True
            }
            for item in prices
        ]

    def get_area_prices(self, city: str, area: Optional[str] = None) -> list[dict[str, Any]]:
        now_iso = datetime.now(timezone.utc).isoformat()
        return [
            {
                "fuelProductId": "prod-petrol",
                "pricePerUnit": 100.75,
                "currency": "INR",
                "source": "AREA_INDICATIVE",
                "sourceReference": f"DEMO DATA — Indicative {city}",
                "verifiedAt": now_iso,
                "isIndicative": True,
                "isDemoData": True
            },
            {
                "fuelProductId": "prod-diesel",
                "pricePerUnit": 92.34,
                "currency": "INR",
                "source": "AREA_INDICATIVE",
                "sourceReference": f"DEMO DATA — Indicative {city}",
                "verifiedAt": now_iso,
                "isIndicative": True,
                "isDemoData": True
            }
        ]

    def sync_prices(self) -> dict[str, Any]:
        return {
            "status": "COMPLETED",
            "provider": self.name,
            "syncedPumps": len(self._PUMP_PRICES),
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "note": "DEMO DATA sync performed"
        }
