import { useEffect, useRef, useState, type FormEvent } from 'react';
import L from 'leaflet';
import {
  Crosshair,
  MapPin,
  Check,
  X,
  Loader2,
  Search,
  Plus,
  Minus,
  Layers,
} from 'lucide-react';
import { api } from '../services/api';
import type { AppLanguage, CitizenLocation, PlaceSearchResult } from '../types';
import { PRESET_INDIAN_LOCALITIES } from '../utils/i18n';

interface LocationPickerModalProps {
  open: boolean;
  language: AppLanguage;
  initialLocation?: CitizenLocation | null;
  mapsBadge?: string;
  onClose: () => void;
  onConfirm: (location: CitizenLocation) => void;
}

type MapTileStyle = 'streets' | 'warm' | 'satellite';

const TILE_STYLES: Record<MapTileStyle, { label: string; url: string; attribution: string }> = {
  streets: {
    label: 'Streets',
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap contributors',
  },
  warm: {
    label: 'Terrain',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri',
  },
  satellite: {
    label: 'Satellite',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri',
  },
};

const STYLE_ORDER: MapTileStyle[] = ['streets', 'warm', 'satellite'];
const DEFAULT_COORDS = { lat: 26.2389, lng: 73.0243 }; // Jodhpur default fallback if none

function createPinIcon() {
  return L.divIcon({
    className: 'v2w-map-pin',
    html: `<div style="width:30px;height:30px;border-radius:9999px;background:#B8432E;border:3px solid #FAF6F0;box-shadow:0 6px 16px rgba(43,29,20,0.48);display:flex;align-items:center;justify-content:center;"><div style="width:9px;height:9px;border-radius:9999px;background:#F0B43C;"></div></div>`,
    iconSize: [30, 30],
    iconAnchor: [15, 15],
  });
}

export function LocationPickerModal({
  open,
  language,
  initialLocation,
  mapsBadge,
  onClose,
  onConfirm,
}: LocationPickerModalProps) {
  const isHi = language === 'hi';
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);

  const [selected, setSelected] = useState<CitizenLocation>(
    initialLocation || {
      formattedAddress: PRESET_INDIAN_LOCALITIES[0].formattedAddress,
      ward: PRESET_INDIAN_LOCALITIES[0].ward,
      locality: PRESET_INDIAN_LOCALITIES[0].locality,
      city: PRESET_INDIAN_LOCALITIES[0].city,
      pincode: PRESET_INDIAN_LOCALITIES[0].pincode,
      coordinates: PRESET_INDIAN_LOCALITIES[0].coordinates,
      source: 'map',
    },
  );
  const [tileStyle, setTileStyle] = useState<MapTileStyle>('streets');
  const [geocoding, setGeocoding] = useState(false);
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);
  const [providerNotice, setProviderNotice] = useState<string>(
    mapsBadge || 'Google Maps key not set — using OpenStreetMap',
  );

  // Place/City search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<PlaceSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const skipNextSearchRef = useRef(false);

  const runReverseGeocode = async (lat: number, lng: number, source: 'gps' | 'map') => {
    setGeocoding(true);
    try {
      const res = await api.reverseGeocode(lat, lng);
      setProviderNotice(res.notice);
      setSelected({
        ...res.location,
        coordinates: { lat, lng },
        source,
      });
    } catch {
      setSelected((prev) => ({
        ...prev,
        formattedAddress: `Pinned Ward Location (${lat.toFixed(4)}° N, ${lng.toFixed(4)}° E)`,
        coordinates: { lat, lng },
        source,
      }));
    } finally {
      setGeocoding(false);
    }
  };

  // Debounced place search
  useEffect(() => {
    if (!open) return;
    if (skipNextSearchRef.current) {
      skipNextSearchRef.current = false;
      return;
    }
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setSearchResults([]);
      setSearching(false);
      return;
    }

    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await api.searchMaps(trimmed);
        if (!cancelled) {
          setProviderNotice(res.notice);
          setSearchResults(res.results);
          setDropdownOpen(true);
        }
      } catch {
        if (!cancelled) setSearchResults([]);
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 240);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchQuery, open]);

  // Initialize Leaflet map with smooth interactions & ResizeObserver
  useEffect(() => {
    if (!open || !mapContainerRef.current) return;

    const startLat = selected.coordinates?.lat ?? DEFAULT_COORDS.lat;
    const startLng = selected.coordinates?.lng ?? DEFAULT_COORDS.lng;

    const map = L.map(mapContainerRef.current, {
      center: [startLat, startLng],
      zoom: 14,
      zoomControl: false,
      scrollWheelZoom: true,
      dragging: true,
      touchZoom: true,
      doubleClickZoom: true,
      boxZoom: true,
    });

    const styleCfg = TILE_STYLES[tileStyle];
    const layer = L.tileLayer(styleCfg.url, {
      attribution: styleCfg.attribution,
      maxZoom: 19,
    }).addTo(map);
    tileLayerRef.current = layer;

    const marker = L.marker([startLat, startLng], {
      draggable: true,
      icon: createPinIcon(),
    }).addTo(map);

    marker.on('dragend', () => {
      const pos = marker.getLatLng();
      void runReverseGeocode(pos.lat, pos.lng, 'map');
    });

    map.on('click', (ev: L.LeafletMouseEvent) => {
      marker.setLatLng(ev.latlng);
      setDropdownOpen(false);
      void runReverseGeocode(ev.latlng.lat, ev.latlng.lng, 'map');
    });

    mapInstanceRef.current = map;
    markerRef.current = marker;

    const ro = new ResizeObserver(() => {
      map.invalidateSize();
    });
    ro.observe(mapContainerRef.current);

    const t1 = window.setTimeout(() => map.invalidateSize(), 150);
    const t2 = window.setTimeout(() => map.invalidateSize(), 420);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      ro.disconnect();
      map.remove();
      mapInstanceRef.current = null;
      markerRef.current = null;
      tileLayerRef.current = null;
    };
  }, [open]);

  // Swap map tile style smoothly without re-mounting the map
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }
    const cfg = TILE_STYLES[tileStyle];
    tileLayerRef.current = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      maxZoom: 19,
    }).addTo(map);
  }, [tileStyle]);

  const flyPinTo = (lat: number, lng: number, zoom = 14) => {
    mapInstanceRef.current?.flyTo([lat, lng], zoom, { duration: 1.1 });
    markerRef.current?.setLatLng([lat, lng]);
  };

  const handleSelectSearchResult = (place: PlaceSearchResult) => {
    skipNextSearchRef.current = true;
    setDropdownOpen(false);
    setSearchResults([]);
    setSearchQuery(place.title);
    setGpsStatus(null);
    setSelected({
      formattedAddress: place.formattedAddress,
      ward: place.ward,
      locality: place.locality,
      city: place.city,
      state: place.state,
      pincode: place.pincode,
      coordinates: { lat: place.lat, lng: place.lon },
      source: 'map',
    });
    flyPinTo(place.lat, place.lon, 14);
  };

  const handleSearchSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = searchQuery.trim();
    if (!trimmed) return;
    if (searchResults.length > 0) {
      handleSelectSearchResult(searchResults[0]);
      return;
    }
    setSearching(true);
    try {
      const res = await api.searchMaps(trimmed);
      setProviderNotice(res.notice);
      setSearchResults(res.results);
      if (res.results.length > 0) {
        handleSelectSearchResult(res.results[0]);
      } else {
        setGpsStatus(
          isHi
            ? `"${trimmed}" के लिए कोई स्थान नहीं मिला। शहर या इलाका लिखें।`
            : `No matching Indian place found for "${trimmed}". Try a city or ward name.`,
        );
      }
    } finally {
      setSearching(false);
    }
  };

  const handleFetchCurrentGps = () => {
    setGpsStatus(null);
    if (!navigator.geolocation) {
      setGpsStatus(
        isHi
          ? 'ब्राउज़र GPS उपलब्ध नहीं है — ऊपर शहर खोजें या पिन खिसकाएं।'
          : 'Browser GPS unavailable here — search any city above or drag the pin.',
      );
      return;
    }

    setGeocoding(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        flyPinTo(latitude, longitude, 15);
        void runReverseGeocode(latitude, longitude, 'gps');
      },
      () => {
        setGeocoding(false);
        setGpsStatus(
          isHi
            ? 'GPS अनुमति अवरुद्ध है — ऊपर अपना शहर/वार्ड खोजें या पिन ड्रैग करें।'
            : 'GPS permission blocked — search your city/ward above or drag the map pin.',
        );
      },
      { enableHighAccuracy: true, timeout: 6000 },
    );
  };

  const handleCycleStyle = () => {
    const idx = STYLE_ORDER.indexOf(tileStyle);
    setTileStyle(STYLE_ORDER[(idx + 1) % STYLE_ORDER.length]);
  };

  const handleSelectPreset = (preset: (typeof PRESET_INDIAN_LOCALITIES)[number]) => {
    setSelected({
      formattedAddress: preset.formattedAddress,
      ward: preset.ward,
      locality: preset.locality,
      city: preset.city,
      pincode: preset.pincode,
      coordinates: preset.coordinates,
      source: 'map',
    });
    if (preset.coordinates) {
      flyPinTo(preset.coordinates.lat, preset.coordinates.lng, 14);
    }
    setGpsStatus(null);
    setDropdownOpen(false);
  };

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isHi ? 'लोकेशन चुनें' : 'Select Current Location'}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-0 sm:items-center sm:p-4"
    >
      <div className="flex max-h-[92dvh] w-full max-w-[460px] flex-col overflow-hidden rounded-t-3xl border border-[var(--v2w-border)] bg-[var(--v2w-card)] shadow-2xl sm:rounded-3xl">
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-[var(--v2w-border)] px-4 py-3">
          <div>
            <h2 className="font-display text-lg font-bold text-[var(--v2w-text)]">
              {isHi ? 'वर्तमान स्थान चुनें' : 'Pick Your Location'}
            </h2>
            <p className="text-xs text-[var(--v2w-muted)]">{providerNotice}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close location picker"
            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-[var(--v2w-muted)] hover:bg-[var(--v2w-surface)] hover:text-[var(--v2w-text)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Interactive Leaflet Map + Floating Search Bar + Custom Controls */}
        <div
          className="relative h-72 w-full bg-[var(--v2w-surface)]"
          onWheel={(e) => e.stopPropagation()}
        >
          <div ref={mapContainerRef} className="h-full w-full" data-testid="picker-leaflet-map" />

          {/* Floating Top Place/City Search Bar */}
          <div className="absolute left-3 right-3 top-3 z-[450]">
            <form
              onSubmit={handleSearchSubmit}
              className="flex items-center gap-1 rounded-xl border border-[var(--v2w-border)] bg-[var(--v2w-card)]/95 p-1 shadow-lg backdrop-blur-sm"
            >
              <Search className="ml-2 h-4 w-4 shrink-0 text-[var(--v2w-muted)]" />
              <input
                type="text"
                value={searchQuery}
                onFocus={() => {
                  if (searchResults.length > 0) setDropdownOpen(true);
                }}
                onChange={(e) => setSearchQuery(e.target.value)}
                data-testid="picker-map-search-input"
                placeholder={
                  isHi
                    ? 'शहर, वार्ड या स्थान खोजें (उदा. Jodhpur, Sector 5)...'
                    : 'Search city, area, ward, or landmark (e.g., Jodhpur)...'
                }
                className="min-h-[38px] min-w-0 flex-1 bg-transparent px-1.5 text-sm text-[var(--v2w-text)] placeholder:text-[var(--v2w-muted)]/75 focus:outline-none"
              />
              {searching && <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[var(--v2w-accent)]" />}
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSearchResults([]);
                    setDropdownOpen(false);
                  }}
                  aria-label="Clear place search"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--v2w-muted)] hover:bg-[var(--v2w-surface)] hover:text-[var(--v2w-text)]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="submit"
                data-testid="picker-map-search-btn"
                className="min-h-[36px] shrink-0 rounded-lg bg-[var(--v2w-accent)] px-3 text-xs font-semibold text-white hover:bg-[var(--v2w-accent-hover)]"
              >
                {isHi ? 'खोजें' : 'Go'}
              </button>
            </form>

            {/* Live Autocomplete Suggestions Dropdown */}
            {dropdownOpen && searchResults.length > 0 && (
              <div
                role="listbox"
                data-testid="picker-map-suggestions"
                className="mt-1.5 max-h-48 overflow-y-auto rounded-xl border border-[var(--v2w-border)] bg-[var(--v2w-card)] shadow-xl divide-y divide-[var(--v2w-border)]"
              >
                {searchResults.map((place) => (
                  <button
                    key={place.id}
                    type="button"
                    role="option"
                    onClick={() => handleSelectSearchResult(place)}
                    className="flex w-full items-start gap-2.5 px-3 py-2.5 text-left transition-colors hover:bg-[var(--v2w-surface)]"
                  >
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[var(--v2w-accent)]" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-[var(--v2w-text)]">
                        {place.title}
                      </p>
                      <p className="truncate text-[11px] text-[var(--v2w-muted)]">
                        {place.subtitle || place.formattedAddress}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Floating Right-Edge Zoom, Style & GPS Controls */}
          <div className="absolute bottom-3 right-3 z-[400] flex flex-col gap-1.5">
            <div className="flex flex-col overflow-hidden rounded-xl border border-[var(--v2w-border)] bg-[var(--v2w-card)]/95 shadow-lg">
              <button
                type="button"
                onClick={() => mapInstanceRef.current?.zoomIn()}
                aria-label="Zoom in"
                className="flex h-9 w-9 items-center justify-center text-[var(--v2w-text)] hover:bg-[var(--v2w-surface)]"
              >
                <Plus className="h-4 w-4" />
              </button>
              <div className="h-px bg-[var(--v2w-border)]" />
              <button
                type="button"
                onClick={() => mapInstanceRef.current?.zoomOut()}
                aria-label="Zoom out"
                className="flex h-9 w-9 items-center justify-center text-[var(--v2w-text)] hover:bg-[var(--v2w-surface)]"
              >
                <Minus className="h-4 w-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={handleCycleStyle}
              title={`Map style: ${TILE_STYLES[tileStyle].label}`}
              aria-label="Switch map style"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--v2w-border)] bg-[var(--v2w-card)]/95 text-[var(--v2w-text)] shadow-lg hover:bg-[var(--v2w-surface)]"
            >
              <Layers className="h-4 w-4 text-[var(--v2w-highlight)]" />
            </button>

            <button
              type="button"
              onClick={handleFetchCurrentGps}
              title={isHi ? 'मेरी GPS लोकेशन' : 'Locate Me'}
              aria-label="Recenter to current GPS"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--v2w-border)] bg-[var(--v2w-card)]/95 text-[var(--v2w-accent)] shadow-lg hover:bg-[var(--v2w-surface)]"
            >
              <Crosshair className="h-4 w-4" />
            </button>
          </div>

          {/* Subtle Active Map Style Label */}
          <div className="pointer-events-none absolute bottom-3 left-3 z-[400] rounded-lg border border-[var(--v2w-border)] bg-[var(--v2w-card)]/90 px-2 py-1 text-[10px] font-semibold text-[var(--v2w-muted)] shadow-sm">
            {TILE_STYLES[tileStyle].label} · Drag pin or tap map
          </div>
        </div>

        {/* Selected Address Details & Quick Presets */}
        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {gpsStatus && (
            <div className="rounded-xl border border-[var(--v2w-highlight)]/50 bg-[var(--v2w-highlight)]/10 px-3 py-2 text-xs text-[var(--v2w-text)]">
              {gpsStatus}
            </div>
          )}

          <div
            className="rounded-xl border border-[var(--v2w-border)] bg-[var(--v2w-bg)] p-3.5"
            data-testid="picker-selected-address"
          >
            <div className="flex items-start gap-2.5">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[var(--v2w-accent)]" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-[var(--v2w-text)]">
                  {geocoding
                    ? isHi
                      ? 'पता खोजा जा रहा है...'
                      : 'Resolving address...'
                    : selected.locality || selected.ward}
                </p>
                <p className="mt-0.5 text-xs leading-relaxed text-[var(--v2w-muted)]">
                  {selected.formattedAddress}
                </p>
                <p className="font-mono-data mt-1.5 text-[11px] text-[var(--v2w-muted)]">
                  {selected.ward} · {selected.city} {selected.pincode}
                  {selected.coordinates
                    ? ` · ${selected.coordinates.lat.toFixed(4)}, ${selected.coordinates.lng.toFixed(4)}`
                    : ''}
                </p>
              </div>
              {geocoding && <Loader2 className="h-4 w-4 animate-spin text-[var(--v2w-accent)]" />}
            </div>
          </div>

          {/* Preset Indian Localities */}
          <div>
            <p className="mb-2 text-xs font-medium text-[var(--v2w-muted)]">
              {isHi ? 'या त्वरित भारतीय शहर/क्षेत्र चुनें:' : 'Or pick a quick Indian city preset:'}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {PRESET_INDIAN_LOCALITIES.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => handleSelectPreset(preset)}
                  className={`min-h-[34px] rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                    selected.formattedAddress === preset.formattedAddress
                      ? 'border-[var(--v2w-accent)] bg-[var(--v2w-accent)]/12 text-[var(--v2w-accent)]'
                      : 'border-[var(--v2w-border)] bg-[var(--v2w-surface)] text-[var(--v2w-text)] hover:border-[var(--v2w-accent)]/50'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Confirm Action Bar */}
        <div className="border-t border-[var(--v2w-border)] p-4">
          <button
            type="button"
            disabled={geocoding}
            onClick={() => onConfirm(selected)}
            data-testid="confirm-location-btn"
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--v2w-accent)] px-4 text-base font-semibold text-white shadow-sm hover:bg-[var(--v2w-accent-hover)] active:scale-[0.98] disabled:opacity-60"
          >
            <Check className="h-5 w-5" />
            {isHi ? 'यह स्थान पुष्टि करें' : 'Confirm This Location'}
          </button>
        </div>
      </div>
    </div>
  );
}
