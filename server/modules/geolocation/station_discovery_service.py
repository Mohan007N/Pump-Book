# server/modules/geolocation/station_discovery_service.py — Dynamic Real-Time Petrol Pump Discovery & Live Status
from datetime import datetime
import json
import math
import re
import socket
import threading
import time
from typing import Any, Optional
import urllib.error
import urllib.parse
import urllib.request

from server.config import config
from server.utils.helpers import now_in_timezone, parse_operating_hours
from server.utils.logger import create_logger

log = create_logger("StationDiscoveryService")


class DiscoveryProviderError(Exception):
    """Structured external discovery provider error (never leaks API secrets)."""
    def __init__(self, provider: str, code: str, message: str):
        super().__init__(message)
        self.provider = provider
        self.code = code
        self.message = message


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    dlat = math.radians(lat2 - lat1)
    dlon = math.radians(lon2 - lon1)
    a = math.sin(dlat / 2.0) ** 2 + math.cos(math.radians(lat1)) * math.cos(math.radians(lat2)) * math.sin(dlon / 2.0) ** 2
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))
    return round(r * c, 2)


def is_station_currently_open(operating_hours: str, tz_name: Optional[str] = None) -> bool:
    """Calculate open/closed status in real time based on station operating hours & timezone."""
    norm = (operating_hours or "").lower().strip()
    if "24" in norm or "round the clock" in norm or "always" in norm:
        return True
    open_min, close_min = parse_operating_hours(operating_hours)
    now_local = now_in_timezone(tz_name)
    cur_min = now_local.hour * 60 + now_local.minute
    return open_min <= cur_min < close_min


def detect_brand(name: str) -> str:
    n = (name or "").upper()
    if re.search(r"\bHP\b", n) or "HINDUSTAN" in n:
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
    return "Independent"


def _normalize_station_name(name: str) -> str:
    return re.sub(r"[^a-z0-9]", "", (name or "").lower())


def is_duplicate_station(candidate: dict[str, Any], existing_list: list[dict[str, Any]], proximity_km: float = 0.2) -> bool:
    """Check geographic overlap and normalized-name collision between two station records."""
    clat = candidate.get("latitude")
    clng = candidate.get("longitude")
    if clat is None or clng is None:
        return False
    c_id = candidate.get("id")
    c_name = _normalize_station_name(candidate.get("name", ""))
    for ex in existing_list:
        if c_id and ex.get("id") == c_id:
            return True
        elat = ex.get("latitude")
        elng = ex.get("longitude")
        if elat is None or elng is None:
            continue
        dist = haversine_km(float(clat), float(clng), float(elat), float(elng))
        if dist < proximity_km:
            return True
        if dist < 0.45 and c_name and c_name == _normalize_station_name(ex.get("name", "")):
            return True
    return False


def _classify_google_http_error(status_code: int, raw_body: str) -> DiscoveryProviderError:
    """Parse Google Places API (New) HTTP error payload into a safe, actionable code."""
    err_msg = ""
    err_status = ""
    try:
        payload = json.loads(raw_body or "{}")
        err_obj = payload.get("error") or {}
        err_msg = str(err_obj.get("message") or "")
        err_status = str(err_obj.get("status") or "")
    except Exception:
        err_msg = raw_body[:200] if raw_body else ""

    low = f"{err_status} {err_msg}".lower()
    if status_code == 429 or "resource_exhausted" in low or "quota" in low or "rate limit" in low:
        return DiscoveryProviderError(
            "GOOGLE_PLACES",
            "QUOTA_EXCEEDED",
            "Google Places API quota exceeded. Please try again shortly or inspect billing quotas.",
        )
    if "billing" in low:
        return DiscoveryProviderError(
            "GOOGLE_PLACES",
            "BILLING_NOT_ENABLED",
            "Google Cloud billing is not enabled for Places API (New) on the configured project.",
        )
    if "has not been used" in low or "is disabled" in low or "not activated" in low:
        return DiscoveryProviderError(
            "GOOGLE_PLACES",
            "API_NOT_ENABLED",
            "Places API (New) is not enabled in Google Cloud Console for this API key.",
        )
    if "referer" in low or "restriction" in low or "blocked" in low or "api_key_http_referrer_blocked" in low:
        return DiscoveryProviderError(
            "GOOGLE_PLACES",
            "API_KEY_RESTRICTED",
            "Google Maps server key is blocked by HTTP referrer or IP/API restrictions.",
        )
    if status_code in (400, 401, 403) and "api key" in low:
        return DiscoveryProviderError(
            "GOOGLE_PLACES",
            "API_KEY_INVALID",
            "Configured Google Places API key was rejected as invalid.",
        )
    if status_code == 403 or "permission_denied" in low:
        return DiscoveryProviderError(
            "GOOGLE_PLACES",
            "PERMISSION_DENIED",
            err_msg or "Google Places API (New) denied access (HTTP 403).",
        )
    return DiscoveryProviderError(
        "GOOGLE_PLACES",
        "PROVIDER_ERROR",
        err_msg or f"Google Places API returned HTTP {status_code}.",
    )


class StationDiscoveryService:
    _cache_lock = threading.Lock()
    _discovery_cache: dict[tuple[float, float, float], tuple[float, list[dict[str, Any]], dict[str, Any]]] = {}

    @classmethod
    def clear_cache(cls) -> None:
        with cls._cache_lock:
            cls._discovery_cache.clear()

    @classmethod
    def discover_nearby_with_diagnostics(
        cls,
        lat: float,
        lng: float,
        radius_km: float = 5.0,
        fuel_type: Optional[str] = None,
        is_open_filter: Optional[bool] = None,
        use_cache: Optional[bool] = None,
    ) -> dict[str, Any]:
        """
        Real-time external station discovery (discovery-only, never fabricated):
        1. Google Places API (New) (`places:searchNearby`)
        2. Bounded OpenStreetMap Nominatim fuel-station fallback when Places returns few/error
        Returns both deduplicated external stations and structured provider diagnostics.
        """
        should_use_cache = (not config.is_testing) if use_cache is None else bool(use_cache)
        cache_key = (round(float(lat), 3), round(float(lng), 3), round(float(radius_km), 1))
        ttl = max(0, int(getattr(config, "STATION_DISCOVERY_CACHE_SECONDS", 120) or 0))

        raw_discovered: Optional[list[dict[str, Any]]] = None
        provider_diag: Optional[dict[str, Any]] = None
        was_cached = False

        if should_use_cache and ttl > 0:
            now_mono = time.monotonic()
            with cls._cache_lock:
                entry = cls._discovery_cache.get(cache_key)
                if entry and (now_mono - entry[0]) < ttl:
                    raw_discovered = [dict(s) for s in entry[1]]
                    provider_diag = dict(entry[2])
                    was_cached = True

        if raw_discovered is None or provider_diag is None:
            raw_discovered = []
            gp_diag: dict[str, Any] = {"status": "NOT_CONFIGURED", "count": 0, "message": ""}
            osm_diag: dict[str, Any] = {"status": "SKIPPED", "count": 0, "message": ""}

            # 1. Google Places API (New)
            if not (config.GOOGLE_MAPS_API_KEY or "").strip():
                gp_diag = {
                    "status": "API_KEY_MISSING",
                    "count": 0,
                    "message": "GOOGLE_MAPS_API_KEY is not configured on the backend.",
                }
            else:
                try:
                    g_pumps = cls._fetch_google_places(lat, lng, radius_km)
                    raw_discovered.extend(g_pumps)
                    gp_diag = {
                        "status": "OK",
                        "count": len(g_pumps),
                        "message": f"Found {len(g_pumps)} station(s) via Google Places API (New).",
                    }
                except DiscoveryProviderError as dpe:
                    log.warn(f"Google Places discovery error [{dpe.code}]: {dpe.message}")
                    gp_diag = {"status": dpe.code, "count": 0, "message": dpe.message}
                except Exception as e:
                    log.warn(f"Google Places API query failed: {type(e).__name__}")
                    gp_diag = {
                        "status": "PROVIDER_UNAVAILABLE",
                        "count": 0,
                        "message": "Google Places service temporarily unavailable.",
                    }

            # 2. OpenStreetMap Nominatim supplement/fallback when Google returned < 5 or failed
            if len(raw_discovered) < 5:
                try:
                    osm_pumps = cls._fetch_osm_pumps(lat, lng, radius_km)
                    added_osm = 0
                    for p in osm_pumps:
                        if not is_duplicate_station(p, raw_discovered, proximity_km=0.15):
                            raw_discovered.append(p)
                            added_osm += 1
                    osm_diag = {
                        "status": "OK",
                        "count": added_osm,
                        "message": f"Found {added_osm} additional station(s) via OpenStreetMap.",
                    }
                except Exception as e:
                    log.warn(f"OSM station discovery failed: {type(e).__name__}: {e}")
                    osm_diag = {
                        "status": "PROVIDER_UNAVAILABLE",
                        "count": 0,
                        "message": "OpenStreetMap Nominatim search failed or timed out.",
                    }

            degraded = gp_diag["status"] != "OK"
            summary_parts = []
            if gp_diag["status"] != "OK":
                summary_parts.append(gp_diag["message"])
            if osm_diag["status"] not in ("OK", "SKIPPED"):
                summary_parts.append(osm_diag["message"])

            provider_diag = {
                "googlePlaces": gp_diag,
                "openStreetMap": osm_diag,
                "degraded": degraded,
                "cached": False,
                "summary": " ".join(p for p in summary_parts if p).strip(),
            }

            if should_use_cache and ttl > 0 and not (
                gp_diag["status"] in ("PROVIDER_UNAVAILABLE", "REQUEST_TIMEOUT")
                and osm_diag["status"] == "PROVIDER_UNAVAILABLE"
            ):
                with cls._cache_lock:
                    cls._discovery_cache[cache_key] = (
                        time.monotonic(),
                        [dict(s) for s in raw_discovered],
                        dict(provider_diag),
                    )
        else:
            provider_diag["cached"] = was_cached

        processed: list[dict[str, Any]] = []
        for raw_p in raw_discovered:
            p = dict(raw_p)
            dist = haversine_km(lat, lng, p["latitude"], p["longitude"])
            p["distanceKm"] = dist

            if radius_km > 0 and dist > radius_km:
                continue

            # Compute open status only from reported provider hours/open_now (never fabricate)
            if p.get("isOpen") is None:
                hours_str = p.get("operatingHours")
                p["isOpen"] = is_station_currently_open(hours_str) if hours_str else None

            if is_open_filter is not None and p.get("isOpen") is not None and p["isOpen"] != is_open_filter:
                continue

            if fuel_type and fuel_type.lower() != "all":
                fuels = [str(f).lower() for f in p.get("fuels", [])]
                if fuels and fuel_type.lower() not in fuels:
                    continue

            # Never fabricate prices, ratings, reviews, hours, phone, or booking slots for non-partner stations
            p["prices"] = {}
            p["fuelPrices"] = []
            p["isPartner"] = False
            p["bookingAvailable"] = False
            p["sourceType"] = p.get("sourceType", "EXTERNAL")
            p["approvalStatus"] = "EXTERNAL"
            p["availabilityNote"] = "External station — FuelSlot booking unavailable"
            processed.append(p)

        processed.sort(key=lambda x: x["distanceKm"])
        return {
            "stations": processed,
            "diagnostics": provider_diag,
        }

    @classmethod
    def discover_nearby_stations(
        cls,
        lat: float,
        lng: float,
        radius_km: float = 5.0,
        fuel_type: Optional[str] = None,
        is_open_filter: Optional[bool] = None,
    ) -> list[dict[str, Any]]:
        res = cls.discover_nearby_with_diagnostics(
            lat=lat,
            lng=lng,
            radius_km=radius_km,
            fuel_type=fuel_type,
            is_open_filter=is_open_filter,
        )
        return res["stations"]

    @staticmethod
    def _fetch_google_places(lat: float, lng: float, radius_km: float) -> list[dict[str, Any]]:
        """Query Google Places API (New) `places:searchNearby` for nearby fuel/gas stations."""
        radius_meters = float(min(max(radius_km * 1000.0, 500.0), 50000.0))
        url = "https://places.googleapis.com/v1/places:searchNearby"
        body = json.dumps({
            "includedTypes": ["gas_station"],
            "maxResultCount": 20,
            "rankPreference": "DISTANCE",
            "locationRestriction": {
                "circle": {
                    "center": {"latitude": float(lat), "longitude": float(lng)},
                    "radius": radius_meters,
                }
            },
        }).encode("utf-8")

        headers = {
            "Content-Type": "application/json",
            "X-Goog-Api-Key": config.GOOGLE_MAPS_API_KEY,
            "X-Goog-FieldMask": ",".join([
                "places.id",
                "places.displayName",
                "places.formattedAddress",
                "places.shortFormattedAddress",
                "places.addressComponents",
                "places.location",
                "places.rating",
                "places.userRatingCount",
                "places.currentOpeningHours.openNow",
                "places.regularOpeningHours.weekdayDescriptions",
                "places.nationalPhoneNumber",
                "places.googleMapsUri",
            ]),
            "User-Agent": "FuelSlot/2.0",
        }
        req = urllib.request.Request(url, data=body, headers=headers, method="POST")

        try:
            with urllib.request.urlopen(req, timeout=6) as resp:
                data = json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as he:
            raw_err = ""
            try:
                raw_err = he.read().decode("utf-8", errors="ignore")
            except Exception:
                pass
            raise _classify_google_http_error(he.code, raw_err) from he
        except (socket.timeout, TimeoutError) as te:
            raise DiscoveryProviderError(
                "GOOGLE_PLACES",
                "REQUEST_TIMEOUT",
                "Google Places API (New) request timed out.",
            ) from te
        except urllib.error.URLError as ue:
            if isinstance(getattr(ue, "reason", None), (socket.timeout, TimeoutError)):
                raise DiscoveryProviderError(
                    "GOOGLE_PLACES",
                    "REQUEST_TIMEOUT",
                    "Google Places API (New) request timed out.",
                ) from ue
            raise DiscoveryProviderError(
                "GOOGLE_PLACES",
                "PROVIDER_UNAVAILABLE",
                "Unable to reach Google Places API (New).",
            ) from ue

        results = data.get("places", []) or []
        pumps: list[dict[str, Any]] = []

        for r in results:
            display_name = r.get("displayName") or {}
            name = (display_name.get("text") if isinstance(display_name, dict) else str(display_name)) or "Fuel Station"
            brand = detect_brand(name)
            loc = r.get("location") or {}
            plat = loc.get("latitude")
            plng = loc.get("longitude")
            if plat is None or plng is None:
                continue

            formatted_addr = r.get("formattedAddress") or r.get("shortFormattedAddress") or ""
            short_addr = r.get("shortFormattedAddress") or (formatted_addr.split(",")[0].strip() if formatted_addr else "Nearby")
            city_val = ""
            district_val = ""
            state_val = ""
            pincode_val = ""
            for comp in (r.get("addressComponents") or []):
                types = set(comp.get("types") or [])
                text = str(comp.get("longText") or comp.get("shortText") or "").strip()
                if not text:
                    continue
                if "locality" in types and not city_val:
                    city_val = text
                elif "administrative_area_level_3" in types and not city_val:
                    city_val = text
                elif "administrative_area_level_2" in types and not district_val:
                    district_val = text
                elif "administrative_area_level_1" in types and not state_val:
                    state_val = text
                elif "postal_code" in types and not pincode_val:
                    pincode_val = text

            open_now = (r.get("currentOpeningHours") or {}).get("openNow")
            weekday_desc = (r.get("regularOpeningHours") or {}).get("weekdayDescriptions") or []
            if weekday_desc and isinstance(weekday_desc, list):
                hours_label = str(weekday_desc[0])
            elif isinstance(open_now, bool):
                hours_label = "Open now (Google Places)" if open_now else "Closed now (Google Places)"
            else:
                hours_label = "Hours unavailable"

            place_id = r.get("id") or f"{int(float(plat) * 10000)}_{int(float(plng) * 10000)}"
            pumps.append({
                "id": f"place-{place_id}",
                "googlePlaceId": r.get("id") or None,
                "name": name,
                "brand": brand,
                "area": short_addr,
                "address": formatted_addr,
                "city": city_val or None,
                "district": district_val or None,
                "state": state_val or None,
                "pincode": pincode_val or None,
                "latitude": float(plat),
                "longitude": float(plng),
                "isOpen": open_now if isinstance(open_now, bool) else None,
                "operatingHours": hours_label if hours_label != "Hours unavailable" else None,
                "openHours": hours_label,
                "rating": r.get("rating"),
                "totalReviews": r.get("userRatingCount"),
                "expressSlotsAvailable": 0,
                "availableSlotsCount": 0,
                "totalExpressSlots": 0,
                "fuels": [],
                "amenities": [],
                "imageUrl": "",
                "phone": r.get("nationalPhoneNumber") or "",
                "googleMapsUri": r.get("googleMapsUri") or "",
                "isPartner": False,
                "bookingAvailable": False,
                "sourceType": "GOOGLE_PLACES",
                "approvalStatus": "EXTERNAL",
                "availabilityNote": "External station — FuelSlot booking unavailable",
            })
        return pumps

    @staticmethod
    def _fetch_osm_pumps(lat: float, lng: float, radius_km: float) -> list[dict[str, Any]]:
        # Compute bounding viewbox around coordinates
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
                    "availabilityNote": "External station — FuelSlot booking unavailable",
                })
            return pumps

    @staticmethod
    def search_external_stations_by_text(
        query: str,
        lat: Optional[float] = None,
        lng: Optional[float] = None,
    ) -> dict[str, Any]:
        """Search external fuel stations by name/area via Google Places API (New) SearchText or OSM."""
        clean_query = (query or "").strip()
        if len(clean_query) < 2:
            return {"stations": [], "diagnostics": {"status": "QUERY_TOO_SHORT", "message": "Enter at least 2 characters."}}

        stations: list[dict[str, Any]] = []
        gp_status = "API_KEY_MISSING"
        gp_msg = ""

        if (config.GOOGLE_MAPS_API_KEY or "").strip():
            url = "https://places.googleapis.com/v1/places:searchText"
            payload: dict[str, Any] = {
                "textQuery": clean_query if "petrol" in clean_query.lower() or "fuel" in clean_query.lower() or "gas" in clean_query.lower() else f"{clean_query} petrol pump fuel station",
                "includedType": "gas_station",
                "maxResultCount": 12,
            }
            if lat is not None and lng is not None:
                payload["locationBias"] = {
                    "circle": {
                        "center": {"latitude": float(lat), "longitude": float(lng)},
                        "radius": 25000.0,
                    }
                }
            req = urllib.request.Request(
                url,
                data=json.dumps(payload).encode("utf-8"),
                headers={
                    "Content-Type": "application/json",
                    "X-Goog-Api-Key": config.GOOGLE_MAPS_API_KEY,
                    "X-Goog-FieldMask": ",".join([
                        "places.id",
                        "places.displayName",
                        "places.formattedAddress",
                        "places.shortFormattedAddress",
                        "places.location",
                        "places.rating",
                        "places.userRatingCount",
                        "places.currentOpeningHours.openNow",
                        "places.regularOpeningHours.weekdayDescriptions",
                        "places.nationalPhoneNumber",
                        "places.googleMapsUri",
                    ]),
                    "User-Agent": "FuelSlot/2.0",
                },
                method="POST",
            )
            try:
                with urllib.request.urlopen(req, timeout=6) as resp:
                    data = json.loads(resp.read().decode("utf-8"))
                for r in data.get("places", []) or []:
                    loc = r.get("location") or {}
                    plat = loc.get("latitude")
                    plng = loc.get("longitude")
                    if plat is None or plng is None:
                        continue
                    display_name = r.get("displayName") or {}
                    name = (display_name.get("text") if isinstance(display_name, dict) else str(display_name)) or "Fuel Station"
                    formatted_addr = r.get("formattedAddress") or r.get("shortFormattedAddress") or ""
                    short_addr = r.get("shortFormattedAddress") or (formatted_addr.split(",")[0].strip() if formatted_addr else "Nearby")
                    open_now = (r.get("currentOpeningHours") or {}).get("openNow")
                    place_id = r.get("id")
                    dist = haversine_km(float(lat), float(lng), float(plat), float(plng)) if (lat is not None and lng is not None) else None
                    stations.append({
                        "id": f"place-{place_id}" if place_id else f"place-{int(float(plat)*10000)}_{int(float(plng)*10000)}",
                        "googlePlaceId": place_id,
                        "name": name,
                        "brand": detect_brand(name),
                        "area": short_addr,
                        "address": formatted_addr,
                        "latitude": float(plat),
                        "longitude": float(plng),
                        "distanceKm": dist,
                        "isOpen": open_now if isinstance(open_now, bool) else None,
                        "openHours": "Open now (Google Places)" if open_now is True else ("Closed now (Google Places)" if open_now is False else "Hours unavailable"),
                        "rating": r.get("rating"),
                        "totalReviews": r.get("userRatingCount"),
                        "phone": r.get("nationalPhoneNumber") or "",
                        "googleMapsUri": r.get("googleMapsUri") or "",
                        "fuels": [],
                        "prices": {},
                        "fuelPrices": [],
                        "isPartner": False,
                        "bookingAvailable": False,
                        "sourceType": "GOOGLE_PLACES",
                        "approvalStatus": "EXTERNAL",
                        "availabilityNote": "External station — FuelSlot booking unavailable",
                    })
                gp_status = "OK"
                gp_msg = f"Found {len(stations)} station(s) via Google Places search."
            except urllib.error.HTTPError as he:
                raw_err = he.read().decode("utf-8", errors="ignore") if he else ""
                dpe = _classify_google_http_error(he.code, raw_err)
                gp_status = dpe.code
                gp_msg = dpe.message
            except Exception:
                gp_status = "PROVIDER_UNAVAILABLE"
                gp_msg = "Unable to search Google Places right now."

        if not stations:
            try:
                params = urllib.parse.urlencode({
                    "q": f"{clean_query} fuel",
                    "amenity": "fuel",
                    "format": "json",
                    "limit": 10,
                })
                req = urllib.request.Request(
                    f"https://nominatim.openstreetmap.org/search?{params}",
                    headers={"User-Agent": "FuelSlotRealtimeApp/2.0 (contact@fuelslot.in)"},
                )
                with urllib.request.urlopen(req, timeout=5) as resp:
                    osm_data = json.loads(resp.read().decode("utf-8"))
                for el in osm_data:
                    display_name = el.get("display_name", "")
                    parts = [p.strip() for p in display_name.split(",") if p.strip()]
                    plat = float(el.get("lat"))
                    plng = float(el.get("lon"))
                    dist = haversine_km(float(lat), float(lng), plat, plng) if (lat is not None and lng is not None) else None
                    stations.append({
                        "id": f"osm-{el.get('osm_id', str(int(plat * 10000)))}",
                        "googlePlaceId": None,
                        "name": parts[0] if parts else "Fuel Station",
                        "brand": detect_brand(parts[0] if parts else ""),
                        "area": ", ".join(parts[1:3]) if len(parts) > 2 else "Nearby",
                        "address": display_name,
                        "latitude": plat,
                        "longitude": plng,
                        "distanceKm": dist,
                        "isOpen": None,
                        "openHours": "Hours unavailable",
                        "rating": None,
                        "totalReviews": None,
                        "fuels": [],
                        "prices": {},
                        "fuelPrices": [],
                        "isPartner": False,
                        "bookingAvailable": False,
                        "sourceType": "OPENSTREETMAP",
                        "approvalStatus": "EXTERNAL",
                        "availabilityNote": "External station — FuelSlot booking unavailable",
                    })
            except Exception as e:
                log.warn(f"OSM text search fallback failed: {e}")

        return {
            "stations": stations,
            "diagnostics": {"status": gp_status, "message": gp_msg},
        }


station_discovery_service = StationDiscoveryService()

