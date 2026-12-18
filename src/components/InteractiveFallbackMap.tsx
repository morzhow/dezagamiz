import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Crosshair,
  ExternalLink,
  Globe,
  Minus,
  Navigation,
  Plus,
  ShieldCheck,
  X,
} from 'lucide-react';
import { fetchServerDrivingRoute } from '../api/client';
import {
  accuracyMetersToPixels,
  ALL_FUEL_CODES,
  buildGoogleMapsDirectionsUrl,
  computeFitBoundsViewport,
  formatCoordinates,
  formatSpeedKmh,
  getEffectiveQueueLevel,
  haversineDistanceKm,
  isFuelEnabledOnStation,
  latLngToWorldPoint,
  pixelOffsetToLatLng,
  shouldRefreshOrigin,
  UZBEKISTAN_CITY_CENTERS,
  worldPointToLatLng,
} from '../lib/dezagamiz';
import { useI18n, type AppLanguage } from '../lib/i18n';
import { useTheme } from '../lib/theme';
import type {
  FuelCode,
  LatLngPoint,
  LocationSourceMode,
  MarketPricingMode,
  RankedStation,
} from '../types/dezagamiz';
import { MarketLiveIndicator, PriceDeltaTag } from './PriceDeltaTag';

export interface FallbackComputedRoute {
  stationId: string;
  distanceMeters: number;
  durationMillis: number | null;
  steps: string[];
}

interface InteractiveFallbackMapProps {
  stations: RankedStation[];
  driverLocation: LatLngPoint | null;
  targetStationId: string | null;
  selectedStationId: string;
  fuelFilter: FuelCode | 'all';
  lang: AppLanguage;
  locationMode?: LocationSourceMode;
  mapLayerMode?: 'roadmap' | 'satellite';
  showSatelliteLabels?: boolean;
  pegmanDragging?: boolean;
  compact?: boolean;
  expanded?: boolean;
  centerOnDriverNonce?: number;
  onSelectStation: (stationId: string) => void;
  onChooseAndRefuel: (stationId: string, preferredFuel?: FuelCode) => void;
  onRequestMyLocation?: () => void;
  onOriginSelected?: (point: LatLngPoint) => void;
  onOpen360?: (station?: RankedStation) => void;
  onViewportChange?: (vp: { lat: number; lng: number; zoom: number }) => void;
  onRouteComputed?: (info: FallbackComputedRoute | null) => void;
  onRouteLoadingChange?: (loading: boolean) => void;
  onQuotaExceeded?: () => void;
  marketMode?: MarketPricingMode;
  lastPriceUpdateAt?: number;
  highlightedStationIds?: string[];
  hasActiveFilter?: boolean;
  filterFocusKey?: string;
}

const DEFAULT_CENTER = { lat: 41.2995, lng: 69.2401 };

const FALLBACK_DISTRICT_OFFSETS: Record<string, { dLat: number; dLng: number }> = {
  'st-tashkent-chilonzor': { dLat: -0.025, dLng: -0.055 },
  'st-tashkent-yunusobod': { dLat: 0.042, dLng: 0.015 },
  'st-tashkent-sergeli': { dLat: -0.088, dLng: -0.042 },
  'st-samarkand-m39': { dLat: 0.022, dLng: 0.028 },
  'st-bukhara-center': { dLat: 0.018, dLng: 0.014 },
  'st-fergana-ring': { dLat: -0.0267, dLng: -0.0147 },
  'st-fergana-center': { dLat: 0.0108, dLng: -0.0211 },
  'st-fergana-vodil': { dLat: -0.0306, dLng: 0.0611 },
  'st-fergana-kirgili': { dLat: 0.0811, dLng: -0.0274 },
  'st-fergana-margilan': { dLat: 0.0937, dLng: -0.0597 },
};

export function InteractiveFallbackMap({
  stations,
  driverLocation,
  targetStationId,
  selectedStationId,
  fuelFilter,
  lang,
  locationMode = 'city',
  mapLayerMode = 'roadmap',
  showSatelliteLabels = true,
  pegmanDragging = false,
  compact = false,
  expanded = false,
  centerOnDriverNonce = 0,
  onSelectStation,
  onChooseAndRefuel,
  onRequestMyLocation,
  onOriginSelected,
  onOpen360,
  onViewportChange,
  onRouteComputed,
  onRouteLoadingChange,
  onQuotaExceeded,
  marketMode,
  lastPriceUpdateAt,
  highlightedStationIds,
  hasActiveFilter = false,
  filterFocusKey = '',
}: InteractiveFallbackMapProps) {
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
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [size, setSize] = useState<{ width: number; height: number }>({
    width: 680,
    height: compact ? 300 : expanded ? 520 : 400,
  });

  const resolvedStations = useMemo(
    () =>
      stations.map((s) => {
        if (
          typeof s.lat === 'number' &&
          Number.isFinite(s.lat) &&
          typeof s.lng === 'number' &&
          Number.isFinite(s.lng)
        ) {
          return s;
        }
        const cityCenter = UZBEKISTAN_CITY_CENTERS[s.city] || DEFAULT_CENTER;
        const offset = FALLBACK_DISTRICT_OFFSETS[s.id] || { dLat: 0, dLng: 0 };
        return {
          ...s,
          lat: cityCenter.lat + offset.dLat,
          lng: cityCenter.lng + offset.dLng,
        };
      }),
    [stations],
  );

  const targetStation = useMemo(
    () => resolvedStations.find((s) => s.id === targetStationId) || null,
    [resolvedStations, targetStationId],
  );

  const fitViewport = useCallback(
    (w: number, h: number) => {
      const pts: Array<{ lat: number; lng: number }> = [];

      if (hasActiveFilter && resolvedStations.length > 0) {
        const focusPool =
          highlightedStationIds && highlightedStationIds.length > 0
            ? resolvedStations.filter((s) => highlightedStationIds.includes(s.id))
            : [];
        const matchedSlice =
          focusPool.length > 0 ? focusPool : resolvedStations.slice(0, 6);

        for (const s of matchedSlice) {
          pts.push({ lat: s.lat as number, lng: s.lng as number });
        }
        if (
          driverLocation &&
          targetStation &&
          typeof targetStation.lat === 'number' &&
          typeof targetStation.lng === 'number'
        ) {
          const distKm = haversineDistanceKm(driverLocation, {
            lat: targetStation.lat,
            lng: targetStation.lng,
          });
          if (distKm < 40) {
            pts.push({ lat: driverLocation.lat, lng: driverLocation.lng });
          }
        }
        return computeFitBoundsViewport(pts, w, h, 56, 2, 14);
      }

      if (driverLocation) {
        pts.push({ lat: driverLocation.lat, lng: driverLocation.lng });
      }
      if (
        targetStation &&
        typeof targetStation.lat === 'number' &&
        typeof targetStation.lng === 'number'
      ) {
        pts.push({ lat: targetStation.lat, lng: targetStation.lng });
      }
      if (pts.length === 0) {
        for (const s of resolvedStations) {
          pts.push({ lat: s.lat as number, lng: s.lng as number });
        }
      }
      if (pts.length === 0) {
        return { ...DEFAULT_CENTER, zoom: 12 };
      }
      return computeFitBoundsViewport(pts, w, h, 56, 2, 15);
    },
    [
      driverLocation,
      targetStation,
      resolvedStations,
      hasActiveFilter,
      highlightedStationIds,
    ],
  );

  const [viewport, setViewport] = useState<{
    lat: number;
    lng: number;
    zoom: number;
  }>(() => fitViewport(680, compact ? 300 : expanded ? 520 : 400));

  const [routePath, setRoutePath] = useState<Array<{ lat: number; lng: number }>>([]);
  const [popupStationId, setPopupStationId] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [followDriver, setFollowDriver] = useState(true);
  const [pickPointMode, setPickPointMode] = useState(false);

  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startWorldX: number;
    startWorldY: number;
    zoom: number;
  } | null>(null);

  const lastFitKeyRef = useRef<string>('');
  const lastRouteOriginRef = useRef<LatLngPoint | null>(null);
  const lastRouteStationRef = useRef<string | null>(null);
  const lastRouteLangRef = useRef<AppLanguage | null>(null);
  const hasRoutePathRef = useRef(false);
  const prevIsLiveRef = useRef<boolean>(Boolean(driverLocation?.isLive));

  const onViewportChangeRef = useRef(onViewportChange);
  onViewportChangeRef.current = onViewportChange;
  const onRouteComputedRef = useRef(onRouteComputed);
  onRouteComputedRef.current = onRouteComputed;
  const onRouteLoadingChangeRef = useRef(onRouteLoadingChange);
  onRouteLoadingChangeRef.current = onRouteLoadingChange;
  const onQuotaExceededRef = useRef(onQuotaExceeded);
  onQuotaExceededRef.current = onQuotaExceeded;

  // Measure container dynamically so projections stay pixel-accurate
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 40 && rect.height > 40) {
        setSize({
          width: Math.round(rect.width),
          height: Math.round(rect.height),
        });
      }
    };

    update();
    if (typeof ResizeObserver !== 'undefined') {
      const obs = new ResizeObserver(update);
      obs.observe(el);
      return () => obs.disconnect();
    }
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  // Re-engage Follow-Me automatically when live GPS transitions off -> on
  useEffect(() => {
    const isLive = Boolean(driverLocation?.isLive);
    if (isLive && !prevIsLiveRef.current) {
      setFollowDriver(true);
    }
    prevIsLiveRef.current = isLive;
  }, [driverLocation?.isLive]);

  // Fit bounds when target station or non-live origin changes, and pan gently without resetting zoom on live GPS ticks
  useEffect(() => {
    const originScope = driverLocation
      ? driverLocation.isLive
        ? 'live'
        : `${driverLocation.lat.toFixed(3)},${driverLocation.lng.toFixed(3)}`
      : 'none';
    const fitKey = [
      originScope,
      targetStation?.id || 'none',
      targetStation?.lat?.toFixed(3) || 'none',
      resolvedStations.length,
      hasActiveFilter ? filterFocusKey : '',
    ].join('|');

    if (lastFitKeyRef.current !== fitKey) {
      lastFitKeyRef.current = fitKey;
      setPopupStationId(null);
      setViewport(fitViewport(size.width, size.height));
      return;
    }

    if (driverLocation?.isLive && followDriver) {
      setViewport((prev) => ({
        ...prev,
        lat: driverLocation.lat,
        lng: driverLocation.lng,
      }));
    }
  }, [
    driverLocation?.lat,
    driverLocation?.lng,
    driverLocation?.isLive,
    followDriver,
    targetStation?.id,
    targetStation?.lat,
    resolvedStations.length,
    hasActiveFilter,
    filterFocusKey,
    fitViewport,
    size.width,
    size.height,
  ]);

  useEffect(() => {
    onViewportChangeRef.current?.(viewport);
  }, [viewport]);

  // Smooth wheel zoom support (Zoom 2 World -> 18 Street)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const step = e.deltaY < 0 ? 0.5 : -0.5;
      setViewport((prev) => ({
        ...prev,
        zoom: Math.max(2, Math.min(18, Math.round((prev.zoom + step) * 2) / 2)),
      }));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  // Recenter smoothly onto user blue dot when triggered externally
  const prevCenterNonceRef = useRef(0);
  useEffect(() => {
    if (centerOnDriverNonce > 0 && centerOnDriverNonce !== prevCenterNonceRef.current) {
      prevCenterNonceRef.current = centerOnDriverNonce;
      setPopupStationId(null);
      setFollowDriver(true);
      if (driverLocation) {
        setViewport((prev) => ({
          ...prev,
          lat: driverLocation.lat,
          lng: driverLocation.lng,
          zoom: driverLocation.isLive ? Math.max(prev.zoom, 13) : 12,
        }));
      }
    }
  }, [centerOnDriverNonce, driverLocation]);

  // Fetch real road route from server Google Routes API proxy (or smooth direct line if unavailable)
  useEffect(() => {
    if (
      !driverLocation ||
      !targetStation ||
      typeof targetStation.lat !== 'number' ||
      typeof targetStation.lng !== 'number'
    ) {
      hasRoutePathRef.current = false;
      setRoutePath([]);
      lastRouteOriginRef.current = null;
      lastRouteStationRef.current = null;
      onRouteComputedRef.current?.(null);
      onRouteLoadingChangeRef.current?.(false);
      return;
    }

    const stationChanged = lastRouteStationRef.current !== targetStation.id;
    const langChanged = lastRouteLangRef.current !== lang;
    const movedEnough = shouldRefreshOrigin(
      lastRouteOriginRef.current,
      driverLocation,
      60,
    );

    if (!stationChanged && !langChanged && !movedEnough && hasRoutePathRef.current) {
      return;
    }

    lastRouteOriginRef.current = {
      lat: driverLocation.lat,
      lng: driverLocation.lng,
    };
    lastRouteStationRef.current = targetStation.id;
    lastRouteLangRef.current = lang;

    let cancelled = false;
    onRouteLoadingChangeRef.current?.(true);

    const destLat = targetStation.lat;
    const destLng = targetStation.lng;
    const activeStationId = targetStation.id;

    fetchServerDrivingRoute({
      originLat: driverLocation.lat,
      originLng: driverLocation.lng,
      destLat,
      destLng,
      lang,
    })
      .then((res) => {
        if (cancelled) return;
        if (res.quotaExceeded) {
          onQuotaExceededRef.current?.();
        }
        const validPath =
          Array.isArray(res.path) && res.path.length >= 2
            ? res.path
            : [
                { lat: driverLocation.lat, lng: driverLocation.lng },
                { lat: destLat, lng: destLng },
              ];
        hasRoutePathRef.current = true;
        setRoutePath(validPath);
        onRouteComputedRef.current?.({
          stationId: activeStationId,
          distanceMeters: res.distanceMeters,
          durationMillis: res.durationMillis,
          steps: res.steps || [],
        });
      })
      .catch(() => {
        if (cancelled) return;
        hasRoutePathRef.current = true;
        setRoutePath([
          { lat: driverLocation.lat, lng: driverLocation.lng },
          { lat: destLat, lng: destLng },
        ]);
        onRouteComputedRef.current?.(null);
      })
      .finally(() => {
        if (!cancelled) {
          onRouteLoadingChangeRef.current?.(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    driverLocation?.lat,
    driverLocation?.lng,
    targetStation?.id,
    targetStation?.lat,
    targetStation?.lng,
    lang,
  ]);

  const tileZoom = Math.max(2, Math.min(18, Math.round(viewport.zoom)));
  const tileScale = Math.pow(2, viewport.zoom - tileZoom);
  const centerWorldAtTileZoom = useMemo(
    () => latLngToWorldPoint(viewport.lat, viewport.lng, tileZoom),
    [viewport.lat, viewport.lng, tileZoom],
  );
  const centerWorldAtViewZoom = useMemo(
    () => latLngToWorldPoint(viewport.lat, viewport.lng, viewport.zoom),
    [viewport.lat, viewport.lng, viewport.zoom],
  );

  const projectLatLng = useCallback(
    (lat: number, lng: number) => {
      const world = latLngToWorldPoint(lat, lng, viewport.zoom);
      return {
        x: size.width / 2 + (world.x - centerWorldAtViewZoom.x),
        y: size.height / 2 + (world.y - centerWorldAtViewZoom.y),
      };
    },
    [viewport.zoom, size.width, size.height, centerWorldAtViewZoom],
  );

  // Compute visible 256px tiles around current viewport
  const visibleTiles = useMemo(() => {
    const halfW = size.width / (2 * tileScale);
    const halfH = size.height / (2 * tileScale);
    const minTileX = Math.floor((centerWorldAtTileZoom.x - halfW) / 256) - 1;
    const maxTileX = Math.floor((centerWorldAtTileZoom.x + halfW) / 256) + 1;
    const minTileY = Math.floor((centerWorldAtTileZoom.y - halfH) / 256) - 1;
    const maxTileY = Math.floor((centerWorldAtTileZoom.y + halfH) / 256) + 1;
    const maxIndex = (1 << tileZoom) - 1;
    const isSatellite = mapLayerMode === 'satellite';
    const baseSlug = isSatellite ? 'satellite' : isDark ? 'dark' : 'light';

    const list: Array<{
      key: string;
      src: string;
      labelSrc?: string;
      left: number;
      top: number;
      tileSize: number;
    }> = [];

    const scaledTile = 256 * tileScale;

    for (let ty = minTileY; ty <= maxTileY; ty++) {
      if (ty < 0 || ty > maxIndex) continue;
      for (let tx = minTileX; tx <= maxTileX; tx++) {
        const wrappedX = ((tx % (maxIndex + 1)) + (maxIndex + 1)) % (maxIndex + 1);
        const left =
          size.width / 2 + (tx * 256 - centerWorldAtTileZoom.x) * tileScale;
        const top =
          size.height / 2 + (ty * 256 - centerWorldAtTileZoom.y) * tileScale;
        list.push({
          key: `${baseSlug}-${tileZoom}-${tx}-${ty}`,
          src: `/api/maps/fallback-tile/${baseSlug}/${tileZoom}/${wrappedX}/${ty}`,
          labelSrc:
            isSatellite && showSatelliteLabels
              ? `/api/maps/fallback-tile/labels/${tileZoom}/${wrappedX}/${ty}`
              : undefined,
          left,
          top,
          tileSize: scaledTile + 0.5,
        });
      }
    }

    return list;
  }, [
    size.width,
    size.height,
    tileScale,
    tileZoom,
    centerWorldAtTileZoom,
    isDark,
    mapLayerMode,
    showSatelliteLabels,
  ]);

  const routeSvgPoints = useMemo(() => {
    if (routePath.length < 2) return '';
    return routePath
      .map((pt) => {
        const pos = projectLatLng(pt.lat, pt.lng);
        return `${pos.x.toFixed(1)},${pos.y.toFixed(1)}`;
      })
      .join(' ');
  }, [routePath, projectLatLng]);

  const driverPixel = useMemo(
    () =>
      driverLocation
        ? projectLatLng(driverLocation.lat, driverLocation.lng)
        : null,
    [driverLocation, projectLatLng],
  );

  const popupStation = useMemo(
    () => resolvedStations.find((s) => s.id === popupStationId) || null,
    [resolvedStations, popupStationId],
  );

  const popupFuelCode: FuelCode =
    (fuelFilter !== 'all' && popupStation?.prices[fuelFilter]
      ? fuelFilter
      : ALL_FUEL_CODES.find((c) => Boolean(popupStation?.prices[c]))) ?? 'metan';

  const externalMapsUrl =
    targetStation &&
    typeof targetStation.lat === 'number' &&
    typeof targetStation.lng === 'number'
      ? buildGoogleMapsDirectionsUrl(driverLocation, {
          lat: targetStation.lat,
          lng: targetStation.lng,
        })
      : 'https://www.google.com/maps/search/?api=1&query=41.3111,69.2797';

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, a')) return;

    const world = latLngToWorldPoint(viewport.lat, viewport.lng, viewport.zoom);
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startWorldX: world.x,
      startWorldY: world.y,
      zoom: viewport.zoom,
    };
    setFollowDriver(false);
    setIsDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    const nextCenter = worldPointToLatLng(
      drag.startWorldX - dx,
      drag.startWorldY - dy,
      drag.zoom,
    );
    setViewport((prev) => ({
      ...prev,
      lat: nextCenter.lat,
      lng: nextCenter.lng,
    }));
  }

  function handlePointerUp(e: React.PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragRef.current = null;
    setIsDragging(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    const movedPx = Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY);
    if (pickPointMode && onOriginSelected && movedPx < 6 && containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      const xPx = e.clientX - rect.left;
      const yPx = e.clientY - rect.top;
      const pt = pixelOffsetToLatLng(
        viewport.lat,
        viewport.lng,
        viewport.zoom,
        xPx - rect.width / 2,
        yPx - rect.height / 2,
      );
      setPickPointMode(false);
      setFollowDriver(false);
      onOriginSelected({
        lat: pt.lat,
        lng: pt.lng,
        label: t.manualMapPointLabel,
        isLive: false,
      });
    }
  }

  function handleZoomDelta(delta: number) {
    setViewport((prev) => ({
      ...prev,
      zoom: Math.max(2, Math.min(18, Math.round((prev.zoom + delta) * 2) / 2)),
    }));
  }

  function handleFitAllStations() {
    setFollowDriver(false);
    const pts = resolvedStations.map((s) => ({
      lat: s.lat as number,
      lng: s.lng as number,
    }));
    if (pts.length > 0) {
      setViewport(computeFitBoundsViewport(pts, size.width, size.height, 48, 2, 13));
    }
  }

  return (
    <div
      ref={containerRef}
      data-testid="interactive-fallback-map"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      className={`relative h-full w-full select-none overflow-hidden ${
        pickPointMode ? 'cursor-crosshair' : isDragging ? 'cursor-grabbing' : 'cursor-grab'
      } ${
        mapLayerMode === 'satellite'
          ? 'bg-[#09090B]'
          : isDark
            ? 'bg-[#18181B]'
            : 'bg-[#F1F5F9]'
      }`}
      data-map-layer={mapLayerMode}
      style={{ touchAction: 'none' }}
      role="region"
      aria-label={t.liveRouteModeTitle}
    >
      {/* Vector Architectural Grid Backdrop (guarantees crisp canvas offline/slow tiles) */}
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full opacity-40"
      >
        <defs>
          <pattern
            id="dz-fallback-grid"
            width="48"
            height="48"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M 48 0 L 0 0 0 48"
              fill="none"
              stroke={isDark ? '#27272A' : '#CBD5E1'}
              strokeWidth="1"
            />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#dz-fallback-grid)" />
      </svg>

      {/* Slippy Map Tiles Layer */}
      <div
        className={`pointer-events-none absolute inset-0 transition-[filter] duration-300 ${
          mapLayerMode === 'satellite'
            ? isDark
              ? 'brightness-90 contrast-105'
              : ''
            : isDark
              ? '[filter:invert(92%)_hue-rotate(180deg)_brightness(92%)_contrast(94%)_saturate(85%)]'
              : ''
        }`}
      >
        {visibleTiles.map((tile) => (
          <img
            key={tile.key}
            src={tile.src}
            alt=""
            draggable={false}
            loading="eager"
            className="absolute max-w-none"
            style={{
              left: `${tile.left}px`,
              top: `${tile.top}px`,
              width: `${tile.tileSize}px`,
              height: `${tile.tileSize}px`,
            }}
          />
        ))}
        {mapLayerMode === 'satellite' &&
          showSatelliteLabels &&
          visibleTiles.map(
            (tile) =>
              tile.labelSrc && (
                <img
                  key={`${tile.key}-lbl`}
                  src={tile.labelSrc}
                  alt=""
                  draggable={false}
                  loading="eager"
                  className="absolute max-w-none opacity-95"
                  style={{
                    left: `${tile.left}px`,
                    top: `${tile.top}px`,
                    width: `${tile.tileSize}px`,
                    height: `${tile.tileSize}px`,
                  }}
                />
              ),
          )}
      </div>

      {/* Driving Route Polyline SVG Layer */}
      {routeSvgPoints && (
        <svg
          className="pointer-events-none absolute inset-0 h-full w-full"
          viewBox={`0 0 ${size.width} ${size.height}`}
          aria-hidden="true"
        >
          <polyline
            points={routeSvgPoints}
            fill="none"
            stroke={isDark ? '#09090B' : '#FFFFFF'}
            strokeWidth={8}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeOpacity={0.85}
          />
          <polyline
            points={routeSvgPoints}
            fill="none"
            stroke="#2563EB"
            strokeWidth={4.5}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )}

      {/* Driver Origin Blue Dot Marker + Real-time Accuracy Halo & Heading */}
      {driverPixel && (() => {
        const accuracyRadiusPx =
          driverLocation?.isLive && driverLocation.accuracy
            ? accuracyMetersToPixels(
                driverLocation.accuracy,
                driverLocation.lat,
                viewport.zoom,
              )
            : 0;
        const speedLabel =
          driverLocation?.isLive &&
          typeof driverLocation.speed === 'number' &&
          driverLocation.speed >= 0.3
            ? formatSpeedKmh(driverLocation.speed, lang)
            : null;
        const hasHeading =
          driverLocation?.isLive &&
          typeof driverLocation.heading === 'number' &&
          Number.isFinite(driverLocation.heading);

        const nonLiveOriginLabel =
          locationMode === 'custom'
            ? t.gpsSourceMapPointLabel
            : driverLocation?.label
              ? localizeCity(driverLocation.label)
              : t.gpsSourceCityLabel;

        return (
          <div
            className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-1/2 transition-[left,top] duration-300 ease-out"
            style={{ left: `${driverPixel.x}px`, top: `${driverPixel.y}px` }}
          >
            {accuracyRadiusPx > 4 && (
              <div
                data-testid="live-gps-accuracy-ring"
                aria-hidden="true"
                style={{
                  width: `${accuracyRadiusPx * 2}px`,
                  height: `${accuracyRadiusPx * 2}px`,
                }}
                className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-[#2563EB]/45 bg-[#2563EB]/12 transition-all duration-300"
              />
            )}
            <div
              data-testid={driverLocation?.isLive ? 'live-driver-marker' : 'user-blue-dot-marker'}
              data-origin-mode={driverLocation?.isLive ? 'gps' : locationMode}
              data-lat={driverLocation ? String(driverLocation.lat) : undefined}
              data-lng={driverLocation ? String(driverLocation.lng) : undefined}
              className="relative flex flex-col items-center justify-center"
            >
              {hasHeading && (
                <svg
                  viewBox="0 0 64 64"
                  aria-hidden="true"
                  style={{ transform: `rotate(${driverLocation.heading}deg)` }}
                  className="pointer-events-none absolute h-16 w-16 transition-transform duration-300"
                >
                  <path
                    d="M32 32 L18 6 A28 28 0 0 1 46 6 Z"
                    fill="rgba(37, 99, 235, 0.25)"
                    stroke="rgba(37, 99, 235, 0.65)"
                    strokeWidth="1.2"
                  />
                </svg>
              )}
              {driverLocation?.isLive && (
                <span
                  aria-hidden="true"
                  className="absolute h-8 w-8 animate-ping rounded-full bg-[#2563EB]/35"
                />
              )}
              <span
                aria-hidden="true"
                className="absolute h-6 w-6 rounded-full bg-[#2563EB]/20"
              />
              <span
                title={driverLocation?.isLive ? t.liveGpsActive : nonLiveOriginLabel}
                className="relative h-4 w-4 rounded-full border-[2.5px] border-white bg-[#2563EB] shadow-[0_2px_8px_rgba(37,99,235,0.6)]"
              />
              {driverLocation?.isLive ? (
                <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-[#18181B]/90 px-1.5 py-0.5 text-[9px] font-bold text-white shadow-sm whitespace-nowrap">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#22C55E]" />
                  <span>
                    {t.driverMarkerSelf} · LIVE{speedLabel ? ` · ${speedLabel}` : ''}
                  </span>
                </span>
              ) : (
                <span className="mt-1 inline-flex items-center rounded-full bg-[#18181B]/85 px-1.5 py-0.5 text-[9px] font-bold text-white shadow-sm whitespace-nowrap">
                  {nonLiveOriginLabel}
                </span>
              )}
            </div>
          </div>
        );
      })()}

      {/* Gas Station Live Price + Delta Markers */}
      {resolvedStations.map((station) => {
        const pos = projectLatLng(station.lat as number, station.lng as number);
        if (
          pos.x < -80 ||
          pos.x > size.width + 80 ||
          pos.y < -60 ||
          pos.y > size.height + 60
        ) {
          return null;
        }
        const isTarget = station.id === targetStationId;
        const isSelected = station.id === selectedStationId || station.id === popupStationId;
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
                ? 'border-[#2563EB] bg-[var(--dz-surface)] text-[var(--dz-ink)] ring-2 ring-[#2563EB]/35'
                : 'border-[var(--dz-border-strong)] bg-[var(--dz-surface)] text-[var(--dz-ink)] hover:border-[#2563EB]';

        const dotColor = isMaint
          ? 'bg-[#FCA5A5]'
          : isBusy
            ? 'bg-[#FBBF24]'
            : isTarget || isSelected
              ? 'bg-[#86EFAC]'
              : 'bg-[#16A34A]';

        return (
          <button
            key={station.id}
            type="button"
            data-testid={`fallback-station-pin-${station.id}`}
            data-pin-priority={isTarget ? 'target' : isTopMatch ? 'match' : 'default'}
            onClick={() => {
              onSelectStation(station.id);
              setPopupStationId(station.id);
            }}
            title={`${localizeStationName(station.id, station.name)} (${formatCoordinates(station.lat, station.lng)})`}
            aria-label={localizeStationName(station.id, station.name)}
            style={{
              left: `${pos.x}px`,
              top: `${pos.y}px`,
              zIndex: isTarget
                ? 28
                : isTopMatch
                  ? 24 - Math.min(matchIdx, 5)
                  : isSelected
                    ? 18
                    : 10,
            }}
            className="dz-focus group absolute -translate-x-1/2 -translate-y-full transition-transform duration-150 hover:scale-105"
          >
            <span
              className={`relative inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-bold shadow-md whitespace-nowrap ${pillToneClass} ${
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
              <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dotColor}`} />
              <span className="font-mono-tabular">
                {typeof priceVal === 'number' ? formatMoney(priceVal) : fuelShortLabel(displayFuel)}
              </span>
              {deltaUzs !== 0 && !isMaint && (
                <span
                  className={`font-mono-tabular text-[9px] font-extrabold ${
                    isTarget || isSelected
                      ? 'text-white/90'
                      : deltaUzs > 0
                        ? 'text-[#B45309] dark:text-[#FBBF24]'
                        : 'text-[#15803D] dark:text-[#4ADE80]'
                  }`}
                >
                  {deltaUzs > 0 ? `▲+${deltaUzs}` : `▼${deltaUzs}`}
                </span>
              )}
            </span>
            <span
              className={`mx-auto block h-2 w-2 -translate-y-1 rotate-45 shadow-xs ${
                isMaint
                  ? 'bg-[#71717A]'
                  : isTarget
                    ? 'bg-[#16A34A]'
                    : isSelected
                      ? 'bg-[#2563EB]'
                      : 'bg-[var(--dz-surface)] border-r border-b border-[var(--dz-border-strong)]'
              }`}
            />
          </button>
        );
      })}

      {/* Floating Station Details Card */}
      {popupStation && (() => {
        const hasActiveMetan =
          Boolean(popupStation.prices.metan) &&
          isFuelEnabledOnStation(popupStation, 'metan');
        return (
        <div
          data-testid="fallback-station-popup"
          className="dz-panel-enter absolute bottom-8 left-3 right-3 z-30 max-w-sm rounded-2xl border border-[var(--dz-border)] bg-[var(--dz-surface)] p-3.5 shadow-[var(--dz-shadow-card)] sm:right-auto"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="truncate text-xs font-bold text-[var(--dz-ink)]">
                {localizeStationName(popupStation.id, popupStation.name)}
              </div>
              <div className="mt-0.5 line-clamp-2 text-[11px] text-[var(--dz-ink-secondary)]">
                {popupStation.formattedAddress ||
                  localizeStationAddress(popupStation.id, popupStation.address)}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setPopupStationId(null)}
              aria-label={t.closeAria}
              className="dz-focus flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--dz-ink-muted)] hover:bg-[var(--dz-surface-tint)] hover:text-[var(--dz-ink)]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px] font-semibold">
            <span
              className={`rounded-md px-1.5 py-0.5 ${
                popupStation.operationalStatus === 'maintenance'
                  ? 'bg-[var(--dz-danger-bg)] text-[var(--dz-danger)]'
                  : popupStation.operationalStatus === 'busy'
                    ? 'bg-[var(--dz-warn-bg)] text-[var(--dz-warn)]'
                    : 'bg-[var(--dz-success-bg)] text-[var(--dz-success)]'
              }`}
            >
              {popupStation.operationalStatus === 'maintenance'
                ? t.stationStatusMaint
                : popupStation.operationalStatus === 'busy'
                  ? t.stationStatusBusy
                  : t.stationStatusOpen}
            </span>
            {popupStation.operationalStatus !== 'maintenance' && (
              <span className="rounded-md bg-[var(--dz-surface-subtle)] px-1.5 py-0.5 text-[var(--dz-ink-secondary)]">
                {(() => {
                  const q = getEffectiveQueueLevel(popupStation);
                  return q === 'high'
                    ? t.queueHighLabel
                    : q === 'medium'
                      ? t.queueMediumLabel
                      : t.queueLowLabel;
                })()}
              </span>
            )}
            <span className="font-mono-tabular text-[var(--dz-success)]">
              {t.freeBaysCount}: {popupStation.freeBaysForFuel}/{popupStation.bays.length}
            </span>
          </div>

          {/* All available fuel types and live prices */}
          <div className="mt-2">
            <MarketLiveIndicator
              marketMode={marketMode}
              lastUpdatedAt={lastPriceUpdateAt}
              compact
              testId="fallback-map-live-indicator"
            />
          </div>
          <div className="mt-1.5 grid grid-cols-2 gap-1.5">
            {ALL_FUEL_CODES.map((code) => {
              const price = popupStation.prices[code];
              if (!price) return null;
              const enabled = isFuelEnabledOnStation(popupStation, code);
              const isHighlighted = enabled && code === popupFuelCode;
              const snap = popupStation.priceSnapshots?.[code];
              return (
                <div
                  key={code}
                  className={`flex flex-col justify-between gap-0.5 rounded-lg border px-2 py-1 text-[10px] ${
                    !enabled
                      ? 'border-[var(--dz-border)] bg-[var(--dz-bg)] opacity-50 line-through'
                      : isHighlighted
                        ? 'border-[var(--dz-primary)]/40 bg-[var(--dz-surface-tint)] font-bold text-[var(--dz-primary)] dark:text-[#60A5FA]'
                        : 'border-[var(--dz-border)] bg-[var(--dz-surface-subtle)] text-[var(--dz-ink)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate font-semibold">{fuelShortLabel(code)}</span>
                    <span className="font-mono-tabular shrink-0 font-bold">
                      {enabled ? formatMoney(price) : t.creatorFuelOff}
                    </span>
                  </div>
                  {enabled && <PriceDeltaTag snapshot={snap} compact />}
                </div>
              );
            })}
          </div>

          {/* Safety rule reminder */}
          <div
            data-testid="fallback-popup-safety-note"
            className={`mt-2 flex items-start gap-1.5 rounded-xl border px-2.5 py-1.5 text-[10px] leading-snug font-semibold ${
              hasActiveMetan
                ? 'border-amber-400/70 bg-amber-50 text-amber-950 dark:border-amber-700/70 dark:bg-amber-950/60 dark:text-amber-100'
                : 'border-[var(--dz-border)] bg-[var(--dz-success-bg)] text-[var(--dz-success)]'
            }`}
          >
            {hasActiveMetan ? (
              <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
            ) : (
              <ShieldCheck className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
            )}
            <span>
              {hasActiveMetan ? t.stationMetanSafetyReminder : t.stationCabinSafetyAllowed}
            </span>
          </div>

          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={popupStation.operationalStatus === 'maintenance'}
              onClick={() =>
                onChooseAndRefuel(
                  popupStation.id,
                  fuelFilter !== 'all' ? fuelFilter : undefined,
                )
              }
              className="dz-focus box-border inline-flex min-h-[36px] min-w-0 max-w-full flex-1 items-center justify-center gap-1.5 overflow-hidden rounded-xl bg-[var(--dz-primary)] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[var(--dz-primary-hover)] disabled:opacity-50"
            >
              <Navigation className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="min-w-0 truncate whitespace-nowrap">{t.refuelHereBtn}</span>
            </button>
            {typeof popupStation.lat === 'number' && typeof popupStation.lng === 'number' && (
              <a
                href={buildGoogleMapsDirectionsUrl(driverLocation, {
                  lat: popupStation.lat,
                  lng: popupStation.lng,
                })}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="fallback-popup-gmaps-btn"
                title={t.openGoogleMapsBtn}
                className="dz-focus box-border inline-flex min-h-[36px] max-w-full shrink-0 items-center justify-center gap-1.5 overflow-hidden rounded-xl border border-[var(--dz-border)] bg-[var(--dz-surface)] px-3 py-1.5 text-[11px] font-semibold text-[var(--dz-ink)] hover:border-[var(--dz-primary)] hover:text-[var(--dz-primary)]"
              >
                <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="min-w-0 truncate whitespace-nowrap">{t.openGoogleMapsBtn}</span>
              </a>
            )}
            {onOpen360 && (
              <button
                type="button"
                data-testid="fallback-popup-360-btn"
                onClick={() => onOpen360(popupStation)}
                className="dz-focus box-border inline-flex min-h-[36px] shrink-0 items-center justify-center gap-1 rounded-xl border border-[var(--dz-primary)]/40 bg-[var(--dz-surface-tint)] px-2.5 py-1.5 text-xs font-bold text-[var(--dz-primary)] dark:text-[#60A5FA] hover:bg-[var(--dz-primary)]/15"
                title={t.mapView360Btn}
              >
                <Globe className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>360°</span>
              </button>
            )}
          </div>
        </div>
        );
      })()}

      {/* Map Controls: External Google Maps + Zoom + All Uzbekistan + My Location */}
      <div className="absolute right-3 top-[92px] sm:top-3 z-20 flex flex-col items-end gap-2">
        <a
          href={externalMapsUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="dz-focus inline-flex items-center gap-1.5 rounded-xl border border-[var(--dz-border)] bg-[var(--dz-surface)]/95 px-2.5 py-1.5 text-[11px] font-semibold text-[var(--dz-ink)] shadow-sm backdrop-blur-sm transition-colors hover:border-[var(--dz-primary)] hover:text-[var(--dz-primary)]"
        >
          <ExternalLink className="h-3 w-3" aria-hidden="true" />
          <span className="hidden md:inline">{t.openGoogleMapsBtn}</span>
          <span className="md:hidden">Google Maps</span>
        </a>

        <div className="flex flex-col overflow-hidden rounded-xl border border-[var(--dz-border)] bg-[var(--dz-surface)]/95 shadow-sm backdrop-blur-sm">
          <button
            type="button"
            onClick={() => handleZoomDelta(1)}
            aria-label={t.zoomInAria}
            className="dz-focus flex h-8 w-8 items-center justify-center text-[var(--dz-ink)] transition-colors hover:bg-[var(--dz-surface-tint)]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => handleZoomDelta(-1)}
            aria-label={t.zoomOutAria}
            className="dz-focus flex h-8 w-8 items-center justify-center border-t border-[var(--dz-border)] text-[var(--dz-ink)] transition-colors hover:bg-[var(--dz-surface-tint)]"
          >
            <Minus className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            data-testid="map-fit-uzbekistan-btn"
            onClick={handleFitAllStations}
            title={t.mapFitUzbekistanBtn}
            aria-label={t.mapFitUzbekistanBtn}
            className="dz-focus flex h-8 w-8 items-center justify-center border-t border-[var(--dz-border)] text-[var(--dz-ink-secondary)] transition-colors hover:bg-[var(--dz-surface-tint)] hover:text-[var(--dz-primary)]"
          >
            <Globe className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {pickPointMode && (
        <div
          data-testid="pick-map-point-banner"
          className="pointer-events-none absolute left-1/2 top-16 z-30 -translate-x-1/2 rounded-xl border border-[var(--dz-primary)] bg-[var(--dz-surface)]/95 px-3 py-1.5 text-xs font-semibold text-[var(--dz-primary)] shadow-md backdrop-blur-md whitespace-nowrap"
        >
          {t.pickMapPointActiveHint}
        </div>
      )}

      {/* My Location + Manual Pick-on-Map Controls */}
      <div className="absolute bottom-8 left-3 z-20 flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          data-testid="map-follow-driver-btn"
          aria-pressed={followDriver}
          onClick={() => {
            setPickPointMode(false);
            setFollowDriver(true);
            onRequestMyLocation?.();
            if (driverLocation) {
              setViewport((prev) => ({
                ...prev,
                lat: driverLocation.lat,
                lng: driverLocation.lng,
                zoom: Math.max(prev.zoom, 13),
              }));
            } else {
              setViewport(fitViewport(size.width, size.height));
            }
          }}
          aria-label={t.locationModeMyLocation}
          className={`dz-focus inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold shadow-md backdrop-blur-md transition-all ${
            followDriver && driverLocation?.isLive
              ? 'border-[var(--dz-success)]/50 bg-[var(--dz-success-bg)]/95 text-[var(--dz-success)]'
              : 'border-[var(--dz-border)] bg-[var(--dz-surface)]/95 text-[var(--dz-ink)] hover:border-[var(--dz-primary)] hover:text-[var(--dz-primary)]'
          }`}
        >
          <Crosshair className="h-3.5 w-3.5 text-[#2563EB]" aria-hidden="true" />
          <span>{t.locationModeMyLocation}</span>
        </button>

        {onOriginSelected && (
          <button
            type="button"
            data-testid="pick-map-point-btn"
            aria-pressed={pickPointMode}
            onClick={() => setPickPointMode((prev) => !prev)}
            className={`dz-focus inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold shadow-md backdrop-blur-md transition-all ${
              pickPointMode
                ? 'border-[var(--dz-primary)] bg-[var(--dz-primary)] text-white'
                : 'border-[var(--dz-border)] bg-[var(--dz-surface)]/95 text-[var(--dz-ink-secondary)] hover:border-[var(--dz-primary)] hover:text-[var(--dz-primary)]'
            }`}
          >
            <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t.pickMapPointBtn}</span>
          </button>
        )}
      </div>

      {/* Subtle Map Attribution */}
      <div className="pointer-events-none absolute bottom-2 right-3 z-10 rounded-md bg-[var(--dz-surface)]/80 px-2 py-0.5 text-[10px] text-[var(--dz-ink-muted)] backdrop-blur-xs">
        {mapLayerMode === 'satellite' ? '© Esri World Imagery' : '© OpenStreetMap'}
      </div>
    </div>
  );
}
