import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CarFront,
  Clock,
  Crosshair,
  ExternalLink,
  Fuel,
  Loader2,
  MapPin,
  Maximize2,
  Minimize2,
  Navigation,
  Radio,
  RotateCcw,
  Route as RouteIcon,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Timer,
  X,
} from 'lucide-react';
import { PegmanIcon } from './PegmanControl';
import { geocodeAddressQuery } from '../api/client';
import {
  ALL_FUEL_CODES,
  buildGoogleMapsDirectionsUrl,
  calculateFuelVolume,
  compareBestVsBusyNearest,
  detectClosestCity,
  estimateDriveTimeMinutes,
  filterStationsByCity,
  formatCoordinates,
  formatDistanceShort,
  formatExactClockTime,
  formatLocationAge,
  formatRouteDuration,
  formatSpeedKmh,
  getEffectiveQueueLevel,
  getVehicleFuelProfile,
  isFuelEnabledOnStation,
  loadFavoriteStationIds,
  rankStationsWithMode,
  saveFavoriteStationIds,
  searchAndRankStations,
  STATION_CITIES,
  toggleFavoriteStationId,
  UZBEKISTAN_CITY_CENTERS,
} from '../lib/dezagamiz';
import { useI18n } from '../lib/i18n';
import type {
  FuelCode,
  FuelStation,
  GeoPermissionState,
  GpsErrorCode,
  LatLngPoint,
  LocationSourceMode,
  MarketPricingMode,
  NearbyPlaceCategory,
  NearbyPlaceItem,
  StationCity,
  StationCityFilter,
  StationSortMode,
} from '../types/dezagamiz';
import { MarketLiveIndicator, PriceDeltaTag } from './PriceDeltaTag';
import {
  NearbyPlacesPanel,
  StationsMapView,
  type ComputedRouteInfo,
} from './StationsMapView';

interface StationsDirectoryProps {
  apiKey: string;
  stations: FuelStation[];
  selectedStationId: string;
  carModel?: string | null;
  driverLocation: LatLngPoint | null;
  locationMode: LocationSourceMode;
  selectedCity: StationCityFilter;
  geoPermission: GeoPermissionState;
  locatingGps: boolean;
  liveGpsActive: boolean;
  gpsError: string | null;
  gpsErrorCode?: GpsErrorCode | null;
  onToggleLiveGps: (enable?: boolean) => void;
  onSelectCity: (city: StationCityFilter) => void;
  onClearGpsError: () => void;
  fuelFilter: FuelCode | 'all';
  onChangeDriverLocation: (point: LatLngPoint | null) => void;
  onChangeFuelFilter: (filter: FuelCode | 'all') => void;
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
  onChooseStation: (stationId: string, preferredFuel?: FuelCode) => void;
  onQuotaExceeded: () => void;
  stationsLoading?: boolean;
  stationsError?: string | null;
  onRetryStations?: () => void;
  marketMode?: MarketPricingMode;
  lastPriceUpdateAt?: number;
  cityCenterNonce?: number;
  stationFocusRequest?: { stationId: string; nonce: number } | null;
  favoriteIds?: string[];
  onToggleFavorite?: (stationId: string) => void;
}

const CITY_FILTERS: readonly StationCityFilter[] = ['all', ...STATION_CITIES];
type QuickFuelTab = 'all' | FuelCode;
const QUICK_FUEL_TABS: readonly QuickFuelTab[] = ['all', ...ALL_FUEL_CODES];

const QUICK_ORIGIN_PRESETS: {
  id: string;
  label: string;
  city: StationCity;
  query: string;
}[] = [
  {
    id: 'tashkent-center',
    label: 'Ташкент · Центр',
    city: 'Ташкент',
    query: 'Amir Temur Square, Tashkent, Uzbekistan',
  },
  {
    id: 'chilonzor',
    label: 'Чиланзар',
    city: 'Ташкент',
    query: 'Chilonzor Metro Station, Tashkent, Uzbekistan',
  },
  {
    id: 'yunusobod',
    label: 'Юнусабад',
    city: 'Ташкент',
    query: 'Yunusabad District, Tashkent, Uzbekistan',
  },
  {
    id: 'sergeli',
    label: 'Сергели',
    city: 'Ташкент',
    query: 'Sergeli District, Tashkent, Uzbekistan',
  },
  {
    id: 'samarkand',
    label: 'Самарканд',
    city: 'Самарканд',
    query: 'Registan Square, Samarkand, Uzbekistan',
  },
  {
    id: 'bukhara',
    label: 'Бухара',
    city: 'Бухара',
    query: 'Bukhara, Uzbekistan',
  },
  {
    id: 'fergana',
    label: 'Фергана',
    city: 'Фергана',
    query: 'Fergana, Uzbekistan',
  },
];

export function StationsDirectory({
  apiKey,
  stations,
  selectedStationId,
  carModel = null,
  driverLocation,
  locationMode,
  selectedCity,
  geoPermission,
  locatingGps,
  liveGpsActive,
  gpsError,
  gpsErrorCode = null,
  onToggleLiveGps,
  onSelectCity,
  onClearGpsError,
  fuelFilter,
  onChangeDriverLocation,
  onChangeFuelFilter,
  onStationsResolved,
  onChooseStation,
  onQuotaExceeded,
  stationsLoading = false,
  stationsError = null,
  onRetryStations,
  marketMode,
  lastPriceUpdateAt,
  cityCenterNonce = 0,
  stationFocusRequest = null,
  favoriteIds: controlledFavoriteIds,
  onToggleFavorite: onToggleFavoriteProp,
}: StationsDirectoryProps) {
  const {
    t,
    lang,
    fuelShortLabel,
    fuelUnit,
    formatMoney,
    localizeCity,
    localizeCarModel,
    localizeStationName,
    localizeStationAddress,
    localizeAttendantName,
  } = useI18n();
  const [sortMode, setSortMode] = useState<StationSortMode>('best_nearby');
  const [searchQuery, setSearchQuery] = useState('');
  const [internalFavoriteIds, setInternalFavoriteIds] = useState<string[]>(() =>
    loadFavoriteStationIds(),
  );
  const favoriteIds = controlledFavoriteIds ?? internalFavoriteIds;
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [onlyOpenNow, setOnlyOpenNow] = useState(false);
  const [onlyNoQueue, setOnlyNoQueue] = useState(false);
  const [onlyFreeBays, setOnlyFreeBays] = useState(false);
  const [presetBusyId, setPresetBusyId] = useState<string | null>(null);
  const [locationNotice, setLocationNotice] = useState<string | null>(null);
  const [mapExpanded, setMapExpanded] = useState(false);
  const mapSectionRef = useRef<HTMLDivElement | null>(null);
  const [routeTargetStationId, setRouteTargetStationId] = useState<string | null>(
    null,
  );
  const [externalStreetViewRequest, setExternalStreetViewRequest] = useState<{
    stationId: string;
    nonce: number;
  } | null>(null);
  const [computedRoute, setComputedRoute] = useState<ComputedRouteInfo | null>(
    null,
  );
  const [routeLoading, setRouteLoading] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [centerOnDriverNonce, setCenterOnDriverNonce] = useState(0);
  const [quickBudgetUzs, setQuickBudgetUzs] = useState<number>(100000);
  const [nearbySync, setNearbySync] = useState<{
    places: NearbyPlaceItem[];
    category: NearbyPlaceCategory;
    selectedPlaceId: string | null;
    loading: boolean;
  }>({
    places: [],
    category: 'all',
    selectedPlaceId: null,
    loading: false,
  });
  const [externalNearbyAction, setExternalNearbyAction] = useState<{
    category?: NearbyPlaceCategory;
    place?: NearbyPlaceItem;
    nonce: number;
  } | null>(null);
  const manualRouteTargetRef = useRef(false);
  const lastAutoResetKeyRef = useRef('');

  useEffect(() => {
    if (!driverLocation?.isLive) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [driverLocation?.isLive, driverLocation?.updatedAt]);

  function handleToggleFavorite(stationId: string) {
    if (onToggleFavoriteProp) {
      onToggleFavoriteProp(stationId);
      return;
    }
    setInternalFavoriteIds((prev) => {
      const next = toggleFavoriteStationId(prev, stationId);
      saveFavoriteStationIds(next);
      return next;
    });
  }

  const activeQuickFuelTab: QuickFuelTab = fuelFilter;
  const vehicleProfile = useMemo(
    () => (carModel ? getVehicleFuelProfile(carModel) : null),
    [carModel],
  );

  const cityFiltered = useMemo(
    () => filterStationsByCity(stations, selectedCity),
    [stations, selectedCity],
  );

  const localizedTextById = useMemo(() => {
    const map: Record<string, string> = {};
    for (const st of cityFiltered) {
      map[st.id] = `${localizeStationName(st.id, st.name)} ${localizeStationAddress(st.id, st.address)} ${localizeCity(st.city)}`;
    }
    return map;
  }, [cityFiltered, localizeStationName, localizeStationAddress, localizeCity]);

  const rankedStations = useMemo(
    () =>
      rankStationsWithMode(
        driverLocation,
        cityFiltered,
        fuelFilter,
        sortMode,
        carModel,
        favoriteIds,
      ),
    [driverLocation, cityFiltered, fuelFilter, sortMode, carModel, favoriteIds],
  );

  const displayedStations = useMemo(
    () =>
      searchAndRankStations({
        origin: driverLocation,
        stations: cityFiltered,
        query: searchQuery,
        fuelFilter,
        sortMode,
        vehicleCarModel: carModel,
        favoriteStationIds: favoriteIds,
        onlyNoQueue,
        onlyFreeBays,
        onlyFavorites,
        onlyOpenNow,
        localizedTextById,
      }),
    [
      driverLocation,
      cityFiltered,
      searchQuery,
      fuelFilter,
      sortMode,
      carModel,
      favoriteIds,
      onlyNoQueue,
      onlyFreeBays,
      onlyFavorites,
      onlyOpenNow,
      localizedTextById,
    ],
  );

  const hasActiveSearchOrFilter =
    searchQuery.trim().length > 0 ||
    fuelFilter !== 'all' ||
    onlyOpenNow ||
    onlyNoQueue ||
    onlyFreeBays ||
    onlyFavorites ||
    selectedCity !== 'all';

  const hasActiveResultNarrowing =
    searchQuery.trim().length > 0 ||
    fuelFilter !== 'all' ||
    onlyOpenNow ||
    onlyNoQueue ||
    onlyFreeBays ||
    onlyFavorites;

  const topMatchedStationIds = useMemo(() => {
    if (!hasActiveSearchOrFilter) return [];
    const exactHits = displayedStations
      .filter((s) => s.searchMatchTier === 'exact')
      .map((s) => s.id);
    if (exactHits.length > 0) return exactHits.slice(0, 6);
    return displayedStations.slice(0, 5).map((s) => s.id);
  }, [hasActiveSearchOrFilter, displayedStations]);

  const filterFocusKey = useMemo(
    () =>
      hasActiveSearchOrFilter
        ? `${searchQuery.trim().toLowerCase()}|${selectedCity}|${fuelFilter}|${onlyOpenNow}|${onlyNoQueue}|${onlyFreeBays}|${onlyFavorites}|${sortMode}|${topMatchedStationIds.join(',')}`
        : '',
    [
      hasActiveSearchOrFilter,
      searchQuery,
      selectedCity,
      fuelFilter,
      onlyOpenNow,
      onlyNoQueue,
      onlyFreeBays,
      onlyFavorites,
      sortMode,
      topMatchedStationIds,
    ],
  );

  const savingsComparison = useMemo(
    () =>
      compareBestVsBusyNearest({
        stations: displayedStations.length >= 2 ? displayedStations : rankedStations,
        fuelCode: activeQuickFuelTab,
      }),
    [displayedStations, rankedStations, activeQuickFuelTab],
  );

  const recommendedNearest = useMemo(() => {
    if (displayedStations.length === 0) return null;
    return (
      displayedStations.find(
        (s) =>
          (fuelFilter === 'all' || s.supportsSelectedFuel) &&
          s.operationalStatus !== 'maintenance',
      ) || displayedStations[0]
    );
  }, [displayedStations, fuelFilter]);

  // Sync route target to top-matched / nearest station when query/filter/sort/city/mode changes, while respecting manual picks across live GPS ticks
  useEffect(() => {
    const autoResetKey = `${searchQuery.trim().toLowerCase()}|${activeQuickFuelTab}|${onlyOpenNow}|${onlyNoQueue}|${onlyFreeBays}|${onlyFavorites}|${sortMode}|${selectedCity}|${locationMode}`;
    if (lastAutoResetKeyRef.current !== autoResetKey) {
      lastAutoResetKeyRef.current = autoResetKey;
      manualRouteTargetRef.current = false;
    }

    if (
      manualRouteTargetRef.current &&
      routeTargetStationId &&
      displayedStations.some((s) => s.id === routeTargetStationId)
    ) {
      return;
    }

    if (recommendedNearest) {
      setRouteTargetStationId(recommendedNearest.id);
    } else if (displayedStations[0]) {
      setRouteTargetStationId(displayedStations[0].id);
    } else {
      setRouteTargetStationId(null);
    }
  }, [
    recommendedNearest?.id,
    searchQuery,
    activeQuickFuelTab,
    onlyOpenNow,
    onlyNoQueue,
    onlyFreeBays,
    onlyFavorites,
    sortMode,
    selectedCity,
    locationMode,
    driverLocation?.lat,
    driverLocation?.lng,
    displayedStations,
    routeTargetStationId,
  ]);

  const lastHandledFocusNonceRef = useRef(0);
  useEffect(() => {
    if (
      !stationFocusRequest ||
      stationFocusRequest.nonce === lastHandledFocusNonceRef.current
    ) {
      return;
    }
    lastHandledFocusNonceRef.current = stationFocusRequest.nonce;
    manualRouteTargetRef.current = true;
    setRouteTargetStationId(stationFocusRequest.stationId);
  }, [stationFocusRequest]);

  const activeTargetStation = useMemo(
    () =>
      displayedStations.find((s) => s.id === routeTargetStationId) ||
      recommendedNearest ||
      displayedStations[0] ||
      null,
    [displayedStations, routeTargetStationId, recommendedNearest],
  );

  function handleFocusStationRoute(stationId: string) {
    manualRouteTargetRef.current = true;
    setRouteTargetStationId(stationId);
    mapSectionRef.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    });
  }

  function handleToggleGps() {
    setLocationNotice(null);
    onClearGpsError();
    if (!liveGpsActive) {
      setSortMode('nearest');
      setCenterOnDriverNonce((n) => n + 1);
    }
    onToggleLiveGps();
  }

  async function handleSelectPreset(preset: (typeof QUICK_ORIGIN_PRESETS)[number]) {
    manualRouteTargetRef.current = false;
    setLocationNotice(null);
    onClearGpsError();
    if (
      preset.id === 'tashkent-center' ||
      preset.id === 'samarkand' ||
      preset.id === 'bukhara' ||
      preset.id === 'fergana'
    ) {
      onSelectCity(preset.city);
      return;
    }
    setPresetBusyId(preset.id);
    try {
      const geo = await geocodeAddressQuery(preset.query);
      if (typeof geo.lat === 'number' && typeof geo.lng === 'number') {
        onChangeDriverLocation({
          lat: geo.lat,
          lng: geo.lng,
          label: preset.label,
        });
        if (selectedCity !== 'all' && selectedCity !== preset.city) {
          onSelectCity(preset.city);
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
        onQuotaExceeded();
      } else {
        setLocationNotice(t.gpsPermissionDenied);
      }
    } finally {
      setPresetBusyId(null);
    }
  }

  const nearestDistanceKm =
    computedRoute &&
    activeTargetStation &&
    computedRoute.stationId === activeTargetStation.id &&
    computedRoute.distanceMeters > 0
      ? Math.round((computedRoute.distanceMeters / 1000) * 10) / 10
      : activeTargetStation?.straightDistanceKm ?? null;

  const targetFuelCode: FuelCode =
    fuelFilter !== 'all' && activeTargetStation?.prices[fuelFilter]
      ? fuelFilter
      : ALL_FUEL_CODES.find((c) => Boolean(activeTargetStation?.prices[c])) ?? 'metan';

  const activeTargetLat =
    activeTargetStation && typeof activeTargetStation.lat === 'number'
      ? activeTargetStation.lat
      : activeTargetStation
        ? UZBEKISTAN_CITY_CENTERS[activeTargetStation.city].lat
        : null;
  const activeTargetLng =
    activeTargetStation && typeof activeTargetStation.lng === 'number'
      ? activeTargetStation.lng
      : activeTargetStation
        ? UZBEKISTAN_CITY_CENTERS[activeTargetStation.city].lng
        : null;
  const hasValidTargetCoords =
    activeTargetStation !== null &&
    activeTargetLat !== null &&
    activeTargetLng !== null;

  const stationsGridSection = (
    <div data-testid="stations-directory-grid" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-lg font-bold text-[var(--dz-ink)] sm:text-xl">
          {hasActiveResultNarrowing
            ? t.searchMatchedResultsTitle
            : t.nearestStationsSectionTitle}{' '}
          ·{' '}
          <span className="text-[var(--dz-primary)]">
            {locationMode === 'gps'
              ? t.nearestFromMyGps
              : selectedCity === 'all'
                ? t.allCities
                : localizeCity(selectedCity)}
          </span>
        </h2>
        <div className="flex flex-wrap items-center gap-2.5">
          {hasActiveSearchOrFilter && displayedStations.length > 0 && (
            <button
              type="button"
              data-testid="filter-focus-on-map-btn"
              onClick={() =>
                mapSectionRef.current?.scrollIntoView({
                  behavior: 'smooth',
                  block: 'start',
                })
              }
              className="dz-focus inline-flex items-center gap-1.5 rounded-xl border border-[var(--dz-primary)]/35 bg-[var(--dz-surface-tint)] px-3 py-1 text-xs font-semibold text-[var(--dz-primary)] dark:text-[#60A5FA] transition-colors hover:bg-[var(--dz-primary)]/15"
            >
              <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.filterFocusOnMapBtn}</span>
            </button>
          )}
          <MarketLiveIndicator
            marketMode={marketMode}
            lastUpdatedAt={lastPriceUpdateAt}
            nowMs={nowMs}
            testId="stations-directory-live-indicator"
          />
          <span
            data-testid="stations-result-count"
            className="font-mono-tabular text-xs font-semibold text-[var(--dz-ink-muted)]"
          >
            {displayedStations.length}
          </span>
        </div>
      </div>

      {stationsLoading && stations.length === 0 ? (
        <div
          data-testid="stations-directory-skeleton"
          className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3"
        >
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="space-y-3 rounded-2xl border border-[var(--dz-border)] bg-[var(--dz-surface)] p-6"
            >
              <div className="dz-skeleton h-4 w-32 rounded-lg" />
              <div className="dz-skeleton h-6 w-48 rounded-lg" />
              <div className="dz-skeleton h-20 w-full rounded-2xl" />
            </div>
          ))}
        </div>
      ) : stationsError && stations.length === 0 ? (
        <div
          data-testid="stations-directory-error"
          role="alert"
          className="rounded-2xl border border-[var(--dz-border)] bg-[var(--dz-surface)] p-8 text-center"
        >
          <AlertTriangle className="mx-auto h-7 w-7 text-[var(--dz-warning)]" aria-hidden="true" />
          <p className="mt-2 text-sm font-semibold text-[var(--dz-ink)]">
            {stationsError}
          </p>
          {onRetryStations && (
            <button
              type="button"
              onClick={onRetryStations}
              className="dz-focus mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[var(--dz-primary)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--dz-primary-hover)]"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.retryBtn}</span>
            </button>
          )}
        </div>
      ) : displayedStations.length === 0 ? (
        <div
          data-testid="stations-empty-state"
          className="rounded-2xl border border-[var(--dz-border)] bg-[var(--dz-surface)] p-10 text-center"
        >
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--dz-surface-tint)] text-[var(--dz-primary)] dark:text-[#60A5FA]">
            <Fuel className="h-5 w-5" aria-hidden="true" />
          </div>
          <h3 className="mt-3 font-display text-base font-bold text-[var(--dz-ink)]">
            {searchQuery.trim() || onlyFavorites
              ? t.stationsEmptySearchTitle
              : t.noFilteredStationsHint}
          </h3>
          <p className="mx-auto mt-1 max-w-md text-xs text-[var(--dz-ink-secondary)]">
            {t.historyFilterEmptySubtitle}
          </p>
          <button
            type="button"
            data-testid="reset-station-filters-btn"
            onClick={() => {
              setSearchQuery('');
              setOnlyOpenNow(false);
              setOnlyFavorites(false);
              setOnlyNoQueue(false);
              setOnlyFreeBays(false);
              onChangeFuelFilter('all');
            }}
            className="dz-focus mt-4 inline-flex h-10 items-center gap-1.5 rounded-xl bg-[var(--dz-primary)] px-4 text-xs font-semibold text-white hover:bg-[var(--dz-primary-hover)]"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t.resetFiltersBtn}</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
          {displayedStations.map((station, idx) => {
            const isNearest =
              idx === 0 &&
              (fuelFilter === 'all' || station.supportsSelectedFuel) &&
              station.operationalStatus !== 'maintenance';
            const isTarget = station.id === routeTargetStationId;
            const isSelected = station.id === selectedStationId;
            const isMaintenance = station.operationalStatus === 'maintenance';
            const queueLevel = getEffectiveQueueLevel(station);
            const stationLat =
              typeof station.lat === 'number'
                ? station.lat
                : UZBEKISTAN_CITY_CENTERS[station.city].lat;
            const stationLng =
              typeof station.lng === 'number'
                ? station.lng
                : UZBEKISTAN_CITY_CENTERS[station.city].lng;
            const hasCoords =
              Number.isFinite(stationLat) && Number.isFinite(stationLng);
            const distKm = station.straightDistanceKm ?? station.distanceKm;
            const etaMinutes = estimateDriveTimeMinutes(distKm);
            const distLabel = formatDistanceShort(distKm, lang);

            const statusLabel =
              station.operationalStatus === 'maintenance'
                ? t.stationStatusMaint
                : station.operationalStatus === 'busy'
                  ? t.stationStatusBusy
                  : t.stationStatusOpen;
            const statusStyle =
              station.operationalStatus === 'maintenance'
                ? 'bg-[var(--dz-danger-bg)] text-[var(--dz-danger)]'
                : station.operationalStatus === 'busy'
                  ? 'bg-[var(--dz-warn-bg)] text-[var(--dz-warn)]'
                  : 'bg-[var(--dz-success-bg)] text-[var(--dz-success)]';
            const queueLabel =
              queueLevel === 'high'
                ? t.queueHighLabel
                : queueLevel === 'medium'
                  ? t.queueMediumLabel
                  : t.queueLowLabel;

            return (
              <article
                key={station.id}
                data-testid={`station-card-${station.id}`}
                data-match-tier={station.searchMatchTier || 'none'}
                className={`dz-card-hover flex flex-col justify-between rounded-2xl border bg-[var(--dz-surface)] p-6 shadow-[var(--dz-shadow-sm)] ${
                  isMaintenance || (!station.supportsSelectedFuel && fuelFilter !== 'all')
                    ? 'border-[var(--dz-border)] opacity-70'
                    : isTarget
                      ? 'border-[var(--dz-success)] ring-1 ring-[var(--dz-success)]/25'
                      : station.searchMatchTier === 'exact'
                        ? 'border-[var(--dz-primary)] ring-1 ring-[var(--dz-primary)]/20'
                        : isSelected
                          ? 'border-[var(--dz-primary)] ring-1 ring-[var(--dz-primary)]/20'
                          : 'border-[var(--dz-border)]'
                }`}
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-mono-tabular font-semibold text-[var(--dz-ink-muted)]">
                      #{idx + 1} · {localizeCity(station.city)} · {distLabel} · ~{etaMinutes} {t.unitMinShort} {t.stationEtaDriveSuffix}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {isNearest && (
                        <span className="rounded-lg bg-[var(--dz-success-bg)] px-2 py-0.5 font-bold text-[var(--dz-success)]">
                          {sortMode === 'best_nearby' ? t.bestMatchBadge : t.nearestStationRank}
                        </span>
                      )}
                      <span
                        data-testid={`station-bays-ratio-${station.id}`}
                        className="font-mono-tabular font-semibold text-[var(--dz-success)]"
                      >
                        {t.freeBaysCount} {station.freeBaysForFuel} {t.freeBaysOfConnector} {station.bays.length}
                      </span>
                    </div>
                  </div>

                  {/* Operational status, match tier, queue level & car match metadata */}
                  <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                    {station.searchMatchTier && (
                      <span
                        data-testid={`station-match-badge-${station.id}`}
                        className={`rounded-lg px-2 py-0.5 font-bold ${
                          station.searchMatchTier === 'exact'
                            ? 'bg-[var(--dz-primary)] text-white'
                            : 'bg-[var(--dz-surface-tint)] text-[var(--dz-primary)] dark:text-[#60A5FA]'
                        }`}
                      >
                        {station.searchMatchTier === 'exact'
                          ? t.searchPriorityExactBadge
                          : t.searchPrioritySimilarBadge}
                      </span>
                    )}
                    {fuelFilter !== 'all' && station.supportsSelectedFuel && (
                      <span className="rounded-lg bg-[var(--dz-surface-tint)] px-2 py-0.5 text-[var(--dz-primary)] dark:text-[#60A5FA]">
                        {fuelShortLabel(fuelFilter)} · {t.searchPriorityFuelMatchBadge}
                      </span>
                    )}
                    <span className={`rounded-lg px-2 py-0.5 ${statusStyle}`}>
                      {statusLabel}
                    </span>
                    {!isMaintenance && (
                      <span className="rounded-lg bg-[var(--dz-surface-subtle)] px-2 py-0.5 text-[var(--dz-ink-secondary)]">
                        {queueLabel}
                      </span>
                    )}
                    {carModel && (
                      <span
                        className={`rounded-lg px-2 py-0.5 ${
                          station.vehicleCompatible
                            ? 'bg-[var(--dz-surface-tint)] text-[var(--dz-primary)]'
                            : 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                        }`}
                      >
                        {station.vehicleCompatible ? t.carMatchOk : t.carMatchNo}
                      </span>
                    )}
                  </div>

                  <div className="mt-2.5 flex items-start justify-between gap-2">
                    <h2 className="font-display text-lg font-bold text-[var(--dz-ink)]">
                      {localizeStationName(station.id, station.name)}
                    </h2>
                    <button
                      type="button"
                      data-testid={`favorite-station-btn-${station.id}`}
                      aria-pressed={favoriteIds.includes(station.id)}
                      aria-label={
                        favoriteIds.includes(station.id)
                          ? t.favoriteRemoveAria
                          : t.favoriteAddAria
                      }
                      onClick={() => handleToggleFavorite(station.id)}
                      className={`dz-focus flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border transition-colors ${
                        favoriteIds.includes(station.id)
                          ? 'border-amber-400 bg-amber-50 dark:bg-amber-950/60 text-amber-500'
                          : 'border-[var(--dz-border)] bg-[var(--dz-bg)] text-[var(--dz-ink-muted)] hover:border-amber-400 hover:text-amber-500'
                      }`}
                    >
                      <Star
                        className="h-3.5 w-3.5"
                        fill={favoriteIds.includes(station.id) ? 'currentColor' : 'none'}
                        aria-hidden="true"
                      />
                    </button>
                  </div>

                  <div className="mt-1.5 flex items-start gap-1.5 text-xs text-[var(--dz-ink-secondary)]">
                    <MapPin
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--dz-primary)]"
                      aria-hidden="true"
                    />
                    <span>
                      {station.formattedAddress ||
                        localizeStationAddress(station.id, station.address)}
                    </span>
                  </div>

                  <div className="mt-1 font-mono-tabular text-[11px] text-[var(--dz-ink-muted)]">
                    {t.coordinatesLabel}: {formatCoordinates(stationLat, stationLng)}
                  </div>

                  <div className="mt-1 flex items-center gap-1.5 text-xs text-[var(--dz-ink-muted)]">
                    <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      {station.isOpen24h ? t.open24h : '06:00 – 23:00'} ·{' '}
                      {t.attendantLabel}:{' '}
                      {station.attendants[0]
                        ? localizeAttendantName(station.attendants[0].id, station.attendants[0].name)
                        : '—'}
                    </span>
                  </div>

                  <div className="mt-4 divide-y divide-[var(--dz-border)] border-t border-[var(--dz-border)]">
                    {ALL_FUEL_CODES.map(
                      (code) => {
                        const price = station.prices[code];
                        if (!price) return null;
                        const fuelEnabled = isFuelEnabledOnStation(station, code);
                        const highlighted = fuelFilter === code && fuelEnabled;
                        const snap = station.priceSnapshots?.[code];
                        return (
                          <div
                            key={code}
                            className={`flex items-center justify-between gap-2 py-2 text-xs ${
                              !fuelEnabled
                                ? 'opacity-45 line-through'
                                : highlighted
                                  ? 'font-bold text-[var(--dz-primary)]'
                                  : ''
                            }`}
                          >
                            <span
                              className={
                                highlighted
                                  ? 'font-bold text-[var(--dz-primary)]'
                                  : 'font-medium text-[var(--dz-ink-secondary)]'
                              }
                            >
                              {fuelShortLabel(code)}
                            </span>
                            <div className="flex flex-col items-end text-right">
                              <span
                                data-testid={`station-price-${station.id}-${code}`}
                                className="font-mono-tabular font-bold"
                              >
                                {fuelEnabled
                                  ? `${formatMoney(price)} / ${fuelUnit(code)}`
                                  : t.creatorFuelOff}
                              </span>
                              {fuelEnabled && (
                                <PriceDeltaTag
                                  snapshot={snap}
                                  compact
                                  testId={`station-price-delta-${station.id}-${code}`}
                                />
                              )}
                            </div>
                          </div>
                        );
                      },
                    )}
                  </div>

                  {(() => {
                    const previewFuel: FuelCode =
                      (fuelFilter !== 'all' &&
                      station.prices[fuelFilter] &&
                      isFuelEnabledOnStation(station, fuelFilter)
                        ? fuelFilter
                        : ALL_FUEL_CODES.find(
                            (c) => Boolean(station.prices[c]) && isFuelEnabledOnStation(station, c),
                          )) ?? 'metan';
                    const previewPrice = station.prices[previewFuel];
                    if (!previewPrice || !isFuelEnabledOnStation(station, previewFuel)) {
                      return null;
                    }
                    const vol = calculateFuelVolume(quickBudgetUzs, previewPrice);
                    return (
                      <div className="mt-2.5 flex items-center justify-between rounded-xl bg-[var(--dz-bg)] px-2.5 py-1.5 text-[11px]">
                        <span className="text-[var(--dz-ink-secondary)]">
                          {formatMoney(quickBudgetUzs)} ({fuelShortLabel(previewFuel)})
                        </span>
                        <span className="font-mono-tabular font-bold text-[var(--dz-primary)]">
                          ≈ {vol.toFixed(2)} {fuelUnit(previewFuel)}
                        </span>
                      </div>
                    );
                  })()}

                  {(() => {
                    const hasActiveMetan =
                      Boolean(station.prices.metan) &&
                      isFuelEnabledOnStation(station, 'metan');
                    return (
                      <div
                        data-testid={`station-safety-note-${station.id}`}
                        className={`mt-3 flex items-start gap-2 rounded-xl border px-3 py-2 text-[11px] font-semibold leading-snug ${
                          hasActiveMetan
                            ? 'border-amber-400/70 bg-amber-50 text-amber-950 dark:border-amber-700/70 dark:bg-amber-950/60 dark:text-amber-100'
                            : 'border-[var(--dz-success)]/30 bg-[var(--dz-success-bg)] text-[var(--dz-success)]'
                        }`}
                      >
                        {hasActiveMetan ? (
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                        ) : (
                          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        )}
                        <span>
                          {hasActiveMetan
                            ? t.stationMetanSafetyReminder
                            : t.stationCabinSafetyAllowed}
                        </span>
                      </div>
                    );
                  })()}
                </div>

                <div className="mt-5 flex min-w-0 flex-wrap items-stretch gap-2">
                  <button
                    type="button"
                    onClick={() => handleFocusStationRoute(station.id)}
                    className={`dz-focus box-border inline-flex min-h-[40px] max-w-full shrink-0 items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold leading-tight transition-colors whitespace-nowrap ${
                      isTarget
                        ? 'border-[var(--dz-success)]/50 bg-[var(--dz-success-bg)] text-[var(--dz-success)]'
                        : 'border-[var(--dz-border)] bg-[var(--dz-surface)] text-[var(--dz-ink)] hover:border-[var(--dz-primary)]'
                    }`}
                  >
                    <RouteIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{t.routeDistanceLabel}</span>
                  </button>

                  {hasCoords && (
                    <a
                      href={buildGoogleMapsDirectionsUrl(driverLocation, {
                        lat: stationLat,
                        lng: stationLng,
                      })}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`${t.openGoogleMapsBtn}: ${localizeStationName(station.id, station.name)}`}
                      title={t.openGoogleMapsBtn}
                      className="dz-focus box-border inline-flex min-h-[40px] max-w-full shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[var(--dz-border)] bg-[var(--dz-surface)] px-3 py-2 text-xs font-semibold leading-tight text-[var(--dz-ink)] transition-colors hover:border-[var(--dz-primary)] hover:text-[var(--dz-primary)] whitespace-nowrap"
                    >
                      <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span className="sr-only sm:not-sr-only">Maps</span>
                    </a>
                  )}

                  <button
                    type="button"
                    disabled={isMaintenance}
                    onClick={() =>
                      onChooseStation(
                        station.id,
                        fuelFilter !== 'all' && station.supportsSelectedFuel
                          ? fuelFilter
                          : undefined,
                      )
                    }
                    className={`dz-focus box-border inline-flex min-h-[40px] min-w-0 max-w-full flex-1 basis-[170px] items-center justify-center gap-2 overflow-hidden rounded-xl px-3.5 py-2 text-xs font-semibold leading-tight transition-colors disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm ${
                      isSelected
                        ? 'bg-[var(--dz-surface-tint)] text-[var(--dz-primary)] dark:text-[#60A5FA] hover:bg-[var(--dz-primary)]/15'
                        : 'bg-[var(--dz-primary)] text-white hover:bg-[var(--dz-primary-hover)]'
                    }`}
                  >
                    <span className="min-w-0 truncate whitespace-nowrap">
                      {isSelected ? t.goToFueling : t.chooseStation}
                    </span>
                    <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );

  return (
    <section className="space-y-6">
      {/* Header + City Filter */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[var(--dz-ink)] sm:text-3xl">
            {t.stationsTitle}
          </h1>
          <p className="mt-1 text-sm text-[var(--dz-ink-secondary)]">
            {t.stationsSubtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="stations-my-location-btn"
            onClick={() => {
              manualRouteTargetRef.current = false;
              setLocationNotice(null);
              onClearGpsError();
              setSortMode('nearest');
              setCenterOnDriverNonce((n) => n + 1);
              onToggleLiveGps(true);
            }}
            className={`dz-focus inline-flex min-h-[42px] items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-all duration-200 whitespace-nowrap ${
              locationMode === 'gps' && liveGpsActive
                ? 'border-[var(--dz-success)]/50 bg-[var(--dz-success-bg)] text-[var(--dz-success)]'
                : 'border-[var(--dz-primary)]/40 bg-[var(--dz-surface)] text-[var(--dz-primary)] dark:text-[#60A5FA] hover:bg-[var(--dz-surface-tint)]'
            }`}
          >
            {locatingGps ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>
              {locatingGps ? t.locatingGps : t.locationModeMyLocation}
            </span>
          </button>

          <div
            role="tablist"
            aria-label={t.locationModeCity}
            className="flex flex-wrap gap-1 rounded-xl border border-[var(--dz-border)] bg-[var(--dz-surface)] p-1"
          >
            {CITY_FILTERS.map((city) => {
              const active = locationMode !== 'gps' && selectedCity === city;
              return (
                <button
                  key={city}
                  type="button"
                  role="tab"
                  data-testid={`station-city-tab-${city}`}
                  aria-selected={active}
                  onClick={() => {
                    manualRouteTargetRef.current = false;
                    setLocationNotice(null);
                    onClearGpsError();
                    onSelectCity(city);
                  }}
                  className={`dz-focus min-h-[36px] rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-all duration-200 whitespace-nowrap ${
                    active
                      ? 'bg-[var(--dz-primary)] text-white'
                      : 'text-[var(--dz-ink-secondary)] hover:text-[var(--dz-ink)]'
                  }`}
                >
                  {city === 'all' ? t.allCities : localizeCity(city)}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Fuel Filter + Search + Driver Origin Controls */}
      <div className="dz-section-enter rounded-2xl border border-[var(--dz-border)] bg-[var(--dz-surface)] p-4 shadow-[var(--dz-shadow-sm)] sm:p-5 space-y-4">
        {/* Search bar + Car compatibility hint */}
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 max-w-lg">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--dz-ink-muted)]"
              aria-hidden="true"
            />
            <input
              type="search"
              data-testid="station-search-input"
              aria-label={t.stationSearchPlaceholder}
              value={searchQuery}
              onChange={(e) => {
                manualRouteTargetRef.current = false;
                setSearchQuery(e.target.value);
              }}
              placeholder={t.stationSearchPlaceholder}
              className="dz-focus h-10 w-full rounded-xl border border-[var(--dz-border)] bg-[var(--dz-bg)] pl-10 pr-9 text-xs font-medium text-[var(--dz-ink)] placeholder:text-[var(--dz-ink-muted)]"
            />
            {searchQuery && (
              <button
                type="button"
                data-testid="station-search-clear"
                aria-label={t.closeAria}
                onClick={() => setSearchQuery('')}
                className="dz-focus absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-lg text-[var(--dz-ink-muted)] hover:bg-[var(--dz-surface-subtle)] hover:text-[var(--dz-ink)]"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          {carModel && vehicleProfile && (
            <div
              data-testid="stations-car-compatibility-hint"
              className="inline-flex flex-wrap items-center gap-1.5 rounded-xl border border-[var(--dz-primary)]/20 bg-[var(--dz-surface-tint)]/60 px-3 py-1.5 text-xs font-medium text-[var(--dz-ink)]"
            >
              <CarFront className="h-3.5 w-3.5 shrink-0 text-[var(--dz-primary)]" aria-hidden="true" />
              <span className="text-[var(--dz-ink-secondary)]">
                {t.compatibleCarStationsHint}:
              </span>
              <strong className="font-semibold">{localizeCarModel(carModel)}</strong>
              <span className="font-mono-tabular text-[11px] font-bold text-[var(--dz-primary)]">
                (
                {vehicleProfile.supportedFuels.length > 0
                  ? vehicleProfile.supportedFuels.map((c) => fuelShortLabel(c)).join(' · ')
                  : t.carEvOnlyWarn}
                )
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--dz-ink-secondary)]">
              <Fuel className="h-3.5 w-3.5 text-[var(--dz-primary)]" aria-hidden="true" />
              <span>{t.fuelFilterLabel}:</span>
            </span>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label={t.fuelFilterLabel}>
              {QUICK_FUEL_TABS.map((tab) => {
                const active = activeQuickFuelTab === tab;
                const label =
                  tab === 'all'
                    ? t.allFuels
                    : tab === 'metan'
                      ? t.filterOnlyMetan
                      : tab === 'propan'
                        ? t.filterOnlyPropan
                        : fuelShortLabel(tab);
                return (
                  <button
                    key={tab}
                    type="button"
                    data-testid={`fuel-filter-${tab}`}
                    onClick={() => {
                      manualRouteTargetRef.current = false;
                      onChangeFuelFilter(tab);
                    }}
                    className={`dz-focus min-h-[38px] rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition-all duration-200 whitespace-nowrap ${
                      active
                        ? 'border-[var(--dz-primary)] bg-[var(--dz-primary)] text-white shadow-sm'
                        : 'border-[var(--dz-border)] bg-[var(--dz-bg)] text-[var(--dz-ink)] hover:border-[var(--dz-primary)]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}

              <button
                type="button"
                data-testid="filter-open-now-toggle"
                aria-pressed={onlyOpenNow}
                onClick={() => {
                  manualRouteTargetRef.current = false;
                  setOnlyOpenNow((prev) => !prev);
                }}
                className={`dz-focus min-h-[38px] rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all duration-200 whitespace-nowrap ${
                  onlyOpenNow
                    ? 'border-[var(--dz-success)]/50 bg-[var(--dz-success-bg)] text-[var(--dz-success)]'
                    : 'border-[var(--dz-border)] bg-[var(--dz-bg)] text-[var(--dz-ink-secondary)] hover:border-[var(--dz-primary)] hover:text-[var(--dz-ink)]'
                }`}
              >
                {t.filterOpenNowToggle}
              </button>

              <button
                type="button"
                data-testid="filter-no-queue-toggle"
                aria-pressed={onlyNoQueue}
                onClick={() => {
                  manualRouteTargetRef.current = false;
                  setOnlyNoQueue((prev) => !prev);
                }}
                className={`dz-focus min-h-[38px] rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all duration-200 whitespace-nowrap ${
                  onlyNoQueue
                    ? 'border-[var(--dz-success)]/50 bg-[var(--dz-success-bg)] text-[var(--dz-success)]'
                    : 'border-[var(--dz-border)] bg-[var(--dz-bg)] text-[var(--dz-ink-secondary)] hover:border-[var(--dz-primary)] hover:text-[var(--dz-ink)]'
                }`}
              >
                {t.filterNoQueueToggle}
              </button>

              <button
                type="button"
                data-testid="filter-free-bays-toggle"
                aria-pressed={onlyFreeBays}
                onClick={() => {
                  manualRouteTargetRef.current = false;
                  setOnlyFreeBays((prev) => !prev);
                }}
                className={`dz-focus min-h-[38px] rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all duration-200 whitespace-nowrap ${
                  onlyFreeBays
                    ? 'border-[var(--dz-primary)] bg-[var(--dz-surface-tint)] text-[var(--dz-primary)] dark:text-[#60A5FA]'
                    : 'border-[var(--dz-border)] bg-[var(--dz-bg)] text-[var(--dz-ink-secondary)] hover:border-[var(--dz-primary)] hover:text-[var(--dz-ink)]'
                }`}
              >
                {t.filterFreeBaysToggle}
              </button>

              <button
                type="button"
                data-testid="stations-favorites-filter"
                aria-pressed={onlyFavorites}
                onClick={() => {
                  manualRouteTargetRef.current = false;
                  setOnlyFavorites((prev) => !prev);
                }}
                className={`dz-focus inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all duration-200 whitespace-nowrap ${
                  onlyFavorites
                    ? 'border-[var(--dz-warn)] bg-[var(--dz-warn-bg)] text-[var(--dz-warn)]'
                    : 'border-[var(--dz-border)] bg-[var(--dz-bg)] text-[var(--dz-ink-secondary)] hover:border-[var(--dz-primary)] hover:text-[var(--dz-ink)]'
                }`}
              >
                <Star
                  className="h-3.5 w-3.5"
                  fill={onlyFavorites ? 'currentColor' : 'none'}
                  aria-hidden="true"
                />
                <span>
                  {t.favoritesOnlyFilter} ({favoriteIds.length})
                </span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Sort Mode: Cheapest, Most Expensive, Nearest, Popular, Best Nearby, Favorites */}
            <div
              role="group"
              aria-label={t.sortBestNearbyLabel}
              className="flex flex-wrap items-center gap-1 rounded-xl border border-[var(--dz-border)] bg-[var(--dz-bg)] p-1"
            >
              {(
                [
                  { id: 'cheapest', label: t.sortCheapestLabel },
                  { id: 'most_expensive', label: t.sortMostExpensiveLabel },
                  { id: 'nearest', label: t.sortNearestLabel },
                  { id: 'popular', label: t.sortPopularLabel },
                  { id: 'best_nearby', label: t.sortBestNearbyLabel },
                  { id: 'favorites', label: t.sortFavoritesLabel },
                ] as { id: StationSortMode; label: string }[]
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`sort-mode-${opt.id}`}
                  onClick={() => {
                    manualRouteTargetRef.current = false;
                    setSortMode(opt.id);
                  }}
                  className={`dz-focus rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                    sortMode === opt.id
                      ? 'bg-[var(--dz-primary)] text-white'
                      : 'text-[var(--dz-ink-secondary)] hover:text-[var(--dz-ink)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {geoPermission === 'granted' && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-[var(--dz-success-bg)] px-2.5 py-1 text-[11px] font-semibold text-[var(--dz-success)]">
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--dz-success)]" />
                <span>{t.locationGrantedBadge}</span>
              </span>
            )}

            <button
              type="button"
              data-testid="live-gps-toggle"
              onClick={handleToggleGps}
              className={`dz-focus inline-flex min-h-[38px] items-center gap-2 rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition-all duration-200 whitespace-nowrap ${
                liveGpsActive
                  ? 'border-[var(--dz-success)]/50 bg-[var(--dz-success-bg)] text-[var(--dz-success)] hover:bg-[#DCFCE7] dark:hover:bg-[#14532D]/50'
                  : 'border-[var(--dz-primary)]/30 bg-[var(--dz-surface-tint)] text-[var(--dz-primary)] dark:text-[#60A5FA] hover:bg-[var(--dz-primary)]/15'
              }`}
            >
              {liveGpsActive ? (
                <Radio key="gps-on" className="dz-icon-pop h-3.5 w-3.5 animate-pulse" aria-hidden="true" />
              ) : (
                <Crosshair key="gps-off" className="dz-icon-pop h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>
                {locatingGps
                  ? t.locatingGps
                  : liveGpsActive
                    ? t.stopLiveGps
                    : t.liveGpsOn}
              </span>
            </button>
          </div>
        </div>

        {/* Uzbekistan city/district quick points + active origin coords */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--dz-border)] pt-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {QUICK_ORIGIN_PRESETS.map((preset) => {
              const busy = presetBusyId === preset.id;
              const isCurrent = !liveGpsActive && driverLocation?.label === preset.label;
              return (
                <button
                  key={preset.id}
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSelectPreset(preset)}
                  className={`dz-focus inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition-all duration-200 whitespace-nowrap ${
                    isCurrent
                      ? 'border-[var(--dz-primary)] bg-[var(--dz-surface-tint)] text-[var(--dz-primary)] dark:text-[#60A5FA] font-semibold'
                      : 'border-[var(--dz-border)] bg-[var(--dz-surface)] text-[var(--dz-ink-secondary)] hover:border-[var(--dz-primary)] hover:text-[var(--dz-ink)]'
                  }`}
                >
                  {busy && <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />}
                  <span>{localizeCity(preset.label)}</span>
                </button>
              );
            })}
          </div>

          {driverLocation ? (() => {
            const speedBadge =
              driverLocation.isLive &&
              typeof driverLocation.speed === 'number' &&
              driverLocation.speed >= 0.3
                ? formatSpeedKmh(driverLocation.speed, lang)
                : null;
            const closestCity = detectClosestCity(driverLocation);
            const isCustomOrigin = locationMode === 'custom' && !driverLocation.isLive;
            return (
              <div
                data-testid="driver-live-coords"
                className="flex flex-wrap items-center gap-2 font-mono-tabular text-[11px] text-[var(--dz-ink-muted)]"
              >
                {driverLocation.isLive ? (
                  <>
                    <span className="inline-flex items-center gap-1 rounded-md bg-[var(--dz-success-bg)] px-2 py-0.5 font-sans text-[11px] font-bold text-[var(--dz-success)]">
                      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[var(--dz-success)]" />
                      <span>{t.gpsSourceLiveLabel}</span>
                      {typeof driverLocation.accuracy === 'number' && (
                        <span>
                          ±{driverLocation.accuracy} {t.meterUnit}
                        </span>
                      )}
                    </span>
                    {speedBadge && (
                      <span className="rounded-md bg-[var(--dz-surface-tint)] px-2 py-0.5 text-[11px] font-bold text-[var(--dz-primary)]">
                        {speedBadge}
                      </span>
                    )}
                    <span
                      data-testid="live-gps-age"
                      className="font-sans text-[11px] font-medium text-[var(--dz-ink-secondary)]"
                    >
                      {t.gpsUpdatedAtTimeLabel}:{' '}
                      <span className="font-mono-tabular font-semibold">
                        {formatExactClockTime(driverLocation.updatedAt, lang)}
                      </span>{' '}
                      · {formatLocationAge(driverLocation.updatedAt, nowMs, lang)}
                    </span>
                  </>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-md bg-[var(--dz-surface-tint)] px-2 py-0.5 font-sans text-[11px] font-bold text-[var(--dz-primary)]">
                    {isCustomOrigin ? t.gpsSourceMapPointLabel : t.gpsSourceCityLabel}
                  </span>
                )}
                <span>
                  <span className="font-semibold text-[var(--dz-ink-secondary)]">
                    {driverLocation.isLive
                      ? localizeCity(closestCity)
                      : driverLocation.label
                        ? localizeCity(driverLocation.label)
                        : localizeCity(closestCity)}
                    :
                  </span>{' '}
                  {formatCoordinates(driverLocation.lat, driverLocation.lng)}
                </span>
              </div>
            );
          })() : (
            <div
              data-testid="driver-gps-unavailable"
              className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-[var(--dz-ink-secondary)]"
            >
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-500" aria-hidden="true" />
              <span className="font-semibold">
                {gpsErrorCode === 'PERMISSION_DENIED' || geoPermission === 'denied'
                  ? t.gpsErrorPermissionDenied
                  : gpsErrorCode === 'TIMEOUT'
                    ? t.gpsErrorTimeout
                    : gpsErrorCode === 'POSITION_UNAVAILABLE'
                      ? t.gpsErrorPositionUnavailable
                      : gpsErrorCode === 'UNSUPPORTED' || geoPermission === 'unsupported'
                        ? t.gpsErrorUnsupported
                        : t.gpsStatusNoCoords}
              </span>
              <span>· {t.gpsUnavailableNoFakeStatus}</span>
            </div>
          )}
        </div>

        {(gpsError ||
          gpsErrorCode ||
          locationNotice ||
          ((geoPermission === 'denied' || geoPermission === 'unsupported') &&
            (!driverLocation || selectedCity === 'all'))) && (() => {
          const resolvedErrCode: GpsErrorCode | null =
            gpsErrorCode ||
            (geoPermission === 'denied'
              ? 'PERMISSION_DENIED'
              : geoPermission === 'unsupported'
                ? 'UNSUPPORTED'
                : null);
          const resolvedCodeText =
            resolvedErrCode === 'PERMISSION_DENIED'
              ? t.gpsErrorPermissionDenied
              : resolvedErrCode === 'POSITION_UNAVAILABLE'
                ? t.gpsErrorPositionUnavailable
                : resolvedErrCode === 'TIMEOUT'
                  ? t.gpsErrorTimeout
                  : resolvedErrCode === 'UNSUPPORTED'
                    ? t.gpsErrorUnsupported
                    : null;
          return (
            <div
              data-testid="geo-fallback-banner"
              className="dz-feedback-enter space-y-2 rounded-xl border border-[#F5D6A7] dark:border-amber-800 bg-[#FFFBEB] dark:bg-amber-950/70 px-3.5 py-2.5 text-xs font-medium text-[#92400E] dark:text-amber-200"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <div className="space-y-0.5">
                    {resolvedCodeText && (
                      <div
                        data-testid="stations-gps-error-code"
                        className="font-mono-tabular text-[11px] font-bold"
                      >
                        {resolvedCodeText}
                      </div>
                    )}
                    <div>
                      {gpsError ||
                        locationNotice ||
                        `${t.locationBlockedHint} ${t.geoFallbackCityNotice}`}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  data-testid="retry-gps-btn"
                  disabled={locatingGps}
                  onClick={() => {
                    setLocationNotice(null);
                    onClearGpsError();
                    setSortMode('nearest');
                    setCenterOnDriverNonce((n) => n + 1);
                    onToggleLiveGps(true);
                  }}
                  className="dz-focus inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[var(--dz-primary)]/40 bg-[var(--dz-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--dz-primary)] hover:bg-[var(--dz-surface-tint)] disabled:opacity-60"
                >
                  {locatingGps ? (
                    <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                  ) : (
                    <Crosshair className="h-3 w-3" aria-hidden="true" />
                  )}
                  <span>{locatingGps ? t.locatingGps : t.retryGpsBtn}</span>
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-semibold">{t.quickCitySelectLabel}</span>
                {STATION_CITIES.map((city) => (
                  <button
                    key={city}
                    type="button"
                    onClick={() => {
                      setLocationNotice(null);
                      onClearGpsError();
                      onSelectCity(city);
                    }}
                    className="dz-focus rounded-lg border border-amber-400/70 dark:border-amber-700 bg-[var(--dz-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--dz-ink)] hover:border-[var(--dz-primary)]"
                  >
                    {localizeCity(city)}
                  </button>
                ))}
              </div>
            </div>
          );
        })()}
      </div>

      {/* Active Search/Filter Priority Results Grid appears immediately below search & filters */}
      {hasActiveSearchOrFilter && stationsGridSection}

      {/* Nearest Station Recommendation Card + Interactive Google Map */}
      <div
        ref={mapSectionRef}
        className="grid grid-cols-1 gap-6 scroll-mt-24 lg:grid-cols-12"
      >
        <div className="space-y-3 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--dz-border)] bg-[var(--dz-surface)] px-4 py-2.5 shadow-[var(--dz-shadow-sm)]">
            <div className="flex items-center gap-2 text-xs font-bold text-[var(--dz-ink)]">
              <Navigation
                className="h-4 w-4 text-[var(--dz-primary)]"
                aria-hidden="true"
              />
              <span>{t.liveRouteModeTitle}</span>
              {activeTargetStation && (
                <span className="hidden rounded-lg bg-[var(--dz-surface-tint)] px-2 py-0.5 text-[11px] font-semibold text-[var(--dz-primary)] sm:inline-block">
                  → {localizeStationName(activeTargetStation.id, activeTargetStation.name)}
                </span>
              )}
            </div>
            <button
              type="button"
              data-testid="expand-map-btn"
              onClick={() => setMapExpanded((prev) => !prev)}
              className="dz-focus inline-flex items-center gap-1.5 rounded-xl border border-[var(--dz-border)] bg-[var(--dz-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--dz-ink)] transition-colors hover:border-[var(--dz-primary)] hover:text-[var(--dz-primary)]"
            >
              {mapExpanded ? (
                <>
                  <Minimize2 key="min" className="dz-icon-pop h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t.collapseMapBtn}</span>
                </>
              ) : (
                <>
                  <Maximize2 key="max" className="dz-icon-pop h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t.expandMapBtn}</span>
                </>
              )}
            </button>
          </div>

          <StationsMapView
            apiKey={apiKey}
            stations={displayedStations.length > 0 ? displayedStations : rankedStations}
            driverLocation={driverLocation}
            targetStationId={activeTargetStation?.id || null}
            selectedStationId={selectedStationId}
            fuelFilter={fuelFilter}
            lang={lang}
            locationMode={locationMode}
            expanded={mapExpanded}
            showNearbyPlaces
            showNearbyList={false}
            highlightedStationIds={topMatchedStationIds}
            hasActiveFilter={hasActiveSearchOrFilter}
            filterFocusKey={filterFocusKey}
            searchQuery={searchQuery}
            onNearbyPlacesSync={setNearbySync}
            externalNearbyAction={externalNearbyAction}
            centerOnDriverNonce={centerOnDriverNonce + cityCenterNonce}
            externalStreetViewRequest={externalStreetViewRequest}
            onSelectStation={(id) => {
              manualRouteTargetRef.current = true;
              setRouteTargetStationId(id);
            }}
            onChooseAndRefuel={(id, preferred) =>
              onChooseStation(id, preferred)
            }
            onRequestMyLocation={() => {
              manualRouteTargetRef.current = false;
              setLocationNotice(null);
              onClearGpsError();
              setSortMode('nearest');
              setCenterOnDriverNonce((n) => n + 1);
              onToggleLiveGps(true);
            }}
            onStationsResolved={onStationsResolved}
            onOriginSelected={(point) => {
              setLocationNotice(null);
              onClearGpsError();
              onChangeDriverLocation(point);
            }}
            onRouteComputed={setComputedRoute}
            onRouteLoadingChange={setRouteLoading}
            onQuotaExceeded={onQuotaExceeded}
            marketMode={marketMode}
            lastPriceUpdateAt={lastPriceUpdateAt}
          />
        </div>

        {/* Right 5 cols: Recommended Nearest Station + Route Details */}
        <aside className="dz-card-enter dz-stagger-1 lg:col-span-5">
          <div
            data-testid="nearest-route-card"
            className="flex h-full flex-col justify-between rounded-2xl border border-[var(--dz-primary)]/25 bg-[var(--dz-surface)] p-6 shadow-[var(--dz-shadow-card)]"
          >
            {activeTargetStation && (fuelFilter === 'all' || recommendedNearest) ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--dz-surface-tint)] px-3 py-1 text-xs font-bold text-[var(--dz-primary)]">
                    <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {sortMode === 'best_nearby'
                        ? t.bestMatchBadge
                        : fuelFilter === 'all'
                          ? t.nearestRouteTitle
                          : `${t.nearestFuelBadge} ${fuelShortLabel(fuelFilter)}`}
                    </span>
                  </span>
                  <span className="text-xs font-semibold text-[var(--dz-success)]">
                    {t.freeBaysCount}: {activeTargetStation.freeBaysForFuel}/
                    {activeTargetStation.bays.length}
                  </span>
                </div>

                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="font-display text-xl font-bold text-[var(--dz-ink)]">
                      {localizeStationName(activeTargetStation.id, activeTargetStation.name)}
                    </h2>
                    <p className="mt-1 flex items-start gap-1.5 text-xs text-[var(--dz-ink-secondary)]">
                      <MapPin
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--dz-primary)]"
                        aria-hidden="true"
                      />
                      <span>
                        {activeTargetStation.formattedAddress ||
                          localizeStationAddress(activeTargetStation.id, activeTargetStation.address)}
                      </span>
                    </p>
                  </div>
                  <button
                    type="button"
                    data-testid="favorite-nearest-station-btn"
                    aria-pressed={favoriteIds.includes(activeTargetStation.id)}
                    aria-label={
                      favoriteIds.includes(activeTargetStation.id)
                        ? t.favoriteRemoveAria
                        : t.favoriteAddAria
                    }
                    onClick={() => handleToggleFavorite(activeTargetStation.id)}
                    className={`dz-focus flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition-colors ${
                      favoriteIds.includes(activeTargetStation.id)
                        ? 'border-amber-400 bg-amber-50 dark:bg-amber-950/60 text-amber-500'
                        : 'border-[var(--dz-border)] bg-[var(--dz-bg)] text-[var(--dz-ink-muted)] hover:border-amber-400 hover:text-amber-500'
                    }`}
                  >
                    <Star
                      className="h-4 w-4"
                      fill={favoriteIds.includes(activeTargetStation.id) ? 'currentColor' : 'none'}
                      aria-hidden="true"
                    />
                  </button>
                </div>

                {/* Verified Coordinates + Distance + ETA + Hours */}
                <div className="grid grid-cols-2 gap-3 rounded-2xl border border-[var(--dz-border)] bg-[var(--dz-bg)] p-3.5">
                  <div>
                    <div className="text-[11px] font-medium text-[var(--dz-ink-muted)]">
                      {t.routeDistanceLabel}
                    </div>
                    <div
                      data-testid="nearest-station-distance"
                      className="mt-0.5 font-mono-tabular text-base font-bold text-[var(--dz-ink)]"
                    >
                      {formatDistanceShort(
                        nearestDistanceKm !== null
                          ? nearestDistanceKm
                          : activeTargetStation.distanceKm,
                        lang,
                      )}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-medium text-[var(--dz-ink-muted)]">
                      {t.routeEtaLabel}
                    </div>
                    <div
                      data-testid="nearest-station-eta"
                      className="mt-0.5 font-mono-tabular text-base font-bold text-[var(--dz-primary)]"
                    >
                      {routeLoading
                        ? t.routeBuilding
                        : computedRoute &&
                            computedRoute.stationId === activeTargetStation.id &&
                            computedRoute.durationMillis !== null
                          ? formatRouteDuration(computedRoute.durationMillis, lang)
                          : `~${estimateDriveTimeMinutes(
                              nearestDistanceKm !== null
                                ? nearestDistanceKm
                                : activeTargetStation.distanceKm,
                            )} ${t.unitMinShort}`}
                    </div>
                  </div>
                  <div className="col-span-2 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--dz-border)] pt-2.5">
                    <div>
                      <div className="text-[11px] font-medium text-[var(--dz-ink-muted)]">
                        {t.coordinatesLabel}
                      </div>
                      <div
                        data-testid="nearest-station-coords"
                        className="mt-0.5 font-mono-tabular text-xs font-bold text-[var(--dz-ink)]"
                      >
                        {formatCoordinates(
                          activeTargetLat ?? undefined,
                          activeTargetLng ?? undefined,
                        )}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[11px] font-medium text-[var(--dz-ink-muted)]">
                        {t.stationHoursLabel}
                      </div>
                      <div className="mt-0.5 text-xs font-semibold text-[var(--dz-ink)]">
                        {activeTargetStation.isOpen24h ? t.open24h : '06:00 – 23:00'}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Status, all available fuels & prices + TB safety rule */}
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                  <span
                    className={`rounded-lg px-2 py-0.5 ${
                      activeTargetStation.operationalStatus === 'maintenance'
                        ? 'bg-[var(--dz-danger-bg)] text-[var(--dz-danger)]'
                        : activeTargetStation.operationalStatus === 'busy'
                          ? 'bg-[var(--dz-warn-bg)] text-[var(--dz-warn)]'
                          : 'bg-[var(--dz-success-bg)] text-[var(--dz-success)]'
                    }`}
                  >
                    {activeTargetStation.operationalStatus === 'maintenance'
                      ? t.stationStatusMaint
                      : activeTargetStation.operationalStatus === 'busy'
                        ? t.stationStatusBusy
                        : t.stationStatusOpen}
                  </span>
                  {activeTargetStation.operationalStatus !== 'maintenance' && (
                    <span className="rounded-lg bg-[var(--dz-surface-subtle)] px-2 py-0.5 text-[var(--dz-ink-secondary)]">
                      {(() => {
                        const q = getEffectiveQueueLevel(activeTargetStation);
                        return q === 'high'
                          ? t.queueHighLabel
                          : q === 'medium'
                            ? t.queueMediumLabel
                            : t.queueLowLabel;
                      })()}
                    </span>
                  )}
                  {activeTargetStation.attendants[0] && (
                    <span className="rounded-lg bg-[var(--dz-surface-subtle)] px-2 py-0.5 text-[var(--dz-ink-secondary)]">
                      {t.attendantLabel}:{' '}
                      {localizeAttendantName(
                        activeTargetStation.attendants[0].id,
                        activeTargetStation.attendants[0].name,
                      )}
                    </span>
                  )}
                </div>

                <MarketLiveIndicator
                  marketMode={marketMode}
                  lastUpdatedAt={lastPriceUpdateAt}
                  nowMs={nowMs}
                  testId="nearest-route-live-indicator"
                />

                <div className="grid grid-cols-2 gap-2">
                  {ALL_FUEL_CODES.map((code) => {
                    const price = activeTargetStation.prices[code];
                    if (!price) return null;
                    const enabled = isFuelEnabledOnStation(activeTargetStation, code);
                    const highlighted = enabled && code === targetFuelCode;
                    const snap = activeTargetStation.priceSnapshots?.[code];
                    return (
                      <div
                        key={code}
                        className={`flex flex-col justify-between gap-0.5 rounded-xl border px-3 py-2 text-xs ${
                          !enabled
                            ? 'border-[var(--dz-border)] bg-[var(--dz-bg)] opacity-50 line-through'
                            : highlighted
                              ? 'border-[var(--dz-primary)]/40 bg-[var(--dz-surface-tint)] font-bold text-[var(--dz-primary)] dark:text-[#60A5FA]'
                              : 'border-[var(--dz-border)] bg-[var(--dz-surface-subtle)] text-[var(--dz-ink)]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-semibold">{fuelShortLabel(code)}</span>
                          <span className="font-mono-tabular shrink-0 font-bold">
                            {enabled ? `${formatMoney(price)}/${fuelUnit(code)}` : t.creatorFuelOff}
                          </span>
                        </div>
                        {enabled && <PriceDeltaTag snapshot={snap} compact />}
                      </div>
                    );
                  })}
                </div>

                {/* Interactive Quick Budget Volume Estimator */}
                {(() => {
                  const targetPrice = activeTargetStation.prices[targetFuelCode];
                  if (!targetPrice) return null;
                  const estimatedVol = calculateFuelVolume(quickBudgetUzs, targetPrice);
                  return (
                    <div
                      data-testid="nearest-budget-estimator"
                      className="rounded-xl border border-[var(--dz-border)] bg-[var(--dz-bg)] p-3 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-[var(--dz-ink-secondary)]">
                          {t.budgetQuickCalcLabel} ({fuelShortLabel(targetFuelCode)}):
                        </span>
                        <span className="font-mono-tabular font-bold text-[var(--dz-primary)]">
                          {estimatedVol.toFixed(2)} {fuelUnit(targetFuelCode)}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {[50000, 100000, 200000].map((presetAmt) => {
                          const active = quickBudgetUzs === presetAmt;
                          return (
                            <button
                              key={presetAmt}
                              type="button"
                              onClick={() => setQuickBudgetUzs(presetAmt)}
                              className={`dz-focus rounded-lg border px-2 py-1 font-mono-tabular text-[11px] font-semibold transition-colors ${
                                active
                                  ? 'border-[var(--dz-primary)] bg-[var(--dz-primary)] text-white'
                                  : 'border-[var(--dz-border)] bg-[var(--dz-surface)] text-[var(--dz-ink-secondary)] hover:border-[var(--dz-primary)]'
                              }`}
                            >
                              {formatMoney(presetAmt)}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}

                {(() => {
                  const hasMetan =
                    Boolean(activeTargetStation.prices.metan) &&
                    isFuelEnabledOnStation(activeTargetStation, 'metan');
                  return (
                    <div
                      data-testid="nearest-station-safety-note"
                      className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-xs font-semibold ${
                        hasMetan
                          ? 'border-amber-400/70 bg-amber-50 text-amber-950 dark:border-amber-700/70 dark:bg-amber-950/60 dark:text-amber-100'
                          : 'border-[var(--dz-success)]/30 bg-[var(--dz-success-bg)] text-[var(--dz-success)]'
                      }`}
                    >
                      {hasMetan ? (
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                      ) : (
                        <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      )}
                      <span>
                        {hasMetan ? t.stationMetanSafetyReminder : t.stationCabinSafetyAllowed}
                      </span>
                    </div>
                  );
                })()}

                {/* Route Steps from Routes API or Clear Driving Fallback Summary */}
                {computedRoute &&
                computedRoute.stationId === activeTargetStation.id &&
                computedRoute.steps.length > 0 ? (
                  <div className="rounded-2xl border border-[var(--dz-border)] bg-[var(--dz-surface)] p-3.5">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--dz-ink)]">
                      <RouteIcon
                        className="h-3.5 w-3.5 text-[var(--dz-primary)]"
                        aria-hidden="true"
                      />
                      <span>{t.routeStepsTitle}</span>
                    </div>
                    <ol className="mt-2 max-h-36 space-y-1.5 overflow-y-auto pr-1 text-xs text-[var(--dz-ink-secondary)]">
                      {computedRoute.steps.map((step, index) => (
                        <li key={index} className="flex gap-2">
                          <span className="font-mono-tabular font-bold text-[var(--dz-primary)]">
                            {index + 1}.
                          </span>
                          <span>{step}</span>
                        </li>
                      ))}
                    </ol>
                  </div>
                ) : (
                  <div
                    data-testid="nearest-route-fallback-hint"
                    className="rounded-2xl border border-[var(--dz-border)] bg-[var(--dz-surface)] px-3.5 py-2.5 text-xs text-[var(--dz-ink-secondary)]"
                  >
                    <div className="flex items-center gap-1.5 font-bold text-[var(--dz-ink)]">
                      <RouteIcon
                        className="h-3.5 w-3.5 text-[var(--dz-primary)]"
                        aria-hidden="true"
                      />
                      <span>{t.routeFallbackHintLabel}</span>
                    </div>
                    <div className="mt-1 font-mono-tabular text-[11px] text-[var(--dz-ink-muted)]">
                      {formatDistanceShort(
                        nearestDistanceKm !== null
                          ? nearestDistanceKm
                          : activeTargetStation.distanceKm,
                        lang,
                      )}{' '}
                      · ~
                      {estimateDriveTimeMinutes(
                        nearestDistanceKm !== null
                          ? nearestDistanceKm
                          : activeTargetStation.distanceKm,
                      )}{' '}
                      {t.unitMinShort} {t.stationEtaDriveSuffix}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center py-8 text-center">
                <Fuel
                  className="h-8 w-8 text-[var(--dz-ink-muted)]"
                  aria-hidden="true"
                />
                <p className="mt-2 text-sm font-semibold text-[var(--dz-ink)]">
                  {t.noStationForFuel}
                </p>
              </div>
            )}

            {activeTargetStation && (
              <div className="mt-5 space-y-2.5 border-t border-[var(--dz-border)] pt-4">
                <button
                  type="button"
                  data-testid="nearest-refuel-btn"
                  onClick={() =>
                    onChooseStation(
                      activeTargetStation.id,
                      fuelFilter !== 'all' ? fuelFilter : undefined,
                    )
                  }
                  className="dz-focus box-border group inline-flex min-h-[44px] w-full max-w-full items-center justify-center gap-2 overflow-hidden rounded-xl bg-[var(--dz-primary)] px-4 py-2 text-xs font-bold leading-tight text-white hover:bg-[var(--dz-primary-hover)] hover:shadow-md hover:shadow-[var(--dz-primary)]/20 sm:text-sm"
                >
                  <span className="min-w-0 truncate whitespace-nowrap">{t.refuelHereBtn}</span>
                  <ArrowRight className="h-4 w-4 shrink-0 transition-transform duration-150 group-hover:translate-x-1" aria-hidden="true" />
                </button>

                {hasValidTargetCoords && (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <button
                      type="button"
                      data-testid="nearest-station-360-btn"
                      onClick={() => {
                        setExternalStreetViewRequest({
                          stationId: activeTargetStation.id,
                          nonce: Date.now(),
                        });
                        mapSectionRef.current?.scrollIntoView({
                          behavior: 'smooth',
                          block: 'start',
                        });
                      }}
                      className="dz-focus box-border inline-flex min-h-[40px] w-full max-w-full items-center justify-center gap-2 overflow-hidden rounded-xl border border-[var(--dz-primary)]/40 bg-[var(--dz-surface-tint)] px-3 py-2 text-xs font-bold leading-tight text-[var(--dz-primary)] dark:text-[#60A5FA] transition-colors hover:bg-[var(--dz-primary)]/15"
                    >
                      <PegmanIcon variant="badge" className="h-4 w-4 shrink-0" />
                      <span className="min-w-0 truncate whitespace-nowrap">{t.mapView360Btn}</span>
                    </button>

                    <a
                      href={buildGoogleMapsDirectionsUrl(driverLocation, {
                        lat: activeTargetLat as number,
                        lng: activeTargetLng as number,
                      })}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={t.openGoogleMapsBtn}
                      className="dz-focus box-border inline-flex min-h-[40px] w-full max-w-full items-center justify-center gap-2 overflow-hidden rounded-xl border border-[var(--dz-border)] bg-[var(--dz-surface)] px-3 py-2 text-xs font-semibold leading-tight text-[var(--dz-ink)] transition-colors hover:border-[var(--dz-primary)] hover:text-[var(--dz-primary)]"
                    >
                      <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span className="min-w-0 truncate whitespace-nowrap">{t.openGoogleMapsBtn}</span>
                    </a>
                  </div>
                )}
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Best Nearby vs Busy Nearest Savings Comparison Card */}
      {savingsComparison && (
        <div
          data-testid="stations-savings-card"
          className="dz-card-enter rounded-2xl border border-[var(--dz-success)]/35 bg-[var(--dz-surface)] p-5 shadow-[var(--dz-shadow-sm)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--dz-success)]">
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                <span>{t.stationsSavingsTitle}</span>
              </div>
              <p className="text-xs text-[var(--dz-ink-secondary)]">
                {t.stationsSavingsSubtitle}:{' '}
                <strong className="text-[var(--dz-ink)]">
                  {localizeStationName(
                    savingsComparison.bestStation.id,
                    savingsComparison.bestStation.name,
                  )}
                </strong>{' '}
                vs{' '}
                <span>
                  {localizeStationName(
                    savingsComparison.busyStation.id,
                    savingsComparison.busyStation.name,
                  )}
                </span>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {savingsComparison.savedMinutes > 0 && (
                <div className="rounded-xl border border-[var(--dz-success)]/30 bg-[var(--dz-surface-subtle)] px-3.5 py-2">
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-[var(--dz-ink-muted)]">
                    {t.stationsSavingsTimeLabel}
                  </div>
                  <div className="mt-0.5 flex items-center gap-1 font-mono-tabular text-sm font-extrabold text-[var(--dz-success)]">
                    <Timer className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      ~{savingsComparison.savedMinutes} {t.unitMinShort}
                    </span>
                  </div>
                </div>
              )}

              <div className="rounded-xl border border-[var(--dz-primary)]/25 bg-[var(--dz-surface-subtle)] px-3.5 py-2">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-[var(--dz-ink-muted)]">
                  {t.stationsSavingsMoneyLabel} ({fuelShortLabel(savingsComparison.fuelCode)})
                </div>
                <div className="mt-0.5 font-mono-tabular text-sm font-extrabold text-[var(--dz-primary)] dark:text-[#60A5FA]">
                  {savingsComparison.savedUzs > 0
                    ? `+${formatMoney(savingsComparison.savedUzs)}`
                    : formatMoney(0)}
                </div>
              </div>

              <button
                type="button"
                data-testid="stations-savings-route-btn"
                onClick={() =>
                  handleFocusStationRoute(savingsComparison.bestStation.id)
                }
                className="dz-focus box-border inline-flex min-h-[40px] w-full max-w-full items-center justify-center gap-2 overflow-hidden rounded-xl bg-[#16A34A] px-4 py-2 text-xs font-bold leading-tight text-white transition-colors hover:bg-[#15803D] sm:w-auto sm:text-sm"
              >
                <Navigation className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="min-w-0 truncate whitespace-nowrap">{t.stationsSavingsRouteBtn}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Ranked Stations Directory Grid (shown here when no search/filter narrows results) */}
      {!hasActiveSearchOrFilter && stationsGridSection}

      {/* Nearby Places always stays below the matched & ranked stations directory */}
      {apiKey && (
        <NearbyPlacesPanel
          places={nearbySync.places}
          category={nearbySync.category}
          selectedPlaceId={nearbySync.selectedPlaceId}
          loading={nearbySync.loading}
          lang={lang}
          onChangeCategory={(category) =>
            setExternalNearbyAction({ category, nonce: Date.now() })
          }
          onSelectPlace={(place) => {
            setExternalNearbyAction({ place, nonce: Date.now() });
            mapSectionRef.current?.scrollIntoView({
              behavior: 'smooth',
              block: 'start',
            });
          }}
        />
      )}
    </section>
  );
}
