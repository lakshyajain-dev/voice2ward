import { useEffect, useRef, useState, type FormEvent } from 'react';
import L from 'leaflet';
import {
  MapPin,
  Mic,
  Search,
  X,
  Loader2,
  Plus,
  Minus,
  Layers,
  Crosshair,
  ExternalLink,
} from 'lucide-react';
import { api } from '../services/api';
import type {
  AppLanguage,
  CitizenLocation,
  GrievanceRecord,
  GrievanceStatus,
  PlaceSearchResult,
} from '../types';

interface WardMapTabProps {
  grievances: GrievanceRecord[];
  userLocation?: CitizenLocation | null;
  mapsBadge?: string;
  language: AppLanguage;
  onReportAtLocation: (loc: CitizenLocation) => void;
  onOpenComplaintDetails: (grievanceId: string) => void;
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

function getStatusPinColor(status: GrievanceStatus): string {
  if (status === 'Resolved') return '#4A6B46'; // Olive Sage
  if (status === 'Submitted') return '#B8432E'; // Terracotta Red
  return '#D99B26'; // Warm Ochre (Acknowledged / Officer Assigned / In Progress)
}

function createComplaintIcon(status: GrievanceStatus) {
  const bg = getStatusPinColor(status);
  return L.divIcon({
    className: 'v2w-ward-pin',
    html: `<div style="width:26px;height:26px;border-radius:9999px;background:${bg};border:3px solid #FAF6F0;box-shadow:0 4px 12px rgba(43,29,20,0.45);display:flex;align-items:center;justify-content:center;"><div style="width:7px;height:7px;border-radius:9999px;background:#FAF6F0;"></div></div>`,
    iconSize: [26, 26],
    iconAnchor: [13, 13],
  });
}

function createSearchPinIcon() {
  return L.divIcon({
    className: 'v2w-search-pin',
    html: `<div style="width:30px;height:30px;border-radius:9999px;background:#2B1D14;border:3px solid #F0B43C;box-shadow:0 6px 16px rgba(43,29,20,0.5);display:flex;align-items:center;justify-content:center;"><div style="width:8px;height:8px;border-radius:9999px;background:#F0B43C;"></div></div>`,
    iconSize: [30, 30],
    iconAnchor: [15, 15],
  });
}

export function WardMapTab({
  grievances,
  userLocation,
  mapsBadge,
  language,
  onReportAtLocation,
  onOpenComplaintDetails,
}: WardMapTabProps) {
  const isHi = language === 'hi';
  const mapElRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const searchMarkerRef = useRef<L.Marker | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);

  const [tileStyle, setTileStyle] = useState<MapTileStyle>('streets');
  const [selectedGrievance, setSelectedGrievance] = useState<GrievanceRecord | null>(
    grievances[0] || null,
  );
  const [pinnedLoc, setPinnedLoc] = useState<CitizenLocation | null>(null);
  const [resolvingPin, setResolvingPin] = useState(false);

  // Place / City Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<PlaceSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [searchNotice, setSearchNotice] = useState<string | null>(null);
  const skipNextSearchRef = useRef(false);

  // Debounced search query
  useEffect(() => {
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
  }, [searchQuery]);

  // Mount Leaflet map once with full smooth interaction
  useEffect(() => {
    if (!mapElRef.current) return;

    const firstWithCoords = grievances.find((g) => g.gpsCoordinates);
    const centerLat =
      userLocation?.coordinates?.lat ?? firstWithCoords?.gpsCoordinates?.lat ?? 12.9784;
    const centerLng =
      userLocation?.coordinates?.lng ?? firstWithCoords?.gpsCoordinates?.lng ?? 77.6408;

    const map = L.map(mapElRef.current, {
      center: [centerLat, centerLng],
      zoom: 13,
      zoomControl: false,
      scrollWheelZoom: true,
      dragging: true,
      touchZoom: true,
      doubleClickZoom: true,
      boxZoom: true,
    });

    const cfg = TILE_STYLES[tileStyle];
    tileLayerRef.current = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      maxZoom: 19,
    }).addTo(map);

    markersLayerRef.current = L.layerGroup().addTo(map);

    map.on('click', async (ev: L.LeafletMouseEvent) => {
      setDropdownOpen(false);
      setSearchNotice(null);
      setResolvingPin(true);

      if (searchMarkerRef.current) {
        searchMarkerRef.current.setLatLng(ev.latlng);
      } else {
        searchMarkerRef.current = L.marker(ev.latlng, {
          draggable: true,
          icon: createSearchPinIcon(),
        }).addTo(map);
        searchMarkerRef.current.on('dragend', async () => {
          const pos = searchMarkerRef.current?.getLatLng();
          if (!pos) return;
          setResolvingPin(true);
          try {
            const res = await api.reverseGeocode(pos.lat, pos.lng);
            setPinnedLoc(res.location);
            setSelectedGrievance(null);
          } finally {
            setResolvingPin(false);
          }
        });
      }

      try {
        const res = await api.reverseGeocode(ev.latlng.lat, ev.latlng.lng);
        setPinnedLoc(res.location);
        setSelectedGrievance(null);
      } catch {
        setPinnedLoc({
          formattedAddress: `Pinned Ward Spot (${ev.latlng.lat.toFixed(4)}° N, ${ev.latlng.lng.toFixed(4)}° E)`,
          ward: 'Ward 12',
          locality: 'Tapped Map Point',
          city: 'India',
          pincode: '',
          coordinates: { lat: ev.latlng.lat, lng: ev.latlng.lng },
          source: 'map',
        });
        setSelectedGrievance(null);
      } finally {
        setResolvingPin(false);
      }
    });

    mapInstanceRef.current = map;

    const ro = new ResizeObserver(() => map.invalidateSize());
    ro.observe(mapElRef.current);
    const t1 = window.setTimeout(() => map.invalidateSize(), 150);
    const t2 = window.setTimeout(() => map.invalidateSize(), 420);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      ro.disconnect();
      map.remove();
      mapInstanceRef.current = null;
      tileLayerRef.current = null;
      searchMarkerRef.current = null;
      markersLayerRef.current = null;
    };
  }, []);

  // Plot color-coded complaint pins whenever grievances update
  useEffect(() => {
    const layer = markersLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    grievances.forEach((g) => {
      if (!g.gpsCoordinates) return;
      const m = L.marker([g.gpsCoordinates.lat, g.gpsCoordinates.lng], {
        icon: createComplaintIcon(g.status),
      }).addTo(layer);

      m.bindTooltip(`${g.trackingId} · ${g.status}`, {
        direction: 'top',
        offset: [0, -12],
      });

      m.on('click', () => {
        setSelectedGrievance(g);
        setPinnedLoc(null);
        mapInstanceRef.current?.flyTo([g.gpsCoordinates!.lat, g.gpsCoordinates!.lng], 14, {
          duration: 0.9,
        });
      });
    });
  }, [grievances]);

  // Swap tile style smoothly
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

  const placeSearchPin = (lat: number, lon: number, loc: CitizenLocation) => {
    const map = mapInstanceRef.current;
    if (map) {
      map.flyTo([lat, lon], 14, { duration: 1.1 });
      if (searchMarkerRef.current) {
        searchMarkerRef.current.setLatLng([lat, lon]);
      } else {
        searchMarkerRef.current = L.marker([lat, lon], {
          draggable: true,
          icon: createSearchPinIcon(),
        }).addTo(map);
        searchMarkerRef.current.on('dragend', async () => {
          const pos = searchMarkerRef.current?.getLatLng();
          if (!pos) return;
          setResolvingPin(true);
          try {
            const res = await api.reverseGeocode(pos.lat, pos.lng);
            setPinnedLoc(res.location);
            setSelectedGrievance(null);
          } finally {
            setResolvingPin(false);
          }
        });
      }
    }
    setPinnedLoc(loc);
    setSelectedGrievance(null);
  };

  const handleSelectPlace = (place: PlaceSearchResult) => {
    skipNextSearchRef.current = true;
    setDropdownOpen(false);
    setSearchResults([]);
    setSearchQuery(place.title);
    setSearchNotice(null);
    placeSearchPin(place.lat, place.lon, {
      formattedAddress: place.formattedAddress,
      ward: place.ward,
      locality: place.locality,
      city: place.city,
      state: place.state,
      pincode: place.pincode,
      coordinates: { lat: place.lat, lng: place.lon },
      source: 'map',
    });
  };

  const handleSearchSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = searchQuery.trim();
    if (!trimmed) return;
    if (searchResults.length > 0) {
      handleSelectPlace(searchResults[0]);
      return;
    }
    setSearching(true);
    try {
      const res = await api.searchMaps(trimmed);
      setSearchResults(res.results);
      if (res.results.length > 0) {
        handleSelectPlace(res.results[0]);
      } else {
        setSearchNotice(
          isHi
            ? `"${trimmed}" नहीं मिला — कृपया भारतीय शहर या क्षेत्र लिखें।`
            : `No location matched "${trimmed}". Try a city like Jodhpur, Jaipur, or Bengaluru.`,
        );
      }
    } finally {
      setSearching(false);
    }
  };

  const handleLocateMe = () => {
    setSearchNotice(null);
    if (!navigator.geolocation) {
      if (userLocation?.coordinates) {
        mapInstanceRef.current?.flyTo(
          [userLocation.coordinates.lat, userLocation.coordinates.lng],
          14,
          { duration: 1.0 },
        );
      } else {
        setSearchNotice(
          isHi
            ? 'GPS उपलब्ध नहीं है — ऊपर अपना शहर खोजें।'
            : 'GPS unavailable in this browser — search any city above.',
        );
      }
      return;
    }

    setResolvingPin(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const res = await api.reverseGeocode(pos.coords.latitude, pos.coords.longitude);
          placeSearchPin(pos.coords.latitude, pos.coords.longitude, res.location);
        } finally {
          setResolvingPin(false);
        }
      },
      () => {
        setResolvingPin(false);
        setSearchNotice(
          isHi
            ? 'GPS अनुमति अवरुद्ध है — ऊपर शहर/वार्ड खोजें या मैप पर टैप करें।'
            : 'GPS permission blocked — search your city/ward above or tap the map.',
        );
      },
      { enableHighAccuracy: true, timeout: 6000 },
    );
  };

  const handleCycleStyle = () => {
    const idx = STYLE_ORDER.indexOf(tileStyle);
    setTileStyle(STYLE_ORDER[(idx + 1) % STYLE_ORDER.length]);
  };

  return (
    <div className="space-y-3.5 pb-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[var(--v2w-text)]">
          {isHi ? 'वार्ड शिकायत मैप' : 'Ward Grievance Map'}
        </h1>
        <p className="mt-0.5 text-xs text-[var(--v2w-muted)]">
          {mapsBadge || 'Google Maps key not set — using OpenStreetMap'} ·{' '}
          {isHi ? 'किसी भी शहर को खोजें या पिन टैप करें' : 'Search any city or tap pins to inspect'}
        </p>
      </div>

      {/* Status Color Legend */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-medium text-[var(--v2w-muted)]">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#B8432E]" />
          {isHi ? 'दर्ज (Submitted)' : 'Submitted'}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#D99B26]" />
          {isHi ? 'प्रगति पर (In Progress)' : 'Active / In Progress'}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#4A6B46]" />
          {isHi ? 'हल (Resolved)' : 'Resolved'}
        </span>
      </div>

      {/* Interactive Map Viewport with Floating Search Bar & Controls */}
      <div
        className="relative overflow-hidden rounded-2xl border border-[var(--v2w-border)] bg-[var(--v2w-surface)] shadow-sm"
        onWheel={(e) => e.stopPropagation()}
      >
        <div ref={mapElRef} className="h-[340px] w-full" data-testid="ward-leaflet-map" />

        {/* Floating Place / City Search Bar */}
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
              data-testid="ward-map-search-input"
              placeholder={
                isHi
                  ? 'शहर, क्षेत्र या वार्ड खोजें (उदा. Jodhpur, Sector 5)...'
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
                aria-label="Clear search"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--v2w-muted)] hover:bg-[var(--v2w-surface)] hover:text-[var(--v2w-text)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="submit"
              data-testid="ward-map-search-btn"
              className="min-h-[36px] shrink-0 rounded-lg bg-[var(--v2w-accent)] px-3 text-xs font-semibold text-white hover:bg-[var(--v2w-accent-hover)]"
            >
              {isHi ? 'खोजें' : 'Go'}
            </button>
          </form>

          {dropdownOpen && searchResults.length > 0 && (
            <div
              role="listbox"
              data-testid="ward-map-suggestions"
              className="mt-1.5 max-h-52 overflow-y-auto rounded-xl border border-[var(--v2w-border)] bg-[var(--v2w-card)] shadow-xl divide-y divide-[var(--v2w-border)]"
            >
              {searchResults.map((place) => (
                <button
                  key={place.id}
                  type="button"
                  role="option"
                  data-testid={`ward-map-suggestion-${place.id}`}
                  onClick={() => handleSelectPlace(place)}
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
              data-testid="ward-map-zoom-in"
              className="flex h-9 w-9 items-center justify-center text-[var(--v2w-text)] hover:bg-[var(--v2w-surface)]"
            >
              <Plus className="h-4 w-4" />
            </button>
            <div className="h-px bg-[var(--v2w-border)]" />
            <button
              type="button"
              onClick={() => mapInstanceRef.current?.zoomOut()}
              aria-label="Zoom out"
              data-testid="ward-map-zoom-out"
              className="flex h-9 w-9 items-center justify-center text-[var(--v2w-text)] hover:bg-[var(--v2w-surface)]"
            >
              <Minus className="h-4 w-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleCycleStyle}
            title={`Style: ${TILE_STYLES[tileStyle].label}`}
            aria-label="Toggle map style"
            data-testid="ward-map-style-toggle"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--v2w-border)] bg-[var(--v2w-card)]/95 text-[var(--v2w-text)] shadow-lg hover:bg-[var(--v2w-surface)]"
          >
            <Layers className="h-4 w-4 text-[var(--v2w-highlight)]" />
          </button>

          <button
            type="button"
            onClick={handleLocateMe}
            title={isHi ? 'मेरी GPS लोकेशन' : 'Recenter to GPS'}
            aria-label="Recenter to GPS"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--v2w-border)] bg-[var(--v2w-card)]/95 text-[var(--v2w-accent)] shadow-lg hover:bg-[var(--v2w-surface)]"
          >
            <Crosshair className="h-4 w-4" />
          </button>
        </div>

        {/* Active Style Indicator */}
        <div className="pointer-events-none absolute bottom-3 left-3 z-[400] rounded-lg border border-[var(--v2w-border)] bg-[var(--v2w-card)]/90 px-2 py-1 text-[10px] font-semibold text-[var(--v2w-muted)] shadow-sm">
          {TILE_STYLES[tileStyle].label}
        </div>
      </div>

      {searchNotice && (
        <div className="rounded-xl border border-[var(--v2w-highlight)]/45 bg-[var(--v2w-highlight)]/10 px-3 py-2 text-xs text-[var(--v2w-text)]">
          {searchNotice}
        </div>
      )}

      {/* Selected Pin or Selected Complaint Card */}
      {pinnedLoc ? (
        <div
          className="rounded-2xl border border-[var(--v2w-accent)]/40 bg-[var(--v2w-card)] p-4 space-y-3"
          data-testid="ward-map-pinned-card"
        >
          <div className="flex items-start gap-2.5">
            <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-[var(--v2w-accent)]" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-[var(--v2w-text)]">
                {resolvingPin
                  ? isHi
                    ? 'पता खोजा जा रहा है...'
                    : 'Resolving address...'
                  : pinnedLoc.locality || pinnedLoc.ward}
              </p>
              <p className="mt-0.5 text-xs text-[var(--v2w-muted)]">{pinnedLoc.formattedAddress}</p>
              <p className="font-mono-data mt-1 text-[11px] text-[var(--v2w-muted)]">
                {pinnedLoc.ward} · {pinnedLoc.city} {pinnedLoc.pincode}
                {pinnedLoc.coordinates
                  ? ` · ${pinnedLoc.coordinates.lat.toFixed(4)}, ${pinnedLoc.coordinates.lng.toFixed(4)}`
                  : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onReportAtLocation(pinnedLoc)}
            data-testid="ward-map-report-pin-btn"
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--v2w-accent)] px-4 text-sm font-semibold text-white hover:bg-[var(--v2w-accent-hover)]"
          >
            <Mic className="h-4 w-4" />
            {isHi ? 'इस स्थान के लिए बोलकर शिकायत करें' : 'Voice-Report Issue at This Pin'}
          </button>
        </div>
      ) : selectedGrievance ? (
        <div
          className="rounded-2xl border border-[var(--v2w-border)] bg-[var(--v2w-card)] p-4 space-y-2.5"
          data-testid="ward-map-complaint-card"
        >
          <div className="flex items-center justify-between text-xs text-[var(--v2w-muted)]">
            <span className="font-mono-data font-bold text-[var(--v2w-accent)]">
              {selectedGrievance.trackingId}
            </span>
            <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--v2w-text)]">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: getStatusPinColor(selectedGrievance.status) }}
              />
              {selectedGrievance.status}
            </span>
          </div>
          <p className="font-display text-lg font-bold text-[var(--v2w-text)]">
            {selectedGrievance.department}
          </p>
          <p className="text-xs leading-relaxed text-[var(--v2w-muted)]">
            {selectedGrievance.location}
          </p>
          <p className="text-sm text-[var(--v2w-text)]">
            {isHi ? selectedGrievance.cleanedSummaryHi : selectedGrievance.cleanedSummaryEn}
          </p>
          <button
            type="button"
            onClick={() => onOpenComplaintDetails(selectedGrievance.id)}
            data-testid="ward-map-open-details-btn"
            className="mt-1 inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--v2w-border)] bg-[var(--v2w-surface)] px-3.5 text-xs font-semibold text-[var(--v2w-text)] hover:border-[var(--v2w-accent)] hover:text-[var(--v2w-accent)]"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            {isHi ? 'पूरी शिकायत और स्टेटस टाइमलाइन देखें' : 'View Full Complaint & Status Timeline'}
          </button>
        </div>
      ) : (
        <div className="rounded-2xl border border-[var(--v2w-border)] bg-[var(--v2w-card)] p-4 text-xs text-[var(--v2w-muted)]">
          {isHi
            ? 'किसी भी पिन पर टैप करें या ऊपर शहर खोजकर नई शिकायत दर्ज करें।'
            : 'Tap any ward marker to inspect a complaint, or search any city above to pin a new location.'}
        </div>
      )}
    </div>
  );
}
