// src/components/customer/PumpRadarMap.tsx — Official Google Maps + Resilient Leaflet Fallback
import React, { useEffect, useRef, useState, useMemo, useCallback } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  MapPin,
  Star,
  Compass,
  Navigation,
  Search,
  ChevronRight,
  X,
  Route,
  Play,
  Square,
  Maximize2,
  Minimize2,
  Activity,
  Filter,
  RefreshCw,
  AlertCircle,
} from 'lucide-react';
import { PumpStation, FuelType, FuelPriceItem } from '../../types';
import { api } from '../../services/api';
import { Button } from '../common/Button';
import {
  fetchLiveLocation,
  watchLiveLocation,
  calculateDistance,
  Coordinates,
  CHENNAI_HUBS,
  MAP_DEFAULT_CENTER,
} from '../../services/geolocation';

declare const google: any;

export type RadiusFilterOption = '2km' | '3km' | '5km' | '10km' | '15km' | 'all';

export interface StationDiscoveryDiagnostics {
  googlePlaces?: { status: string; count: number; message: string };
  openStreetMap?: { status: string; count: number; message: string };
  degraded?: boolean;
  cached?: boolean;
  summary?: string;
}

interface PumpRadarMapProps {
  pumps: PumpStation[];
  selectedPumpId?: string | null;
  onSelectPump: (id: string) => void;
  onProceedToBooking?: (pump: PumpStation) => void;
  currentLocation?: string;
  userCoords?: Coordinates;
  onLocationChange?: (locationName: string, coords?: Coordinates) => void;
  radiusFilter?: RadiusFilterOption;
  onRadiusChange?: (radius: RadiusFilterOption) => void;
  discoveryDiagnostics?: StationDiscoveryDiagnostics | null;
  discoveryError?: string | null;
  isLoadingStations?: boolean;
  onRefreshStations?: () => void;
  onClaimStation?: (pump: PumpStation) => void;
}

// Brand color themes for stations
const BRAND_COLORS: Record<string, { bg: string; border: string; text: string; label: string; pinBg: string; ringColor: string }> = {
  HP: {
    bg: '#1E40AF',
    border: '#1D4ED8',
    text: '#FFFFFF',
    label: 'HP',
    pinBg: '#2563EB',
    ringColor: 'rgba(37, 99, 235, 0.4)',
  },
  IndianOil: {
    bg: '#EA580C',
    border: '#C2410C',
    text: '#FFFFFF',
    label: 'IOCL',
    pinBg: '#F97316',
    ringColor: 'rgba(249, 115, 22, 0.4)',
  },
  'Bharat Petroleum': {
    bg: '#CA8A04',
    border: '#A16207',
    text: '#FFFFFF',
    label: 'BPCL',
    pinBg: '#EAB308',
    ringColor: 'rgba(234, 179, 8, 0.4)',
  },
  Shell: {
    bg: '#DC2626',
    border: '#B91C1C',
    text: '#FFFFFF',
    label: 'SHELL',
    pinBg: '#EF4444',
    ringColor: 'rgba(239, 68, 68, 0.4)',
  },
  Independent: {
    bg: '#475569',
    border: '#334155',
    text: '#FFFFFF',
    label: 'FUEL',
    pinBg: '#64748B',
    ringColor: 'rgba(100, 116, 139, 0.35)',
  },
};

type MapEngineType = 'google' | 'leaflet';
type MapLayerType = 'streets' | 'satellite' | 'osm';

const TILE_LAYERS: Record<MapLayerType, { name: string; url: string; maxZoom: number; subdomains?: string }> = {
  streets: {
    name: 'Street View',
    url: 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',
    maxZoom: 19,
    subdomains: 'abcd',
  },
  satellite: {
    name: 'Satellite View',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    maxZoom: 18,
  },
  osm: {
    name: 'OpenStreetMap',
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    maxZoom: 19,
  },
};

export const PumpRadarMap: React.FC<PumpRadarMapProps> = ({
  pumps,
  selectedPumpId,
  onSelectPump,
  onProceedToBooking,
  currentLocation: initialLocation = 'Current Location',
  userCoords: propUserCoords,
  onLocationChange,
  radiusFilter: propRadiusFilter,
  onRadiusChange,
  discoveryDiagnostics,
  discoveryError,
  isLoadingStations = false,
  onRefreshStations,
  onClaimStation,
}) => {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  
  // Google Maps References
  const googleMapRef = useRef<any>(null);
  const googleMarkersRef = useRef<any[]>([]);
  const googleUserMarkerRef = useRef<any>(null);
  const googleCircleRef = useRef<any>(null);
  const googleDirectionsRendererRef = useRef<any>(null);
  const googlePolylineRef = useRef<any>(null);
  const googleTrafficLayerRef = useRef<any>(null);
  const infoWindowRef = useRef<any>(null);

  // Leaflet References
  const leafletMapRef = useRef<L.Map | null>(null);
  const baseTileLayerRef = useRef<L.TileLayer | null>(null);
  const satelliteLabelsLayerRef = useRef<L.TileLayer | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const userMarkerLayerRef = useRef<L.LayerGroup | null>(null);
  const routeLayerRef = useRef<L.LayerGroup | null>(null);
  const simMarkerRef = useRef<any>(null);
  const simulationTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Active Station & Filtering State
  const [activePumpId, setActivePumpId] = useState<string>(selectedPumpId || pumps[0]?.id || '');
  const [prevSelectedPumpId, setPrevSelectedPumpId] = useState(selectedPumpId);
  if (selectedPumpId && selectedPumpId !== prevSelectedPumpId) {
    setPrevSelectedPumpId(selectedPumpId);
    setActivePumpId(selectedPumpId);
  }

  const [searchQuery, setSearchQuery] = useState('');
  const [fuelFilter, setFuelFilter] = useState<FuelType | 'all'>('all');
  const [brandFilter, setBrandFilter] = useState<string>('ALL');
  const [onlyOpen, setOnlyOpen] = useState(false);
  const [internalRadiusFilter, setInternalRadiusFilter] = useState<RadiusFilterOption>('5km');
  const radiusFilter = propRadiusFilter ?? internalRadiusFilter;
  const setRadiusFilter = useCallback(
    (next: RadiusFilterOption) => {
      if (onRadiusChange) onRadiusChange(next);
      else setInternalRadiusFilter(next);
    },
    [onRadiusChange]
  );
  const [googleAuthError, setGoogleAuthError] = useState<string | null>(null);

  // Engine & Layer State
  const [engine, setEngine] = useState<MapEngineType>(() => {
    return typeof google !== 'undefined' && google.maps ? 'google' : 'leaflet';
  });
  const [activeLayer, setActiveLayer] = useState<MapLayerType>('streets');
  const [showTraffic, setShowTraffic] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);

  const activeLayerRef = useRef(activeLayer);
  const showTrafficRef = useRef(showTraffic);
  const initialCenterRef = useRef({
    latitude: selectedPumpId ? (pumps.find(p => p.id === selectedPumpId)?.latitude || (propUserCoords?.latitude || MAP_DEFAULT_CENTER.latitude)) : (propUserCoords?.latitude || MAP_DEFAULT_CENTER.latitude),
    longitude: selectedPumpId ? (pumps.find(p => p.id === selectedPumpId)?.longitude || (propUserCoords?.longitude || MAP_DEFAULT_CENTER.longitude)) : (propUserCoords?.longitude || MAP_DEFAULT_CENTER.longitude),
  });

  useEffect(() => {
    activeLayerRef.current = activeLayer;
  }, [activeLayer]);

  useEffect(() => {
    showTrafficRef.current = showTraffic;
  }, [showTraffic]);

  // Real-Time GPS & Navigation State
  const [userCoords, setUserCoords] = useState<Coordinates | undefined>(propUserCoords);
  const [gpsAccuracyMeters, setGpsAccuracyMeters] = useState<number | undefined>(propUserCoords?.accuracy ? Math.round(propUserCoords.accuracy) : undefined);
  const [isLocating, setIsLocating] = useState(false);
  const [isRealtimeTracking, setIsRealtimeTracking] = useState(!!propUserCoords);
  const [followUser, setFollowUser] = useState(false);
  const [locationName, setLocationName] = useState(initialLocation);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [isSimulatingDrive, setIsSimulatingDrive] = useState(false);
  const [selectedHub, setSelectedHub] = useState<string>('');
  const isOwnerAccount = api.getStoredUser()?.role === 'owner';

  useEffect(() => {
    if (!isOwnerAccount || !onClaimStation) return;
    const handleClaimEvent = (e: Event) => {
      const pumpId = (e as CustomEvent<string>).detail;
      const target = pumps.find((p) => p.id === pumpId);
      if (target) onClaimStation(target);
    };
    window.addEventListener('fs-claim-pump', handleClaimEvent as EventListener);
    return () => window.removeEventListener('fs-claim-pump', handleClaimEvent as EventListener);
  }, [isOwnerAccount, onClaimStation, pumps]);

  useEffect(() => {
    if (propUserCoords) {
      setUserCoords(propUserCoords);
    }
  }, [propUserCoords]);

  useEffect(() => {
    if (initialLocation) {
      setLocationName(initialLocation);
    }
  }, [initialLocation]);

  // Dynamic Prices
  const [stationPrices, setStationPrices] = useState<FuelPriceItem[]>([]);

  // Selected pump details
  const selectedPump = useMemo(() => {
    return pumps.find((p) => p.id === activePumpId) || pumps[0] || null;
  }, [pumps, activePumpId]);

  // Compute dynamic distance from userCoords in real time
  const pumpsWithDynamicDistance = useMemo(() => {
    return pumps.map((p) => {
      if (p.latitude && p.longitude && userCoords) {
        const dist = calculateDistance(userCoords.latitude, userCoords.longitude, p.latitude, p.longitude);
        return { ...p, distanceKm: dist };
      }
      return p;
    });
  }, [pumps, userCoords]);

  // Estimated driving time to selected station (assuming 25 km/h urban Chennai traffic)
  const estimatedDriveMinutes = useMemo(() => {
    if (!selectedPump?.latitude || !selectedPump?.longitude || !userCoords) return 5;
    const dist = calculateDistance(userCoords.latitude, userCoords.longitude, selectedPump.latitude, selectedPump.longitude);
    return Math.max(1, Math.round((dist / 25) * 60));
  }, [userCoords, selectedPump]);

  // Filtered stations based on search, fuel, and brand
  const filteredPumps = useMemo(() => {
    return pumpsWithDynamicDistance
      .filter((p) => {
        const matchesQuery =
          p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
          p.area.toLowerCase().includes(searchQuery.toLowerCase()) ||
          p.brand.toLowerCase().includes(searchQuery.toLowerCase());
        const matchesFuel = fuelFilter === 'all' || (p.fuels || []).includes(fuelFilter);
        const matchesBrand = brandFilter === 'ALL' || p.brand === brandFilter;
        const matchesOpen = !onlyOpen || p.isOpen === true;
        return matchesQuery && matchesFuel && matchesBrand && matchesOpen;
      })
      .sort((a, b) => (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999));
  }, [pumpsWithDynamicDistance, searchQuery, fuelFilter, brandFilter, onlyOpen]);

  const stationsWithin2km = useMemo(() => {
    return pumpsWithDynamicDistance.filter((p) => (p.distanceKm ?? 9999) <= 2.0);
  }, [pumpsWithDynamicDistance]);

  const stationsWithin3km = useMemo(() => {
    return pumpsWithDynamicDistance.filter((p) => (p.distanceKm ?? 9999) <= 3.0);
  }, [pumpsWithDynamicDistance]);

  const stationsWithin5km = useMemo(() => {
    return pumpsWithDynamicDistance.filter((p) => (p.distanceKm ?? 9999) <= 5.0);
  }, [pumpsWithDynamicDistance]);

  const stationsWithin10km = useMemo(() => {
    return pumpsWithDynamicDistance.filter((p) => (p.distanceKm ?? 9999) <= 10.0);
  }, [pumpsWithDynamicDistance]);

  const stationsWithin15km = useMemo(() => {
    return pumpsWithDynamicDistance.filter((p) => (p.distanceKm ?? 9999) <= 15.0);
  }, [pumpsWithDynamicDistance]);

  const sidebarPumps = useMemo(() => {
    return filteredPumps.filter((p) => {
      const dist = p.distanceKm ?? 9999;
      if (radiusFilter === '2km') return dist <= 2.0;
      if (radiusFilter === '3km') return dist <= 3.0;
      if (radiusFilter === '5km') return dist <= 5.0;
      if (radiusFilter === '10km') return dist <= 10.0;
      if (radiusFilter === '15km') return dist <= 15.0;
      return true;
    });
  }, [filteredPumps, radiusFilter]);

  // Fetch prices for selected station
  useEffect(() => {
    if (!selectedPump?.id) return;
    let isMounted = true;
    api
      .getPumpFuelPrices(selectedPump.id)
      .then((res) => {
        if (isMounted && res && Array.isArray(res.prices)) {
          setStationPrices(res.prices);
        }
      })
      .catch(() => {});

    return () => {
      isMounted = false;
    };
  }, [selectedPump?.id]);

  // Check if Google Maps is loaded asynchronously & handle Google Maps auth failure
  useEffect(() => {
    (window as any).gm_authFailure = () => {
      setGoogleAuthError('Google Maps JS SDK authentication or billing error — check VITE_GOOGLE_MAPS_API_KEY restrictions.');
    };
    if (typeof google !== 'undefined' && google.maps && engine !== 'google') {
      const timer = setTimeout(() => setEngine('google'), 0);
      return () => clearTimeout(timer);
    }
  }, [engine]);

  // ─── Initialize Map (Google Maps or Leaflet) ──────────────────
  useEffect(() => {
    if (!mapContainerRef.current) return;

    const initialLat = initialCenterRef.current.latitude;
    const initialLng = initialCenterRef.current.longitude;
    const currentLayer = activeLayerRef.current;
    const isTraffic = showTrafficRef.current;

    if (engine === 'google' && typeof google !== 'undefined' && google.maps) {
      try {
        // Destroy leaflet if it was mounted
        if (leafletMapRef.current) {
          leafletMapRef.current.remove();
          leafletMapRef.current = null;
        }

        const mapOptions = {
          center: { lat: initialLat, lng: initialLng },
          zoom: 13,
          mapTypeId: currentLayer === 'satellite' ? google.maps.MapTypeId.HYBRID : google.maps.MapTypeId.ROADMAP,
          disableDefaultUI: false,
          zoomControl: true,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: false,
        };

        const gMap = new google.maps.Map(mapContainerRef.current, mapOptions);
        googleMapRef.current = gMap;

        // InfoWindow
        infoWindowRef.current = new google.maps.InfoWindow();

        // Directions Renderer
        googleDirectionsRendererRef.current = new google.maps.DirectionsRenderer({
          map: gMap,
          suppressMarkers: true,
          polylineOptions: {
            strokeColor: '#2563EB',
            strokeWeight: 4,
            strokeOpacity: 0.85,
          },
        });

        // Traffic Layer
        googleTrafficLayerRef.current = new google.maps.TrafficLayer();
        if (isTraffic) {
          googleTrafficLayerRef.current.setMap(gMap);
        }

        return () => {
          if (simulationTimerRef.current) clearInterval(simulationTimerRef.current);
          googleMapRef.current = null;
        };
      } catch (e) {
        console.warn('Google Maps initialization failed, switching to resilient Leaflet engine', e);
        const timer = setTimeout(() => setEngine('leaflet'), 0);
        return () => clearTimeout(timer);
      }
    }

    // Leaflet Fallback / Engine
    if (engine === 'leaflet') {
      const map = L.map(mapContainerRef.current, {
        center: [initialLat, initialLng],
        zoom: 13,
        zoomControl: false,
        attributionControl: false,
      });

      const baseLayer = L.tileLayer(TILE_LAYERS[currentLayer].url, {
        maxZoom: TILE_LAYERS[currentLayer].maxZoom,
        subdomains: TILE_LAYERS[currentLayer].subdomains || 'abc',
      }).addTo(map);

      baseTileLayerRef.current = baseLayer;
      routeLayerRef.current = L.layerGroup().addTo(map);
      markersLayerRef.current = L.layerGroup().addTo(map);
      userMarkerLayerRef.current = L.layerGroup().addTo(map);

      leafletMapRef.current = map;

      const timer = setTimeout(() => map.invalidateSize(), 200);

      return () => {
        clearTimeout(timer);
        if (simulationTimerRef.current) clearInterval(simulationTimerRef.current);
        map.remove();
        leafletMapRef.current = null;
      };
    }
  }, [engine]);

  // ─── Toggle Google Traffic Layer ──────────────────────────────
  const handleToggleTraffic = useCallback(() => {
    const next = !showTraffic;
    setShowTraffic(next);
    if (googleTrafficLayerRef.current && googleMapRef.current) {
      googleTrafficLayerRef.current.setMap(next ? googleMapRef.current : null);
    }
  }, [showTraffic]);

  // ─── Switch Map Tile Layer / Type ─────────────────────────────
  const handleSwitchLayer = useCallback((layerType: MapLayerType) => {
    setActiveLayer(layerType);

    if (engine === 'google' && googleMapRef.current && typeof google !== 'undefined') {
      if (layerType === 'satellite') {
        googleMapRef.current.setMapTypeId(google.maps.MapTypeId.HYBRID);
      } else if (layerType === 'osm') {
        googleMapRef.current.setMapTypeId(google.maps.MapTypeId.TERRAIN);
      } else {
        googleMapRef.current.setMapTypeId(google.maps.MapTypeId.ROADMAP);
      }
      return;
    }

    if (engine === 'leaflet' && leafletMapRef.current) {
      const map = leafletMapRef.current;
      if (baseTileLayerRef.current && map.hasLayer(baseTileLayerRef.current)) {
        map.removeLayer(baseTileLayerRef.current);
      }
      if (satelliteLabelsLayerRef.current && map.hasLayer(satelliteLabelsLayerRef.current)) {
        map.removeLayer(satelliteLabelsLayerRef.current);
        satelliteLabelsLayerRef.current = null;
      }

      const cfg = TILE_LAYERS[layerType];
      const newBase = L.tileLayer(cfg.url, {
        maxZoom: cfg.maxZoom,
        subdomains: cfg.subdomains || 'abc',
      }).addTo(map);

      baseTileLayerRef.current = newBase;

      if (layerType === 'satellite') {
        const labels = L.tileLayer(
          'https://{s}.basemaps.cartocdn.com/rastertiles/voyager_only_labels/{z}/{x}/{y}{r}.png',
          { maxZoom: 19, subdomains: 'abcd', opacity: 0.9 }
        ).addTo(map);
        satelliteLabelsLayerRef.current = labels;
      }
    }
  }, [engine]);

  // Invalidate map size on sidebar toggle or fullscreen toggle
  useEffect(() => {
    if (engine === 'google' && googleMapRef.current && typeof google !== 'undefined') {
      google.maps.event.trigger(googleMapRef.current, 'resize');
    } else if (leafletMapRef.current) {
      const t = setTimeout(() => leafletMapRef.current?.invalidateSize(), 200);
      return () => clearTimeout(t);
    }
  }, [sidebarOpen, isFullscreen, engine]);

  // ─── Real-Time GPS Location Watcher Effect ───────────────────
  useEffect(() => {
    if (!isRealtimeTracking) return;

    const unwatch = watchLiveLocation(
      (res) => {
        const newCoords = res.coords;
        setUserCoords(newCoords);
        if (res.areaName) {
          setLocationName(res.areaName);
        }
        if (followUser) {
          if (engine === 'google' && googleMapRef.current) {
            googleMapRef.current.panTo({ lat: newCoords.latitude, lng: newCoords.longitude });
          } else if (leafletMapRef.current) {
            leafletMapRef.current.panTo([newCoords.latitude, newCoords.longitude], {
              animate: true,
              duration: 0.8,
            });
          }
        }
      },
      (err) => {
        setLocationError(err.message);
      }
    );

    return () => {
      unwatch();
    };
  }, [isRealtimeTracking, followUser, engine]);

  // ─── Render Live User Marker ──────────────────────────────────
  useEffect(() => {
    if (!userCoords) return;

    if (engine === 'google' && googleMapRef.current && typeof google !== 'undefined') {
      if (googleUserMarkerRef.current) {
        googleUserMarkerRef.current.setMap(null);
      }
      if (googleCircleRef.current) {
        googleCircleRef.current.setMap(null);
        googleCircleRef.current = null;
      }

      // Radius circle overlay (only when a specific radius is active)
      const radiusMeters =
        radiusFilter === '2km'
          ? 2000
          : radiusFilter === '3km'
          ? 3000
          : radiusFilter === '5km'
          ? 5000
          : radiusFilter === '10km'
          ? 10000
          : radiusFilter === '15km'
          ? 15000
          : 0;
      if (radiusMeters > 0) {
        const circle = new google.maps.Circle({
          strokeColor: '#2563EB',
          strokeOpacity: 0.85,
          strokeWeight: 2,
          fillColor: '#3B82F6',
          fillOpacity: 0.12,
          map: googleMapRef.current,
          center: { lat: userCoords.latitude, lng: userCoords.longitude },
          radius: radiusMeters,
        });
        googleCircleRef.current = circle;
      }

      const userMarker = new google.maps.Marker({
        position: { lat: userCoords.latitude, lng: userCoords.longitude },
        map: googleMapRef.current,
        title: `Your Location: ${locationName} (${radiusFilter === 'all' ? 'All Areas' : radiusFilter + ' Express Zone'})`,
        zIndex: 1000,
        icon: {
          path: google.maps.SymbolPath.CIRCLE,
          scale: 8,
          fillColor: '#2563EB',
          fillOpacity: 1,
          strokeColor: '#FFFFFF',
          strokeWeight: 3,
        },
      });

      googleUserMarkerRef.current = userMarker;
      return;
    }

    if (engine === 'leaflet' && leafletMapRef.current && userMarkerLayerRef.current) {
      userMarkerLayerRef.current.clearLayers();

      // Draw dynamic radius circle overlay
      const radiusMeters =
        radiusFilter === '2km'
          ? 2000
          : radiusFilter === '3km'
          ? 3000
          : radiusFilter === '5km'
          ? 5000
          : radiusFilter === '10km'
          ? 10000
          : radiusFilter === '15km'
          ? 15000
          : 0;
      if (radiusMeters > 0) {
        L.circle([userCoords.latitude, userCoords.longitude], {
          radius: radiusMeters,
          color: '#2563EB',
          weight: 2,
          opacity: 0.8,
          fillColor: '#3B82F6',
          fillOpacity: 0.12,
          dashArray: '6, 6',
        })
          .bindTooltip(`<b>${radiusFilter} Express Radius Zone</b><br/><span style="font-size:10px;color:#64748b;">${locationName}</span>`, {
            direction: 'center',
            className: 'shadow-xs text-xs font-semibold',
          })
          .addTo(userMarkerLayerRef.current);
      }

      const userHtml = `
        <div style="position: relative; width: 32px; height: 32px; display: flex; align-items: center; justify-content: center; pointer-events: none;">
          <div style="position: absolute; width: 36px; height: 36px; border-radius: 50%; background: rgba(59, 130, 246, 0.25); animation: ping 2s cubic-bezier(0, 0, 0.2, 1) infinite;"></div>
          <div style="position: absolute; width: 22px; height: 22px; border-radius: 50%; background: rgba(37, 99, 235, 0.35);"></div>
          <div style="width: 14px; height: 14px; border-radius: 50%; background: #2563EB; border: 2.5px solid #FFFFFF; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.3); z-index: 10;"></div>
        </div>
      `;

      const userIcon = L.divIcon({
        className: 'user-live-pin',
        html: userHtml,
        iconSize: [32, 32],
        iconAnchor: [16, 16],
      });

      L.marker([userCoords.latitude, userCoords.longitude], {
        icon: userIcon,
        zIndexOffset: 1000,
      })
        .bindTooltip(`<b>Your Live Location</b><br/><span style="font-size:11px;color:#64748b;">${locationName} (${radiusFilter === 'all' ? 'All Areas' : radiusFilter + ' Zone Active'})</span>`, {
          direction: 'top',
          offset: [0, -12],
          className: 'shadow-sm',
        })
        .addTo(userMarkerLayerRef.current);
    }
  }, [userCoords, locationName, engine, radiusFilter]);

  // ─── Render Turn-by-Turn Route ────────────────────────────────
  useEffect(() => {
    if (!userCoords || !selectedPump?.latitude || !selectedPump?.longitude) return;

    if (engine === 'google' && googleMapRef.current && typeof google !== 'undefined') {
      if (googleDirectionsRendererRef.current) {
        try {
          googleDirectionsRendererRef.current.setDirections({ routes: [] });
        } catch {}
      }
      if (googlePolylineRef.current) {
        googlePolylineRef.current.setMap(null);
      }
      googlePolylineRef.current = new google.maps.Polyline({
        path: [
          { lat: userCoords.latitude, lng: userCoords.longitude },
          { lat: selectedPump.latitude, lng: selectedPump.longitude },
        ],
        geodesic: true,
        strokeColor: '#2563EB',
        strokeOpacity: 0.85,
        strokeWeight: 4,
        map: googleMapRef.current,
      });
      return;
    }

    if (engine === 'leaflet' && leafletMapRef.current && routeLayerRef.current) {
      routeLayerRef.current.clearLayers();
      const userPoint: [number, number] = [userCoords.latitude, userCoords.longitude];
      const pumpPoint: [number, number] = [selectedPump.latitude, selectedPump.longitude];

      L.polyline([userPoint, pumpPoint], {
        color: '#2563EB',
        weight: 3.5,
        opacity: 0.85,
        dashArray: '8, 8',
      }).addTo(routeLayerRef.current);
    }
  }, [userCoords, selectedPump, engine]);

  // ─── Render Station Markers (Google Maps or Leaflet) ──────────
  useEffect(() => {
    if (engine === 'google' && googleMapRef.current && typeof google !== 'undefined') {
      // Clear existing Google markers
      googleMarkersRef.current.forEach((m) => m.setMap(null));
      googleMarkersRef.current = [];

      // Render synchronized station markers matching active filters & radius
      sidebarPumps.forEach((pump) => {
        if (!pump.latitude || !pump.longitude) return;
        const isExternal = pump.isPartner === false || pump.bookingAvailable === false || pump.approvalStatus === 'EXTERNAL';
        const brandStyle = BRAND_COLORS[pump.brand] || BRAND_COLORS.Independent;
        const isSelected = pump.id === activePumpId;
        const isNear5km = (pump.distanceKm ?? 9999) <= 5.0;

        const marker = new google.maps.Marker({
          position: { lat: pump.latitude, lng: pump.longitude },
          map: googleMapRef.current,
          title: `${pump.name} (${pump.distanceKm != null ? `${pump.distanceKm} km` : 'Distance N/A'}${isExternal ? ' · External Station' : isNear5km ? ' · Partner ≤5km' : ' · Partner'})`,
          zIndex: isSelected ? 500 : !isExternal && isNear5km ? 150 : isNear5km ? 90 : 10,
          label: {
            text: brandStyle.label,
            color: '#FFFFFF',
            fontSize: '10px',
            fontWeight: '900',
          },
          icon: {
            path: 'M 0,0 C -2,-20 -14,-20 -14,-32 A 14,14 0 1,1 14,-32 C 14,-20 2,-20 0,0 Z',
            fillColor: isExternal ? '#64748B' : brandStyle.pinBg,
            fillOpacity: 1,
            strokeColor: isExternal ? '#E2E8F0' : isNear5km ? '#10B981' : '#FFFFFF',
            strokeWeight: isNear5km && !isExternal ? 3 : 2,
            scale: isSelected ? 1.35 : isExternal ? 0.95 : isNear5km ? 1.15 : 1.05,
            labelOrigin: new google.maps.Point(0, -32),
          },
        });

        marker.addListener('click', () => {
          setActivePumpId(pump.id);
          onSelectPump(pump.id);

          const isExternal = pump.isPartner === false || pump.bookingAvailable === false || pump.approvalStatus === 'EXTERNAL';
          const statusLabel = pump.isOpen === true ? 'Open Now' : pump.isOpen === false ? 'Closed' : 'Hours N/A';
          const badgeHtml = isExternal
            ? '<span style="background: #F1F5F9; color: #475569; font-size: 9px; font-weight: 800; padding: 1px 6px; border-radius: 4px; border: 1px solid #CBD5E1;">External Station</span>'
            : (isNear5km ? '<span style="background: #ECFDF5; color: #059669; font-size: 9px; font-weight: 800; padding: 1px 6px; border-radius: 4px; border: 1px solid #A7F3D0;">Partner · ≤5km</span>' : '<span style="background: #EFF6FF; color: #1D4ED8; font-size: 9px; font-weight: 800; padding: 1px 6px; border-radius: 4px;">FuelSlot Partner</span>');
          const claimActionHtml = isOwnerAccount && onClaimStation
            ? (pump.claimStatus && pump.claimStatus !== 'UNCLAIMED'
                ? `<div style="background:#EFF6FF;color:#1D4ED8;padding:6px 8px;border-radius:6px;font-size:11px;font-weight:700;text-align:center;">Claim Status: ${pump.claimStatus.replace(/_/g, ' ')}</div>`
                : `<button onclick="window.dispatchEvent(new CustomEvent('fs-claim-pump', { detail: '${pump.id}' }))" style="width: 100%; background: #0F172A; color: #FFF; font-weight: 700; font-size: 11px; padding: 7px; border-radius: 6px; border: none; cursor: pointer;">Claim This Petrol Bunk →</button>`)
            : '';
          const detailsHtml = isExternal
            ? `<div style="background: #FEF3C7; color: #92400E; padding: 6px 8px; border-radius: 6px; font-size: 11px; margin-bottom: 8px;">FuelSlot booking unavailable · ${statusLabel}</div>${claimActionHtml}`
            : `<div style="background: #F1F5F9; padding: 6px 8px; border-radius: 6px; font-size: 11px; margin-bottom: 8px;"><b style="color: #059669;">⚡ ${pump.availableSlotsCount} Express Bays</b> · ${statusLabel}</div>
               <button onclick="window.dispatchEvent(new CustomEvent('fs-reserve-pump', { detail: '${pump.id}' }))" style="width: 100%; background: #2563EB; color: #FFF; font-weight: 700; font-size: 11px; padding: 7px; border-radius: 6px; border: none; cursor: pointer;">Reserve Express Bay →</button>`;

          const popupContent = `
            <div style="width: 240px; font-family: sans-serif; padding: 4px;">
              <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 4px;">
                <span style="font-size: 10px; font-weight: 800; color: #2563EB;">${pump.brand}</span>
                ${badgeHtml}
              </div>
              <h4 style="margin: 0; font-size: 13px; font-weight: 800; color: #0F172A;">${pump.name}</h4>
              <p style="margin: 2px 0 8px 0; font-size: 11px; color: #64748B;">${pump.area} · <b>${pump.distanceKm} km away</b></p>
              ${detailsHtml}
            </div>
          `;

          if (infoWindowRef.current) {
            infoWindowRef.current.setContent(popupContent);
            infoWindowRef.current.open(googleMapRef.current, marker);
          }
        });

        googleMarkersRef.current.push(marker);
      });
      return;
    }

    // Leaflet Markers
    if (engine === 'leaflet' && leafletMapRef.current && markersLayerRef.current) {
      markersLayerRef.current.clearLayers();

      // Render synchronized station markers matching active filters & radius
      sidebarPumps.forEach((pump) => {
        if (!pump.latitude || !pump.longitude) return;

        const isExternal = pump.isPartner === false || pump.bookingAvailable === false || pump.approvalStatus === 'EXTERNAL';
        const isSelected = pump.id === activePumpId;
        const isNear5km = (pump.distanceKm ?? 9999) <= 5.0;
        const brandStyle = BRAND_COLORS[pump.brand] || BRAND_COLORS.Independent;
        const ratingBadge = pump.rating != null ? `<span style="opacity: 0.7; margin: 0 2px;">·</span><span style="color: #FBBF24;">★${pump.rating}</span>` : '';
        const pinColor = isExternal ? '#64748B' : brandStyle.pinBg;

        const pinHtml = `
          <div style="position: relative; width: 44px; height: 50px; display: flex; flex-direction: column; align-items: center; cursor: pointer; transition: transform 0.2s ease;">
            ${
              isSelected
                ? `<div style="position: absolute; top: -6px; width: 52px; height: 52px; border-radius: 50%; background: ${brandStyle.ringColor}; animation: pulse 1.8s infinite;"></div>`
                : isNear5km && !isExternal
                ? `<div style="position: absolute; top: -4px; width: 48px; height: 48px; border-radius: 50%; background: rgba(16, 185, 129, 0.2); animation: pulse 2.5s infinite;"></div>`
                : ''
            }
            
            <div style="background: ${isSelected ? pinColor : isExternal ? '#475569' : isNear5km ? '#065F46' : '#0F172A'}; color: #FFFFFF; font-size: 10px; font-weight: 800; padding: 2px 6px; border-radius: 9999px; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.25); white-space: nowrap; margin-bottom: 2px; border: 1.5px solid ${isNear5km && !isExternal ? '#34D399' : '#FFFFFF'};">
              <span>${pump.distanceKm != null ? `${pump.distanceKm}km` : '—'}</span>
              ${ratingBadge}
            </div>

            <div style="width: 32px; height: 32px; border-radius: 50% 50% 50% 0; transform: rotate(-45deg); background: ${pinColor}; border: 2.5px solid ${isNear5km && !isExternal ? '#34D399' : '#FFFFFF'}; box-shadow: 0 6px 10px -2px rgba(0,0,0,0.3); display: flex; align-items: center; justify-content: center;">
              <div style="transform: rotate(45deg); color: #FFFFFF; font-size: 10px; font-weight: 900; letter-spacing: -0.5px;">
                ${brandStyle.label}
              </div>
            </div>
          </div>
        `;

        const customIcon = L.divIcon({
          className: 'station-map-pin',
          html: pinHtml,
          iconSize: [44, 50],
          iconAnchor: [22, 50],
          popupAnchor: [0, -48],
        });

        const marker = L.marker([pump.latitude, pump.longitude], {
          icon: customIcon,
          zIndexOffset: isSelected ? 500 : isNear5km ? 100 : 10,
        });

        marker.on('click', () => {
          setActivePumpId(pump.id);
          onSelectPump(pump.id);
          if (leafletMapRef.current) {
            leafletMapRef.current.panTo([pump.latitude!, pump.longitude!], {
              animate: true,
              duration: 0.6,
            });
          }
        });

        marker.addTo(markersLayerRef.current!);
      });
    }
  }, [sidebarPumps, activePumpId, onSelectPump, engine]);

  // Listen to popup custom booking events
  useEffect(() => {
    const handleReserveEvent = (e: any) => {
      const pId = e.detail;
      const targetPump = pumps.find((p) => p.id === pId);
      if (targetPump && onProceedToBooking) {
        onProceedToBooking(targetPump);
      }
    };
    window.addEventListener('fs-reserve-pump', handleReserveEvent);
    return () => window.removeEventListener('fs-reserve-pump', handleReserveEvent);
  }, [pumps, onProceedToBooking]);

  // ─── Instant Quick Jump to Chennai Hub ────────────────────────
  const handleSelectHub = useCallback(
    (hubName: string) => {
      setSelectedHub(hubName);
      const coords = CHENNAI_HUBS[hubName];
      if (!coords) return;

      setUserCoords(coords);
      setLocationName(hubName);
      onLocationChange?.(hubName, coords);

      if (engine === 'google' && googleMapRef.current) {
        googleMapRef.current.panTo({ lat: coords.latitude, lng: coords.longitude });
        googleMapRef.current.setZoom(13.5);
      } else if (leafletMapRef.current) {
        leafletMapRef.current.flyTo([coords.latitude, coords.longitude], 13.5, {
          duration: 1.2,
        });
      }

      // Auto-select closest station in that hub
      const closest = [...pumps]
        .filter((p) => p.latitude && p.longitude)
        .sort((a, b) => {
          const distA = calculateDistance(coords.latitude, coords.longitude, a.latitude!, a.longitude!);
          const distB = calculateDistance(coords.latitude, coords.longitude, b.latitude!, b.longitude!);
          return distA - distB;
        })[0];

      if (closest) {
        setActivePumpId(closest.id);
        onSelectPump(closest.id);
      }
    },
    [pumps, onLocationChange, onSelectPump, engine]
  );

  // ─── Real-Time GPS Geolocation Fetch ──────────────────────────
  const handleFetchLiveLocation = useCallback(async () => {
    setIsLocating(true);
    setLocationError(null);
    try {
      const res = await fetchLiveLocation();
      setUserCoords(res.coords);
      setGpsAccuracyMeters(res.accuracyMeters);
      setIsRealtimeTracking(true);
      setFollowUser(true);
      if (res.areaName) {
        setLocationName(res.areaName);
        onLocationChange?.(res.areaName, res.coords);
      }

      if (engine === 'google' && googleMapRef.current) {
        googleMapRef.current.panTo({ lat: res.coords.latitude, lng: res.coords.longitude });
        googleMapRef.current.setZoom(14);
      } else if (leafletMapRef.current) {
        leafletMapRef.current.flyTo([res.coords.latitude, res.coords.longitude], 14, {
          duration: 1.4,
        });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to fetch GPS location. Please enable permission or search manually.';
      setLocationError(msg);
    } finally {
      setIsLocating(false);
    }
  }, [onLocationChange, engine]);

  // ─── Simulate Drive Along Route ───────────────────────────────
  const handleToggleSimulateDrive = () => {
    if (isSimulatingDrive) {
      if (simulationTimerRef.current) clearInterval(simulationTimerRef.current);
      if (simMarkerRef.current) {
        if (engine === 'google') {
          simMarkerRef.current.setMap(null);
        } else if (leafletMapRef.current) {
          leafletMapRef.current.removeLayer(simMarkerRef.current);
        }
        simMarkerRef.current = null;
      }
      setIsSimulatingDrive(false);
      return;
    }

    if (!userCoords || !selectedPump?.latitude || !selectedPump?.longitude) return;

    setIsSimulatingDrive(true);
    const startLat = userCoords.latitude;
    const startLng = userCoords.longitude;
    const endLat = selectedPump.latitude;
    const endLng = selectedPump.longitude;

    const totalSteps = 24;
    let step = 0;

    if (engine === 'google' && googleMapRef.current && typeof google !== 'undefined') {
      simMarkerRef.current = new google.maps.Marker({
        position: { lat: startLat, lng: startLng },
        map: googleMapRef.current,
        title: 'Your Vehicle',
        label: '🚗',
        zIndex: 2000,
      });

      simulationTimerRef.current = setInterval(() => {
        step++;
        const progress = step / totalSteps;
        const nextLat = startLat + (endLat - startLat) * progress;
        const nextLng = startLng + (endLng - startLng) * progress;

        if (simMarkerRef.current) {
          simMarkerRef.current.setPosition({ lat: nextLat, lng: nextLng });
        }

        if (step >= totalSteps) {
          if (simulationTimerRef.current) clearInterval(simulationTimerRef.current);
          setIsSimulatingDrive(false);
        }
      }, 1000);
      return;
    }

    if (engine === 'leaflet' && leafletMapRef.current) {
      const carHtml = `
        <div style="background: #2563EB; color: #FFFFFF; width: 34px; height: 34px; border-radius: 50%; display: flex; align-items: center; justify-content: center; box-shadow: 0 8px 16px rgba(37,99,235,0.4); border: 2px solid #FFFFFF;">
          🚗
        </div>
      `;
      const carIcon = L.divIcon({
        className: 'sim-car-pin',
        html: carHtml,
        iconSize: [34, 34],
        iconAnchor: [17, 17],
      });

      simMarkerRef.current = L.marker([startLat, startLng], { icon: carIcon, zIndexOffset: 2000 }).addTo(leafletMapRef.current);

      simulationTimerRef.current = setInterval(() => {
        step++;
        const progress = step / totalSteps;
        const nextLat = startLat + (endLat - startLat) * progress;
        const nextLng = startLng + (endLng - startLng) * progress;

        if (simMarkerRef.current && leafletMapRef.current) {
          simMarkerRef.current.setLatLng([nextLat, nextLng]);
          leafletMapRef.current.panTo([nextLat, nextLng], { animate: true, duration: 0.6 });
        }

        if (step >= totalSteps) {
          if (simulationTimerRef.current) clearInterval(simulationTimerRef.current);
          setIsSimulatingDrive(false);
        }
      }, 1000);
    }
  };

  // ─── Launch Google Maps Driving Directions ────────────────────
  const handleStartTurnByTurn = () => {
    if (!selectedPump?.latitude || !selectedPump?.longitude) return;
    const destination = `${selectedPump.latitude},${selectedPump.longitude}`;
    const origin = userCoords ? `${userCoords.latitude},${userCoords.longitude}` : '';
    const url = origin
      ? `https://www.google.com/maps/dir/?api=1&origin=${origin}&destination=${destination}&travelmode=driving`
      : `https://www.google.com/maps/dir/?api=1&destination=${destination}&travelmode=driving`;
    window.open(url, '_blank');
  };

  return (
    <div
      className={`relative w-full rounded-3xl overflow-hidden border border-slate-200/90 shadow-xl bg-slate-100 flex flex-col transition-all duration-300 ${
        isFullscreen ? 'fixed inset-0 z-[9999] rounded-none h-screen' : 'h-[650px] sm:h-[750px]'
      }`}
    >
      {/* ─── Top Floating Search, Hubs & Controls Bar ─── */}
      <div className="absolute top-3 inset-x-3 sm:inset-x-5 z-[500] flex flex-col gap-2 pointer-events-none">
        {/* Row 1: Search Input & Quick Action Badges */}
        <div className="flex items-center gap-2 max-w-4xl pointer-events-auto">
          {/* Main Search Input */}
          <div className="relative flex-1 bg-white/95 backdrop-blur-md rounded-2xl shadow-md border border-slate-200/90 flex items-center px-3.5 py-2.5">
            <Search className="w-4 h-4 text-slate-400 shrink-0 mr-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search pumps by name, area, or brand (e.g. Anna Nagar, HP, Shell)..."
              className="w-full text-xs sm:text-sm font-semibold text-slate-800 placeholder-slate-400 focus:outline-none bg-transparent"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="p-1 rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-100"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Live GPS Locate Button */}
          <button
            onClick={handleFetchLiveLocation}
            disabled={isLocating}
            className={`flex items-center gap-1.5 px-3.5 sm:px-4 py-2.5 rounded-2xl font-bold text-xs shadow-md border transition-all cursor-pointer whitespace-nowrap active:scale-95 ${
              isRealtimeTracking
                ? 'bg-blue-600 text-white border-blue-700 ring-2 ring-blue-400/30'
                : 'bg-white text-slate-700 hover:bg-slate-50 border-slate-200'
            }`}
            title="Fetch your real GPS position"
          >
            <Navigation className={`w-3.5 h-3.5 ${isLocating ? 'animate-spin' : isRealtimeTracking ? 'text-white' : 'text-blue-600'}`} />
            <span className="hidden sm:inline">
              {isLocating ? 'Acquiring GPS...' : isRealtimeTracking ? (gpsAccuracyMeters ? `GPS ±${gpsAccuracyMeters}m` : 'GPS Active') : 'Locate Me'}
            </span>
          </button>

          {onRefreshStations && (
            <button
              type="button"
              onClick={onRefreshStations}
              disabled={isLoadingStations}
              className="flex items-center gap-1.5 px-3 py-2.5 rounded-2xl font-bold text-xs shadow-md border bg-white text-slate-700 hover:bg-slate-50 border-slate-200 transition-all cursor-pointer whitespace-nowrap active:scale-95"
              title="Refresh nearby petrol stations"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-blue-600 ${isLoadingStations ? 'animate-spin' : ''}`} />
              <span className="hidden md:inline">Refresh Stations</span>
            </button>
          )}

          {/* Engine Selector (Google Maps vs Leaflet) */}
          <div className="bg-white/95 backdrop-blur-md rounded-2xl shadow-md border border-slate-200/90 p-1 flex items-center gap-1">
            <button
              onClick={() => setEngine('google')}
              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1 ${
                engine === 'google'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
              title="Official Google Maps Engine"
            >
              <span>Google Maps</span>
            </button>
            <button
              onClick={() => setEngine('leaflet')}
              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition-all cursor-pointer ${
                engine === 'leaflet'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
              title="OpenStreetMap & Satellite Engine"
            >
              <span>OSM / Carto</span>
            </button>
          </div>

          {/* Google Live Traffic Toggle */}
          {engine === 'google' && (
            <button
              onClick={handleToggleTraffic}
              className={`px-3 py-2.5 rounded-2xl font-bold text-xs shadow-md border transition-all cursor-pointer flex items-center gap-1 ${
                showTraffic
                  ? 'bg-emerald-600 text-white border-emerald-700'
                  : 'bg-white text-slate-700 hover:bg-slate-50 border-slate-200'
              }`}
              title="Toggle Live Traffic Layer"
            >
              <Activity className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Traffic</span>
            </button>
          )}

          {/* Layer Selector Pill */}
          <div className="bg-white/95 backdrop-blur-md rounded-2xl shadow-md border border-slate-200/90 p-1 flex items-center gap-1">
            {(['streets', 'satellite', 'osm'] as MapLayerType[]).map((layer) => (
              <button
                key={layer}
                onClick={() => handleSwitchLayer(layer)}
                className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold capitalize transition-all cursor-pointer ${
                  activeLayer === layer
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
                title={`Switch to ${layer} map view`}
              >
                {layer === 'streets' ? 'Roads' : layer === 'satellite' ? 'Satellite' : 'Terrain'}
              </button>
            ))}
          </div>

          {/* Toggle Sidebar Desktop */}
          <button
            onClick={() => setSidebarOpen(!sidebarOpen)}
            className="hidden lg:flex px-2.5 py-1.5 rounded-2xl bg-white/95 backdrop-blur-md text-slate-700 hover:text-slate-900 border border-slate-200/90 shadow-md items-center gap-1 text-[11px] font-bold cursor-pointer transition-all shrink-0"
            title={sidebarOpen ? 'Hide forecourt list' : 'Show forecourt list'}
          >
            <Filter className="w-3.5 h-3.5" />
            <span>{sidebarOpen ? 'Hide List' : 'List'}</span>
          </button>

          {/* Fullscreen Expand Button */}
          <button
            onClick={() => setIsFullscreen(!isFullscreen)}
            className="w-10 h-10 rounded-2xl bg-white/95 backdrop-blur-md text-slate-700 hover:text-slate-900 border border-slate-200/90 shadow-md flex items-center justify-center transition-all cursor-pointer active:scale-95 shrink-0"
            title={isFullscreen ? 'Exit Fullscreen' : 'View Fullscreen Map'}
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>

        {/* Row 2: Hub Centroid Jump Pills & Brand/Fuel Filters */}
        <div className="flex flex-col gap-1.5 max-w-4xl pointer-events-auto">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
            <span className="text-[10px] font-black uppercase text-slate-500 bg-white/90 backdrop-blur-md px-2 py-1 rounded-lg border border-slate-200/90 shrink-0">
              Hubs:
            </span>
            {Object.keys(CHENNAI_HUBS).map((hubName) => {
              const shortName = hubName.replace(', Chennai', '');
              const isCurrent = selectedHub === hubName;
              return (
                <button
                  key={hubName}
                  onClick={() => handleSelectHub(hubName)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-bold whitespace-nowrap shadow-xs border transition-all cursor-pointer active:scale-95 ${
                    isCurrent
                      ? 'bg-blue-600 text-white border-blue-700'
                      : 'bg-white/95 backdrop-blur-md text-slate-700 border-slate-200/90 hover:bg-slate-100'
                  }`}
                >
                  {shortName}
                </button>
              );
            })}
          </div>

          {/* Brand & Fuel Filters Bar */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar text-xs">
            <div className="flex items-center gap-1 bg-white/95 backdrop-blur-md p-1 rounded-2xl border border-slate-200/90 shadow-xs shrink-0">
              {['ALL', 'HP', 'IndianOil', 'Bharat Petroleum', 'Shell'].map((brand) => (
                <button
                  key={brand}
                  onClick={() => setBrandFilter(brand)}
                  className={`px-2 py-0.5 rounded-xl text-[10px] font-bold transition-all cursor-pointer whitespace-nowrap ${
                    brandFilter === brand
                      ? 'bg-blue-600 text-white shadow-2xs'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {brand === 'ALL' ? 'All Brands' : brand === 'IndianOil' ? 'IOCL' : brand === 'Bharat Petroleum' ? 'BPCL' : brand}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 bg-white/95 backdrop-blur-md p-1 rounded-2xl border border-slate-200/90 shadow-xs shrink-0">
              {(['all', 'petrol', 'diesel', 'premium'] as (FuelType | 'all')[]).map((f) => (
                <button
                  key={f}
                  onClick={() => setFuelFilter(f)}
                  className={`px-2 py-0.5 rounded-xl text-[10px] font-bold capitalize transition-all cursor-pointer whitespace-nowrap ${
                    fuelFilter === f
                      ? 'bg-slate-900 text-white shadow-2xs'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {f === 'all' ? 'All Fuels' : f}
                </button>
              ))}
            </div>

            <button
              onClick={() => setOnlyOpen(!onlyOpen)}
              className={`px-2.5 py-1 rounded-xl text-[10px] font-bold border transition-all cursor-pointer whitespace-nowrap shadow-xs shrink-0 ${
                onlyOpen
                  ? 'bg-emerald-600 text-white border-emerald-700'
                  : 'bg-white/95 text-slate-700 border-slate-200/90 hover:bg-slate-100'
              }`}
            >
              {onlyOpen ? '✓ Open Now Only' : 'All Hours'}
            </button>
          </div>
        </div>

        {/* Location, Google Maps, or External Provider Diagnostic Notice */}
        {(locationError || discoveryError || googleAuthError || (discoveryDiagnostics?.degraded && discoveryDiagnostics?.summary)) && (
          <div className="bg-amber-50 border border-amber-200 text-amber-900 text-xs px-3 py-2 rounded-xl shadow-sm flex items-start justify-between max-w-2xl pointer-events-auto gap-2">
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                {discoveryError || googleAuthError || locationError || discoveryDiagnostics?.summary}
              </span>
            </div>
            {locationError && (
              <button onClick={() => setLocationError(null)} className="font-bold text-amber-700 ml-2 cursor-pointer">✕</button>
            )}
          </div>
        )}
      </div>

      {/* ─── Map Canvas & Left Forecourt Rail ─── */}
      <div className="relative flex-1 flex overflow-hidden">
        {/* Left Floating Station List (Desktop) */}
        {sidebarOpen && (
          <div className="hidden lg:flex w-84 xl:w-92 bg-white/95 backdrop-blur-md border-r border-slate-200 z-[400] flex-col justify-between overflow-hidden shadow-xl mt-24 mb-3 ml-3 rounded-2xl">
            <div className="p-3.5 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
              <div>
                <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400 block">Nearby Forecourts</span>
                <h4 className="text-xs font-bold text-slate-900">
                  {filteredPumps.length} Pumps Near {locationName.replace(', Chennai', '')}
                </h4>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-mono-nums font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-100 flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                  <span>{engine === 'google' ? 'Google Maps' : 'Live Map'}</span>
                </span>
                <button
                  onClick={() => setSidebarOpen(false)}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
                  title="Close forecourt rail"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Radius Filter Pills in Sidebar */}
            <div className="px-3 py-2 border-b border-slate-100 flex flex-col gap-1.5 bg-slate-50/60">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Radius Filter:</span>
                <span className="text-[10px] text-slate-500 font-semibold">{sidebarPumps.length} visible</span>
              </div>
              <div className="flex items-center gap-1 flex-wrap">
                {([
                  { id: '2km', label: `≤ 2 km (${stationsWithin2km.length})` },
                  { id: '3km', label: `≤ 3 km (${stationsWithin3km.length})` },
                  { id: '5km', label: `≤ 5 km (${stationsWithin5km.length})` },
                  { id: '10km', label: `≤ 10 km (${stationsWithin10km.length})` },
                  { id: '15km', label: `≤ 15 km (${stationsWithin15km.length})` },
                  { id: 'all', label: `All (${filteredPumps.length})` },
                ] as { id: RadiusFilterOption; label: string }[]).map((opt) => (
                  <button
                    key={opt.id}
                    onClick={() => setRadiusFilter(opt.id)}
                    className={`px-2 py-0.5 rounded-lg text-[10px] font-bold transition-all cursor-pointer flex items-center gap-1 ${
                      radiusFilter === opt.id
                        ? 'bg-blue-600 text-white shadow-2xs'
                        : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {radiusFilter === opt.id && opt.id !== 'all' && (
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                    )}
                    <span>{opt.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Scrollable Pump Items */}
            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 p-2 space-y-1">
              {sidebarPumps.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500 space-y-2">
                  <p className="font-semibold text-slate-700">No stations found within {radiusFilter} of this location.</p>
                  <p className="text-[11px] text-slate-400">Try expanding the search radius or changing your GPS/manual location.</p>
                  <button
                    onClick={() => setRadiusFilter('all')}
                    className="px-3 py-1.5 bg-blue-600 text-white font-bold rounded-xl hover:bg-blue-700 cursor-pointer text-xs"
                  >
                    View All in Sidebar
                  </button>
                </div>
              ) : (
                sidebarPumps.map((pump) => {
                  const isSelected = pump.id === activePumpId;
                  const isNear5km = pump.distanceKm <= 5.0;
                  const brandColor = BRAND_COLORS[pump.brand]?.pinBg || '#2563EB';
                  return (
                    <div
                      key={pump.id}
                      onClick={() => {
                        setActivePumpId(pump.id);
                        onSelectPump(pump.id);
                        if (engine === 'google' && googleMapRef.current && pump.latitude && pump.longitude) {
                          googleMapRef.current.panTo({ lat: pump.latitude, lng: pump.longitude });
                        } else if (leafletMapRef.current && pump.latitude && pump.longitude) {
                          leafletMapRef.current.panTo([pump.latitude, pump.longitude], { animate: true });
                        }
                      }}
                      className={`p-3 rounded-xl transition-all cursor-pointer border ${
                        isSelected
                          ? 'bg-blue-50/90 border-blue-300 shadow-2xs'
                          : 'hover:bg-slate-50 border-transparent'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: brandColor }} />
                            <h5 className="font-extrabold text-xs text-slate-900 truncate">{pump.name}</h5>
                          </div>
                          <div className="flex items-center gap-1.5 mt-0.5">
                            <p className="text-[11px] text-slate-500 truncate">{pump.area}</p>
                            {isNear5km && (
                              <span className="text-[9px] font-extrabold uppercase px-1.5 py-0.2 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                                ≤5km
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <span className={`text-xs font-extrabold font-mono-nums block ${isNear5km ? 'text-blue-700' : 'text-slate-900'}`}>
                            {pump.distanceKm != null ? `${pump.distanceKm} km` : 'N/A'}
                          </span>
                          {pump.rating != null && (
                            <span className="text-[10px] font-semibold text-amber-600 flex items-center justify-end gap-0.5">
                              <Star className="w-2.5 h-2.5 fill-amber-500 text-amber-500" />
                              {pump.rating}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="mt-2 flex items-center justify-between text-[11px]">
                        {pump.isPartner === false || pump.bookingAvailable === false || pump.approvalStatus === 'EXTERNAL' ? (
                          <span className="text-amber-700 font-semibold">
                            External · Booking unavailable
                          </span>
                        ) : (
                          <span className="text-emerald-700 font-semibold flex items-center gap-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                            {pump.availableSlotsCount} slots open
                          </span>
                        )}
                        <span className="text-blue-700 font-bold hover:underline">
                          Inspect →
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* Map Canvas (Google Maps or Leaflet) */}
        <div
          ref={mapContainerRef}
          id="forecourt-map-canvas"
          className="w-full h-full flex-1 z-0 outline-none"
          style={{ width: '100%', height: '100%', minHeight: '520px' }}
        />

        {/* ─── Map Controls Bottom Right ─── */}
        <div className="absolute right-4 bottom-32 sm:bottom-6 z-[500] flex flex-col gap-2">
          {/* Quick Recenter GPS Button */}
          <button
            onClick={handleFetchLiveLocation}
            className="w-10 h-10 rounded-2xl bg-white hover:bg-slate-50 text-blue-600 flex items-center justify-center shadow-lg border border-slate-200 transition-all cursor-pointer active:scale-95"
            title="Recenter on Live GPS Position"
          >
            <Compass className={`w-5 h-5 ${isLocating ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {/* ─── Floating Selected Station Card ─── */}
        {selectedPump && (
          <div className="absolute bottom-3 inset-x-3 sm:inset-x-auto sm:right-16 sm:left-auto sm:w-[440px] z-[500] bg-white/95 backdrop-blur-md rounded-3xl border border-slate-200 shadow-2xl p-4 sm:p-5 transition-all animate-in slide-in-from-bottom-4">
            {/* Top Row: Station Brand & Rating */}
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className="w-11 h-11 rounded-2xl flex items-center justify-center text-white font-black text-xs shadow-md shrink-0"
                  style={{ backgroundColor: BRAND_COLORS[selectedPump.brand]?.pinBg || '#2563EB' }}
                >
                  {selectedPump.brand}
                </div>
                <div className="min-w-0">
                  <h3 className="font-extrabold text-sm sm:text-base text-slate-900 leading-tight truncate">
                    {selectedPump.name}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-1 truncate">
                    <MapPin className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                    <span>{selectedPump.address}</span>
                  </p>
                </div>
              </div>

              <div className="text-right shrink-0">
                {selectedPump.rating != null ? (
                  <span className="text-xs font-black text-amber-700 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200 flex items-center gap-1">
                    <Star className="w-3 h-3 fill-amber-500 text-amber-500" />
                    <span>{selectedPump.rating}</span>
                  </span>
                ) : (
                  <span className="text-[10px] font-bold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md border border-slate-200">
                    External
                  </span>
                )}
              </div>
            </div>

            {/* Quick Metrics Bar */}
            <div className="grid grid-cols-3 gap-2 mt-3 p-2.5 bg-slate-50 rounded-2xl border border-slate-200 text-center">
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Distance</span>
                <span className="font-extrabold text-slate-900 text-xs sm:text-sm font-mono-nums">
                  {selectedPump.distanceKm != null ? `${selectedPump.distanceKm} km` : 'N/A'}
                </span>
              </div>
              <div className="border-x border-slate-200">
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Drive ETA</span>
                <span className="font-extrabold text-emerald-700 text-xs sm:text-sm font-mono-nums">
                  ~{estimatedDriveMinutes} mins
                </span>
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 block">
                  {selectedPump.isPartner === false || selectedPump.bookingAvailable === false ? 'Status' : 'Express Bay'}
                </span>
                <span className="font-extrabold text-blue-700 text-xs sm:text-sm font-mono-nums">
                  {selectedPump.isPartner === false || selectedPump.bookingAvailable === false
                    ? selectedPump.isOpen === true
                      ? 'Open'
                      : selectedPump.isOpen === false
                      ? 'Closed'
                      : 'Hours N/A'
                    : `${selectedPump.availableSlotsCount} Open`}
                </span>
              </div>
            </div>

            {/* Live Station Prices Pill */}
            {stationPrices.length > 0 && (
              <div className="mt-2.5 flex items-center gap-2 overflow-x-auto py-1 no-scrollbar">
                {stationPrices.slice(0, 3).map((item) => (
                  <div key={item.priceId} className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 text-[11px] whitespace-nowrap">
                    <span className="font-bold text-slate-600">{item.productName}:</span>
                    <span className="font-extrabold text-slate-900 font-mono-nums">₹{item.pricePerLitre.toFixed(2)}</span>
                  </div>
                ))}
              </div>
            )}

            {/* Action Buttons: Reserve Slot (Partner only) + Google Maps Directions */}
            <div className="mt-3.5 flex items-center gap-2">
              {selectedPump.isPartner === false || selectedPump.bookingAvailable === false || selectedPump.approvalStatus === 'EXTERNAL' ? (
                isOwnerAccount && onClaimStation ? (
                  selectedPump.claimStatus && selectedPump.claimStatus !== 'UNCLAIMED' ? (
                    <div className="flex-1 px-3 py-2.5 rounded-xl bg-blue-50 border border-blue-200 text-blue-800 text-xs font-bold text-center">
                      Claim Status: {selectedPump.claimStatus.replace(/_/g, ' ')}
                    </div>
                  ) : (
                    <Button
                      size="md"
                      className="flex-1 font-bold text-xs shadow-md bg-slate-900 hover:bg-slate-800"
                      onClick={() => onClaimStation(selectedPump)}
                      rightIcon={<ChevronRight className="w-4 h-4" />}
                    >
                      Claim This Petrol Bunk
                    </Button>
                  )
                ) : (
                  <div className="flex-1 px-3 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold text-center">
                    FuelSlot booking unavailable (External station)
                  </div>
                )
              ) : (
                <Button
                  size="md"
                  className="flex-1 font-bold text-xs shadow-md"
                  onClick={() => onProceedToBooking ? onProceedToBooking(selectedPump) : onSelectPump(selectedPump.id)}
                  rightIcon={<ChevronRight className="w-4 h-4" />}
                >
                  Reserve Express Bay
                </Button>
              )}

              <button
                onClick={handleStartTurnByTurn}
                className="px-3.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold border border-slate-300 shadow-xs flex items-center gap-1.5 transition-all cursor-pointer active:scale-95"
                title="Open Directions in Google Maps"
              >
                <Route className="w-4 h-4 text-blue-600" />
                <span className="hidden sm:inline">Directions</span>
              </button>

              <button
                onClick={handleToggleSimulateDrive}
                className={`p-2.5 rounded-xl border text-xs font-bold shadow-xs flex items-center justify-center transition-all cursor-pointer active:scale-95 ${
                  isSimulatingDrive
                    ? 'bg-rose-50 text-rose-700 border-rose-300'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-300'
                }`}
                title={isSimulatingDrive ? 'Stop Drive Simulation' : 'Simulate Live Drive to Station'}
              >
                {isSimulatingDrive ? <Square className="w-4 h-4 fill-rose-600 text-rose-600" /> : <Play className="w-4 h-4 fill-slate-700 text-slate-700" />}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
