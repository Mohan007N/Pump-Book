# server/modules/geolocation/geolocation_routes.py — Cloud-Ready Real-Time Geolocation Service
import requests
from typing import Any, Optional
from fastapi import APIRouter, Query, Request
from pydantic import BaseModel

from server.utils.logger import create_logger

log = create_logger("Geolocation")
router = APIRouter(prefix="/geolocation", tags=["Geolocation"])

USER_AGENT = "FuelSlot-ForecourtEngine/2.0 (contact: support@fuelslot.in)"
REQUEST_TIMEOUT = 6.0


class CoordsModel(BaseModel):
    latitude: float
    longitude: float
    accuracy: Optional[float] = None


class GeolocationDetectResponse(BaseModel):
    coords: CoordsModel
    areaName: str
    city: Optional[str] = None
    state: Optional[str] = None
    country: Optional[str] = None
    postcode: Optional[str] = None
    source: str
    ip: Optional[str] = None


class ReverseGeocodeResponse(BaseModel):
    areaName: str
    fullAddress: str
    road: Optional[str] = None
    neighbourhood: Optional[str] = None
    suburb: Optional[str] = None
    city: Optional[str] = None
    state: Optional[str] = None
    country: Optional[str] = None
    postcode: Optional[str] = None
    latitude: float
    longitude: float


def format_address_components(address: dict, display_name: str) -> tuple[str, str]:
    """Helper to extract best human-readable short area name and full address."""
    road = address.get("road") or address.get("pedestrian") or address.get("street")
    neighbourhood = (
        address.get("neighbourhood")
        or address.get("suburb")
        or address.get("residential")
        or address.get("quarter")
    )
    city = (
        address.get("city")
        or address.get("town")
        or address.get("village")
        or address.get("municipality")
        or address.get("city_district")
        or address.get("county")
    )
    postcode = address.get("postcode")

    # Clean up zone prefixes like "Zone 5 Royapuram" -> "Royapuram"
    if neighbourhood and "Zone" in neighbourhood:
        parts = neighbourhood.split()
        if len(parts) >= 3 and parts[0] == "Zone" and parts[1].isdigit():
            neighbourhood = " ".join(parts[2:])

    short_parts = []
    if road and neighbourhood and road.lower() not in neighbourhood.lower():
        short_parts.append(road)
        short_parts.append(neighbourhood)
    elif neighbourhood:
        short_parts.append(neighbourhood)
    elif road:
        short_parts.append(road)

    if city and city not in short_parts:
        short_parts.append(city)

    area_name = ", ".join(short_parts) if short_parts else display_name.split(",")[0]
    return area_name, display_name


@router.get("/detect", response_model=GeolocationDetectResponse)
async def detect_location(request: Request) -> Any:
    """
    Detect user's approximate real-time geographic location via client IP.
    Uses multi-provider fallback (ip-api.com, ipapi.co) with reverse geocoding.
    """
    client_ip = request.headers.get("x-forwarded-for")
    if client_ip:
        client_ip = client_ip.split(",")[0].strip()
    else:
        client_ip = request.headers.get("x-real-ip") or (request.client.host if request.client else None)

    is_local = (
        not client_ip
        or client_ip in ("127.0.0.1", "::1", "localhost")
        or client_ip.startswith("192.168.")
        or client_ip.startswith("10.")
    )

    ip_info = None

    # Step 1: Query IP Geolocation
    target_ip = "" if is_local else f"/{client_ip}"
    try:
        # Provider 1: ip-api.com
        res = requests.get(
            f"http://ip-api.com/json{target_ip}?fields=status,message,country,countryCode,region,regionName,city,zip,lat,lon,timezone,isp,query",
            timeout=REQUEST_TIMEOUT,
        )
        if res.ok:
            data = res.json()
            if data.get("status") == "success":
                ip_info = data
    except Exception as e:
        log.warn(f"ip-api error: {e}")

    if not ip_info:
        try:
            # Provider 2: ipapi.co fallback
            ip_url = "https://ipapi.co/json/" if is_local else f"https://ipapi.co/{client_ip}/json/"
            res = requests.get(ip_url, headers={"User-Agent": USER_AGENT}, timeout=REQUEST_TIMEOUT)
            if res.ok:
                data = res.json()
                if "latitude" in data and "longitude" in data:
                    ip_info = {
                        "lat": data.get("latitude"),
                        "lon": data.get("longitude"),
                        "city": data.get("city"),
                        "regionName": data.get("region"),
                        "country": data.get("country_name"),
                        "zip": data.get("postal"),
                        "query": data.get("ip"),
                    }
        except Exception as e:
            log.warn(f"ipapi.co error: {e}")

    # Fallback to Chennai Central if completely offline/unreachable
    if not ip_info or not ip_info.get("lat") or not ip_info.get("lon"):
        return GeolocationDetectResponse(
            coords=CoordsModel(latitude=13.0827, longitude=80.2707, accuracy=5000),
            areaName="Chennai Central, Tamil Nadu",
            city="Chennai",
            state="Tamil Nadu",
            country="India",
            postcode="600003",
            source="fallback",
            ip=client_ip,
        )

    lat = float(ip_info["lat"])
    lon = float(ip_info["lon"])
    city = ip_info.get("city") or "Chennai"
    state = ip_info.get("regionName") or "Tamil Nadu"
    country = ip_info.get("country") or "India"
    postcode = ip_info.get("zip")

    # Step 2: Reverse Geocode coordinates for rich street/area level accuracy
    area_name = f"{city}, {state}"
    try:
        geo_res = requests.get(
            f"https://nominatim.openstreetmap.org/reverse?format=json&lat={lat}&lon={lon}&zoom=15&addressdetails=1",
            headers={"User-Agent": USER_AGENT, "Accept-Language": "en"},
            timeout=REQUEST_TIMEOUT,
        )
        if geo_res.ok:
            data = geo_res.json()
            address = data.get("address", {})
            parsed_area, _ = format_address_components(address, data.get("display_name", ""))
            if parsed_area:
                area_name = parsed_area
            if address.get("postcode"):
                postcode = address.get("postcode")
    except Exception as e:
        log.warn(f"Reverse geocode during IP detect failed: {e}")

    return GeolocationDetectResponse(
        coords=CoordsModel(latitude=lat, longitude=lon, accuracy=2500),
        areaName=area_name,
        city=city,
        state=state,
        country=country,
        postcode=postcode,
        source="ip",
        ip=ip_info.get("query") or client_ip,
    )


@router.get("/reverse", response_model=ReverseGeocodeResponse)
async def reverse_geocode(
    lat: float = Query(..., description="Latitude"),
    lon: float = Query(..., description="Longitude"),
) -> Any:
    """
    High-accuracy reverse geocoding with multi-provider failover.
    Converts exact GPS latitude and longitude into street and area names.
    """
    area_name = f"{lat:.4f}, {lon:.4f}"
    full_address = f"Location at ({lat:.4f}, {lon:.4f})"
    road = None
    neighbourhood = None
    suburb = None
    city = None
    state = None
    country = "India"
    postcode = None

    # Try Primary: Nominatim with server-side User-Agent
    try:
        res = requests.get(
            f"https://nominatim.openstreetmap.org/reverse?format=json&lat={lat}&lon={lon}&zoom=16&addressdetails=1",
            headers={"User-Agent": USER_AGENT, "Accept-Language": "en"},
            timeout=REQUEST_TIMEOUT,
        )
        if res.ok:
            data = res.json()
            address = data.get("address", {})
            road = address.get("road") or address.get("street")
            neighbourhood = address.get("neighbourhood")
            suburb = address.get("suburb") or address.get("residential")
            city = address.get("city") or address.get("town") or address.get("county")
            state = address.get("state")
            country = address.get("country") or "India"
            postcode = address.get("postcode")
            full_address = data.get("display_name", full_address)

            parsed_area, _ = format_address_components(address, full_address)
            if parsed_area:
                area_name = parsed_area

            return ReverseGeocodeResponse(
                areaName=area_name,
                fullAddress=full_address,
                road=road,
                neighbourhood=neighbourhood,
                suburb=suburb,
                city=city,
                state=state,
                country=country,
                postcode=postcode,
                latitude=lat,
                longitude=lon,
            )
    except Exception as e:
        log.warn(f"Nominatim reverse geocode failed: {e}")

    # Fallback Provider: BigDataCloud Free Client API
    try:
        bdc_url = f"https://api.bigdatacloud.net/data/reverse-geocode-client?latitude={lat}&longitude={lon}&localityLanguage=en"
        res = requests.get(bdc_url, timeout=REQUEST_TIMEOUT)
        if res.ok:
            data = res.json()
            locality = data.get("locality") or data.get("principalSubdivisionCode")
            city = data.get("city") or locality
            state = data.get("principalSubdivision")
            country = data.get("countryName") or "India"
            postcode = data.get("postcode")
            area_name = f"{locality}, {city}" if locality and locality != city else (city or f"{lat:.4f}, {lon:.4f}")
            full_address = f"{area_name}, {state}, {country}"

            return ReverseGeocodeResponse(
                areaName=area_name,
                fullAddress=full_address,
                road=None,
                neighbourhood=locality,
                suburb=locality,
                city=city,
                state=state,
                country=country,
                postcode=postcode,
                latitude=lat,
                longitude=lon,
            )
    except Exception as e:
        log.warn(f"BigDataCloud reverse geocode fallback failed: {e}")

    return ReverseGeocodeResponse(
        areaName=area_name,
        fullAddress=full_address,
        road=road,
        neighbourhood=neighbourhood,
        suburb=suburb,
        city=city,
        state=state,
        country=country,
        postcode=postcode,
        latitude=lat,
        longitude=lon,
    )


@router.get("/search")
async def search_places(
    q: str = Query(..., min_length=2, description="Place or locality name to search"),
    limit: int = Query(6, ge=1, le=15),
) -> list[dict[str, Any]]:
    """
    Real-time autocomplete search for locations, landmarks, cities, and pincodes.
    Uses Photon & OpenStreetMap geocoders.
    """
    clean_q = q.strip()
    if not clean_q:
        return []

    results = []

    # Try Photon (high-speed OSM search designed for autocomplete)
    try:
        photon_url = f"https://photon.komoot.io/api/?q={requests.utils.quote(clean_q)}&limit={limit}&lang=en"
        res = requests.get(photon_url, headers={"User-Agent": USER_AGENT}, timeout=REQUEST_TIMEOUT)
        if res.ok:
            data = res.json()
            features = data.get("features", [])
            for f in features:
                props = f.get("properties", {})
                geometry = f.get("geometry", {})
                coords = geometry.get("coordinates", [])
                if len(coords) >= 2:
                    lon, lat = coords[0], coords[1]
                    name = props.get("name") or clean_q
                    city = props.get("city") or props.get("district") or props.get("county") or ""
                    state = props.get("state") or ""
                    country = props.get("country") or "India"
                    postcode = props.get("postcode") or ""

                    display_parts = [p for p in [name, city, state, postcode, country] if p]
                    display_name = ", ".join(display_parts)

                    results.append({
                        "name": name,
                        "displayName": display_name,
                        "latitude": float(lat),
                        "longitude": float(lon),
                        "city": city,
                        "state": state,
                        "country": country,
                        "postcode": postcode,
                        "type": props.get("type", "locality"),
                    })
    except Exception as e:
        log.warn(f"Photon search failed: {e}")

    # Fallback to Nominatim search if Photon returns nothing
    if not results:
        try:
            nom_url = f"https://nominatim.openstreetmap.org/search?format=json&q={requests.utils.quote(clean_q)}&limit={limit}&addressdetails=1"
            res = requests.get(nom_url, headers={"User-Agent": USER_AGENT, "Accept-Language": "en"}, timeout=REQUEST_TIMEOUT)
            if res.ok:
                items = res.json()
                for item in items:
                    addr = item.get("address", {})
                    results.append({
                        "name": item.get("name") or clean_q,
                        "displayName": item.get("display_name"),
                        "latitude": float(item.get("lat")),
                        "longitude": float(item.get("lon")),
                        "city": addr.get("city") or addr.get("town") or addr.get("county") or "",
                        "state": addr.get("state") or "",
                        "country": addr.get("country") or "India",
                        "postcode": addr.get("postcode") or "",
                        "type": item.get("type", "locality"),
                    })
        except Exception as e:
            log.warn(f"Nominatim search failed: {e}")

    return results
