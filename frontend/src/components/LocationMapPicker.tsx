import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { MapPin, Navigation, Search, Loader2, CheckCircle2 } from 'lucide-react';
import toast from 'react-hot-toast';

export interface SelectedMapLocation {
  address: string;
  city: string;
  latitude: number;
  longitude: number;
}

interface LocationMapPickerProps {
  initialLat?: number;
  initialLng?: number;
  initialAddress?: string;
  onSelectLocation: (loc: SelectedMapLocation) => void;
}

/**
 * Forward-geocodes a free-text venue/address string via OpenStreetMap Nominatim.
 */
export const forwardGeocodeAddress = async (
  query: string
): Promise<SelectedMapLocation | null> => {
  const trimmed = query.trim();
  if (!trimmed) return null;

  try {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 5000) : null;
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=1&q=${encodeURIComponent(
        trimmed
      )}`,
      {
        headers: { Accept: 'application/json' },
        signal: controller?.signal,
      }
    );
    if (timer) clearTimeout(timer);
    if (!res.ok) return null;
    const results = await res.json();
    if (Array.isArray(results) && results.length > 0) {
      const top = results[0];
      const addr = top.address || {};
      const city =
        addr.city ||
        addr.town ||
        addr.village ||
        addr.municipality ||
        addr.state_district ||
        addr.state ||
        'Bengaluru';
      return {
        address: top.display_name || trimmed,
        city,
        latitude: parseFloat(top.lat),
        longitude: parseFloat(top.lon),
      };
    }
  } catch {
    // Graceful fallback handled by caller
  }
  return null;
};

/**
 * Reverse-geocodes lat/lng coordinates via OpenStreetMap Nominatim.
 */
export const reverseGeocodeCoords = async (
  lat: number,
  lng: number
): Promise<{ address: string; city: string }> => {
  try {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 5000) : null;
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=json&addressdetails=1&lat=${lat}&lon=${lng}`,
      {
        headers: { Accept: 'application/json' },
        signal: controller?.signal,
      }
    );
    if (timer) clearTimeout(timer);
    if (res.ok) {
      const data = await res.json();
      const addr = data?.address || {};
      const city =
        addr.city ||
        addr.town ||
        addr.village ||
        addr.municipality ||
        addr.state_district ||
        addr.state ||
        'Bengaluru';
      if (data?.display_name) {
        return { address: data.display_name, city };
      }
    }
  } catch {
    // Fall back to coordinate label
  }
  return {
    address: `Selected Map Pin (${lat.toFixed(4)}°, ${lng.toFixed(4)}°)`,
    city: 'Bengaluru',
  };
};

// Custom SVG pin icon using L.divIcon so Vite production builds never lose Leaflet's PNG assets
const createPinIcon = () =>
  L.divIcon({
    className: 'lifelink-osm-pin',
    html: `<div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%);">
      <div style="width:28px;height:28px;border-radius:9999px;background:#e11d48;border:3px solid #ffffff;box-shadow:0 4px 14px rgba(225,29,72,0.6);display:flex;align-items:center;justify-content:center;">
        <div style="width:8px;height:8px;border-radius:9999px;background:#ffffff;"></div>
      </div>
      <div style="width:2px;height:8px;background:#e11d48;"></div>
    </div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });

export const LocationMapPicker: React.FC<LocationMapPickerProps> = ({
  initialLat = 12.9716,
  initialLng = 77.5946,
  initialAddress = '',
  onSelectLocation,
}) => {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const onSelectRef = useRef(onSelectLocation);
  onSelectRef.current = onSelectLocation;

  const [searchQuery, setSearchQuery] = useState(initialAddress);
  const [isSearching, setIsSearching] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const [isResolving, setIsResolving] = useState(false);
  const [selectedLabel, setSelectedLabel] = useState<string>(initialAddress);

  const applyCoordinates = async (lat: number, lng: number, panMap = true) => {
    if (mapRef.current && markerRef.current) {
      markerRef.current.setLatLng([lat, lng]);
      if (panMap) {
        mapRef.current.setView([lat, lng], Math.max(mapRef.current.getZoom(), 14));
      }
    }

    setIsResolving(true);
    const resolved = await reverseGeocodeCoords(lat, lng);
    setIsResolving(false);
    setSelectedLabel(resolved.address);
    onSelectRef.current({
      address: resolved.address,
      city: resolved.city,
      latitude: lat,
      longitude: lng,
    });
  };

  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const startLat = initialLat || 12.9716;
    const startLng = initialLng || 77.5946;

    const map = L.map(mapContainerRef.current, {
      center: [startLat, startLng],
      zoom: 13,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const marker = L.marker([startLat, startLng], {
      icon: createPinIcon(),
      draggable: true,
    }).addTo(map);

    marker.on('dragend', () => {
      const pos = marker.getLatLng();
      applyCoordinates(pos.lat, pos.lng, false);
    });

    map.on('click', (e: L.LeafletMouseEvent) => {
      applyCoordinates(e.latlng.lat, e.latlng.lng, true);
    });

    mapRef.current = map;
    markerRef.current = marker;

    // Ensure Leaflet recalculates tile bounds inside modal animation
    const resizeTimer = setTimeout(() => {
      map.invalidateSize();
    }, 200);

    return () => {
      clearTimeout(resizeTimer);
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, []);

  const handleSearchPlace = async () => {
    if (!searchQuery.trim()) {
      toast.error('Enter a venue, street, or city to search on map');
      return;
    }
    setIsSearching(true);
    const found = await forwardGeocodeAddress(searchQuery);
    setIsSearching(false);

    if (!found) {
      toast.error('Location not found on map. Try clicking directly on the map.');
      return;
    }

    if (mapRef.current && markerRef.current) {
      markerRef.current.setLatLng([found.latitude, found.longitude]);
      mapRef.current.setView([found.latitude, found.longitude], 15);
    }
    setSelectedLabel(found.address);
    onSelectRef.current(found);
    toast.success('Map pin moved to searched location');
  };

  const handleLocateCurrent = () => {
    if (!navigator.geolocation) {
      toast.error('Geolocation is not supported by your browser.');
      return;
    }
    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        setIsLocating(false);
        await applyCoordinates(pos.coords.latitude, pos.coords.longitude, true);
        toast.success('Pinned your current location on map');
      },
      () => {
        setIsLocating(false);
        toast.error('Unable to detect GPS location. Search or click on the map instead.');
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  };

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-950/90 p-3 space-y-2.5">
      {/* Search + Current GPS Bar */}
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleSearchPlace();
              }
            }}
            placeholder="Search area, hospital, or landmark..."
            className="w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 pr-9 text-xs text-slate-100 placeholder:text-slate-500 outline-none focus:border-rose-500/40"
          />
          <button
            type="button"
            onClick={handleSearchPlace}
            disabled={isSearching}
            title="Search location on OpenStreetMap"
            className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-rose-400 cursor-pointer"
          >
            {isSearching ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Search className="w-4 h-4" />
            )}
          </button>
        </div>

        <button
          type="button"
          onClick={handleLocateCurrent}
          disabled={isLocating}
          className="px-3 py-2 rounded-xl border border-slate-800 bg-slate-900 hover:bg-slate-800 text-xs font-semibold text-slate-200 flex items-center justify-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
        >
          {isLocating ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-rose-400" />
          ) : (
            <Navigation className="w-3.5 h-3.5 text-rose-400" />
          )}
          Use Current GPS
        </button>
      </div>

      {/* Interactive OpenStreetMap Canvas */}
      <div className="relative w-full h-56 rounded-xl overflow-hidden border border-slate-800">
        <div ref={mapContainerRef} className="w-full h-full z-0" />
        {isResolving && (
          <div className="absolute top-2 right-2 z-[400] px-2.5 py-1 rounded-lg bg-slate-950/90 border border-slate-700 text-[11px] text-slate-200 flex items-center gap-1.5 shadow">
            <Loader2 className="w-3 h-3 animate-spin text-rose-400" /> Resolving address...
          </div>
        )}
      </div>

      {/* Instructions & Selected Location Preview */}
      <div className="flex items-start justify-between gap-2 text-[11px] text-slate-400">
        <span className="flex items-start gap-1.5 min-w-0">
          {selectedLabel ? (
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
          ) : (
            <MapPin className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
          )}
          <span className="truncate">
            {selectedLabel
              ? selectedLabel
              : 'Click anywhere on the OpenStreetMap or drag the pin to select the camp location.'}
          </span>
        </span>
        <span className="text-[10px] text-slate-500 shrink-0">OpenStreetMap</span>
      </div>
    </div>
  );
};

export default LocationMapPicker;
