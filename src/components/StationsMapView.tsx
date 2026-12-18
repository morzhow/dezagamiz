import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  AdvancedMarker,
  AdvancedMarkerAnchorPoint,
  APILoadingStatus,
  APIProvider,
  ColorScheme,
  InfoWindow,
  Map as GoogleMap,
  Marker,
  useAdvancedMarkerRef,
  useApiLoadingStatus,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  AlertTriangle,
  ArrowLeft,
  Compass,
  Crosshair,
  ExternalLink,
  Globe,
  Loader2,
  Map as MapIcon,
  MapPin,
  Navigation,
  Satellite,
  Search,
  ShieldCheck,
  Tag,
} from 'lucide-react';
import { geocodeAddressQuery } from '../api/client';
import {
  ALL_FUEL_CODES,
  buildGoogleMapsDirectionsUrl,
  buildGoogleMapsStreetViewUrl,
  classifyNearbyPlaceCategory,
  computeBearingDegrees,
  findNearestSnapStation,
  formatCoordinates,
  formatDistanceShort,
  getEffectiveQueueLevel,
  haversineDistanceKm,
  isFuelEnabledOnStation,
  pixelOffsetToLatLng,
  prioritizeNearbyPlaces,
  shouldRefreshOrigin,
} from '../lib/dezagamiz';
import { useI18n, type AppLanguage } from '../lib/i18n';
import { useTheme } from '../lib/theme';
import type {
  FuelCode,
  LatLngPoint,
  LocationSourceMode,
  MarketPricingMode,
  NearbyPlaceCategory,
  NearbyPlaceItem,
  RankedStation,
} from '../types/dezagamiz';
import { InteractiveFallbackMap } from './InteractiveFallbackMap';
import { PegmanIcon, PegmanMapWidget } from './PegmanControl';
import { MarketLiveIndicator, PriceDeltaTag } from './PriceDeltaTag';
import {
  StreetView360Overlay,
  type StreetView360Target,
} from './StreetView360Overlay';

export interface ComputedRouteInfo {
  stationId: string;
  distanceMeters: number;
  durationMillis: number | null;
  steps: string[];
}

const MAP_LIBRARIES: ('places' | 'routes' | 'streetView')[] = [
  'places',
  'routes',
  'streetView',
];

const DEFAULT_MAP_ID =
  (import.meta.env.VITE_GOOGLE_MAPS_MAP_ID as string | undefined)?.trim() ||
  'DEMO_MAP_ID';

const DARK_RASTER_MAP_STYLES: google.maps.MapTypeStyle[] = [
  { elementType: 'geometry', stylers: [{ color: '#18181b' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#18181b' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#a1a1aa' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#27272a' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#3f3f46' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#09090b' }] },
];

interface StationsMapViewProps {
  apiKey: string;
  stations: RankedStation[];
  driverLocation: LatLngPoint | null;
  targetStationId: string | null;
  selectedStationId: string;
  fuelFilter: FuelCode | 'all';
  lang: AppLanguage;
  locationMode?: LocationSourceMode;
  compact?: boolean;
  expanded?: boolean;
  hideOriginSearch?: boolean;
  showNearbyPlaces?: boolean;
  showNearbyList?: boolean;
  centerOnDriverNonce?: number;
  externalStreetViewRequest?: { stationId: string; nonce: number } | null;
  onSelectStation: (stationId: string) => void;
  onChooseAndRefuel: (stationId: string, preferredFuel?: FuelCode) => void;
  onRequestMyLocation?: () => void;
  onStationsResolved: (
    resolved: Record<
      string,
      {
        lat: number;
        lng: number;
        placeId?: string;
        formattedAddress?: string;
      }
    >,
  ) => void;
  onOriginSelected: (point: LatLngPoint) => void;
  onRouteComputed: (info: ComputedRouteInfo | null) => void;
  onRouteLoadingChange?: (loading: boolean) => void;
  onQuotaExceeded: () => void;
  marketMode?: MarketPricingMode;
  lastPriceUpdateAt?: number;
  highlightedStationIds?: string[];
  hasActiveFilter?: boolean;
  filterFocusKey?: string;
  searchQuery?: string;
  onNearbyPlacesSync?: (state: {
    places: NearbyPlaceItem[];
    category: NearbyPlaceCategory;
    selectedPlaceId: string | null;
    loading: boolean;
  }) => void;
  externalNearbyAction?: {
    category?: NearbyPlaceCategory;
    place?: NearbyPlaceItem;
    nonce: number;
  } | null;
}

export interface NearbyPlacesPanelProps {
  places: NearbyPlaceItem[];
  category: NearbyPlaceCategory;
  selectedPlaceId: string | null;
  loading: boolean;
  lang: AppLanguage;
  onChangeCategory: (category: NearbyPlaceCategory) => void;
  onSelectPlace: (place: NearbyPlaceItem) => void;
}

function StationAdvancedMarker({
  position,
  title,
  zIndex,
  onSelectWithMarker,
  children,
}: {
  position: { lat: number; lng: number };
  title: string;
  zIndex: number;
  onSelectWithMarker: (marker: google.maps.marker.AdvancedMarkerElement | null) => void;
  children: ReactNode;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  return (
    <AdvancedMarker
      ref={markerRef}
      position={position}
      title={title}
      zIndex={zIndex}
      anchorPoint={AdvancedMarkerAnchorPoint.BOTTOM}
      onClick={() => onSelectWithMarker(marker)}
    >
      {children}
    </AdvancedMarker>
  );
}

interface MapViewModeBarProps {
  mapLayerMode: 'roadmap' | 'satellite';
  showSatelliteLabels: boolean;
  is360Active: boolean;
  onChangeLayerMode: (mode: 'roadmap' | 'satellite') => void;
  onToggleLabels: () => void;
  onOpen360: () => void;
}

function MapViewModeBar({
  mapLayerMode,
  showSatelliteLabels,
  is360Active,
  onChangeLayerMode,
  onToggleLabels,
  onOpen360,
}: MapViewModeBarProps) {
  const { t } = useI18n();
  if (is360Active) return null;

  return (
    <div
      data-testid="map-view-mode-bar"
      className="pointer-events-auto absolute left-3 top-3 z-30 flex flex-wrap items-center gap-1 rounded-2xl border border-[var(--dz-border)] bg-[var(--dz-surface)]/95 p-1 shadow-md backdrop-blur-md max-w-[calc(100%-24px)] sm:max-w-[calc(100%-160px)]"
    >
      <button
        type="button"
        data-testid="map-mode-roadmap"
        aria-pressed={mapLayerMode === 'roadmap'}
        onClick={() => onChangeLayerMode('roadmap')}
        className={`dz-focus inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition-all whitespace-nowrap ${
          mapLayerMode === 'roadmap'
            ? 'bg-[var(--dz-primary)] text-white shadow-xs'
            : 'text-[var(--dz-ink-secondary)] hover:bg-[var(--dz-surface-tint)] hover:text-[var(--dz-ink)]'
        }`}
      >
        <MapIcon className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{t.mapLayerRoadmap}</span>
      </button>

      <button
        type="button"
        data-testid="map-mode-satellite"
        aria-pressed={mapLayerMode === 'satellite'}
        onClick={() => onChangeLayerMode('satellite')}
        className={`dz-focus inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition-all whitespace-nowrap ${
          mapLayerMode === 'satellite'
            ? 'bg-[var(--dz-primary)] text-white shadow-xs'
            : 'text-[var(--dz-ink-secondary)] hover:bg-[var(--dz-surface-tint)] hover:text-[var(--dz-ink)]'
        }`}
      >
        <Satellite className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{t.mapLayerSatellite}</span>
      </button>

      {mapLayerMode === 'satellite' && (
        <button
          type="button"
          data-testid="map-satellite-labels-toggle"
          aria-pressed={showSatelliteLabels}
          onClick={onToggleLabels}
          className={`dz-focus inline-flex items-center gap-1 rounded-xl border px-2 py-1.5 text-[11px] font-semibold transition-all whitespace-nowrap ${
            showSatelliteLabels
              ? 'border-[var(--dz-success)]/40 bg-[var(--dz-success-bg)] text-[var(--dz-success)]'
              : 'border-[var(--dz-border)] bg-transparent text-[var(--dz-ink-muted)] hover:text-[var(--dz-ink)]'
          }`}
        >
          <Tag className="h-3 w-3" aria-hidden="true" />
          <span>{t.mapSatelliteLabels}</span>
        </button>
      )}

      <button
        type="button"
        data-testid="map-mode-360"
        onClick={onOpen360}
        className="dz-focus inline-flex items-center gap-1.5 rounded-xl border border-[var(--dz-primary)]/35 bg-[var(--dz-surface-tint)] px-2.5 py-1.5 text-xs font-bold text-[var(--dz-primary)] dark:text-[#60A5FA] transition-all hover:bg-[var(--dz-primary)]/15 whitespace-nowrap"
      >
        <PegmanIcon variant="badge" className="h-4 w-4" />
        <span>{t.mapView360Btn}</span>
      </button>
    </div>
  );
}

interface AutocompleteItem {
  id: string;
  label: string;
  secondary: string;
  prediction: google.maps.places.PlacePrediction;
}

function isQuotaErrorMessage(err: unknown): boolean {
  const msg =
    err instanceof Error ? err.message : typeof err === 'string' ? err : String(err ?? '');
  return (
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('OVER_QUERY_LIMIT') ||
    msg.includes('QuotaExceeded') ||
    msg.includes('OverQuotaMapError') ||
    msg.includes('429')
  );
}

const NEARBY_CATEGORY_STYLES: Record<
  Exclude<NearbyPlaceCategory, 'all'>,
  { dotClass: string; badgeBg: string; badgeText: string; glyph: string }
> = {
  gas_station: {
    dotClass: 'bg-[#2563EB] text-white border-white',
    badgeBg: 'bg-[#EFF6FF] dark:bg-[#1E3A8A]/40',
    badgeText: 'text-[#2563EB] dark:text-[#60A5FA]',
    glyph: '⛽',
  },
  cafe: {
    dotClass: 'bg-[#D97706] text-white border-white',
    badgeBg: 'bg-[#FEF3C7] dark:bg-amber-950',
    badgeText: 'text-[#92400E] dark:text-amber-300',
    glyph: '☕',
  },
  store: {
    dotClass: 'bg-[#0D9488] text-white border-white',
    badgeBg: 'bg-[#CCFBF1] dark:bg-teal-950',
    badgeText: 'text-[#115E59] dark:text-teal-300',
    glyph: '🛒',
  },
  service: {
    dotClass: 'bg-[#4F46E5] text-white border-white',
    badgeBg: 'bg-[#E0E7FF] dark:bg-indigo-950',
    badgeText: 'text-[#3730A3] dark:text-indigo-300',
    glyph: '🔧',
  },
  other: {
    dotClass: 'bg-[#475569] text-white border-white',
    badgeBg: 'bg-[#F1F5F9] dark:bg-slate-800',
    badgeText: 'text-[#334155] dark:text-slate-300',
    glyph: '•',
  },
};

export function NearbyPlacesPanel({
  places,
  category,
  selectedPlaceId,
  loading,
  lang,
  onChangeCategory,
  onSelectPlace,
}: NearbyPlacesPanelProps) {
  const { t } = useI18n();
  const categoryChips: { id: NearbyPlaceCategory; label: string }[] = [
    { id: 'all', label: t.nearbyAll },
    { id: 'gas_station', label: t.nearbyGas },
    { id: 'cafe', label: t.nearbyFood },
    { id: 'store', label: t.nearbyStore },
    { id: 'service', label: t.nearbyService },
  ];

  return (
    <div
      data-testid="nearby-places-panel"
      className="dz-panel-enter rounded-2xl border border-[var(--dz-border)] bg-[var(--dz-surface)] p-4 shadow-[var(--dz-shadow-sm)] space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Compass
            className="h-4 w-4 text-[var(--dz-primary)] dark:text-[#60A5FA]"
            aria-hidden="true"
          />
          <h3 className="text-sm font-bold text-[var(--dz-ink)]">
            {t.nearbyPlacesTitle}
          </h3>
          <span className="rounded-lg bg-[var(--dz-surface-tint)] px-2 py-0.5 font-mono-tabular text-[11px] font-bold text-[var(--dz-primary)] dark:text-[#60A5FA]">
            {places.length}
          </span>
        </div>
        {loading && (
          <span className="inline-flex items-center gap-1.5 text-xs text-[var(--dz-ink-muted)]">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--dz-primary)]" />
            <span>{t.nearbyPlacesLoading}</span>
          </span>
        )}
      </div>

      <div
        className="flex flex-wrap gap-1.5"
        role="group"
        aria-label={t.nearbyPlacesTitle}
      >
        {categoryChips.map((chip) => {
          const active = category === chip.id;
          return (
            <button
              key={chip.id}
              type="button"
              data-testid={`nearby-chip-${chip.id}`}
              onClick={() => onChangeCategory(chip.id)}
              className={`dz-focus rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all duration-200 whitespace-nowrap ${
                active
                  ? 'border-[var(--dz-primary)] bg-[var(--dz-primary)] text-white'
                  : 'border-[var(--dz-border)] bg-[var(--dz-bg)] text-[var(--dz-ink-secondary)] hover:border-[var(--dz-primary)] hover:text-[var(--dz-ink)]'
              }`}
            >
              {chip.label}
            </button>
          );
        })}
      </div>

      {places.length > 0 ? (
        <div className="grid max-h-[250px] grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
          {places.map((place) => {
            const style = NEARBY_CATEGORY_STYLES[place.category];
            const isSelected = place.id === selectedPlaceId;
            return (
              <button
                key={place.id}
                type="button"
                data-testid={`nearby-place-${place.id}`}
                onClick={() => onSelectPlace(place)}
                className={`dz-focus flex items-start justify-between gap-2.5 rounded-2xl border p-3 text-left transition-all duration-200 ${
                  isSelected
                    ? 'border-[var(--dz-primary)] bg-[var(--dz-surface-tint)]'
                    : 'border-[var(--dz-border)] bg-[var(--dz-bg)]/50 hover:border-[var(--dz-primary)]/50 hover:bg-[var(--dz-surface)]'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span
                      aria-hidden="true"
                      className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[11px] ${style.badgeBg} ${style.badgeText}`}
                    >
                      {style.glyph}
                    </span>
                    <span className="truncate text-xs font-bold text-[var(--dz-ink)]">
                      {place.name}
                    </span>
                  </div>
                  {place.primaryTypeLabel && (
                    <div className="mt-1 truncate text-[11px] font-medium text-[var(--dz-primary)]">
                      {place.primaryTypeLabel}
                    </div>
                  )}
                  {place.address && (
                    <div className="mt-0.5 truncate text-[11px] text-[var(--dz-ink-muted)]">
                      {place.address}
                    </div>
                  )}
                </div>
                <span className="shrink-0 rounded-lg bg-[var(--dz-surface)] px-2 py-0.5 font-mono-tabular text-[11px] font-bold text-[var(--dz-ink)] border border-[var(--dz-border)]">
                  {formatDistanceShort(place.distanceKm, lang)}
                </span>
              </button>
            );
          })}
        </div>
      ) : !loading ? (
        <p className="py-3 text-center text-xs text-[var(--dz-ink-muted)]">
          {t.nearbyPlacesEmpty}
        </p>
      ) : null}
    </div>
  );
}

function MapWorkspace({
  hasGoogleKey = true,
  stations,
  driverLocation,
  targetStationId,
  selectedStationId,
  fuelFilter,
  lang,
  locationMode = 'city',
  compact = false,
  expanded = false,
  hideOriginSearch = false,
  showNearbyPlaces = true,
  showNearbyList = true,
  centerOnDriverNonce = 0,
  externalStreetViewRequest = null,
  apiLoadFailed = false,
  onSelectStation,
  onChooseAndRefuel,
  onRequestMyLocation,
  onStationsResolved,
  onOriginSelected,
  onRouteComputed,
  onRouteLoadingChange,
  onQuotaExceeded,
  marketMode,
  lastPriceUpdateAt,
  highlightedStationIds,
  hasActiveFilter = false,
  filterFocusKey = '',
  searchQuery = '',
  onNearbyPlacesSync,
  externalNearbyAction = null,
}: Omit<StationsMapViewProps, 'apiKey'> & {
  apiLoadFailed?: boolean;
  hasGoogleKey?: boolean;
}) {
  const {
    t,
    fuelShortLabel,
    fuelUnit,
    formatMoney,
    localizeCity,
    localizeStationName,
    localizeStationAddress,
  } = useI18n();
  const { isDark } = useTheme();
  const map = useMap();
  const loadingStatus = useApiLoadingStatus();
  const placesLib = useMapsLibrary('places');
  const routesLib = useMapsLibrary('routes');
  const streetViewLib = useMapsLibrary('streetView');
  const [gmAuthFailed, setGmAuthFailed] = useState(false);
  const [loadTimeoutExpired, setLoadTimeoutExpired] = useState(false);

  useEffect(() => {
    const win = window as Window & { gm_authFailure?: () => void };
    const prev = win.gm_authFailure;
    win.gm_authFailure = () => {
      setGmAuthFailed(true);
      prev?.();
    };
    return () => {
      win.gm_authFailure = prev;
    };
  }, []);

  useEffect(() => {
    if (
      loadingStatus === APILoadingStatus.LOADED ||
      loadingStatus === APILoadingStatus.FAILED ||
      loadingStatus === APILoadingStatus.AUTH_FAILURE
    ) {
      setLoadTimeoutExpired(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setLoadTimeoutExpired(true);
    }, 3500);
    return () => window.clearTimeout(timer);
  }, [loadingStatus]);

  const isFallbackMode =
    apiLoadFailed ||
    gmAuthFailed ||
    loadTimeoutExpired ||
    loadingStatus === APILoadingStatus.FAILED ||
    loadingStatus === APILoadingStatus.AUTH_FAILURE;

  const [mapLayerMode, setMapLayerMode] = useState<'roadmap' | 'satellite'>('roadmap');
  const [showSatelliteLabels, setShowSatelliteLabels] = useState<boolean>(true);
  const [streetViewTarget, setStreetViewTarget] = useState<StreetView360Target | null>(
    null,
  );
  const [isGoogleStreetViewOpen, setIsGoogleStreetViewOpen] = useState<boolean>(false);
  const [googleStreetViewTitle, setGoogleStreetViewTitle] = useState<string>('');
  const [googleStreetViewPoint, setGoogleStreetViewPoint] = useState<LatLngPoint | null>(
    null,
  );
  const [lookingUpStreetView, setLookingUpStreetView] = useState<boolean>(false);
  const [pegmanDragging, setPegmanDragging] = useState<boolean>(false);
  const [followDriver, setFollowDriver] = useState<boolean>(true);
  const [pickPointMode, setPickPointMode] = useState<boolean>(false);

  const [infoStationId, setInfoStationId] = useState<string | null>(null);
  const [infoMarkerAnchor, setInfoMarkerAnchor] =
    useState<google.maps.marker.AdvancedMarkerElement | null>(null);
  const [selectedNearbyPlaceId, setSelectedNearbyPlaceId] = useState<
    string | null
  >(null);
  const [nearbyCategory, setNearbyCategory] =
    useState<NearbyPlaceCategory>('all');
  const [nearbyPlaces, setNearbyPlaces] = useState<NearbyPlaceItem[]>([]);
  const [nearbyLoading, setNearbyLoading] = useState(false);

  const [originQuery, setOriginQuery] = useState('');
  const [suggestions, setSuggestions] = useState<AutocompleteItem[]>([]);
  const [searchingPlaces, setSearchingPlaces] = useState(false);
  const [advancedMarkersAvailable, setAdvancedMarkersAvailable] =
    useState(false);
  const [capabilitiesSettled, setCapabilitiesSettled] = useState(false);
  const [mapIdUnavailable, setMapIdUnavailable] = useState(false);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const fallbackViewportRef = useRef<{ lat: number; lng: number; zoom: number }>({
    lat: 41.2995,
    lng: 69.2401,
    zoom: 12,
  });
  const cameraStateRef = useRef<{ lat: number; lng: number; zoom: number } | null>(null);
  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(
    null,
  );
  const attemptedStationLookupRef = useRef<Record<string, boolean>>({});
  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const accuracyCircleRef = useRef<google.maps.Circle | null>(null);
  const lastRoutedMapRef = useRef<google.maps.Map | null>(null);
  const lastRoutedOriginRef = useRef<LatLngPoint | null>(null);
  const lastRoutedStationIdRef = useRef<string | null>(null);
  const lastRoutedLangRef = useRef<AppLanguage | null>(null);
  const lastNearbyOriginRef = useRef<LatLngPoint | null>(null);
  const lastNearbyLangRef = useRef<AppLanguage | null>(null);
  const lastHandledSvNonceRef = useRef<number>(0);
  const lastHandledCenterNonceRef = useRef<number>(0);
  const lastSyncedOriginRef = useRef<LatLngPoint | null>(
    driverLocation ? { lat: driverLocation.lat, lng: driverLocation.lng } : null,
  );
  const prevIsLiveRef = useRef<boolean>(Boolean(driverLocation?.isLive));
  const initialCenteredMapRef = useRef<google.maps.Map | null>(null);

  const onStationsResolvedRef = useRef(onStationsResolved);
  onStationsResolvedRef.current = onStationsResolved;
  const onRouteComputedRef = useRef(onRouteComputed);
  onRouteComputedRef.current = onRouteComputed;
  const onRouteLoadingChangeRef = useRef(onRouteLoadingChange);
  onRouteLoadingChangeRef.current = onRouteLoadingChange;
  const onQuotaExceededRef = useRef(onQuotaExceeded);
  onQuotaExceededRef.current = onQuotaExceeded;

  const clearPolylines = useCallback(() => {
    for (const line of polylinesRef.current) {
      line.setMap(null);
    }
    polylinesRef.current = [];
  }, []);

  // Unmount cleanup for polylines and accuracy circle
  useEffect(() => {
    return () => {
      clearPolylines();
      if (accuracyCircleRef.current) {
        accuracyCircleRef.current.setMap(null);
        accuracyCircleRef.current = null;
      }
    };
  }, [clearPolylines]);

  // Listen for runtime Map ID fetch failures so subsequent renders skip invalid mapId
  useEffect(() => {
    const handleMapIdUnavailable = () => {
      setMapIdUnavailable(true);
      setAdvancedMarkersAvailable(false);
      setCapabilitiesSettled(true);
    };
    window.addEventListener('gmp-mapid-unavailable', handleMapIdUnavailable);
    return () => {
      window.removeEventListener(
        'gmp-mapid-unavailable',
        handleMapIdUnavailable,
      );
    };
  }, []);

  // Sync MapCapabilities to verify whether Advanced Markers are supported on the active map
  useEffect(() => {
    if (!map) {
      setAdvancedMarkersAvailable(false);
      setCapabilitiesSettled(false);
      return;
    }
    const syncCapabilities = () => {
      const caps = map.getMapCapabilities?.();
      if (caps && typeof caps.isAdvancedMarkersAvailable === 'boolean') {
        setAdvancedMarkersAvailable(caps.isAdvancedMarkersAvailable);
        if (caps.isAdvancedMarkersAvailable) {
          setCapabilitiesSettled(true);
        }
      }
    };
    syncCapabilities();
    const capListener = map.addListener(
      'mapcapabilities_changed',
      () => {
        syncCapabilities();
        setCapabilitiesSettled(true);
      },
    );
    const idleListener = map.addListener('idle', () => {
      syncCapabilities();
      setCapabilitiesSettled(true);
    });
    return () => {
      capListener.remove();
      idleListener.remove();
    };
  }, [map]);

  // Sync built-in Google Street View Panorama visibility listener (including Pegman drops)
  useEffect(() => {
    if (!map) return;
    const pano = map.getStreetView?.();
    if (!pano) return;
    const visListener = pano.addListener('visible_changed', () => {
      const visible = Boolean(pano.getVisible());
      setIsGoogleStreetViewOpen(visible);
      if (visible) {
        setStreetViewTarget(null);
        const pos = pano.getPosition();
        if (pos) {
          setGoogleStreetViewPoint({
            lat: pos.lat(),
            lng: pos.lng(),
          });
        }
      }
    });
    return () => {
      visListener.remove();
    };
  }, [map]);

  // Notify top-level app if Maps JS API fails authentication/quota
  useEffect(() => {
    if (loadingStatus === APILoadingStatus.AUTH_FAILURE) {
      onQuotaExceededRef.current();
    }
  }, [loadingStatus]);

  // Client-side Places resolution for any catalog station lacking verified coordinates yet
  useEffect(() => {
    if (!placesLib) return;
    const missing = stations.filter(
      (s) =>
        (typeof s.lat !== 'number' || typeof s.lng !== 'number') &&
        !attemptedStationLookupRef.current[s.id],
    );
    if (missing.length === 0) return;

    let cancelled = false;

    async function resolveMissingStations() {
      const resolvedMap: Record<
        string,
        {
          lat: number;
          lng: number;
          placeId?: string;
          formattedAddress?: string;
        }
      > = {};

      for (const station of missing) {
        if (cancelled) break;
        attemptedStationLookupRef.current[station.id] = true;
        try {
          const response = await placesLib!.Place.searchByText({
            textQuery: station.geocodeQuery,
            fields: ['id', 'location', 'formattedAddress'],
            region: 'uz',
            maxResultCount: 1,
            internalUsageAttributionIds: ['gmp_mcp_codeassist_v1_aistudio'],
          });
          const topPlace = response?.places?.[0];
          const loc = topPlace?.location;
          if (loc) {
            resolvedMap[station.id] = {
              lat: typeof loc.lat === 'function' ? loc.lat() : Number(loc.lat),
              lng: typeof loc.lng === 'function' ? loc.lng() : Number(loc.lng),
              placeId: topPlace.id,
              formattedAddress: topPlace.formattedAddress ?? undefined,
            };
          }
        } catch (err) {
          if (isQuotaErrorMessage(err)) {
            onQuotaExceededRef.current();
            break;
          }
        }
      }

      if (!cancelled && Object.keys(resolvedMap).length > 0) {
        onStationsResolvedRef.current(resolvedMap);
      }
    }

    void resolveMissingStations();

    return () => {
      cancelled = true;
    };
  }, [placesLib, stations]);

  // Fetch all nearby places around driver's location using Places API (New) searchNearby
  useEffect(() => {
    if (!showNearbyPlaces || !placesLib || !driverLocation) return;

    const originMovedEnough = shouldRefreshOrigin(
      lastNearbyOriginRef.current,
      driverLocation,
      250,
    );
    const langChanged = lastNearbyLangRef.current !== lang;
    if (!originMovedEnough && !langChanged) {
      return;
    }

    const originSnapshot: LatLngPoint = {
      lat: driverLocation.lat,
      lng: driverLocation.lng,
    };
    if (originMovedEnough) {
      setNearbyPlaces([]);
      setSelectedNearbyPlaceId(null);
    }
    lastNearbyOriginRef.current = originSnapshot;
    lastNearbyLangRef.current = lang;

    let cancelled = false;
    setNearbyLoading(true);

    async function loadNearbyPlaces() {
      try {
        const res = await placesLib!.Place.searchNearby({
          fields: [
            'id',
            'displayName',
            'location',
            'formattedAddress',
            'primaryType',
            'primaryTypeDisplayName',
            'types',
            'googleMapsURI',
          ],
          locationRestriction: {
            center: { lat: originSnapshot.lat, lng: originSnapshot.lng },
            radius: 3000,
          },
          maxResultCount: 16,
          rankPreference: 'DISTANCE',
          language: lang,
          region: 'uz',
          internalUsageAttributionIds: ['gmp_mcp_codeassist_v1_aistudio'],
        });

        if (cancelled) return;
        const parsed: NearbyPlaceItem[] = [];
        for (const place of res?.places ?? []) {
          const loc = place.location;
          if (!loc) continue;
          const pLat = typeof loc.lat === 'function' ? loc.lat() : Number(loc.lat);
          const pLng = typeof loc.lng === 'function' ? loc.lng() : Number(loc.lng);
          if (!Number.isFinite(pLat) || !Number.isFinite(pLng)) continue;

          const category = classifyNearbyPlaceCategory(
            place.primaryType,
            place.types,
          );
          const distanceKm = haversineDistanceKm(originSnapshot, {
            lat: pLat,
            lng: pLng,
          });
          parsed.push({
            id: place.id || `${pLat.toFixed(5)}-${pLng.toFixed(5)}`,
            name: place.displayName || place.primaryTypeDisplayName || '—',
            address: place.formattedAddress || '',
            category,
            primaryTypeLabel:
              place.primaryTypeDisplayName || place.primaryType || '',
            lat: pLat,
            lng: pLng,
            distanceKm,
            googleMapsURI: place.googleMapsURI ?? undefined,
          });
        }
        parsed.sort((a, b) => a.distanceKm - b.distanceKm);
        setNearbyPlaces(parsed);
      } catch (err) {
        if (isQuotaErrorMessage(err)) {
          onQuotaExceededRef.current();
        }
      } finally {
        if (!cancelled) {
          setNearbyLoading(false);
        }
      }
    }

    void loadNearbyPlaces();

    return () => {
      cancelled = true;
    };
  }, [
    showNearbyPlaces,
    placesLib,
    driverLocation?.lat,
    driverLocation?.lng,
    lang,
  ]);

  // Debounced Places Autocomplete (New) for custom starting point in Uzbekistan
  useEffect(() => {
    if (hideOriginSearch) return;
    const trimmed = originQuery.trim();
    if (!placesLib || trimmed.length < 3) {
      setSuggestions([]);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setSearchingPlaces(true);
      try {
        if (!sessionTokenRef.current) {
          sessionTokenRef.current = new placesLib.AutocompleteSessionToken();
        }
        const res =
          await placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions({
            input: trimmed,
            sessionToken: sessionTokenRef.current,
            includedRegionCodes: ['uz'],
            language: lang,
          });

        if (cancelled) return;
        const items: AutocompleteItem[] = [];
        for (const suggestion of res?.suggestions ?? []) {
          const pred = suggestion.placePrediction;
          if (!pred) continue;
          items.push({
            id: pred.placeId,
            label: pred.mainText?.text || pred.text?.text || '',
            secondary: pred.secondaryText?.text || '',
            prediction: pred,
          });
        }
        setSuggestions(items.slice(0, 5));
      } catch (err) {
        if (isQuotaErrorMessage(err)) {
          onQuotaExceededRef.current();
        }
        if (!cancelled) setSuggestions([]);
      } finally {
        if (!cancelled) setSearchingPlaces(false);
      }
    }, 260);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [hideOriginSearch, originQuery, placesLib, lang]);

  async function handleSelectSuggestion(item: AutocompleteItem) {
    try {
      const place = item.prediction.toPlace();
      await place.fetchFields({
        fields: ['location', 'formattedAddress', 'displayName'],
      });
      // Reset session token immediately after fetchFields closes the billing session
      if (placesLib) {
        sessionTokenRef.current = new placesLib.AutocompleteSessionToken();
      }
      const loc = place.location;
      if (loc) {
        const lat = typeof loc.lat === 'function' ? loc.lat() : Number(loc.lat);
        const lng = typeof loc.lng === 'function' ? loc.lng() : Number(loc.lng);
        const label =
          place.displayName || place.formattedAddress || item.label;
        onOriginSelected({ lat, lng, label, isLive: false });
        setOriginQuery(label);
        setSuggestions([]);
      }
    } catch (err) {
      if (isQuotaErrorMessage(err)) {
        onQuotaExceeded();
      }
    }
  }

  const targetStation = useMemo(
    () => stations.find((s) => s.id === targetStationId) || null,
    [stations, targetStationId],
  );

  // Compute driving route via Routes JS SDK (`Route.computeRoutes`) throttled at 60m on live GPS moves
  useEffect(() => {
    if (isFallbackMode) {
      clearPolylines();
      return;
    }
    if (
      !routesLib ||
      !map ||
      !driverLocation ||
      !targetStation ||
      typeof targetStation.lat !== 'number' ||
      typeof targetStation.lng !== 'number'
    ) {
      clearPolylines();
      lastRoutedMapRef.current = null;
      lastRoutedOriginRef.current = null;
      lastRoutedStationIdRef.current = null;
      onRouteComputedRef.current(null);
      onRouteLoadingChangeRef.current?.(false);
      return;
    }

    const mapChanged = lastRoutedMapRef.current !== map;
    const stationChanged = lastRoutedStationIdRef.current !== targetStation.id;
    const langChanged = lastRoutedLangRef.current !== lang;
    const movedEnough = shouldRefreshOrigin(
      lastRoutedOriginRef.current,
      driverLocation,
      60,
    );

    if (
      !mapChanged &&
      !stationChanged &&
      !langChanged &&
      !movedEnough &&
      polylinesRef.current.length > 0
    ) {
      return;
    }

    const activeMap = map;
    const activeRoutesLib = routesLib;
    const activeOrigin: LatLngPoint = {
      lat: driverLocation.lat,
      lng: driverLocation.lng,
    };
    const activeTarget = targetStation;
    const destLat = activeTarget.lat as number;
    const destLng = activeTarget.lng as number;
    const shouldFitViewport =
      mapChanged || stationChanged || polylinesRef.current.length === 0;

    lastRoutedMapRef.current = activeMap;
    lastRoutedOriginRef.current = activeOrigin;
    lastRoutedStationIdRef.current = activeTarget.id;
    lastRoutedLangRef.current = lang;

    let cancelled = false;
    onRouteLoadingChangeRef.current?.(true);

    async function compute() {
      try {
        const result = await activeRoutesLib.Route.computeRoutes({
          origin: { lat: activeOrigin.lat, lng: activeOrigin.lng },
          destination: { lat: destLat, lng: destLng },
          travelMode: 'DRIVING' as google.maps.TravelModeString,
          fields: [
            'path',
            'distanceMeters',
            'durationMillis',
            'viewport',
            'legs',
            'localizedValues',
          ],
          language: lang,
          region: 'uz',
        });

        if (cancelled) return;
        const primaryRoute = result?.routes?.[0];
        clearPolylines();

        if (!primaryRoute) {
          onRouteComputedRef.current(null);
          return;
        }

        const created = primaryRoute.createPolylines({
          polylineOptions: {
            strokeColor: '#2563EB',
            strokeWeight: 6,
            strokeOpacity: 0.9,
          },
        });
        for (const poly of created) {
          poly.setMap(activeMap);
        }
        polylinesRef.current = created;

        if (shouldFitViewport) {
          if (primaryRoute.viewport) {
            activeMap.fitBounds(primaryRoute.viewport, 48);
          } else {
            activeMap.panTo({ lat: destLat, lng: destLng });
          }
        }

        const steps: string[] = [];
        const legs = primaryRoute.legs ?? [];
        for (const leg of legs) {
          for (const step of leg.steps ?? []) {
            if (step.instructions && step.instructions.trim()) {
              steps.push(step.instructions.trim());
            }
            if (steps.length >= 6) break;
          }
          if (steps.length >= 6) break;
        }

        onRouteComputedRef.current({
          stationId: activeTarget.id,
          distanceMeters: primaryRoute.distanceMeters ?? 0,
          durationMillis: primaryRoute.durationMillis ?? null,
          steps,
        });
      } catch (err) {
        if (!cancelled) {
          onRouteComputedRef.current(null);
          if (isQuotaErrorMessage(err)) {
            onQuotaExceededRef.current();
          }
        }
      } finally {
        if (!cancelled) {
          onRouteLoadingChangeRef.current?.(false);
        }
      }
    }

    void compute();

    return () => {
      cancelled = true;
    };
  }, [
    isFallbackMode,
    routesLib,
    map,
    driverLocation?.lat,
    driverLocation?.lng,
    targetStation?.id,
    targetStation?.lat,
    targetStation?.lng,
    lang,
    clearPolylines,
  ]);

  // Render live GPS accuracy halo ring on Google Maps
  useEffect(() => {
    if (
      isFallbackMode ||
      !map ||
      !driverLocation ||
      !driverLocation.isLive ||
      typeof driverLocation.accuracy !== 'number' ||
      driverLocation.accuracy <= 0 ||
      typeof google === 'undefined' ||
      !google.maps?.Circle
    ) {
      if (accuracyCircleRef.current) {
        accuracyCircleRef.current.setMap(null);
        accuracyCircleRef.current = null;
      }
      return;
    }

    const center = { lat: driverLocation.lat, lng: driverLocation.lng };
    if (!accuracyCircleRef.current) {
      accuracyCircleRef.current = new google.maps.Circle({
        map,
        center,
        radius: driverLocation.accuracy,
        fillColor: '#2563EB',
        fillOpacity: 0.14,
        strokeColor: '#2563EB',
        strokeOpacity: 0.45,
        strokeWeight: 1.5,
        clickable: false,
        zIndex: 5,
      });
    } else {
      accuracyCircleRef.current.setCenter(center);
      accuracyCircleRef.current.setRadius(driverLocation.accuracy);
      if (accuracyCircleRef.current.getMap() !== map) {
        accuracyCircleRef.current.setMap(map);
      }
    }
  }, [
    isFallbackMode,
    map,
    driverLocation?.lat,
    driverLocation?.lng,
    driverLocation?.accuracy,
    driverLocation?.isLive,
  ]);

  // Pause Follow-Me camera when the user drags the Google Map manually
  useEffect(() => {
    if (!map) return;
    const listener = map.addListener('dragstart', () => {
      setFollowDriver(false);
    });
    return () => {
      listener.remove();
    };
  }, [map]);

  // Re-engage Follow-Me automatically when live GPS transitions from off -> on
  useEffect(() => {
    const isLive = Boolean(driverLocation?.isLive);
    if (isLive && !prevIsLiveRef.current) {
      setFollowDriver(true);
    }
    prevIsLiveRef.current = isLive;
  }, [driverLocation?.isLive]);

  // Smoothly follow driver when live GPS updates and Follow-Me is active, or center initially
  useEffect(() => {
    if (!map) return;
    if (
      driverLocation?.isLive &&
      followDriver &&
      !infoStationId &&
      !selectedNearbyPlaceId
    ) {
      map.panTo({ lat: driverLocation.lat, lng: driverLocation.lng });
      initialCenteredMapRef.current = map;
      return;
    }
    if (initialCenteredMapRef.current !== map) {
      initialCenteredMapRef.current = map;
      if (cameraStateRef.current) {
        map.setCenter({
          lat: cameraStateRef.current.lat,
          lng: cameraStateRef.current.lng,
        });
        map.setZoom(cameraStateRef.current.zoom);
      } else if (driverLocation && !targetStation) {
        map.panTo({ lat: driverLocation.lat, lng: driverLocation.lng });
        map.setZoom(12);
      } else if (!driverLocation && stations.length > 0) {
        const firstResolved = stations.find(
          (s) => typeof s.lat === 'number' && typeof s.lng === 'number',
        );
        if (firstResolved) {
          map.panTo({
            lat: firstResolved.lat as number,
            lng: firstResolved.lng as number,
          });
        }
      }
    }
  }, [
    map,
    followDriver,
    infoStationId,
    selectedNearbyPlaceId,
    driverLocation?.lat,
    driverLocation?.lng,
    driverLocation?.isLive,
    targetStation,
    stations,
  ]);

  // Recenter Google Maps immediately when city/origin jumps (>250m) or "Моё местоположение" / city button is clicked
  useEffect(() => {
    const nonceChanged =
      centerOnDriverNonce > 0 &&
      centerOnDriverNonce !== lastHandledCenterNonceRef.current;
    const originJumped =
      Boolean(driverLocation) &&
      !driverLocation?.isLive &&
      shouldRefreshOrigin(lastSyncedOriginRef.current, driverLocation!, 250);

    if (!nonceChanged && !originJumped) {
      return;
    }

    if (nonceChanged) {
      lastHandledCenterNonceRef.current = centerOnDriverNonce;
    }
    if (driverLocation) {
      lastSyncedOriginRef.current = {
        lat: driverLocation.lat,
        lng: driverLocation.lng,
      };
      const nextZoom = nonceChanged && driverLocation.isLive ? 14 : 12;
      cameraStateRef.current = {
        lat: driverLocation.lat,
        lng: driverLocation.lng,
        zoom: nextZoom,
      };
      setInfoStationId(null);
      setInfoMarkerAnchor(null);
      setSelectedNearbyPlaceId(null);
      setFollowDriver(true);
      if (!isFallbackMode && map) {
        map.setCenter({ lat: driverLocation.lat, lng: driverLocation.lng });
        map.setZoom(nextZoom);
      }
    }
  }, [
    centerOnDriverNonce,
    isFallbackMode,
    map,
    driverLocation?.lat,
    driverLocation?.lng,
    driverLocation?.isLive,
  ]);

  const lastFilterFocusKeyRef = useRef<string>('');
  useEffect(() => {
    if (!hasActiveFilter || !filterFocusKey) {
      lastFilterFocusKeyRef.current = '';
      return;
    }
    if (lastFilterFocusKeyRef.current === filterFocusKey) return;
    lastFilterFocusKeyRef.current = filterFocusKey;
    if (isFallbackMode || !map) return;

    const pool =
      highlightedStationIds && highlightedStationIds.length > 0
        ? stations.filter((s) => highlightedStationIds.includes(s.id))
        : stations.slice(0, 6);
    const withCoords = pool.filter(
      (s) => typeof s.lat === 'number' && typeof s.lng === 'number',
    );
    if (withCoords.length === 0) return;
    setFollowDriver(false);
    if (withCoords.length === 1) {
      map.panTo({
        lat: withCoords[0].lat as number,
        lng: withCoords[0].lng as number,
      });
      map.setZoom(14);
    } else if (typeof google !== 'undefined' && google.maps?.LatLngBounds) {
      const bounds = new google.maps.LatLngBounds();
      for (const s of withCoords) {
        bounds.extend({ lat: s.lat as number, lng: s.lng as number });
      }
      map.fitBounds(bounds, 64);
    }
  }, [
    hasActiveFilter,
    filterFocusKey,
    isFallbackMode,
    map,
    highlightedStationIds,
    stations,
  ]);

  const handleFitAllUzbekistan = useCallback(() => {
    setFollowDriver(false);
    setInfoStationId(null);
    if (!map || typeof google === 'undefined' || !google.maps?.LatLngBounds) {
      return;
    }
    const bounds = new google.maps.LatLngBounds();
    let count = 0;
    for (const s of stations) {
      if (typeof s.lat === 'number' && typeof s.lng === 'number') {
        bounds.extend({ lat: s.lat, lng: s.lng });
        count++;
      }
    }
    if (count > 0) {
      map.fitBounds(bounds, 56);
    }
  }, [map, stations]);

  const activeInfoStation = useMemo(
    () =>
      stations.find(
        (s) =>
          s.id === infoStationId &&
          typeof s.lat === 'number' &&
          typeof s.lng === 'number',
      ) || null,
    [stations, infoStationId],
  );

  const filteredNearbyPlaces = useMemo(() => {
    const base =
      nearbyCategory === 'all'
        ? nearbyPlaces
        : nearbyPlaces.filter((p) => p.category === nearbyCategory);
    return prioritizeNearbyPlaces(base, searchQuery, fuelFilter);
  }, [nearbyPlaces, nearbyCategory, searchQuery, fuelFilter]);

  const activeNearbyPlace = useMemo(
    () => nearbyPlaces.find((p) => p.id === selectedNearbyPlaceId) || null,
    [nearbyPlaces, selectedNearbyPlaceId],
  );

  const infoFuelCode: FuelCode =
    (fuelFilter !== 'all' && activeInfoStation?.prices[fuelFilter]
      ? fuelFilter
      : ALL_FUEL_CODES.find((c) => Boolean(activeInfoStation?.prices[c]))) ?? 'metan';

  const mapHeightClass = compact
    ? 'h-[280px] sm:h-[320px]'
    : expanded
      ? 'h-[480px] sm:h-[580px]'
      : 'h-[380px] sm:h-[440px]';

  const handleFocusNearbyPlace = useCallback(
    (place: NearbyPlaceItem) => {
      setInfoStationId(null);
      setSelectedNearbyPlaceId(place.id);
      if (map) {
        map.panTo({ lat: place.lat, lng: place.lng });
        const currentZoom = map.getZoom();
        if (!currentZoom || currentZoom < 14) {
          map.setZoom(15);
        }
      }
    },
    [map],
  );

  const onNearbyPlacesSyncRef = useRef(onNearbyPlacesSync);
  onNearbyPlacesSyncRef.current = onNearbyPlacesSync;

  useEffect(() => {
    onNearbyPlacesSyncRef.current?.({
      places: filteredNearbyPlaces,
      category: nearbyCategory,
      selectedPlaceId: selectedNearbyPlaceId,
      loading: nearbyLoading,
    });
  }, [filteredNearbyPlaces, nearbyCategory, selectedNearbyPlaceId, nearbyLoading]);

  const lastNearbyActionNonceRef = useRef(0);
  useEffect(() => {
    if (
      !externalNearbyAction ||
      externalNearbyAction.nonce === lastNearbyActionNonceRef.current
    ) {
      return;
    }
    lastNearbyActionNonceRef.current = externalNearbyAction.nonce;
    if (externalNearbyAction.category) {
      setNearbyCategory(externalNearbyAction.category);
    }
    if (externalNearbyAction.place) {
      handleFocusNearbyPlace(externalNearbyAction.place);
    }
  }, [externalNearbyAction, handleFocusNearbyPlace]);

  const resolveDefault360Target = useCallback(
    (explicitStation?: RankedStation | null): StreetView360Target => {
      const candidate =
        explicitStation ||
        activeInfoStation ||
        targetStation ||
        stations.find(
          (s) =>
            s.id === selectedStationId &&
            typeof s.lat === 'number' &&
            typeof s.lng === 'number',
        ) ||
        stations.find(
          (s) => typeof s.lat === 'number' && typeof s.lng === 'number',
        ) ||
        null;

      if (
        candidate &&
        typeof candidate.lat === 'number' &&
        typeof candidate.lng === 'number'
      ) {
        return {
          lat: candidate.lat,
          lng: candidate.lng,
          title: localizeStationName(candidate.id, candidate.name),
          subtitle:
            candidate.formattedAddress ||
            localizeStationAddress(candidate.id, candidate.address),
          stationId: candidate.id,
        };
      }
      if (driverLocation) {
        return {
          lat: driverLocation.lat,
          lng: driverLocation.lng,
          title: driverLocation.label
            ? localizeCity(driverLocation.label)
            : t.youAreHere,
        };
      }
      return {
        lat: 41.3111,
        lng: 69.2797,
        title: `${localizeCity('Ташкент')} · Veltrix`,
      };
    },
    [
      activeInfoStation,
      targetStation,
      stations,
      selectedStationId,
      driverLocation,
      t.youAreHere,
      localizeCity,
      localizeStationName,
      localizeStationAddress,
    ],
  );

  const handleClose360View = useCallback(() => {
    setStreetViewTarget(null);
    setLookingUpStreetView(false);
    if (map) {
      try {
        const pano = map.getStreetView?.();
        if (pano?.getVisible?.()) {
          pano.setVisible(false);
        }
      } catch {
        // Ignore if StreetViewPanorama unavailable
      }
    }
    setIsGoogleStreetViewOpen(false);
  }, [map]);

  const open360AtTarget = useCallback(
    async (target: StreetView360Target) => {
      setInfoStationId(null);

      // If fallback map or StreetView library unavailable, open custom StreetView360Overlay directly
      if (isFallbackMode || !map || !streetViewLib?.StreetViewService) {
        setIsGoogleStreetViewOpen(false);
        setStreetViewTarget(target);
        return;
      }

      setLookingUpStreetView(true);
      try {
        const svService = new streetViewLib.StreetViewService();
        let panoData: google.maps.StreetViewPanoramaData | null = null;

        try {
          const res = await svService.getPanorama({
            location: { lat: target.lat, lng: target.lng },
            radius: 400,
            preference: streetViewLib.StreetViewPreference?.NEAREST,
          });
          panoData = res?.data ?? null;
        } catch {
          try {
            const wider = await svService.getPanorama({
              location: { lat: target.lat, lng: target.lng },
              radius: 2000,
              preference: streetViewLib.StreetViewPreference?.NEAREST,
            });
            panoData = wider?.data ?? null;
          } catch {
            panoData = null;
          }
        }

        const panoLatLng = panoData?.location?.latLng;
        if (panoLatLng && map.getStreetView) {
          const pano = map.getStreetView();
          const pLat = panoLatLng.lat();
          const pLng = panoLatLng.lng();
          const initialHeading = computeBearingDegrees(
            { lat: pLat, lng: pLng },
            { lat: target.lat, lng: target.lng },
          );
          pano.setPosition(panoLatLng);
          pano.setPov({ heading: initialHeading, pitch: 4 });
          pano.setOptions({
            addressControl: false,
            enableCloseButton: false,
            motionTracking: false,
            linksControl: true,
            panControl: true,
            zoomControl: true,
          });
          pano.setVisible(true);
          setStreetViewTarget(null);
          setGoogleStreetViewTitle(target.title);
          setGoogleStreetViewPoint({ lat: pLat, lng: pLng });
          setIsGoogleStreetViewOpen(true);
          return;
        }
      } catch {
        // Fall through to interactive 360° satellite/street overlay
      } finally {
        setLookingUpStreetView(false);
      }

      setIsGoogleStreetViewOpen(false);
      setStreetViewTarget(target);
    },
    [isFallbackMode, map, streetViewLib],
  );

  const handleOpen360ForTarget = useCallback(
    async (explicitStation?: RankedStation | null) => {
      const target = resolveDefault360Target(explicitStation);
      await open360AtTarget(target);
    },
    [resolveDefault360Target, open360AtTarget],
  );

  const getActiveMapViewport = useCallback(() => {
    if (!isFallbackMode && map) {
      const center = map.getCenter?.();
      const zoom = map.getZoom?.();
      return {
        lat: center ? center.lat() : 41.3111,
        lng: center ? center.lng() : 69.2797,
        zoom: typeof zoom === 'number' && Number.isFinite(zoom) ? zoom : 12,
      };
    }
    return fallbackViewportRef.current;
  }, [isFallbackMode, map]);

  const resolvePegmanDrop = useCallback(
    (xPx: number, yPx: number, width: number, height: number): StreetView360Target => {
      const vp = getActiveMapViewport();
      const snapped = findNearestSnapStation(
        xPx,
        yPx,
        vp.lat,
        vp.lng,
        vp.zoom,
        width,
        height,
        stations,
        44,
      );
      if (snapped && typeof snapped.lat === 'number' && typeof snapped.lng === 'number') {
        onSelectStation(snapped.id);
        return {
          lat: snapped.lat,
          lng: snapped.lng,
          title: localizeStationName(snapped.id, snapped.name),
          subtitle:
            snapped.formattedAddress ||
            localizeStationAddress(snapped.id, snapped.address),
          stationId: snapped.id,
        };
      }
      const pt = pixelOffsetToLatLng(
        vp.lat,
        vp.lng,
        vp.zoom,
        xPx - width / 2,
        yPx - height / 2,
      );
      return {
        lat: pt.lat,
        lng: pt.lng,
        title: t.pegmanDroppedPointLabel,
        subtitle: formatCoordinates(pt.lat, pt.lng),
      };
    },
    [
      getActiveMapViewport,
      stations,
      onSelectStation,
      t.pegmanDroppedPointLabel,
      localizeStationName,
      localizeStationAddress,
    ],
  );

  const resolvePegmanSnapPreview = useCallback(
    (xPx: number, yPx: number, width: number, height: number): string | null => {
      const vp = getActiveMapViewport();
      const snapped = findNearestSnapStation(
        xPx,
        yPx,
        vp.lat,
        vp.lng,
        vp.zoom,
        width,
        height,
        stations,
        44,
      );
      return snapped ? localizeStationName(snapped.id, snapped.name) : null;
    },
    [getActiveMapViewport, stations, localizeStationName],
  );

  // Trigger 360° panorama when requested externally from station directory card
  useEffect(() => {
    if (
      !externalStreetViewRequest ||
      externalStreetViewRequest.nonce === lastHandledSvNonceRef.current
    ) {
      return;
    }
    lastHandledSvNonceRef.current = externalStreetViewRequest.nonce;
    const match =
      stations.find((s) => s.id === externalStreetViewRequest.stationId) || null;
    void handleOpen360ForTarget(match);
  }, [externalStreetViewRequest, stations, handleOpen360ForTarget]);

  async function handleFallbackOriginGeocode() {
    const trimmed = originQuery.trim();
    if (trimmed.length < 3) return;
    setSearchingPlaces(true);
    try {
      const geo = await geocodeAddressQuery(trimmed);
      if (typeof geo.lat === 'number' && typeof geo.lng === 'number') {
        const label = geo.formattedAddress || trimmed;
        onOriginSelected({ lat: geo.lat, lng: geo.lng, label, isLive: false });
        setOriginQuery(label);
        setSuggestions([]);
      }
    } catch (err) {
      if (isQuotaErrorMessage(err)) {
        onQuotaExceeded();
      }
    } finally {
      setSearchingPlaces(false);
    }
  }

  return (
    <div className="space-y-3">
      {/* Autocomplete origin search */}
      {!hideOriginSearch && (
        <div className="relative">
          <div className="relative flex items-center">
            <Search
              className="pointer-events-none absolute left-3.5 h-4 w-4 text-[var(--dz-ink-muted)]"
              aria-hidden="true"
            />
            <input
              type="text"
              value={originQuery}
              onChange={(e) => setOriginQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (!placesLib || isFallbackMode)) {
                  e.preventDefault();
                  void handleFallbackOriginGeocode();
                }
              }}
              placeholder={t.searchOriginPlaceholder}
              aria-label={t.driverLocationLabel}
              className="dz-focus h-11 w-full rounded-xl border border-[var(--dz-border)] bg-[var(--dz-surface)] pl-10 pr-10 text-sm text-[var(--dz-ink)] placeholder:text-[var(--dz-ink-muted)]"
            />
            {searchingPlaces && (
              <Loader2
                className="absolute right-3.5 h-4 w-4 animate-spin text-[var(--dz-primary)]"
                aria-hidden="true"
              />
            )}
          </div>

          {suggestions.length > 0 && (
            <ul
              role="listbox"
              className="dz-panel-enter absolute left-0 right-0 top-12 z-30 max-h-60 overflow-y-auto rounded-2xl border border-[var(--dz-border)] bg-[var(--dz-surface)] p-1.5 shadow-[var(--dz-shadow-card)]"
            >
              {suggestions.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => void handleSelectSuggestion(item)}
                    className="flex w-full items-start gap-2.5 rounded-xl px-3 py-2 text-left text-xs transition-colors hover:bg-[var(--dz-surface-tint)]"
                  >
                    <MapPin
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--dz-primary)]"
                      aria-hidden="true"
                    />
                    <span>
                      <span className="block font-semibold text-[var(--dz-ink)]">
                        {item.label}
                      </span>
                      {item.secondary && (
                        <span className="block text-[11px] text-[var(--dz-ink-muted)]">
                          {item.secondary}
                        </span>
                      )}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Interactive Google Map (with seamless interactive tile/route fallback if script cannot load) */}
      <div
        ref={mapContainerRef}
        data-testid="google-map-container"
        data-map-layer={mapLayerMode}
        style={{
          minHeight: compact ? '280px' : expanded ? '480px' : '380px',
        }}
        className={`relative ${mapHeightClass} w-full overflow-hidden rounded-2xl border border-[var(--dz-border)] bg-[#F1F5F9] dark:bg-[#18181B] transition-[height] duration-200`}
      >
        <MapViewModeBar
          mapLayerMode={mapLayerMode}
          showSatelliteLabels={showSatelliteLabels}
          is360Active={Boolean(streetViewTarget) || isGoogleStreetViewOpen}
          onChangeLayerMode={(mode) => {
            setMapLayerMode(mode);
            if (isGoogleStreetViewOpen || streetViewTarget) {
              handleClose360View();
            }
          }}
          onToggleLabels={() => setShowSatelliteLabels((prev) => !prev)}
          onOpen360={() => void handleOpen360ForTarget()}
        />

        {isFallbackMode ? (
          <>
            <InteractiveFallbackMap
              stations={stations}
              driverLocation={driverLocation}
              targetStationId={targetStationId}
              selectedStationId={selectedStationId}
              fuelFilter={fuelFilter}
              lang={lang}
              locationMode={locationMode}
              mapLayerMode={mapLayerMode}
              showSatelliteLabels={showSatelliteLabels}
              pegmanDragging={pegmanDragging}
              compact={compact}
              expanded={expanded}
              centerOnDriverNonce={centerOnDriverNonce}
              onSelectStation={onSelectStation}
              onChooseAndRefuel={onChooseAndRefuel}
              onRequestMyLocation={onRequestMyLocation}
              onOriginSelected={onOriginSelected}
              onOpen360={(station) => void handleOpen360ForTarget(station)}
              onViewportChange={(vp) => {
                fallbackViewportRef.current = vp;
              }}
              onRouteComputed={onRouteComputed}
              onRouteLoadingChange={onRouteLoadingChange}
              onQuotaExceeded={onQuotaExceeded}
              marketMode={marketMode}
              lastPriceUpdateAt={lastPriceUpdateAt}
              highlightedStationIds={highlightedStationIds}
              hasActiveFilter={hasActiveFilter}
              filterFocusKey={filterFocusKey}
            />
            <div
              data-testid="map-fallback-notice"
              className="pointer-events-none absolute bottom-2 left-3 z-10 max-w-[70%] truncate rounded-lg border border-[var(--dz-border)] bg-[var(--dz-surface)]/90 px-2.5 py-1 text-[10px] font-medium text-[var(--dz-ink-secondary)] shadow-xs backdrop-blur-xs"
            >
              {t.mapFallbackActiveNote}
            </div>
          </>
        ) : (
          <>
            <GoogleMap
              mapId={mapIdUnavailable ? undefined : DEFAULT_MAP_ID}
              mapTypeId={
                mapLayerMode === 'roadmap'
                  ? 'roadmap'
                  : showSatelliteLabels
                    ? 'hybrid'
                    : 'satellite'
              }
              colorScheme={
                mapIdUnavailable
                  ? undefined
                  : isDark
                    ? ColorScheme.DARK
                    : ColorScheme.LIGHT
              }
              styles={
                mapIdUnavailable && mapLayerMode === 'roadmap' && isDark
                  ? DARK_RASTER_MAP_STYLES
                  : undefined
              }
              internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
              defaultCenter={
                cameraStateRef.current
                  ? {
                      lat: cameraStateRef.current.lat,
                      lng: cameraStateRef.current.lng,
                    }
                  : driverLocation
                    ? { lat: driverLocation.lat, lng: driverLocation.lng }
                    : { lat: 41.2995, lng: 69.2401 }
              }
              defaultZoom={cameraStateRef.current?.zoom ?? 12}
              minZoom={2}
              maxZoom={20}
              gestureHandling="greedy"
              zoomControl
              cameraControl={false}
              mapTypeControl={false}
              streetViewControl={false}
              fullscreenControl
              onCameraChanged={(ev) => {
                cameraStateRef.current = {
                  lat: ev.detail.center.lat,
                  lng: ev.detail.center.lng,
                  zoom: ev.detail.zoom,
                };
              }}
              onMapCapabilitiesChanged={(ev) => {
                const avail = Boolean(
                  ev.map?.getMapCapabilities?.()?.isAdvancedMarkersAvailable,
                );
                setAdvancedMarkersAvailable(avail);
                setCapabilitiesSettled(true);
              }}
              onClick={(ev) => {
                if (!pickPointMode || !ev.detail?.latLng) return;
                const lat = ev.detail.latLng.lat;
                const lng = ev.detail.latLng.lng;
                if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
                setPickPointMode(false);
                setFollowDriver(false);
                onOriginSelected({
                  lat,
                  lng,
                  label: t.manualMapPointLabel,
                  isLive: false,
                });
              }}
              style={{ width: '100%', height: '100%' }}
              className="h-full w-full"
            >
              {/* Driver Live / Starting Blue Dot Marker */}
              {driverLocation && (() => {
                const nonLiveOriginLabel =
                  locationMode === 'custom'
                    ? t.gpsSourceMapPointLabel
                    : driverLocation.label
                      ? localizeCity(driverLocation.label)
                      : t.gpsSourceCityLabel;

                if (advancedMarkersAvailable) {
                  return (
                    <AdvancedMarker
                      key={driverLocation.isLive ? 'driver-live' : 'driver-static'}
                      position={{ lat: driverLocation.lat, lng: driverLocation.lng }}
                      anchorPoint={AdvancedMarkerAnchorPoint.CENTER}
                      title={
                        driverLocation.isLive ? t.liveGpsActive : nonLiveOriginLabel
                      }
                      zIndex={60}
                    >
                      <div
                        data-testid={
                          driverLocation.isLive
                            ? 'live-driver-marker'
                            : 'user-blue-dot-marker'
                        }
                        data-origin-mode={driverLocation.isLive ? 'gps' : locationMode}
                        data-lat={String(driverLocation.lat)}
                        data-lng={String(driverLocation.lng)}
                        className="relative flex flex-col items-center justify-center"
                      >
                        {driverLocation.isLive && (
                          <span
                            aria-hidden="true"
                            className="absolute h-9 w-9 animate-ping rounded-full bg-[#2563EB]/35"
                          />
                        )}
                        <span
                          aria-hidden="true"
                          className="absolute h-6 w-6 rounded-full bg-[#2563EB]/20"
                        />
                        <span className="relative h-4 w-4 rounded-full border-[2.5px] border-white bg-[#2563EB] shadow-[0_2px_8px_rgba(37,99,235,0.6)]" />
                        {driverLocation.isLive ? (
                          <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-[#18181B]/90 px-1.5 py-0.5 text-[9px] font-bold text-white shadow-sm whitespace-nowrap">
                            <span className="h-1.5 w-1.5 rounded-full bg-[#22C55E]" />
                            <span>
                              {t.driverMarkerSelf} · LIVE
                              {typeof driverLocation.accuracy === 'number'
                                ? ` ±${driverLocation.accuracy}${t.meterUnit}`
                                : ''}
                            </span>
                          </span>
                        ) : (
                          <span className="mt-1 inline-flex items-center rounded-full bg-[#18181B]/85 px-1.5 py-0.5 text-[9px] font-bold text-white shadow-sm whitespace-nowrap">
                            {nonLiveOriginLabel}
                          </span>
                        )}
                      </div>
                    </AdvancedMarker>
                  );
                }

                if (capabilitiesSettled || mapIdUnavailable) {
                  return (
                    <Marker
                      key={driverLocation.isLive ? 'driver-live-fb' : 'driver-static-fb'}
                      position={{ lat: driverLocation.lat, lng: driverLocation.lng }}
                      title={
                        driverLocation.isLive ? t.liveGpsActive : nonLiveOriginLabel
                      }
                      icon={
                        typeof google !== 'undefined' && google.maps?.SymbolPath
                          ? {
                              path: google.maps.SymbolPath.CIRCLE,
                              scale: 8,
                              fillColor: '#2563EB',
                              fillOpacity: 1,
                              strokeColor: '#FFFFFF',
                              strokeWeight: 2.5,
                            }
                          : undefined
                      }
                      zIndex={60}
                    />
                  );
                }

                return null;
              })()}

              {/* Catalog Station Live Price + Delta Pins */}
              {stations.map((station) => {
                if (
                  typeof station.lat !== 'number' ||
                  typeof station.lng !== 'number'
                ) {
                  return null;
                }
                const isTarget = station.id === targetStationId;
                const isSelected =
                  station.id === selectedStationId || station.id === infoStationId;
                const matchIdx = highlightedStationIds
                  ? highlightedStationIds.indexOf(station.id)
                  : -1;
                const isTopMatch = Boolean(hasActiveFilter && matchIdx >= 0);
                const isMaint = station.operationalStatus === 'maintenance';
                const isBusy = station.operationalStatus === 'busy';

                const displayFuel: FuelCode =
                  (fuelFilter !== 'all' &&
                  station.prices[fuelFilter] &&
                  isFuelEnabledOnStation(station, fuelFilter)
                    ? fuelFilter
                    : ALL_FUEL_CODES.find(
                        (c) => Boolean(station.prices[c]) && isFuelEnabledOnStation(station, c),
                      ) || ALL_FUEL_CODES.find((c) => Boolean(station.prices[c]))) ?? 'metan';
                const priceVal = station.prices[displayFuel];
                const snap = station.priceSnapshots?.[displayFuel];
                const deltaUzs = snap?.deltaUzs ?? 0;

                const pillToneClass = isMaint
                  ? 'border-[#DC2626]/60 bg-[#71717A] text-white opacity-85'
                  : isTarget
                    ? 'border-white bg-[#16A34A] text-white ring-2 ring-[#16A34A]/30 scale-105'
                    : isSelected
                      ? 'border-white bg-[#2563EB] text-white ring-2 ring-[#2563EB]/30 scale-105'
                      : isTopMatch
                        ? isDark
                          ? 'border-[#3B82F6] bg-[#18181B] text-[#FAFAFA] ring-2 ring-[#2563EB]/40'
                          : 'border-[#2563EB] bg-white text-[#0F172A] ring-2 ring-[#2563EB]/35'
                        : isDark
                          ? 'border-[#3F3F46] bg-[#18181B] text-[#FAFAFA] hover:border-[#3B82F6]'
                          : 'border-[#CBD5E1] bg-white text-[#0F172A] hover:border-[#2563EB]';

                const dotColor = isMaint
                  ? 'bg-[#FCA5A5]'
                  : isBusy
                    ? 'bg-[#FBBF24]'
                    : isTarget || isSelected
                      ? 'bg-[#86EFAC]'
                      : 'bg-[#16A34A]';

                const markerZIndex = isTarget
                  ? 58
                  : isTopMatch
                    ? 48 - Math.min(matchIdx, 8)
                    : isSelected
                      ? 32
                      : 12;

                if (advancedMarkersAvailable) {
                  return (
                    <StationAdvancedMarker
                      key={station.id}
                      position={{ lat: station.lat, lng: station.lng }}
                      title={`${localizeStationName(station.id, station.name)} (${formatCoordinates(station.lat, station.lng)})`}
                      zIndex={markerZIndex}
                      onSelectWithMarker={(markerEl) => {
                        setSelectedNearbyPlaceId(null);
                        setInfoStationId(station.id);
                        setInfoMarkerAnchor(markerEl);
                        onSelectStation(station.id);
                      }}
                    >
                      <div
                        data-testid={`gmaps-station-pin-${station.id}`}
                        data-pin-priority={isTarget ? 'target' : isTopMatch ? 'match' : 'default'}
                        className="flex flex-col items-center transition-transform duration-150 hover:scale-105"
                      >
                        <div
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-bold shadow-md whitespace-nowrap ${pillToneClass} ${
                            pegmanDragging ? 'ring-2 ring-[#38BDF8]' : ''
                          }`}
                        >
                          {isTopMatch && (
                            <span
                              className={`font-mono-tabular text-[10px] font-extrabold ${
                                isTarget || isSelected ? 'text-white' : 'text-[#2563EB] dark:text-[#60A5FA]'
                              }`}
                            >
                              #{matchIdx + 1}
                            </span>
                          )}
                          <span
                            className={`h-1.5 w-1.5 shrink-0 rounded-full ${dotColor}`}
                          />
                          <span className="font-mono-tabular">
                            {typeof priceVal === 'number'
                              ? formatMoney(priceVal)
                              : fuelShortLabel(displayFuel)}
                          </span>
                          {deltaUzs !== 0 && !isMaint && (
                            <span
                              className={`font-mono-tabular text-[9px] font-extrabold ${
                                isTarget || isSelected
                                  ? 'text-white/90'
                                  : deltaUzs > 0
                                    ? isDark
                                      ? 'text-[#FBBF24]'
                                      : 'text-[#B45309]'
                                    : isDark
                                      ? 'text-[#4ADE80]'
                                      : 'text-[#15803D]'
                              }`}
                            >
                              {deltaUzs > 0 ? `▲+${deltaUzs}` : `▼${deltaUzs}`}
                            </span>
                          )}
                        </div>
                        <div
                          className={`h-2 w-2 -translate-y-1 rotate-45 shadow-xs ${
                            isMaint
                              ? 'bg-[#71717A]'
                              : isTarget
                                ? 'bg-[#16A34A]'
                                : isSelected
                                  ? 'bg-[#2563EB]'
                                  : isDark
                                    ? 'bg-[#18181B] border-r border-b border-[#3F3F46]'
                                    : 'bg-white border-r border-b border-[#CBD5E1]'
                          }`}
                        />
                      </div>
                    </StationAdvancedMarker>
                  );
                }

                if (capabilitiesSettled || mapIdUnavailable) {
                  return (
                    <Marker
                      key={`${station.id}-fb`}
                      position={{ lat: station.lat, lng: station.lng }}
                      title={`${localizeStationName(station.id, station.name)} (${formatCoordinates(station.lat, station.lng)})`}
                      label={{
                        text:
                          typeof priceVal === 'number'
                            ? formatMoney(priceVal)
                            : isTarget
                              ? '★'
                              : '⛽',
                        color: '#FFFFFF',
                        fontWeight: '700',
                        fontSize: '11px',
                      }}
                      zIndex={markerZIndex}
                      onClick={() => {
                        setSelectedNearbyPlaceId(null);
                        setInfoStationId(station.id);
                        setInfoMarkerAnchor(null);
                        onSelectStation(station.id);
                      }}
                    />
                  );
                }

                return null;
              })}

              {/* Nearby Places Pins */}
              {showNearbyPlaces &&
                filteredNearbyPlaces.map((place) => {
                  const style = NEARBY_CATEGORY_STYLES[place.category];
                  const isActive = place.id === selectedNearbyPlaceId;

                  if (advancedMarkersAvailable) {
                    return (
                      <AdvancedMarker
                        key={place.id}
                        position={{ lat: place.lat, lng: place.lng }}
                        title={`${place.name} (${formatDistanceShort(place.distanceKm, lang)})`}
                        zIndex={isActive ? 30 : 6}
                        onClick={() => handleFocusNearbyPlace(place)}
                      >
                        <div
                          className={`flex h-7 w-7 items-center justify-center rounded-full border-2 text-xs shadow-sm transition-transform ${
                            style.dotClass
                          } ${isActive ? 'scale-125 ring-2 ring-[#2563EB]/40' : ''}`}
                        >
                          <span aria-hidden="true">{style.glyph}</span>
                        </div>
                      </AdvancedMarker>
                    );
                  }

                  if (capabilitiesSettled || mapIdUnavailable) {
                    return (
                      <Marker
                        key={`${place.id}-fb`}
                        position={{ lat: place.lat, lng: place.lng }}
                        title={`${place.name} (${formatDistanceShort(place.distanceKm, lang)})`}
                        label={{
                          text: style.glyph,
                          fontSize: '11px',
                        }}
                        zIndex={isActive ? 30 : 6}
                        onClick={() => handleFocusNearbyPlace(place)}
                      />
                    );
                  }

                  return null;
                })}

              {/* Catalog Station InfoWindow */}
              {activeInfoStation &&
                typeof activeInfoStation.lat === 'number' &&
                typeof activeInfoStation.lng === 'number' && (
                  <InfoWindow
                    anchor={
                      advancedMarkersAvailable && infoMarkerAnchor
                        ? infoMarkerAnchor
                        : undefined
                    }
                    position={
                      advancedMarkersAvailable && infoMarkerAnchor
                        ? undefined
                        : {
                            lat: activeInfoStation.lat,
                            lng: activeInfoStation.lng,
                          }
                    }
                    onCloseClick={() => {
                      setInfoStationId(null);
                      setInfoMarkerAnchor(null);
                    }}
                  >
                    <div
                      data-testid="gmaps-station-infowindow"
                      className={`max-w-[290px] space-y-2 p-1 ${
                        isDark ? 'bg-[#18181B] text-[#FAFAFA]' : 'bg-white text-[#0F172A]'
                      }`}
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div
                            className={`text-xs font-bold leading-snug ${
                              isDark ? 'text-[#FAFAFA]' : 'text-[#0F172A]'
                            }`}
                          >
                            {localizeStationName(
                              activeInfoStation.id,
                              activeInfoStation.name,
                            )}
                          </div>
                          <span
                            className={`shrink-0 rounded px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold ${
                              isDark
                                ? 'bg-[#27272A] text-[#60A5FA]'
                                : 'bg-[#EFF6FF] text-[#2563EB]'
                            }`}
                          >
                            {formatDistanceShort(
                              activeInfoStation.straightDistanceKm ??
                                activeInfoStation.distanceKm,
                              lang,
                            )}
                          </span>
                        </div>
                        <div
                          className={`mt-0.5 text-[11px] ${
                            isDark ? 'text-[#A1A1AA]' : 'text-[#475569]'
                          }`}
                        >
                          {activeInfoStation.formattedAddress ||
                            localizeStationAddress(
                              activeInfoStation.id,
                              activeInfoStation.address,
                            )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-semibold">
                        <span
                          className={`rounded px-1.5 py-0.5 ${
                            activeInfoStation.operationalStatus === 'maintenance'
                              ? isDark
                                ? 'bg-red-950/60 text-red-400'
                                : 'bg-[#FEF2F2] text-[#DC2626]'
                              : activeInfoStation.operationalStatus === 'busy'
                                ? isDark
                                  ? 'bg-amber-950/60 text-amber-300'
                                  : 'bg-[#FFFBEB] text-[#D97706]'
                                : isDark
                                  ? 'bg-emerald-950/60 text-emerald-400'
                                  : 'bg-[#F0FDF4] text-[#16A34A]'
                          }`}
                        >
                          {activeInfoStation.operationalStatus === 'maintenance'
                            ? t.stationStatusMaint
                            : activeInfoStation.operationalStatus === 'busy'
                              ? t.stationStatusBusy
                              : t.stationStatusOpen}
                        </span>
                        {activeInfoStation.operationalStatus !== 'maintenance' && (
                          <span
                            className={`rounded px-1.5 py-0.5 ${
                              isDark
                                ? 'bg-[#27272A] text-[#A1A1AA]'
                                : 'bg-[#F1F5F9] text-[#475569]'
                            }`}
                          >
                            {(() => {
                              const q = getEffectiveQueueLevel(activeInfoStation);
                              return q === 'high'
                                ? t.queueHighLabel
                                : q === 'medium'
                                  ? t.queueMediumLabel
                                  : t.queueLowLabel;
                            })()}
                          </span>
                        )}
                        <span className="font-mono-tabular text-[#16A34A]">
                          {t.freeBaysCount}: {activeInfoStation.freeBaysForFuel}/
                          {activeInfoStation.bays.length}
                        </span>
                      </div>

                      <MarketLiveIndicator
                        marketMode={marketMode}
                        lastUpdatedAt={lastPriceUpdateAt}
                        compact
                        forceLightSurface={!isDark}
                        testId="gmaps-infowindow-live-indicator"
                      />

                      <div className="grid grid-cols-2 gap-1">
                        {ALL_FUEL_CODES.map((code) => {
                          const price = activeInfoStation.prices[code];
                          if (!price) return null;
                          const enabled = isFuelEnabledOnStation(activeInfoStation, code);
                          const isHighlighted = enabled && code === infoFuelCode;
                          const snap = activeInfoStation.priceSnapshots?.[code];
                          return (
                            <div
                              key={code}
                              className={`flex flex-col justify-between gap-0.5 rounded border px-1.5 py-0.5 text-[10px] ${
                                !enabled
                                  ? isDark
                                    ? 'border-[#27272A] bg-[#09090B] text-[#52525B] line-through'
                                    : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#94A3B8] line-through'
                                  : isHighlighted
                                    ? isDark
                                      ? 'border-[#2563EB]/60 bg-[#2563EB]/15 font-bold text-[#60A5FA]'
                                      : 'border-[#2563EB]/40 bg-[#EFF6FF] font-bold text-[#2563EB]'
                                    : isDark
                                      ? 'border-[#27272A] bg-[#202024] text-[#FAFAFA]'
                                      : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#0F172A]'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1">
                                <span>{fuelShortLabel(code)}</span>
                                <span className="font-mono-tabular font-bold">
                                  {enabled ? formatMoney(price) : t.creatorFuelOff}
                                </span>
                              </div>
                              {enabled && <PriceDeltaTag snapshot={snap} compact />}
                            </div>
                          );
                        })}
                      </div>

                      {(() => {
                        const hasMetan =
                          Boolean(activeInfoStation.prices.metan) &&
                          isFuelEnabledOnStation(activeInfoStation, 'metan');
                        return (
                          <div
                            className={`flex items-start gap-1.5 rounded-lg border px-2 py-1 text-[10px] font-semibold leading-snug ${
                              hasMetan
                                ? isDark
                                  ? 'border-amber-700/70 bg-amber-950/60 text-amber-100'
                                  : 'border-[#FCD34D] bg-[#FFFBEB] text-[#78350F]'
                                : isDark
                                  ? 'border-emerald-800/70 bg-emerald-950/50 text-emerald-200'
                                  : 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]'
                            }`}
                          >
                            {hasMetan ? (
                              <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0 text-[#D97706]" aria-hidden="true" />
                            ) : (
                              <ShieldCheck className="mt-0.5 h-3 w-3 shrink-0 text-[#16A34A]" aria-hidden="true" />
                            )}
                            <span>
                              {hasMetan
                                ? t.stationMetanSafetyReminder
                                : t.stationCabinSafetyAllowed}
                            </span>
                          </div>
                        );
                      })()}

                      <div className="mt-1.5 flex min-w-0 flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          disabled={activeInfoStation.operationalStatus === 'maintenance'}
                          onClick={() =>
                            onChooseAndRefuel(
                              activeInfoStation.id,
                              fuelFilter !== 'all' ? fuelFilter : undefined,
                            )
                          }
                          className="box-border inline-flex min-h-[34px] min-w-0 max-w-full flex-1 items-center justify-center gap-1.5 overflow-hidden rounded-lg bg-[#2563EB] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50"
                        >
                          <Navigation className="h-3 w-3 shrink-0" aria-hidden="true" />
                          <span className="min-w-0 truncate whitespace-nowrap">{t.refuelHereBtn}</span>
                        </button>
                        <a
                          href={buildGoogleMapsDirectionsUrl(driverLocation, {
                            lat: activeInfoStation.lat,
                            lng: activeInfoStation.lng,
                          })}
                          target="_blank"
                          rel="noopener noreferrer"
                          data-testid="infowindow-gmaps-btn"
                          title={t.openGoogleMapsBtn}
                          className={`box-border inline-flex min-h-[34px] max-w-full shrink-0 items-center justify-center gap-1.5 overflow-hidden rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold ${
                            isDark
                              ? 'border-[#3F3F46] bg-[#27272A] text-[#FAFAFA] hover:border-[#60A5FA]'
                              : 'border-[#CBD5E1] bg-white text-[#0F172A] hover:border-[#2563EB] hover:text-[#2563EB]'
                          }`}
                        >
                          <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                          <span className="min-w-0 truncate whitespace-nowrap">{t.openGoogleMapsBtn}</span>
                        </a>
                        <button
                          type="button"
                          data-testid="infowindow-360-btn"
                          onClick={() => void handleOpen360ForTarget(activeInfoStation)}
                          className={`box-border inline-flex min-h-[34px] shrink-0 items-center justify-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-bold ${
                            isDark
                              ? 'border-[#2563EB]/50 bg-[#2563EB]/20 text-[#60A5FA] hover:bg-[#2563EB]/30'
                              : 'border-[#2563EB]/35 bg-[#EFF6FF] text-[#2563EB] hover:bg-[#DBEAFE]'
                          }`}
                          title={t.mapView360Btn}
                        >
                          <Globe className="h-3 w-3 shrink-0" aria-hidden="true" />
                          <span>360°</span>
                        </button>
                      </div>
                    </div>
                  </InfoWindow>
                )}

              {/* Nearby Place InfoWindow */}
              {activeNearbyPlace && (
                <InfoWindow
                  position={{
                    lat: activeNearbyPlace.lat,
                    lng: activeNearbyPlace.lng,
                  }}
                  onCloseClick={() => setSelectedNearbyPlaceId(null)}
                >
                  <div className="max-w-[235px] space-y-1.5 bg-white p-1 text-[#0F172A]">
                    <div className="text-xs font-bold leading-snug text-[#0F172A]">
                      {activeNearbyPlace.name}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      {activeNearbyPlace.primaryTypeLabel && (
                        <span className="rounded bg-[#EFF6FF] px-1.5 py-0.5 font-semibold text-[#2563EB]">
                          {activeNearbyPlace.primaryTypeLabel}
                        </span>
                      )}
                      <span className="font-mono-tabular font-bold text-[#475569]">
                        {formatDistanceShort(activeNearbyPlace.distanceKm, lang)}
                      </span>
                    </div>
                    {activeNearbyPlace.address && (
                      <div className="text-[11px] text-[#475569]">
                        {activeNearbyPlace.address}
                      </div>
                    )}
                    <div className="font-mono-tabular text-[11px] text-[#64748B]">
                      {formatCoordinates(activeNearbyPlace.lat, activeNearbyPlace.lng)}
                    </div>
                    <a
                      href={
                        activeNearbyPlace.googleMapsURI ||
                        `https://www.google.com/maps/search/?api=1&query=${activeNearbyPlace.lat},${activeNearbyPlace.lng}`
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-1 inline-flex w-full items-center justify-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#2563EB] hover:bg-[#F8FAFC]"
                    >
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      <span>{t.openPlaceOnMap}</span>
                    </a>
                  </div>
                </InfoWindow>
              )}
            </GoogleMap>

            {loadingStatus === APILoadingStatus.LOADING && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#F8FAFC]/85 dark:bg-[#09090B]/85">
                <div className="flex items-center gap-2 rounded-2xl border border-[var(--dz-border)] bg-[var(--dz-surface)] px-4 py-2.5 text-xs font-semibold text-[var(--dz-ink)] shadow-sm">
                  <Loader2
                    className="h-4 w-4 animate-spin text-[var(--dz-primary)]"
                    aria-hidden="true"
                  />
                  <span>Google Maps...</span>
                </div>
              </div>
            )}

            {/* Native Google Street View Panorama Exit HUD */}
            {isGoogleStreetViewOpen && (
              <div
                data-testid="google-streetview-hud"
                className="pointer-events-none absolute left-3 right-3 top-3 z-30 flex flex-wrap items-center justify-between gap-2"
              >
                <div className="pointer-events-auto flex items-center gap-2">
                  <button
                    type="button"
                    data-testid="exit-360-btn"
                    onClick={handleClose360View}
                    className="dz-focus inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-[#18181B]/90 px-3 py-2 text-xs font-bold text-white shadow-lg backdrop-blur-md hover:bg-[#27272A]"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t.mapExit360Btn}</span>
                  </button>
                  {googleStreetViewTitle && (
                    <span className="hidden rounded-xl border border-white/15 bg-[#18181B]/85 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur-md sm:inline-block">
                      {googleStreetViewTitle}
                    </span>
                  )}
                </div>

                {googleStreetViewPoint && (
                  <a
                    href={buildGoogleMapsStreetViewUrl(googleStreetViewPoint)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="pointer-events-auto dz-focus inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-[#2563EB] px-3 py-2 text-xs font-semibold text-white shadow-lg transition-colors hover:bg-[#1D4ED8]"
                  >
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t.streetViewOpenExternal}</span>
                  </a>
                )}
              </div>
            )}

            {pickPointMode && !streetViewTarget && !isGoogleStreetViewOpen && (
              <div
                data-testid="pick-map-point-banner"
                className="pointer-events-none absolute left-1/2 top-16 z-30 -translate-x-1/2 rounded-xl border border-[var(--dz-primary)] bg-[var(--dz-surface)]/95 px-3 py-1.5 text-xs font-semibold text-[var(--dz-primary)] shadow-md backdrop-blur-md whitespace-nowrap"
              >
                {t.pickMapPointActiveHint}
              </div>
            )}

            {/* My Location + Pick Point + Fit Uzbekistan Controls on Google Map */}
            {!streetViewTarget && !isGoogleStreetViewOpen && (
              <div className="pointer-events-auto absolute bottom-8 left-3 z-20 flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  data-testid="map-follow-driver-btn"
                  aria-pressed={followDriver}
                  onClick={() => {
                    setPickPointMode(false);
                    setFollowDriver(true);
                    onRequestMyLocation?.();
                    if (map && driverLocation) {
                      map.panTo({ lat: driverLocation.lat, lng: driverLocation.lng });
                      const curZoom = map.getZoom?.();
                      if (!curZoom || curZoom < 13) {
                        map.setZoom(14);
                      }
                    }
                  }}
                  className={`dz-focus inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold shadow-md backdrop-blur-md transition-all ${
                    followDriver && driverLocation?.isLive
                      ? 'border-[var(--dz-success)]/50 bg-[var(--dz-success-bg)]/95 text-[var(--dz-success)]'
                      : 'border-[var(--dz-border)] bg-[var(--dz-surface)]/95 text-[var(--dz-ink)] hover:border-[var(--dz-primary)] hover:text-[var(--dz-primary)]'
                  }`}
                >
                  <Crosshair className="h-3.5 w-3.5 text-[#2563EB]" aria-hidden="true" />
                  <span>{t.locationModeMyLocation}</span>
                </button>
                <button
                  type="button"
                  data-testid="pick-map-point-btn"
                  aria-pressed={pickPointMode}
                  onClick={() => setPickPointMode((prev) => !prev)}
                  className={`dz-focus inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-semibold shadow-md backdrop-blur-md transition-all ${
                    pickPointMode
                      ? 'border-[var(--dz-primary)] bg-[var(--dz-primary)] text-white'
                      : 'border-[var(--dz-border)] bg-[var(--dz-surface)]/95 text-[var(--dz-ink-secondary)] hover:border-[var(--dz-primary)] hover:text-[var(--dz-primary)]'
                  }`}
                >
                  <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t.pickMapPointBtn}</span>
                </button>
                <button
                  type="button"
                  data-testid="map-fit-uzbekistan-btn"
                  onClick={handleFitAllUzbekistan}
                  className="dz-focus inline-flex items-center gap-1.5 rounded-xl border border-[var(--dz-border)] bg-[var(--dz-surface)]/95 px-2.5 py-2 text-xs font-semibold text-[var(--dz-ink-secondary)] shadow-md backdrop-blur-md transition-all hover:border-[var(--dz-primary)] hover:text-[var(--dz-primary)]"
                >
                  <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t.mapFitUzbekistanBtn}</span>
                </button>
              </div>
            )}
          </>
        )}

        <PegmanMapWidget
          isHidden={Boolean(streetViewTarget) || isGoogleStreetViewOpen}
          dockClassName={
            isFallbackMode ? 'bottom-9 right-3' : 'bottom-[110px] right-[10px]'
          }
          containerRef={mapContainerRef}
          onClickOpenDefault360={() => void handleOpen360ForTarget()}
          onDropAtOffset={(xPx, yPx, w, h) => {
            const dropTarget = resolvePegmanDrop(xPx, yPx, w, h);
            void open360AtTarget(dropTarget);
          }}
          onResolveSnapPreview={resolvePegmanSnapPreview}
          onDraggingChange={setPegmanDragging}
        />

        {lookingUpStreetView && !streetViewTarget && !isGoogleStreetViewOpen && (
          <div className="pointer-events-none absolute inset-0 z-25 flex items-center justify-center bg-[#09090B]/50 backdrop-blur-[1px]">
            <div className="flex items-center gap-2 rounded-2xl border border-white/20 bg-[#18181B]/95 px-4 py-2.5 text-xs font-semibold text-white shadow-lg">
              <Loader2 className="h-4 w-4 animate-spin text-[#60A5FA]" aria-hidden="true" />
              <span>{t.streetViewLoading}</span>
            </div>
          </div>
        )}

        {streetViewTarget && (
          <StreetView360Overlay
            target={streetViewTarget}
            hasGoogleKey={hasGoogleKey && !isFallbackMode}
            onClose={handleClose360View}
            onQuotaExceeded={onQuotaExceeded}
          />
        )}
      </div>

      {/* All Nearby Places Interactive List + Category Chips */}
      {showNearbyPlaces && showNearbyList && (
        <NearbyPlacesPanel
          places={filteredNearbyPlaces}
          category={nearbyCategory}
          selectedPlaceId={selectedNearbyPlaceId}
          loading={nearbyLoading}
          lang={lang}
          onChangeCategory={setNearbyCategory}
          onSelectPlace={handleFocusNearbyPlace}
        />
      )}
    </div>
  );
}

function NoKeyMapWorkspace(props: StationsMapViewProps) {
  const { t, localizeCity, localizeStationName, localizeStationAddress } = useI18n();
  const [mapLayerMode, setMapLayerMode] = useState<'roadmap' | 'satellite'>('roadmap');
  const [showSatelliteLabels, setShowSatelliteLabels] = useState<boolean>(true);
  const [streetViewTarget, setStreetViewTarget] = useState<StreetView360Target | null>(
    null,
  );
  const [pegmanDragging, setPegmanDragging] = useState<boolean>(false);
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const fallbackViewportRef = useRef<{ lat: number; lng: number; zoom: number }>({
    lat: 41.3111,
    lng: 69.2797,
    zoom: 12,
  });
  const lastHandledNonceRef = useRef<number>(0);

  const open360ForStation = useCallback(
    (explicit?: RankedStation | null) => {
      const candidate =
        explicit ||
        props.stations.find(
          (s) =>
            s.id === props.targetStationId &&
            typeof s.lat === 'number' &&
            typeof s.lng === 'number',
        ) ||
        props.stations.find(
          (s) =>
            s.id === props.selectedStationId &&
            typeof s.lat === 'number' &&
            typeof s.lng === 'number',
        ) ||
        props.stations.find(
          (s) => typeof s.lat === 'number' && typeof s.lng === 'number',
        ) ||
        null;

      if (
        candidate &&
        typeof candidate.lat === 'number' &&
        typeof candidate.lng === 'number'
      ) {
        setStreetViewTarget({
          lat: candidate.lat,
          lng: candidate.lng,
          title: localizeStationName(candidate.id, candidate.name),
          subtitle:
            candidate.formattedAddress ||
            localizeStationAddress(candidate.id, candidate.address),
          stationId: candidate.id,
        });
      } else if (props.driverLocation) {
        setStreetViewTarget({
          lat: props.driverLocation.lat,
          lng: props.driverLocation.lng,
          title: props.driverLocation.label
            ? localizeCity(props.driverLocation.label)
            : t.youAreHere,
        });
      } else {
        setStreetViewTarget({
          lat: 41.3111,
          lng: 69.2797,
          title: `${localizeCity('Ташкент')} · Veltrix`,
        });
      }
    },
    [
      props.stations,
      props.targetStationId,
      props.selectedStationId,
      props.driverLocation,
      t.youAreHere,
      localizeCity,
      localizeStationName,
      localizeStationAddress,
    ],
  );

  useEffect(() => {
    if (
      !props.externalStreetViewRequest ||
      props.externalStreetViewRequest.nonce === lastHandledNonceRef.current
    ) {
      return;
    }
    lastHandledNonceRef.current = props.externalStreetViewRequest.nonce;
    const match =
      props.stations.find((s) => s.id === props.externalStreetViewRequest?.stationId) ||
      null;
    open360ForStation(match);
  }, [props.externalStreetViewRequest, props.stations, open360ForStation]);

  const mapHeightClass = props.compact
    ? 'h-[280px] sm:h-[320px]'
    : props.expanded
      ? 'h-[480px] sm:h-[580px]'
      : 'h-[380px] sm:h-[440px]';

  return (
    <div
      ref={mapContainerRef}
      data-testid="google-map-container"
      data-map-layer={mapLayerMode}
      style={{
        minHeight: props.compact
          ? '280px'
          : props.expanded
            ? '480px'
            : '380px',
      }}
      className={`relative ${mapHeightClass} w-full overflow-hidden rounded-2xl border border-[var(--dz-border)] bg-[#F1F5F9] dark:bg-[#18181B] transition-[height] duration-200`}
    >
      <MapViewModeBar
        mapLayerMode={mapLayerMode}
        showSatelliteLabels={showSatelliteLabels}
        is360Active={Boolean(streetViewTarget)}
        onChangeLayerMode={(mode) => {
          setMapLayerMode(mode);
          setStreetViewTarget(null);
        }}
        onToggleLabels={() => setShowSatelliteLabels((prev) => !prev)}
        onOpen360={() => open360ForStation()}
      />

      <InteractiveFallbackMap
        stations={props.stations}
        driverLocation={props.driverLocation}
        targetStationId={props.targetStationId}
        selectedStationId={props.selectedStationId}
        fuelFilter={props.fuelFilter}
        lang={props.lang}
        locationMode={props.locationMode}
        mapLayerMode={mapLayerMode}
        showSatelliteLabels={showSatelliteLabels}
        pegmanDragging={pegmanDragging}
        compact={props.compact}
        expanded={props.expanded}
        centerOnDriverNonce={props.centerOnDriverNonce}
        onSelectStation={props.onSelectStation}
        onChooseAndRefuel={props.onChooseAndRefuel}
        onRequestMyLocation={props.onRequestMyLocation}
        onOriginSelected={props.onOriginSelected}
        onOpen360={(station) => open360ForStation(station)}
        onViewportChange={(vp) => {
          fallbackViewportRef.current = vp;
        }}
        onRouteComputed={props.onRouteComputed}
        onRouteLoadingChange={props.onRouteLoadingChange}
        onQuotaExceeded={props.onQuotaExceeded}
        marketMode={props.marketMode}
        lastPriceUpdateAt={props.lastPriceUpdateAt}
        highlightedStationIds={props.highlightedStationIds}
        hasActiveFilter={props.hasActiveFilter}
        filterFocusKey={props.filterFocusKey}
      />
      <div
        data-testid="map-fallback-notice"
        className="pointer-events-none absolute bottom-2 left-3 z-10 max-w-[70%] truncate rounded-lg border border-[var(--dz-border)] bg-[var(--dz-surface)]/90 px-2.5 py-1 text-[10px] font-medium text-[var(--dz-ink-secondary)] shadow-xs backdrop-blur-xs"
      >
        {t.mapFallbackActiveNote}
      </div>

      <PegmanMapWidget
        isHidden={Boolean(streetViewTarget)}
        dockClassName="bottom-9 right-3"
        containerRef={mapContainerRef}
        onClickOpenDefault360={() => open360ForStation()}
        onDropAtOffset={(xPx, yPx, w, h) => {
          const vp = fallbackViewportRef.current;
          const snapped = findNearestSnapStation(
            xPx,
            yPx,
            vp.lat,
            vp.lng,
            vp.zoom,
            w,
            h,
            props.stations,
            44,
          );
          if (snapped && typeof snapped.lat === 'number' && typeof snapped.lng === 'number') {
            props.onSelectStation(snapped.id);
            setStreetViewTarget({
              lat: snapped.lat,
              lng: snapped.lng,
              title: localizeStationName(snapped.id, snapped.name),
              subtitle:
                snapped.formattedAddress ||
                localizeStationAddress(snapped.id, snapped.address),
              stationId: snapped.id,
            });
            return;
          }
          const pt = pixelOffsetToLatLng(
            vp.lat,
            vp.lng,
            vp.zoom,
            xPx - w / 2,
            yPx - h / 2,
          );
          setStreetViewTarget({
            lat: pt.lat,
            lng: pt.lng,
            title: t.pegmanDroppedPointLabel,
            subtitle: formatCoordinates(pt.lat, pt.lng),
          });
        }}
        onResolveSnapPreview={(xPx, yPx, w, h) => {
          const vp = fallbackViewportRef.current;
          const snapped = findNearestSnapStation(
            xPx,
            yPx,
            vp.lat,
            vp.lng,
            vp.zoom,
            w,
            h,
            props.stations,
            44,
          );
          return snapped ? localizeStationName(snapped.id, snapped.name) : null;
        }}
        onDraggingChange={setPegmanDragging}
      />

      {streetViewTarget && (
        <StreetView360Overlay
          target={streetViewTarget}
          hasGoogleKey={false}
          onClose={() => setStreetViewTarget(null)}
          onQuotaExceeded={props.onQuotaExceeded}
        />
      )}
    </div>
  );
}

export function StationsMapView(props: StationsMapViewProps) {
  const [apiLoadFailed, setApiLoadFailed] = useState(false);
  const initialLangRef = useRef(props.lang);

  const handleApiLoadError = useCallback((_err: unknown) => {
    setApiLoadFailed(true);
  }, []);

  if (!props.apiKey) {
    return <NoKeyMapWorkspace {...props} />;
  }

  return (
    <APIProvider
      apiKey={props.apiKey}
      language={initialLangRef.current}
      region="UZ"
      libraries={MAP_LIBRARIES}
      onError={handleApiLoadError}
    >
      <MapWorkspace
        hasGoogleKey={Boolean(props.apiKey)}
        stations={props.stations}
        driverLocation={props.driverLocation}
        targetStationId={props.targetStationId}
        selectedStationId={props.selectedStationId}
        fuelFilter={props.fuelFilter}
        lang={props.lang}
        locationMode={props.locationMode}
        compact={props.compact}
        expanded={props.expanded}
        hideOriginSearch={props.hideOriginSearch}
        showNearbyPlaces={props.showNearbyPlaces}
        showNearbyList={props.showNearbyList}
        centerOnDriverNonce={props.centerOnDriverNonce}
        externalStreetViewRequest={props.externalStreetViewRequest}
        apiLoadFailed={apiLoadFailed}
        onSelectStation={props.onSelectStation}
        onChooseAndRefuel={props.onChooseAndRefuel}
        onRequestMyLocation={props.onRequestMyLocation}
        onStationsResolved={props.onStationsResolved}
        onOriginSelected={props.onOriginSelected}
        onRouteComputed={props.onRouteComputed}
        onRouteLoadingChange={props.onRouteLoadingChange}
        onQuotaExceeded={props.onQuotaExceeded}
        marketMode={props.marketMode}
        lastPriceUpdateAt={props.lastPriceUpdateAt}
        highlightedStationIds={props.highlightedStationIds}
        hasActiveFilter={props.hasActiveFilter}
        filterFocusKey={props.filterFocusKey}
        searchQuery={props.searchQuery}
        onNearbyPlacesSync={props.onNearbyPlacesSync}
        externalNearbyAction={props.externalNearbyAction}
      />
    </APIProvider>
  );
}
