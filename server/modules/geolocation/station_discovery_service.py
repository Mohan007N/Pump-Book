# server/modules/geolocation/station_discovery_service.py — Dynamic Real-Time Petrol Pump Discovery & Live Status
from datetime import datetime, timezone, timedelta
import json
import math
import urllib.parse
import urllib.request
from typing import Any, Optional
from server.config import config
from server.utils.logger import create_logger

log = create_logger("StationDiscoveryService")

# Indian Standard Time (UTC + 5:30)
IST = timezone(timedelta(hours=5, minutes=30))


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    dlat = math.radians(lat2 - lat1)
    dlon = math.radians(lon2 - lon1)
    a = math.sin(dlat / 2.0) ** 2 + math.cos(math.radians(lat1)) * math.cos(math.radians(lat2)) * math.sin(dlon / 2.0) ** 2
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))
    return round(r * c, 2)


def is_station_currently_open(operating_hours: str) -> bool:
    """Calculate open/closed status in real time based on Indian Standard Time."""
    now_ist = datetime.now(IST)
    current_hour = now_ist.hour + (now_ist.minute / 60.0)

    norm = operating_hours.lower().strip()
    if "24" in norm or "round the clock" in norm or "always" in norm:
        return True

    # Standard Indian urban petrol pumps: 06:00 AM to 11:00 PM (23:00)
    # Night closure: 23:00 to 06:00
    if 6.0 <= current_hour <= 23.0:
        return True
    return False


def detect_brand(name: str) -> str:
    n = name.upper()
    if "HP" in n or "HINDUSTAN" in n:
        return "HP"
    if "INDIAN" in n or "IOCL" in n or "INDANE" in n:
        return "IndianOil"
    if "BHARAT" in n or "BPCL" in n:
        return "Bharat Petroleum"
    if "SHELL" in n:
        return "Shell"
    if "NAYARA" in n or "ESSAR" in n:
        return "Nayara Energy"
    if "JIO" in n or "RELIANCE" in n:
        return "Jio-bp"
    return "IndianOil"


class StationDiscoveryService:
    @classmethod
    def discover_nearby_stations(
        cls,
        lat: float,
        lng: float,
        radius_km: float = 5.0,
        fuel_type: Optional[str] = None,
        is_open_filter: Optional[bool] = None,
    ) -> list[dict[str, Any]]:
        """
        Real-time external station discovery (discovery-only, never fabricated):
        1. Google Places Nearby Search (when GOOGLE_MAPS_API_KEY is configured)
        2. Bounded OpenStreetMap Nominatim fuel-station search
        Returns external stations marked isPartner=False, bookingAvailable=False
        without inventing prices, ratings, reviews, or slot availability.
        """
        discovered: list[dict[str, Any]] = []

        # 1. Try Google Places Nearby Search if configured
        if config.GOOGLE_MAPS_API_KEY:
            try:
                g_pumps = cls._fetch_google_places(lat, lng, radius_km)
                if g_pumps:
                    discovered.extend(g_pumps)
            except Exception as e:
                log.warn(f"Google Places API query failed: {e}")

        # 2. Query OpenStreetMap Nominatim within bounded box if Places returned few/none
        if len(discovered) < 5:
            try:
                osm_pumps = cls._fetch_osm_pumps(lat, lng, radius_km)
                for p in osm_pumps:
                    if not any(haversine_km(p["latitude"], p["longitude"], d["latitude"], d["longitude"]) < 0.1 for d in discovered):
                        discovered.append(p)
            except Exception as e:
                log.warn(f"OSM station discovery failed: {e}")

        processed: list[dict[str, Any]] = []
        for p in discovered:
            dist = haversine_km(lat, lng, p["latitude"], p["longitude"])
            p["distanceKm"] = dist

            if radius_km > 0 and dist > radius_km:
                continue

            # Compute open status only from reported hours or Places open_now
            if p.get("isOpen") is None:
                hours_str = p.get("operatingHours")
                p["isOpen"] = is_station_currently_open(hours_str) if hours_str else None

            if is_open_filter is not None and p.get("isOpen") is not None and p["isOpen"] != is_open_filter:
                continue

            if fuel_type and fuel_type.lower() != "all":
                fuels = [str(f).lower() for f in p.get("fuels", [])]
                if fuels and fuel_type.lower() not in fuels:
                    continue

            # Never fabricate prices, ratings, or booking slots for non-partner stations
            p["prices"] = {}
            p["fuelPrices"] = []
            p["isPartner"] = False
            p["bookingAvailable"] = False
            p["sourceType"] = p.get("sourceType", "EXTERNAL")
            p["availabilityNote"] = "FuelSlot booking unavailable — external station"
            processed.append(p)

        processed.sort(key=lambda x: x["distanceKm"])
        return processed

    @staticmethod
    def _fetch_google_places(lat: float, lng: float, radius_km: float) -> list[dict[str, Any]]:
        radius_meters = int(min(radius_km * 1000, 20000))
        url = (
            f"https://maps.googleapis.com/maps/api/place/nearbysearch/json"
            f"?location={lat},{lng}&radius={radius_meters}&type=gas_station&key={config.GOOGLE_MAPS_API_KEY}"
        )
        req = urllib.request.Request(url, headers={"User-Agent": "FuelSlot/2.0"})
        with urllib.request.urlopen(req, timeout=5) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            results = data.get("results", [])
            pumps: list[dict[str, Any]] = []

            for r in results:
                name = r.get("name", "Fuel Station")
                brand = detect_brand(name)
                loc = r.get("geometry", {}).get("location", {})
                plat = loc.get("lat")
                plng = loc.get("lng")
                if plat is None or plng is None:
                    continue

                open_now = r.get("opening_hours", {}).get("open_now")
                hours_str = "Open now (Google Places)" if open_now is True else ("Closed now (Google Places)" if open_now is False else None)

                pumps.append({
                    "id": f"place-{r.get('place_id', str(int(plat * 10000)))}",
                    "name": name,
                    "brand": brand,
                    "area": r.get("vicinity") or "Nearby",
                    "address": r.get("vicinity") or "",
                    "latitude": float(plat),
                    "longitude": float(plng),
                    "isOpen": open_now if isinstance(open_now, bool) else None,
                    "operatingHours": hours_str,
                    "openHours": hours_str or "Hours unavailable",
                    "rating": r.get("rating"),
                    "totalReviews": r.get("user_ratings_total"),
                    "expressSlotsAvailable": 0,
                    "availableSlotsCount": 0,
                    "totalExpressSlots": 0,
                    "fuels": [],
                    "amenities": [],
                    "imageUrl": "",
                    "phone": "",
                    "isPartner": False,
                    "bookingAvailable": False,
                    "sourceType": "GOOGLE_PLACES",
                    "approvalStatus": "EXTERNAL",
                })
            return pumps

    @staticmethod
    def _fetch_osm_pumps(lat: float, lng: float, radius_km: float) -> list[dict[str, Any]]:
        # Compute bounding viewbox around GPS coordinates
        d_lat = radius_km / 111.0
        cos_lat = max(0.1, abs(math.cos(math.radians(lat))))
        d_lng = radius_km / (111.0 * cos_lat)
        viewbox = f"{lng - d_lng},{lat + d_lat},{lng + d_lng},{lat - d_lat}"

        params = urllib.parse.urlencode({
            "q": "fuel",
            "amenity": "fuel",
            "format": "json",
            "viewbox": viewbox,
            "bounded": 1,
            "limit": 20,
        })
        url = f"https://nominatim.openstreetmap.org/search?{params}"
        req = urllib.request.Request(
            url,
            headers={"User-Agent": "FuelSlotRealtimeApp/2.0 (contact@fuelslot.in)"}
        )
        with urllib.request.urlopen(req, timeout=4) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            pumps: list[dict[str, Any]] = []

            for el in data:
                display_name = el.get("display_name", "")
                parts = [p.strip() for p in display_name.split(",") if p.strip()]
                name = parts[0] if parts else "Fuel Station"
                area = ", ".join(parts[1:3]) if len(parts) > 2 else "Nearby"
                brand = detect_brand(name)

                plat = float(el.get("lat"))
                plng = float(el.get("lon"))

                pumps.append({
                    "id": f"osm-{el.get('osm_id', str(int(plat * 10000)))}",
                    "name": name,
                    "brand": brand,
                    "area": area,
                    "address": display_name,
                    "latitude": plat,
                    "longitude": plng,
                    "isOpen": None,
                    "operatingHours": None,
                    "openHours": "Hours unavailable",
                    "rating": None,
                    "totalReviews": None,
                    "expressSlotsAvailable": 0,
                    "availableSlotsCount": 0,
                    "totalExpressSlots": 0,
                    "fuels": [],
                    "amenities": [],
                    "imageUrl": "",
                    "phone": "",
                    "isPartner": False,
                    "bookingAvailable": False,
                    "sourceType": "OPENSTREETMAP",
                    "approvalStatus": "EXTERNAL",
                })
            return pumps


station_discovery_service = StationDiscoveryService()

