import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Clock, KeyRound, X } from 'lucide-react';
import {
  autostartDemoSession,
  enterGuestMode,
  fetchMapsConfig,
  fetchSession,
  fetchStationLocations,
  fetchStationsLive,
  logoutDriver,
  switchCreatorRole,
} from './api/client';
import { AppLoadingSplash } from './components/AppLoadingSplash';
import { AuthCardGate } from './components/AuthCardGate';
import { CityPickerModal } from './components/CityPickerModal';
import { CreatorSection } from './components/CreatorSection';
import { FloatingVeltrixAi } from './components/FloatingVeltrixAi';
import { ProfileAndCards } from './components/ProfileAndCards';
import {
  PurchaseServicesHub,
  type PurchaseSubTab,
} from './components/PurchaseServicesHub';
import { ShowcaseView } from './components/ShowcaseView';
import { StationsDirectory } from './components/StationsDirectory';
import { TopNav } from './components/TopNav';
import { UZBEKISTAN_STATIONS } from './data/stations';
import { MusicPlayerProvider, useMusicPlayer } from './lib/musicContext';
import {
  applyDynamicPricingToStations,
  buildRepeatOrderDraft,
  canAccessApp,
  createDefaultMarketPricingState,
  detectCityByIp,
  filterStationsByCity,
  findNearestStationForFuel,
  formatGuestRemaining,
  isGuestExpired,
  LIVE_PRICE_TICK_MS,
  loadFavoriteStationIds,
  loadRecentOrdersFromStorage,
  loadSavedSelectedCity,
  mergeOrdersWithLocalHistory,
  mergeStationsPreservingCoords,
  saveFavoriteStationIds,
  saveRecentOrdersToStorage,
  saveSelectedCity,
  toggleFavoriteStationId,
  type RepeatOrderDraft,
  UZBEKISTAN_CITY_CENTERS,
} from './lib/dezagamiz';
import {
  translateCarModel,
  useI18n,
} from './lib/i18n';
import type {
  AccessRole,
  AppView,
  FuelCode,
  FuelOrder,
  FuelStation,
  GeoPermissionState,
  GpsErrorCode,
  LatLngPoint,
  LocationSourceMode,
  MarketPricingState,
  SessionPayload,
  StationCityFilter,
} from './types/dezagamiz';

function FuelingOrderChimeObserver({ activeOrder }: { activeOrder: FuelOrder | null }) {
  const { playFuelingChime } = useMusicPlayer();
  const prevStageRef = useRef<string | null>(null);

  useEffect(() => {
    const key = activeOrder ? `${activeOrder.id}:${activeOrder.stage}` : null;
    if (
      key &&
      prevStageRef.current &&
      prevStageRef.current !== key &&
      (activeOrder?.stage === 'fueling' || activeOrder?.stage === 'completed')
    ) {
      playFuelingChime();
    }
    prevStageRef.current = key;
  }, [activeOrder, playFuelingChime]);

  return null;
}

const EMPTY_SESSION: SessionPayload = {
  authenticated: false,
  isCreator: false,
  creatorRole: null,
  adminProfileRole: null,
  isGuest: false,
  guestExpiresAt: null,
  user: null,
  activeOrder: null,
  orders: [],
};

export default function App() {
  const { t, lang, localizeCity, fuelShortLabel } = useI18n();
  const [loading, setLoading] = useState(true);
  const [splashDismissed, setSplashDismissed] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('autostart') === '1' && params.get('splash') !== '1';
  });
  const [enteringApp, setEnteringApp] = useState(false);
  const [guestExpiredBanner, setGuestExpiredBanner] = useState(false);
  const [initialGateMode, setInitialGateMode] = useState<
    'register' | 'login' | 'guest' | 'creator'
  >('register');
  const [secretAdminArmed, setSecretAdminArmed] = useState(false);
  const [secretAdminGateOpen, setSecretAdminGateOpen] = useState(false);
  const logoClickCountRef = useRef(0);
  const logoClickTimerRef = useRef<number | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [session, setSession] = useState<SessionPayload>(EMPTY_SESSION);
  const [stations, setStations] = useState<FuelStation[]>(UZBEKISTAN_STATIONS);
  const [marketPricing, setMarketPricing] = useState<MarketPricingState>(() =>
    createDefaultMarketPricingState(),
  );
  const [priceTickMs, setPriceTickMs] = useState<number>(() => Date.now());
  const [lastPriceUpdateAt, setLastPriceUpdateAt] = useState<number>(() => Date.now());
  const [stationsLoading, setStationsLoading] = useState(false);
  const [stationsError, setStationsError] = useState<string | null>(null);
  const [selectedStationId, setSelectedStationId] = useState<string>(() => {
    const saved = loadSavedSelectedCity();
    if (saved) {
      const match = UZBEKISTAN_STATIONS.find((s) => s.city === saved);
      if (match) return match.id;
    }
    return UZBEKISTAN_STATIONS[0].id;
  });
  const [activeView, setActiveView] = useState<AppView>('stations');
  const [purchaseSubTab, setPurchaseSubTab] = useState<PurchaseSubTab>('pay');
  const lastMainViewRef = useRef<'stations' | 'fuel'>('stations');
  const [favoriteIds, setFavoriteIds] = useState<string[]>(() =>
    loadFavoriteStationIds(),
  );
  const [preAuthShowcaseOpen, setPreAuthShowcaseOpen] = useState(false);
  const [mapsApiKey, setMapsApiKey] = useState<string>(
    () => (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) || '',
  );
  const [quotaExceeded, setQuotaExceeded] = useState(false);
  const [selectedCity, setSelectedCity] = useState<StationCityFilter>(
    () => loadSavedSelectedCity() ?? 'all',
  );
  const [driverLocation, setDriverLocation] = useState<LatLngPoint | null>(() => {
    const saved = loadSavedSelectedCity();
    if (!saved) return null;
    const center = UZBEKISTAN_CITY_CENTERS[saved];
    return {
      lat: center.lat,
      lng: center.lng,
      label: saved,
      isLive: false,
    };
  });
  const [locationMode, setLocationMode] = useState<LocationSourceMode>('city');
  const [cityCenterNonce, setCityCenterNonce] = useState(0);
  const [cityPickerOpen, setCityPickerOpen] = useState(false);
  const [detectingIpCity, setDetectingIpCity] = useState(false);
  const [ipCityNotice, setIpCityNotice] = useState<string | null>(null);
  const [geoPermission, setGeoPermission] = useState<GeoPermissionState>(() =>
    typeof navigator === 'undefined' || !navigator.geolocation
      ? 'unsupported'
      : 'unknown',
  );
  const [locatingGps, setLocatingGps] = useState(false);
  const [liveGpsActive, setLiveGpsActive] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [gpsErrorCode, setGpsErrorCode] = useState<GpsErrorCode | null>(() =>
    typeof navigator === 'undefined' || !navigator.geolocation ? 'UNSUPPORTED' : null,
  );
  const watchIdRef = useRef<number | null>(null);
  const locationSeqRef = useRef(0);
  const autoGpsCheckedRef = useRef(false);
  const autoMapGeoRequestedRef = useRef(false);
  const ipGeoAttemptedRef = useRef(false);
  const cityPickerDismissedRef = useRef(false);
  const [showRouteMapOnFuel, setShowRouteMapOnFuel] = useState(false);
  const [stationFuelFilter, setStationFuelFilter] = useState<FuelCode | 'all'>('all');
  const [fuelingRequestedFuel, setFuelingRequestedFuel] =
    useState<FuelCode | null>(null);
  const [vehicleSwitchNotice, setVehicleSwitchNotice] = useState<string | null>(null);
  const [localRecentOrders, setLocalRecentOrders] = useState<FuelOrder[]>(() =>
    loadRecentOrdersFromStorage(),
  );
  const [repeatOrderDraft, setRepeatOrderDraft] =
    useState<RepeatOrderDraft | null>(null);
  const [stationFocusRequest, setStationFocusRequest] = useState<{
    stationId: string;
    nonce: number;
  } | null>(null);

  const liveStations = useMemo(
    () => applyDynamicPricingToStations(stations, marketPricing, priceTickMs),
    [stations, marketPricing, priceTickMs],
  );

  const stationsRef = useRef(liveStations);
  stationsRef.current = liveStations;
  const stationFuelFilterRef = useRef(stationFuelFilter);
  stationFuelFilterRef.current = stationFuelFilter;
  const liveGpsActiveRef = useRef(liveGpsActive);
  liveGpsActiveRef.current = liveGpsActive;
  const locationModeRef = useRef(locationMode);
  locationModeRef.current = locationMode;
  const selectedCityRef = useRef<StationCityFilter>(selectedCity);
  selectedCityRef.current = selectedCity;
  const geoPermissionRef = useRef<GeoPermissionState>(geoPermission);
  geoPermissionRef.current = geoPermission;

  const navigateAppView = useCallback((target: AppView) => {
    if (target === 'stations') {
      lastMainViewRef.current = 'stations';
      setActiveView('stations');
      return;
    }
    if (target === 'fuel') {
      lastMainViewRef.current = 'fuel';
      setActiveView('fuel');
      return;
    }
    if (target === 'history') {
      lastMainViewRef.current = 'fuel';
      setPurchaseSubTab('history');
      setActiveView('fuel');
      return;
    }
    if (target === 'assistant') {
      lastMainViewRef.current = 'fuel';
      setPurchaseSubTab('services');
      setActiveView('fuel');
      return;
    }
    setActiveView(target);
  }, []);

  const handleToggleFavorite = useCallback((stationId: string) => {
    setFavoriteIds((prev) => {
      const next = toggleFavoriteStationId(prev, stationId);
      saveFavoriteStationIds(next);
      return next;
    });
  }, []);

  const stopLiveGps = useCallback(() => {
    if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setLocatingGps(false);
    setLiveGpsActive(false);
    setDriverLocation((prev) =>
      prev && prev.isLive ? { ...prev, isLive: false } : prev,
    );
  }, []);

  const applyCitySelection = useCallback(
    (
      city: StationCityFilter,
      options?: {
        persist?: boolean;
        ipNotice?: string | null;
        keepGpsError?: boolean;
        keepNullOrigin?: boolean;
      },
    ) => {
      ++locationSeqRef.current;
      stopLiveGps();
      if (!options?.keepGpsError) {
        setGpsError(null);
        setGpsErrorCode(null);
      }
      setCityPickerOpen(false);
      setIpCityNotice(options?.ipNotice ?? null);
      setLocationMode('city');
      setSelectedCity(city);

      if (options?.persist !== false) {
        saveSelectedCity(city === 'all' ? null : city);
      }

      if (city === 'all' && options?.keepNullOrigin) {
        setDriverLocation(null);
        setCityCenterNonce((n) => n + 1);
        return;
      }

      const anchorCity = city === 'all' ? 'Ташкент' : city;
      const center = UZBEKISTAN_CITY_CENTERS[anchorCity];
      const nextOrigin: LatLngPoint = {
        lat: center.lat,
        lng: center.lng,
        label:
          anchorCity === 'Ташкент'
            ? t.districtTashkentCenter
            : localizeCity(anchorCity),
        isLive: false,
      };
      setDriverLocation(nextOrigin);
      setCityCenterNonce((n) => n + 1);

      const cityStations = filterStationsByCity(stationsRef.current, city);
      const nearest =
        findNearestStationForFuel(
          nextOrigin,
          cityStations,
          stationFuelFilterRef.current,
        ) || cityStations[0];
      if (nearest) {
        setSelectedStationId(nearest.id);
      }
    },
    [stopLiveGps, t.districtTashkentCenter, localizeCity],
  );

  const resolveCityWithoutGps = useCallback(
    async (errorBanner?: string) => {
      const currentOrSaved =
        selectedCityRef.current !== 'all'
          ? selectedCityRef.current
          : loadSavedSelectedCity();

      if (currentOrSaved) {
        applyCitySelection(currentOrSaved, {
          persist: false,
          keepGpsError: Boolean(errorBanner),
        });
        if (errorBanner) {
          setGpsError(errorBanner);
        }
        return;
      }

      if (!ipGeoAttemptedRef.current) {
        ipGeoAttemptedRef.current = true;
        setDetectingIpCity(true);
        try {
          const ipRes = await detectCityByIp(2500);
          if (ipRes.city) {
            applyCitySelection(ipRes.city, {
              persist: true,
              ipNotice: `${t.cityPickerIpDetectedPrefix} ${localizeCity(ipRes.city)}`,
            });
            return;
          }
        } finally {
          setDetectingIpCity(false);
        }
      }

      if (errorBanner) {
        setGpsError(errorBanner);
      }
      if (!cityPickerDismissedRef.current) {
        setCityPickerOpen(true);
      }
    },
    [applyCitySelection, localizeCity, t.cityPickerIpDetectedPrefix],
  );

  const resolveCityWithoutGpsRef = useRef(resolveCityWithoutGps);
  resolveCityWithoutGpsRef.current = resolveCityWithoutGps;

  const toggleLiveGps = useCallback(
    (forceEnable?: boolean) => {
      const shouldEnable =
        typeof forceEnable === 'boolean' ? forceEnable : !liveGpsActiveRef.current;
      if (!shouldEnable) {
        stopLiveGps();
        return;
      }
      setGpsError(null);
      setGpsErrorCode(null);
      const prevCity = selectedCityRef.current;

      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        setGeoPermission('unsupported');
        setGpsErrorCode('UNSUPPORTED');
        setLocationMode('city');
        setLiveGpsActive(false);
        setLocatingGps(false);
        void resolveCityWithoutGpsRef.current(
          `${t.gpsErrorUnsupported} · ${t.geoFallbackCityNotice}`,
        );
        return;
      }

      if (watchIdRef.current !== null) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }

      const seq = ++locationSeqRef.current;
      setLocatingGps(true);
      setLiveGpsActive(true);

      const handleSuccess = (pos: GeolocationPosition, autoSelectNearest: boolean) => {
        if (locationSeqRef.current !== seq) return;
        const wasNonGps = locationModeRef.current !== 'gps';
        const point: LatLngPoint = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: Number.isFinite(pos.coords.accuracy)
            ? Math.round(pos.coords.accuracy)
            : undefined,
          heading:
            typeof pos.coords.heading === 'number' &&
            Number.isFinite(pos.coords.heading)
              ? pos.coords.heading
              : null,
          speed:
            typeof pos.coords.speed === 'number' &&
            Number.isFinite(pos.coords.speed)
              ? pos.coords.speed
              : null,
          isLive: true,
          updatedAt: pos.timestamp || Date.now(),
          label: t.liveGpsActive,
        };
        setGeoPermission('granted');
        setLocationMode('gps');
        setSelectedCity('all');
        setIpCityNotice(null);
        setCityPickerOpen(false);
        setGpsError(null);
        setGpsErrorCode(null);
        setLocatingGps(false);
        setDriverLocation(point);
        if (autoSelectNearest || wasNonGps) {
          setCityCenterNonce((n) => n + 1);
          const nearest = findNearestStationForFuel(
            point,
            stationsRef.current,
            stationFuelFilterRef.current,
          );
          if (nearest) {
            setSelectedStationId(nearest.id);
          }
        }
      };

      const handleGeoError = (err: GeolocationPositionError) => {
        if (locationSeqRef.current !== seq) return;
        setLocatingGps(false);
        if (watchIdRef.current !== null) {
          navigator.geolocation.clearWatch(watchIdRef.current);
          watchIdRef.current = null;
        }
        setLiveGpsActive(false);
        setLocationMode('city');
        setSelectedCity(prevCity);
        // Never leave a stale/fake GPS position pretending to be live
        if (locationModeRef.current === 'gps' || (prevCity === 'all' && !loadSavedSelectedCity())) {
          setDriverLocation(null);
        }
        let errText: string;
        if (err && err.code === 1) {
          setGeoPermission('denied');
          setGpsErrorCode('PERMISSION_DENIED');
          errText = `${t.gpsErrorPermissionDenied} · ${t.locationBlockedHint} ${t.geoFallbackCityNotice}`;
        } else if (err?.code === 3) {
          setGpsErrorCode('TIMEOUT');
          errText = `${t.gpsErrorTimeout} · ${t.gpsSignalTimeout} ${t.geoFallbackCityNotice}`;
        } else {
          setGpsErrorCode('POSITION_UNAVAILABLE');
          errText = `${t.gpsErrorPositionUnavailable} · ${t.gpsSignalUnavailable} ${t.geoFallbackCityNotice}`;
        }
        void resolveCityWithoutGpsRef.current(errText);
      };

      try {
        navigator.geolocation.getCurrentPosition(
          (pos) => handleSuccess(pos, true),
          handleGeoError,
          {
            enableHighAccuracy: true,
            maximumAge: 0,
            timeout: 10000,
          },
        );

        watchIdRef.current = navigator.geolocation.watchPosition(
          (pos) => handleSuccess(pos, false),
          handleGeoError,
          {
            enableHighAccuracy: true,
            maximumAge: 0,
            timeout: 10000,
          },
        );
      } catch {
        handleGeoError({ code: 1 } as GeolocationPositionError);
      }
    },
    [
      stopLiveGps,
      t.geoFallbackCityNotice,
      t.gpsPermissionDenied,
      t.gpsSignalTimeout,
      t.gpsSignalUnavailable,
      t.liveGpsActive,
      t.locationBlockedHint,
    ],
  );

  const toggleLiveGpsRef = useRef(toggleLiveGps);
  toggleLiveGpsRef.current = toggleLiveGps;

  const selectCityOrigin = useCallback(
    (city: StationCityFilter) => {
      applyCitySelection(city, {
        persist: true,
        keepNullOrigin: city === 'all' && geoPermissionRef.current !== 'granted',
      });
    },
    [applyCitySelection],
  );

  const handleManualDriverLocation = useCallback(
    (point: LatLngPoint | null) => {
      locationSeqRef.current += 1;
      if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      setLocatingGps(false);
      setLiveGpsActive(false);
      setGpsError(null);
      setGpsErrorCode(null);
      setLocationMode('custom');
      setDriverLocation(point ? { ...point, isLive: false } : null);
    },
    [],
  );

  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, []);

  const mergeStationLocations = useCallback(
    (
      resolved: Record<
        string,
        {
          lat: number;
          lng: number;
          placeId?: string;
          formattedAddress?: string;
        }
      >,
    ) => {
      if (!resolved || Object.keys(resolved).length === 0) return;
      setStations((prev) =>
        prev.map((s) => {
          const coords = resolved[s.id];
          if (!coords) return s;
          return {
            ...s,
            lat: coords.lat,
            lng: coords.lng,
            placeId: coords.placeId ?? s.placeId,
            formattedAddress: coords.formattedAddress ?? s.formattedAddress,
          };
        }),
      );
    },
    [],
  );

  const hydrateMaps = useCallback(async () => {
    try {
      const cfg = await fetchMapsConfig();
      if (cfg.apiKey) {
        setMapsApiKey(cfg.apiKey);
      }
    } catch {
      // Fallback to VITE_GOOGLE_MAPS_API_KEY if present
    }
    try {
      const locPayload = await fetchStationLocations();
      if (locPayload.quotaExceeded) {
        setQuotaExceeded(true);
      }
      mergeStationLocations(locPayload.locations);
    } catch {
      // Client-side Places fallback in StationsMapView handles unresolved stations
    }
  }, [mergeStationLocations]);

  const bootstrap = useCallback(async () => {
    const params = new URLSearchParams(window.location.search);
    const isAutostart = params.get('autostart') === '1';
    const showSplash = params.get('splash') === '1';
    const minSplashPromise =
      !isAutostart || showSplash
        ? new Promise((resolve) => window.setTimeout(resolve, 420))
        : Promise.resolve();

    try {
      const [current] = await Promise.all([fetchSession(), minSplashPromise]);
      if (current.guestExpired) {
        setGuestExpiredBanner(true);
      }

      const hasDriver = current.authenticated && canAccessApp(current.user);
      if (hasDriver || current.isCreator) {
        setSession(current);
        if (current.isCreator && current.creatorRole === 'admin') {
          setActiveView('creator');
        } else {
          navigateAppView('stations');
        }
        setStationsLoading(true);
        setStationsError(null);
        const livePayload = await fetchStationsLive().catch(() => {
          setStationsError(t.stationsLoadErrorTitle);
          return { stations: UZBEKISTAN_STATIONS, marketPricing: undefined };
        });
        setStations((prev) => mergeStationsPreservingCoords(livePayload.stations, prev));
        if (livePayload.marketPricing) {
          setMarketPricing(livePayload.marketPricing);
        }
        const nowLoaded = Date.now();
        setPriceTickMs(nowLoaded);
        setLastPriceUpdateAt(nowLoaded);
        setStationsLoading(false);
        await hydrateMaps();
      } else if (isAutostart) {
        const demo = await autostartDemoSession();
        setSession(demo);
        navigateAppView('stations');
        setStationsLoading(true);
        setStationsError(null);
        const livePayload = await fetchStationsLive().catch(() => {
          setStationsError(t.stationsLoadErrorTitle);
          return { stations: UZBEKISTAN_STATIONS, marketPricing: undefined };
        });
        setStations((prev) => mergeStationsPreservingCoords(livePayload.stations, prev));
        if (livePayload.marketPricing) {
          setMarketPricing(livePayload.marketPricing);
        }
        const nowLoaded = Date.now();
        setPriceTickMs(nowLoaded);
        setLastPriceUpdateAt(nowLoaded);
        setStationsLoading(false);
        await hydrateMaps();
      } else {
        setSession(EMPTY_SESSION);
      }
    } catch {
      await minSplashPromise;
      setSession(EMPTY_SESSION);
    } finally {
      setLoading(false);
    }
  }, [hydrateMaps]);

  useEffect(() => {
    bootstrap();
  }, [bootstrap]);

  useEffect(() => {
    const onQuota = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [activeView]);

  // Restore saved city from localStorage or determine city via GPS / IP / first-visit City Picker
  useEffect(() => {
    if (!session.authenticated && !session.isCreator) return;
    if (session.isCreator && session.creatorRole === 'admin') return;

    const saved = loadSavedSelectedCity();
    if (saved) {
      if (selectedCityRef.current === 'all') {
        applyCitySelection(saved, { persist: false });
      }
      return;
    }

    if (autoGpsCheckedRef.current) return;

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      autoGpsCheckedRef.current = true;
      setGeoPermission('unsupported');
      setGpsErrorCode('UNSUPPORTED');
      void resolveCityWithoutGpsRef.current();
      return;
    }

    if (!navigator.permissions?.query) {
      autoGpsCheckedRef.current = true;
      toggleLiveGpsRef.current(true);
      return;
    }

    let cancelled = false;
    navigator.permissions
      .query({ name: 'geolocation' })
      .then((status) => {
        if (cancelled || autoGpsCheckedRef.current) return;
        autoGpsCheckedRef.current = true;
        const permState = status.state as GeoPermissionState;
        setGeoPermission(permState);
        status.onchange = () => {
          if (cancelled) return;
          const nextState = status.state as GeoPermissionState;
          setGeoPermission(nextState);
          if (nextState === 'granted' && locationModeRef.current !== 'city') {
            toggleLiveGpsRef.current(true);
          } else if (nextState === 'denied') {
            setGpsErrorCode('PERMISSION_DENIED');
          }
        };
        if (permState === 'granted') {
          toggleLiveGpsRef.current(true);
        } else if (permState === 'denied') {
          setGpsErrorCode('PERMISSION_DENIED');
          void resolveCityWithoutGpsRef.current(
            `${t.gpsErrorPermissionDenied} · ${t.locationBlockedHint} ${t.geoFallbackCityNotice}`,
          );
        } else {
          // 'prompt' — request once; if blocked or sandboxed, handleGeoError triggers IP -> City Picker
          toggleLiveGpsRef.current(true);
        }
      })
      .catch(() => {
        if (!cancelled && !autoGpsCheckedRef.current) {
          autoGpsCheckedRef.current = true;
          toggleLiveGpsRef.current(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    session.authenticated,
    session.isCreator,
    session.creatorRole,
    applyCitySelection,
    t.gpsErrorPermissionDenied,
    t.locationBlockedHint,
    t.geoFallbackCityNotice,
  ]);

  // Trigger map geolocation check when opening the map view if GPS is still unresolved
  useEffect(() => {
    if (!session.authenticated && !session.isCreator) return;
    const isMapVisible =
      activeView === 'stations' || (activeView === 'fuel' && showRouteMapOnFuel);
    if (!isMapVisible) return;
    if (
      autoMapGeoRequestedRef.current ||
      liveGpsActiveRef.current ||
      locationModeRef.current === 'custom' ||
      selectedCityRef.current !== 'all' ||
      loadSavedSelectedCity() !== null
    ) {
      return;
    }

    autoMapGeoRequestedRef.current = true;
    const perm = geoPermissionRef.current;
    if (perm === 'denied' || perm === 'unsupported') {
      setGpsErrorCode(perm === 'denied' ? 'PERMISSION_DENIED' : 'UNSUPPORTED');
      void resolveCityWithoutGpsRef.current(
        `${perm === 'denied' ? t.gpsErrorPermissionDenied : t.gpsErrorUnsupported} · ${t.locationBlockedHint} ${t.geoFallbackCityNotice}`,
      );
      return;
    }
    if (perm === 'granted') {
      toggleLiveGpsRef.current(true);
    }
  }, [
    session.authenticated,
    session.isCreator,
    activeView,
    showRouteMapOnFuel,
    t.geoFallbackCityNotice,
    t.gpsErrorPermissionDenied,
    t.gpsErrorUnsupported,
    t.locationBlockedHint,
  ]);

  // Enforce strict 3-day guest cap while app is open and refresh remaining countdown
  useEffect(() => {
    if (!session.isGuest || !session.guestExpiresAt) return;
    const interval = window.setInterval(() => {
      const now = Date.now();
      setNowTick(now);
      if (isGuestExpired(session.guestExpiresAt, now)) {
        setSession(EMPTY_SESSION);
        setGuestExpiredBanner(true);
        setInitialGateMode('register');
      }
    }, 30000);
    return () => window.clearInterval(interval);
  }, [session.isGuest, session.guestExpiresAt]);

  useEffect(() => {
    const incoming = [
      ...(session.activeOrder ? [session.activeOrder] : []),
      ...(session.orders || []),
    ];
    if (incoming.length === 0) return;
    setLocalRecentOrders((prev) => {
      const merged = mergeOrdersWithLocalHistory(incoming, prev);
      return saveRecentOrdersToStorage(merged);
    });
  }, [session.orders, session.activeOrder]);

  async function handleGateSuccess(payload: SessionPayload) {
    setGuestExpiredBanner(false);
    setEnteringApp(true);
    setSession(payload);

    const minDelay = new Promise((resolve) => window.setTimeout(resolve, 850));
    const stationsAndMaps = fetchStationsLive()
      .catch(() => ({ stations: UZBEKISTAN_STATIONS, marketPricing: undefined }))
      .then(async (loaded) => {
        setStations((prev) => mergeStationsPreservingCoords(loaded.stations, prev));
        if (loaded.marketPricing) {
          setMarketPricing(loaded.marketPricing);
        }
        const nowLoaded = Date.now();
        setPriceTickMs(nowLoaded);
        setLastPriceUpdateAt(nowLoaded);
        await hydrateMaps();
      });

    await Promise.all([minDelay, stationsAndMaps]);

    if (payload.isCreator && payload.creatorRole === 'admin') {
      setActiveView('creator');
    } else {
      navigateAppView('stations');
    }
    setPreAuthShowcaseOpen(false);
    setEnteringApp(false);
  }

  const handleDemoJumpFromShowcase = useCallback(
    async (targetView: AppView) => {
      const target = targetView === 'creator' ? 'stations' : targetView;
      if (session.authenticated && canAccessApp(session.user)) {
        navigateAppView(target);
        return;
      }
      setEnteringApp(true);
      try {
        const guestSession = await enterGuestMode();
        setSession(guestSession);
        const loaded = await fetchStationsLive().catch(() => ({
          stations: UZBEKISTAN_STATIONS,
          marketPricing: undefined,
        }));
        setStations((prev) => mergeStationsPreservingCoords(loaded.stations, prev));
        if (loaded.marketPricing) {
          setMarketPricing(loaded.marketPricing);
        }
        const nowLoaded = Date.now();
        setPriceTickMs(nowLoaded);
        setLastPriceUpdateAt(nowLoaded);
        await hydrateMaps();
        setPreAuthShowcaseOpen(false);
        navigateAppView(target);
      } finally {
        setEnteringApp(false);
      }
    },
    [session.authenticated, session.user, hydrateMaps, navigateAppView],
  );

  const handleSwitchCreatorRole = useCallback(
    async (role: AccessRole) => {
      try {
        const updated = await switchCreatorRole(role);
        setSession(updated);
        if (role === 'admin') {
          setActiveView('creator');
        } else {
          navigateAppView('stations');
        }
      } catch {
        // Ignore transient errors
      }
    },
    [navigateAppView],
  );

  useEffect(() => {
    return () => {
      if (logoClickTimerRef.current !== null) {
        window.clearTimeout(logoClickTimerRef.current);
      }
    };
  }, []);

  const handleLogoSecretTap = useCallback(() => {
    if (logoClickTimerRef.current !== null) {
      window.clearTimeout(logoClickTimerRef.current);
      logoClickTimerRef.current = null;
    }
    const nextCount = logoClickCountRef.current + 1;
    if (nextCount >= 5) {
      logoClickCountRef.current = 0;
      setSecretAdminArmed(true);
      return;
    }
    logoClickCountRef.current = nextCount;
    logoClickTimerRef.current = window.setTimeout(() => {
      logoClickCountRef.current = 0;
      logoClickTimerRef.current = null;
    }, 2500);
  }, []);

  const handleLogout = useCallback(
    async (targetMode?: 'register' | 'login' | 'guest' | 'creator') => {
      stopLiveGps();
      const resolvedTarget: 'register' | 'login' | 'guest' | 'creator' =
        targetMode ?? (secretAdminArmed ? 'creator' : 'register');
      const openAdminScreen = resolvedTarget === 'creator';
      try {
        await logoutDriver();
      } catch {
        // Always complete client logout even if server call fails
      } finally {
        logoClickCountRef.current = 0;
        if (logoClickTimerRef.current !== null) {
          window.clearTimeout(logoClickTimerRef.current);
          logoClickTimerRef.current = null;
        }
        setSecretAdminArmed(false);
        setSecretAdminGateOpen(openAdminScreen);
        setSession(EMPTY_SESSION);
        setInitialGateMode(resolvedTarget);
        lastMainViewRef.current = 'stations';
        setPurchaseSubTab('pay');
        setActiveView('stations');
        setShowRouteMapOnFuel(false);
        setVehicleSwitchNotice(null);
      }
    },
    [stopLiveGps, secretAdminArmed],
  );

  const handleQuotaExceeded = useCallback(() => setQuotaExceeded(true), []);
  const handleClearGpsError = useCallback(() => {
    setGpsError(null);
    setGpsErrorCode(null);
  }, []);
  const handleClearRequestedFuel = useCallback(() => setFuelingRequestedFuel(null), []);
  const handleClearRepeatOrderDraft = useCallback(() => setRepeatOrderDraft(null), []);
  const handleRepeatOrder = useCallback(
    (order: FuelOrder) => {
      setRepeatOrderDraft(buildRepeatOrderDraft(order));
      setSelectedStationId(order.stationId);
      setPurchaseSubTab('pay');
      navigateAppView('fuel');
    },
    [navigateAppView],
  );
  const handleRetryStations = useCallback(async () => {
    setStationsLoading(true);
    setStationsError(null);
    try {
      const loaded = await fetchStationsLive();
      setStations((prev) => mergeStationsPreservingCoords(loaded.stations, prev));
      if (loaded.marketPricing) {
        setMarketPricing(loaded.marketPricing);
      }
      const nowLoaded = Date.now();
      setPriceTickMs(nowLoaded);
      setLastPriceUpdateAt(nowLoaded);
      await hydrateMaps();
    } catch {
      setStationsError(t.stationsLoadErrorTitle);
    } finally {
      setStationsLoading(false);
    }
  }, [hydrateMaps, t.stationsLoadErrorTitle]);
  const handleOpenStationsMap = useCallback(
    (preferredFuel?: FuelCode) => {
      if (preferredFuel) setStationFuelFilter(preferredFuel);
      navigateAppView('stations');
    },
    [navigateAppView],
  );
  const handleSelectStationFromAssistant = useCallback(
    (id: string, preferredFuel?: FuelCode, navigateTo?: 'fuel' | 'stations') => {
      setSelectedStationId(id);
      setStationFocusRequest((prev) => ({
        stationId: id,
        nonce: (prev?.nonce ?? 0) + 1,
      }));
      const targetSt = stationsRef.current.find((s) => s.id === id);
      if (
        targetSt &&
        selectedCityRef.current !== 'all' &&
        targetSt.city !== selectedCityRef.current
      ) {
        setSelectedCity(targetSt.city);
      }
      if (preferredFuel) {
        setFuelingRequestedFuel(preferredFuel);
        setStationFuelFilter(preferredFuel);
      }
      if (navigateTo === 'stations') {
        navigateAppView('stations');
      } else if (navigateTo === 'fuel') {
        setShowRouteMapOnFuel(true);
        setPurchaseSubTab('pay');
        navigateAppView('fuel');
      }
    },
    [navigateAppView],
  );
  const handleChooseStation = useCallback(
    (id: string, preferredFuel?: FuelCode) => {
      setSelectedStationId(id);
      setShowRouteMapOnFuel(true);
      if (preferredFuel) {
        setFuelingRequestedFuel(preferredFuel);
      }
      if (session.isCreator && session.creatorRole === 'admin') {
        void handleSwitchCreatorRole('driver');
      } else {
        setPurchaseSubTab('pay');
        navigateAppView('fuel');
      }
    },
    [session.isCreator, session.creatorRole, handleSwitchCreatorRole, navigateAppView],
  );
  const handleCreatorSessionUpdate = useCallback(
    (nextPayload: SessionPayload) => {
      setSession(nextPayload);
      if (!nextPayload.isCreator && !canAccessApp(nextPayload.user)) {
        navigateAppView('stations');
      }
    },
    [navigateAppView],
  );
  const handleSwitchCreatorToDriver = useCallback(() => {
    void handleSwitchCreatorRole('driver');
  }, [handleSwitchCreatorRole]);

  const handleCreatorStationsUpdated = useCallback((nextStations: FuelStation[]) => {
    setStations((prev) => mergeStationsPreservingCoords(nextStations, prev));
    const now = Date.now();
    setPriceTickMs(now);
    setLastPriceUpdateAt(now);
  }, []);

  const handleMarketPricingUpdated = useCallback((nextMarket: MarketPricingState) => {
    setMarketPricing(nextMarket);
    const now = Date.now();
    setPriceTickMs(now);
    setLastPriceUpdateAt(now);
  }, []);

  // Live fuel price wave ticks (every 5s) + periodic server market sync (every 15s)
  useEffect(() => {
    if (!session.authenticated && !session.isCreator) return;

    const tickTimer = window.setInterval(() => {
      const now = Date.now();
      setPriceTickMs(now);
      setLastPriceUpdateAt(now);
    }, LIVE_PRICE_TICK_MS);

    const syncTimer = window.setInterval(() => {
      fetchStationsLive()
        .then((res) => {
          setStations((prev) => mergeStationsPreservingCoords(res.stations, prev));
          if (res.marketPricing) {
            setMarketPricing(res.marketPricing);
          }
          const now = Date.now();
          setPriceTickMs(now);
          setLastPriceUpdateAt(now);
        })
        .catch(() => {
          // Keep current live cache on transient sync failures
        });
    }, 15000);

    return () => {
      window.clearInterval(tickTimer);
      window.clearInterval(syncTimer);
    };
  }, [session.authenticated, session.isCreator]);

  if (loading || !splashDismissed) {
    return (
      <AppLoadingSplash
        isLoading={loading}
        subtitle={t.loadingSubtitle}
        onProceed={() => setSplashDismissed(true)}
      />
    );
  }

  if (enteringApp) {
    return <AppLoadingSplash isLoading subtitle={t.enteringApp} />;
  }

  const hasDriver =
    session.authenticated && canAccessApp(session.user) && Boolean(session.user);

  // Strict Gate: Drivers must register & bind a card (or active <=3d Guest); Hidden admin via 5x logo + logout + code
  if (!hasDriver && !session.isCreator) {
    if (preAuthShowcaseOpen) {
      return (
        <ShowcaseView
          isAuthenticatedDemo={false}
          onNavigateView={setActiveView}
          onStartDemoAtView={handleDemoJumpFromShowcase}
          onBackToGate={() => setPreAuthShowcaseOpen(false)}
          onOpenSecretAdmin={() => {
            setPreAuthShowcaseOpen(false);
            setSecretAdminGateOpen(true);
            setInitialGateMode('creator');
          }}
        />
      );
    }
    return (
      <AuthCardGate
        onSuccess={(payload) => {
          setSecretAdminGateOpen(false);
          handleGateSuccess(payload);
        }}
        initialMode={secretAdminGateOpen ? 'creator' : initialGateMode}
        secretAdminUnlocked={secretAdminGateOpen}
        onExitSecretAdmin={() => {
          setSecretAdminGateOpen(false);
          setInitialGateMode('register');
        }}
        guestExpiredNotice={guestExpiredBanner}
      />
    );
  }

  const adminOnly = session.isCreator && session.creatorRole === 'admin';
  const mergedOrders = mergeOrdersWithLocalHistory(
    session.orders || [],
    localRecentOrders,
  );

  return (
    <MusicPlayerProvider enabled={hasDriver || session.isCreator}>
      <FuelingOrderChimeObserver activeOrder={session.activeOrder} />
      <div
        data-testid="authenticated-app"
        className="min-h-screen bg-[var(--dz-bg)] pb-20 text-[var(--dz-ink)] lg:pb-12"
      >
      {quotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 dark:bg-amber-950 dark:border-amber-800 dark:text-amber-100 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800 dark:text-amber-200 dark:hover:text-white"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      <TopNav
        activeView={activeView}
        user={session.user}
        isCreator={session.isCreator}
        creatorRole={session.creatorRole}
        adminProfileRole={session.adminProfileRole}
        onSelectView={navigateAppView}
        onOpenProfile={() => navigateAppView('profile')}
        onSwitchCreatorRole={handleSwitchCreatorRole}
        onLogout={() => void handleLogout()}
        onLogoTap={handleLogoSecretTap}
      />

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-8 sm:py-8">
        {ipCityNotice && !adminOnly && (
          <div
            role="status"
            data-testid="ip-city-detected-banner"
            className="dz-feedback-enter mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--dz-primary)]/30 bg-[var(--dz-surface-tint)] px-5 py-3 text-xs sm:text-sm font-medium text-[var(--dz-ink)]"
          >
            <span>{ipCityNotice}</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCityPickerOpen(true)}
                className="dz-focus rounded-lg border border-[var(--dz-border)] bg-[var(--dz-surface)] px-2.5 py-1 text-xs font-semibold text-[var(--dz-primary)] hover:border-[var(--dz-primary)]"
              >
                {t.locationModeCity}
              </button>
              <button
                type="button"
                aria-label={t.closeAria}
                onClick={() => setIpCityNotice(null)}
                className="dz-focus flex h-7 w-7 items-center justify-center rounded-lg text-[var(--dz-ink-muted)] hover:bg-[var(--dz-surface)] hover:text-[var(--dz-ink)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        {secretAdminArmed && (
          <div
            role="status"
            data-testid="secret-admin-armed-toast"
            className="dz-feedback-enter mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--dz-border)] bg-[var(--dz-surface)] px-5 py-3.5 text-xs sm:text-sm font-medium text-[var(--dz-ink)] shadow-[var(--dz-shadow-sm)]"
          >
            <div className="flex items-center gap-2.5">
              <KeyRound
                className="h-4 w-4 shrink-0 text-[var(--dz-primary)]"
                aria-hidden="true"
              />
              <span>{t.secretAdminActivatedToast}</span>
            </div>
            <button
              type="button"
              aria-label={t.hideForm}
              onClick={() => setSecretAdminArmed(false)}
              className="dz-focus flex h-7 w-7 items-center justify-center rounded-lg text-[var(--dz-ink-muted)] hover:bg-[var(--dz-surface-subtle)] hover:text-[var(--dz-ink)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}

        {session.isGuest && session.guestExpiresAt && !adminOnly && (
          <div
            data-testid="guest-mode-banner"
            className="dz-panel-enter mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--dz-border)] bg-[var(--dz-surface)] px-5 py-3.5 text-xs sm:text-sm shadow-[var(--dz-shadow-sm)]"
          >
            <div className="flex flex-wrap items-center gap-2 text-[var(--dz-ink)]">
              <Clock
                className="h-4 w-4 shrink-0 text-[var(--dz-primary)]"
                aria-hidden="true"
              />
              <span className="font-semibold">{t.guestBannerLabel}:</span>
              <span className="font-mono-tabular font-bold text-[var(--dz-primary)] dark:text-[#60A5FA]">
                {formatGuestRemaining(session.guestExpiresAt, lang, nowTick)}
              </span>
              <span className="text-[var(--dz-ink-secondary)]">
                ({t.guestRuleBadge})
              </span>
            </div>
            <button
              type="button"
              onClick={() => handleLogout('register')}
              className="dz-focus rounded-xl bg-[var(--dz-primary)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--dz-primary-hover)] whitespace-nowrap"
            >
              {t.guestUpgradeButton}
            </button>
          </div>
        )}

        <div
          key={`${activeView}-${adminOnly ? 'admin' : 'driver'}`}
          className="dz-section-enter"
        >
          {!adminOnly && activeView === 'fuel' && session.user && (
            <PurchaseServicesHub
              subTab={purchaseSubTab}
              onChangeSubTab={setPurchaseSubTab}
              user={session.user}
              isGuest={session.isGuest}
              onUpgradeFromGuest={() => void handleLogout('register')}
              onUpdateSession={setSession}
              stations={liveStations}
              selectedStationId={selectedStationId}
              onSelectStationId={setSelectedStationId}
              activeOrder={session.activeOrder}
              orders={mergedOrders}
              recentOrders={mergedOrders}
              favoriteIds={favoriteIds}
              onToggleFavorite={handleToggleFavorite}
              mapsApiKey={mapsApiKey}
              driverLocation={driverLocation}
              locationMode={locationMode}
              selectedCity={selectedCity}
              cityCenterNonce={cityCenterNonce}
              geoPermission={geoPermission}
              locatingGps={locatingGps}
              liveGpsActive={liveGpsActive}
              gpsError={gpsError}
              gpsErrorCode={gpsErrorCode}
              onToggleLiveGps={toggleLiveGps}
              onSelectCity={selectCityOrigin}
              onStationsResolved={mergeStationLocations}
              onOriginSelected={handleManualDriverLocation}
              onQuotaExceeded={handleQuotaExceeded}
              showRouteMap={showRouteMapOnFuel}
              onToggleRouteMap={setShowRouteMapOnFuel}
              requestedFuel={fuelingRequestedFuel}
              onClearRequestedFuel={handleClearRequestedFuel}
              onOpenStationsMap={handleOpenStationsMap}
              onSelectStationFromAssistant={handleSelectStationFromAssistant}
              onNavigateView={navigateAppView}
              onOpenProfile={() => navigateAppView('profile')}
              externalVehicleNotice={vehicleSwitchNotice}
              onDismissExternalVehicleNotice={() => setVehicleSwitchNotice(null)}
              repeatOrderDraft={repeatOrderDraft}
              onClearRepeatOrderDraft={handleClearRepeatOrderDraft}
              onRepeatOrder={handleRepeatOrder}
              stationsLoading={stationsLoading}
              stationsError={stationsError}
              onRetryStations={() => void handleRetryStations()}
              guestExpiresAt={session.guestExpiresAt}
              marketMode={marketPricing.mode}
              lastPriceUpdateAt={lastPriceUpdateAt}
            />
          )}

          {activeView === 'stations' && (
            <StationsDirectory
              apiKey={mapsApiKey}
              stations={liveStations}
              selectedStationId={selectedStationId}
              carModel={session.user?.carModel}
              driverLocation={driverLocation}
              locationMode={locationMode}
              selectedCity={selectedCity}
              cityCenterNonce={cityCenterNonce}
              geoPermission={geoPermission}
              locatingGps={locatingGps}
              liveGpsActive={liveGpsActive}
              gpsError={gpsError}
              gpsErrorCode={gpsErrorCode}
              onToggleLiveGps={toggleLiveGps}
              onSelectCity={selectCityOrigin}
              onClearGpsError={handleClearGpsError}
              fuelFilter={stationFuelFilter}
              onChangeDriverLocation={handleManualDriverLocation}
              onChangeFuelFilter={setStationFuelFilter}
              onStationsResolved={mergeStationLocations}
              onQuotaExceeded={handleQuotaExceeded}
              onChooseStation={handleChooseStation}
              stationsLoading={stationsLoading}
              stationsError={stationsError}
              onRetryStations={() => void handleRetryStations()}
              marketMode={marketPricing.mode}
              lastPriceUpdateAt={lastPriceUpdateAt}
              stationFocusRequest={stationFocusRequest}
              favoriteIds={favoriteIds}
              onToggleFavorite={handleToggleFavorite}
            />
          )}

          {activeView === 'showcase' && (
            <ShowcaseView
              isAuthenticatedDemo
              onNavigateView={(nextView) =>
                navigateAppView(
                  adminOnly && nextView === 'fuel' ? 'creator' : nextView,
                )
              }
              onStartDemoAtView={handleDemoJumpFromShowcase}
            />
          )}

          {!adminOnly && activeView === 'profile' && session.user && (
            <ProfileAndCards
              mode="account_only"
              user={session.user}
              isGuest={session.isGuest}
              onUpgradeFromGuest={() => void handleLogout('register')}
              onUpdateSession={setSession}
              onBack={() => navigateAppView(lastMainViewRef.current)}
              onLogout={() => void handleLogout()}
              onVehicleSwitched={(carModelName, supportedFuels) => {
                const translatedCar = translateCarModel(carModelName, lang);
                const fuelsText =
                  supportedFuels.length > 0
                    ? supportedFuels
                        .map((code) => fuelShortLabel(code))
                        .join(' · ')
                    : t.carEvOnlyWarn;
                setVehicleSwitchNotice(
                  `${t.vehicleSwitchedBannerPrefix} ${translatedCar} — ${t.vehicleSwitchedFuelsUpdated} (${fuelsText})`,
                );
              }}
            />
          )}

          {activeView === 'creator' && (
            <CreatorSection
              isCreator={session.isCreator}
              hasDriverAccount={hasDriver}
              adminProfileRole={session.adminProfileRole}
              onSessionUpdate={handleCreatorSessionUpdate}
              onStationsUpdated={handleCreatorStationsUpdated}
              onMarketPricingUpdated={handleMarketPricingUpdated}
              onSwitchToDriver={handleSwitchCreatorToDriver}
            />
          )}
        </div>
      </main>

      {!adminOnly && (
        <FloatingVeltrixAi
          visible={
            !(activeView === 'fuel' && purchaseSubTab === 'services') &&
            activeView !== 'profile'
          }
          user={session.user}
          orders={mergedOrders}
          activeOrder={session.activeOrder}
          stations={liveStations}
          selectedStationId={selectedStationId}
          selectedCity={selectedCity}
          driverLocation={driverLocation}
          locationMode={locationMode}
          geoPermission={geoPermission}
          gpsErrorCode={gpsErrorCode}
          onSelectStationFromAssistant={handleSelectStationFromAssistant}
          onNavigateView={navigateAppView}
        />
      )}

      {!adminOnly && (
        <CityPickerModal
          open={cityPickerOpen}
          detectingIp={detectingIpCity}
          gpsBlocked={
            Boolean(gpsError) ||
            geoPermission === 'denied' ||
            geoPermission === 'unsupported'
          }
          stations={liveStations}
          onSelectCity={(city) => {
            cityPickerDismissedRef.current = true;
            const gpsDeniedOrOff =
              geoPermission === 'denied' ||
              geoPermission === 'unsupported' ||
              Boolean(gpsError);
            applyCitySelection(city, {
              persist: city !== 'all',
              keepGpsError: city === 'all' && gpsDeniedOrOff,
              keepNullOrigin: city === 'all' && gpsDeniedOrOff,
            });
          }}
          onRetryGps={() => {
            setCityPickerOpen(false);
            toggleLiveGps(true);
          }}
          onDismiss={() => {
            cityPickerDismissedRef.current = true;
            setCityPickerOpen(false);
            if (!driverLocation) {
              applyCitySelection('all', {
                persist: false,
                keepGpsError: true,
                keepNullOrigin: true,
              });
            }
          }}
        />
      )}
    </div>
    </MusicPlayerProvider>
  );
}
