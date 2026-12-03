// src/services/geolocation.ts — High-Accuracy Real-Time Geolocation Engine
import { api } from './api';

export interface Coordinates {
  latitude: number;
  longitude: number;
  accuracy?: number;
}

export interface GeolocationResult {
  coords: Coordinates;
  areaName: string;
  city?: string;
  state?: string;
  country?: string;
  postcode?: string;
  source: 'gps' | 'ip' | 'preset' | 'search' | 'saved';
  accuracyMeters?: number;
}

export interface PlaceSearchResult {
  name: string;
  displayName: string;
  latitude: number;
  longitude: number;
  city?: string;
  state?: string;
  country?: string;
  postcode?: string;
  type?: string;
}

// Preset hub centroids for instant area switching & testing
export const CHENNAI_HUBS: Record<string, Coordinates> = {
  'Anna Nagar, Chennai': { latitude: 13.0850, longitude: 80.2101 },
  'Guindy, Chennai': { latitude: 13.0067, longitude: 80.2025 },
  'Adyar, Chennai': { latitude: 13.0012, longitude: 80.2565 },
  'OMR / Perungudi, Chennai': { latitude: 12.9654, longitude: 80.2461 },
  'T. Nagar, Chennai': { latitude: 13.0418, longitude: 80.2341 },
  'Velachery, Chennai': { latitude: 12.9750, longitude: 80.2200 },
  'Tambaram, Chennai': { latitude: 12.9249, longitude: 80.1000 },
  'Royapuram / Central, Chennai': { latitude: 13.0895, longitude: 80.2739 },
};

  // Default viewport fallback (map camera only when user has not shared GPS/selected location)
export const MAP_DEFAULT_CENTER: Coordinates = { latitude: 20.5937, longitude: 78.9629 };
export const DEFAULT_COORDS: Coordinates = MAP_DEFAULT_CENTER;

const STORAGE_KEYS = {
  COORDS: 'fuelslot_user_coords_v2',
  AREA_NAME: 'fuelslot_user_areaname_v2',
  SOURCE: 'fuelslot_user_source_v2',
};

/**
 * Persists the user's active geographic position and area title to localStorage.
 */
export function saveLocation(result: GeolocationResult): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEYS.COORDS, JSON.stringify(result.coords));
    localStorage.setItem(STORAGE_KEYS.AREA_NAME, result.areaName);
    localStorage.setItem(STORAGE_KEYS.SOURCE, result.source);
  } catch (err) {
    console.warn('[Geolocation] Failed to save location cache', err);
  }
}

/**
 * Retrieves the cached user location from previous sessions.
 */
export function getSavedLocation(): GeolocationResult | null {
  if (typeof window === 'undefined') return null;
  try {
    const rawCoords = localStorage.getItem(STORAGE_KEYS.COORDS);
    const areaName = localStorage.getItem(STORAGE_KEYS.AREA_NAME);
    const source = (localStorage.getItem(STORAGE_KEYS.SOURCE) as any) || 'saved';

    if (rawCoords && areaName) {
      const coords = JSON.parse(rawCoords) as Coordinates;
      if (coords.latitude && coords.longitude) {
        return { coords, areaName, source };
      }
    }
  } catch {
    // Ignore invalid JSON
  }
  return null;
}

/**
 * Calculates great-circle distance between two points in kilometers (Haversine formula).
 */
export function calculateDistance(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371; // Earth radius in km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const distance = R * c;
  return Number(distance.toFixed(1));
}

/**
 * Finds the nearest named hub for a given coordinate pair.
 */
export function findNearestHub(coords: Coordinates): string {
  let nearestHub = 'Anna Nagar, Chennai';
  let minDistance = Infinity;

  Object.entries(CHENNAI_HUBS).forEach(([hubName, hubCoords]) => {
    const dist = calculateDistance(coords.latitude, coords.longitude, hubCoords.latitude, hubCoords.longitude);
    if (dist < minDistance) {
      minDistance = dist;
      nearestHub = hubName;
    }
  });

  return nearestHub;
}

/**
 * High-precision reverse geocoding with multi-tier failover:
 * 1. Internal Backend Proxy `/api/geolocation/reverse`
 * 2. Client-side Nominatim with AbortController
 * 3. Client-side BigDataCloud reverse geocode client
 * 4. Coordinate string fallback
 */
export async function reverseGeocode(coords: Coordinates): Promise<string> {
  // Tier 1: Backend Reverse Geocode Proxy
  try {
    const data = await api.reverseGeocode(coords.latitude, coords.longitude);
    if (data?.areaName) {
      return data.areaName;
    }
  } catch (err) {
    console.debug('[Geolocation] Backend reverse geocode skipped, falling back to direct provider:', err);
  }

  // Tier 2: Direct Nominatim Fetch
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 4500);

    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=json&lat=${coords.latitude}&lon=${coords.longitude}&zoom=15&addressdetails=1`,
      {
        headers: { 'Accept-Language': 'en' },
        signal: controller.signal,
      }
    );
    clearTimeout(timeoutId);

    if (res.ok) {
      const data = await res.json();
      const addr = data.address || {};
      const road = addr.road || addr.pedestrian || addr.street;
      const suburb = addr.suburb || addr.neighbourhood || addr.residential || addr.quarter;
      const city = addr.city || addr.town || addr.municipality || addr.county;

      const parts = [road, suburb, city].filter(Boolean);
      if (parts.length > 0) {
        return parts.slice(0, 2).join(', ');
      }
      if (data.display_name) {
        return data.display_name.split(',').slice(0, 2).join(', ').trim();
      }
    }
  } catch {
    // Fall back to Tier 3
  }

  // Tier 3: BigDataCloud Reverse Geocode Client
  try {
    const bdcRes = await fetch(
      `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${coords.latitude}&longitude=${coords.longitude}&localityLanguage=en`
    );
    if (bdcRes.ok) {
      const bdcData = await bdcRes.json();
      const locality = bdcData.locality || bdcData.principalSubdivisionCode;
      const city = bdcData.city || locality;
      if (locality && city) {
        return locality !== city ? `${locality}, ${city}` : city;
      }
    }
  } catch {
    // Fall back to nearest known hub or coordinate string
  }

  // Tier 4: Nearest Hub or GPS Coordinates
  const nearest = findNearestHub(coords);
  const dist = calculateDistance(coords.latitude, coords.longitude, CHENNAI_HUBS[nearest].latitude, CHENNAI_HUBS[nearest].longitude);
  if (dist <= 8.0) {
    return nearest;
  }

  return `GPS (${coords.latitude.toFixed(4)}, ${coords.longitude.toFixed(4)})`;
}

/**
 * Fetches user's current live location using a real-time, multi-tiered detection pipeline:
 * 1. Real Device GPS (HTML5 Geolocation API with high accuracy)
 * 2. Network IP Geolocation (/api/geolocation/detect)
 * 3. Cached / Saved Location from previous session
 * 4. Resilient Default
 */
export async function fetchLiveLocation(): Promise<GeolocationResult> {
  // ─── TIER 1: Real Device Hardware GPS ───
  let lastErrorMsg = 'Location unavailable. Allow browser GPS permission or enter your locality manually.';
  if (typeof window !== 'undefined' && navigator.geolocation) {
    try {
      const gpsResult = await new Promise<GeolocationResult>((resolve, reject) => {
        const timeout = setTimeout(() => {
          reject(new Error('GPS timeout'));
        }, 7000);

        navigator.geolocation.getCurrentPosition(
          async (pos) => {
            clearTimeout(timeout);
            const coords: Coordinates = {
              latitude: pos.coords.latitude,
              longitude: pos.coords.longitude,
              accuracy: pos.coords.accuracy,
            };

            try {
              const areaName = await reverseGeocode(coords);
              resolve({
                coords,
                areaName,
                source: 'gps',
                accuracyMeters: Math.round(pos.coords.accuracy || 15),
              });
            } catch {
              resolve({
                coords,
                areaName: `GPS (${coords.latitude.toFixed(4)}, ${coords.longitude.toFixed(4)})`,
                source: 'gps',
                accuracyMeters: Math.round(pos.coords.accuracy || 15),
              });
            }
          },
          (err) => {
            clearTimeout(timeout);
            let message = 'Unable to retrieve your device GPS location.';
            if (err.code === err.PERMISSION_DENIED) {
              message = 'Location permission denied. Enable browser GPS or enter your locality manually.';
            } else if (err.code === err.POSITION_UNAVAILABLE) {
              message = 'GPS position is currently unavailable. Please enter your location manually.';
            } else if (err.code === err.TIMEOUT) {
              message = 'GPS location request timed out. Try again or search manually.';
            }
            reject(new Error(message));
          },
          {
            enableHighAccuracy: true,
            timeout: 8000,
            maximumAge: 0,
          }
        );
      });

      saveLocation(gpsResult);
      return gpsResult;
    } catch (gpsError: any) {
      lastErrorMsg = gpsError?.message || 'Unable to fetch GPS location.';
    }
  }

  // ─── TIER 2: Live Network IP Geolocation (when browser geolocation API missing or GPS unavailable) ───
  try {
    const ipData = await api.detectLocation();
    if (ipData?.coords?.latitude && ipData?.coords?.longitude) {
      const result: GeolocationResult = {
        coords: {
          latitude: ipData.coords.latitude,
          longitude: ipData.coords.longitude,
          accuracy: ipData.coords.accuracy || 2000,
        },
        areaName: ipData.areaName || [ipData.city, ipData.state].filter(Boolean).join(', ') || 'Approximate Location',
        city: ipData.city,
        state: ipData.state,
        country: ipData.country,
        postcode: ipData.postcode,
        source: 'ip',
        accuracyMeters: Math.round(ipData.coords.accuracy || 2000),
      };

      saveLocation(result);
      return result;
    }
  } catch (ipErr: any) {
    lastErrorMsg = ipErr?.message || lastErrorMsg;
  }

  // ─── TIER 3: Local Cached Location (explicitly selected/saved earlier) ───
  const cached = getSavedLocation();
  if (cached) {
    return cached;
  }

  // Never silently fabricate a default Chennai location — raise explicit error for manual selection
  throw new Error(lastErrorMsg);
}

/**
 * Continuous real-time GPS tracking using navigator.geolocation.watchPosition.
 * Calls onUpdate on every physical device coordinate movement.
 */
export function watchLiveLocation(
  onUpdate: (result: GeolocationResult) => void,
  onError?: (err: Error) => void
): () => void {
  if (typeof window === 'undefined' || !navigator.geolocation) {
    onError?.(new Error('Geolocation is not supported by your browser'));
    return () => {};
  }

  let lastLat = 0;
  let lastLon = 0;

  const watchId = navigator.geolocation.watchPosition(
    async (pos) => {
      const coords: Coordinates = {
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
        accuracy: pos.coords.accuracy,
      };

      // Throttle reverse geocoding if movement is less than 50 meters
      const movedDist = calculateDistance(lastLat, lastLon, coords.latitude, coords.longitude);
      lastLat = coords.latitude;
      lastLon = coords.longitude;

      let areaName = `GPS (${coords.latitude.toFixed(4)}, ${coords.longitude.toFixed(4)})`;
      if (movedDist > 0.05) {
        try {
          areaName = await reverseGeocode(coords);
        } catch {
          // Keep coordinate label
        }
      }

      const res: GeolocationResult = {
        coords,
        areaName,
        source: 'gps',
        accuracyMeters: Math.round(pos.coords.accuracy || 10),
      };

      saveLocation(res);
      onUpdate(res);
    },
    (err) => {
      let msg = 'Live GPS update failed';
      if (err.code === err.PERMISSION_DENIED) {
        msg = 'Location permission was denied. Please enable GPS in your browser.';
      } else if (err.code === err.TIMEOUT) {
        msg = 'Live GPS signal timed out.';
      }
      onError?.(new Error(msg));
    },
    {
      enableHighAccuracy: true,
      maximumAge: 2000,
      timeout: 10000,
    }
  );

  return () => {
    navigator.geolocation.clearWatch(watchId);
  };
}

/**
 * Searches places live with real-time autocompletion via backend geocoder.
 */
export async function searchLocations(query: string, limit = 6): Promise<PlaceSearchResult[]> {
  if (!query || query.trim().length < 2) return [];
  try {
    return await api.searchPlaces(query, limit);
  } catch (err) {
    console.warn('[Geolocation] Place search failed:', err);
    return [];
  }
}

/**
 * Generates an official Google Maps turn-by-turn navigation URL with origin and destination coordinates.
 */
export function getDirectionsUrl(
  from: Coordinates,
  to: Coordinates,
  _destinationName?: string
): string {
  const destParam = `${to.latitude},${to.longitude}`;
  const originParam = `${from.latitude},${from.longitude}`;
  return `https://www.google.com/maps/dir/?api=1&origin=${originParam}&destination=${destParam}&travelmode=driving`;
}
