// src/services/geolocation.ts — Live Location Fetching & Geospatial Utilities
export interface Coordinates {
  latitude: number;
  longitude: number;
  accuracy?: number;
}

export interface GeolocationResult {
  coords: Coordinates;
  areaName?: string;
  source: 'gps' | 'fallback' | 'preset';
}

// Preset hub centroids for instant area switching
export const CHENNAI_HUBS: Record<string, Coordinates> = {
  'Anna Nagar, Chennai': { latitude: 13.0850, longitude: 80.2101 },
  'Guindy, Chennai': { latitude: 13.0067, longitude: 80.2025 },
  'Adyar, Chennai': { latitude: 13.0012, longitude: 80.2565 },
  'OMR / Perungudi, Chennai': { latitude: 12.9654, longitude: 80.2461 },
  'T. Nagar, Chennai': { latitude: 13.0418, longitude: 80.2341 },
  'Velachery, Chennai': { latitude: 12.9750, longitude: 80.2200 },
  'Tambaram, Chennai': { latitude: 12.9249, longitude: 80.1000 },
};

export const DEFAULT_COORDS: Coordinates = CHENNAI_HUBS['Anna Nagar, Chennai'];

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
 * Reverse geocodes coordinates to a human-readable area name using OpenStreetMap Nominatim
 * with a reliable fallback to nearest known hub.
 */
export async function reverseGeocode(coords: Coordinates): Promise<string> {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 3500);

    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=json&lat=${coords.latitude}&lon=${coords.longitude}&zoom=14&addressdetails=1`,
      {
        headers: { 'Accept-Language': 'en' },
        signal: controller.signal,
      }
    );
    clearTimeout(timeoutId);

    if (res.ok) {
      const data = await res.json();
      const addr = data.address || {};
      const suburb = addr.suburb || addr.neighbourhood || addr.residential || addr.road;
      const city = addr.city || addr.town || addr.county || 'Chennai';
      if (suburb) {
        return `${suburb}, ${city}`;
      }
      if (data.display_name) {
        const parts = data.display_name.split(',');
        return parts.slice(0, 2).join(',').trim();
      }
    }
  } catch {
    // Fall back to nearest hub
  }

  return findNearestHub(coords);
}

/**
 * Fetches user's current live location using HTML5 Geolocation API with high accuracy.
 */
export function fetchLiveLocation(): Promise<GeolocationResult> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !navigator.geolocation) {
      reject(new Error('Geolocation is not supported by your browser'));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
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
          });
        } catch {
          resolve({
            coords,
            areaName: findNearestHub(coords),
            source: 'gps',
          });
        }
      },
      (err) => {
        let msg = 'Unable to fetch your location';
        if (err.code === err.PERMISSION_DENIED) {
          msg = 'Location access was denied. Please allow location permissions in your browser.';
        } else if (err.code === err.TIMEOUT) {
          msg = 'Location request timed out. Please try again.';
        }
        reject(new Error(msg));
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 30000,
      }
    );
  });
}

/**
 * Starts continuous real-time GPS tracking using navigator.geolocation.watchPosition.
 * Returns an unwatch callback function to stop tracking when unmounted.
 */
export function watchLiveLocation(
  onUpdate: (coords: Coordinates) => void,
  onError?: (err: Error) => void
): () => void {
  if (typeof window === 'undefined' || !navigator.geolocation) {
    onError?.(new Error('Geolocation is not supported by your browser'));
    return () => {};
  }

  const watchId = navigator.geolocation.watchPosition(
    (pos) => {
      onUpdate({
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
        accuracy: pos.coords.accuracy,
      });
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
      maximumAge: 3000,
      timeout: 10000,
    }
  );

  return () => {
    navigator.geolocation.clearWatch(watchId);
  };
}

