import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Crosshair,
  Loader2,
  MapPin,
  Navigation,
} from 'lucide-react';
import {
  detectClosestCity,
  formatCoordinates,
  formatExactClockTime,
  formatLocationAge,
  formatSpeedKmh,
  STATION_CITIES,
} from '../lib/dezagamiz';
import { useI18n } from '../lib/i18n';
import type {
  GeoPermissionState,
  GpsErrorCode,
  LatLngPoint,
  LocationSourceMode,
  StationCityFilter,
} from '../types/dezagamiz';

interface GeolocationStatusBarProps {
  driverLocation: LatLngPoint | null;
  locationMode: LocationSourceMode;
  selectedCity: StationCityFilter;
  geoPermission: GeoPermissionState;
  gpsError: string | null;
  gpsErrorCode?: GpsErrorCode | null;
  locatingGps?: boolean;
  onRetryGps?: () => void;
  onSelectCity?: (city: StationCityFilter) => void;
  compact?: boolean;
  showCityQuickPick?: boolean;
  testId?: string;
}

export function GeolocationStatusBar({
  driverLocation,
  locationMode,
  selectedCity,
  geoPermission,
  gpsError,
  gpsErrorCode = null,
  locatingGps = false,
  onRetryGps,
  onSelectCity,
  compact = false,
  showCityQuickPick = false,
  testId = 'geolocation-status-bar',
}: GeolocationStatusBarProps) {
  const { t, lang, localizeCity } = useI18n();
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!driverLocation?.isLive) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [driverLocation?.isLive, driverLocation?.updatedAt]);

  const effectiveErrorCode: GpsErrorCode | null =
    gpsErrorCode ||
    (geoPermission === 'denied'
      ? 'PERMISSION_DENIED'
      : geoPermission === 'unsupported'
        ? 'UNSUPPORTED'
        : null);

  const errorCodeDetail =
    effectiveErrorCode === 'PERMISSION_DENIED'
      ? t.gpsErrorPermissionDenied
      : effectiveErrorCode === 'POSITION_UNAVAILABLE'
        ? t.gpsErrorPositionUnavailable
        : effectiveErrorCode === 'TIMEOUT'
          ? t.gpsErrorTimeout
          : effectiveErrorCode === 'UNSUPPORTED'
            ? t.gpsErrorUnsupported
            : gpsError;

  const isLive = locationMode === 'gps' && Boolean(driverLocation?.isLive);
  const isCustom = locationMode === 'custom' && Boolean(driverLocation) && !isLive;
  const speedText =
    isLive && typeof driverLocation?.speed === 'number' && driverLocation.speed >= 0.3
      ? formatSpeedKmh(driverLocation.speed, lang)
      : null;
  const closestCity = driverLocation ? detectClosestCity(driverLocation) : null;

  return (
    <div
      data-testid={testId}
      className={`rounded-xl border px-3.5 py-2.5 text-xs transition-colors ${
        isLive
          ? 'border-[var(--dz-success)]/35 bg-[var(--dz-success-bg)]/55 text-[var(--dz-ink)]'
          : effectiveErrorCode || gpsError
            ? 'border-[#F5D6A7] dark:border-amber-800 bg-[#FFFBEB] dark:bg-amber-950/60 text-[#92400E] dark:text-amber-100'
            : 'border-[var(--dz-border)] bg-[var(--dz-surface-subtle)] text-[var(--dz-ink)]'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {isLive && driverLocation ? (
            <>
              <span
                data-testid={`${testId}-source-badge`}
                className="inline-flex items-center gap-1.5 rounded-md bg-[var(--dz-success-bg)] px-2 py-0.5 font-bold text-[var(--dz-success)]"
              >
                <span className="h-2 w-2 animate-pulse rounded-full bg-[var(--dz-success)]" />
                <span>{t.gpsSourceLiveLabel}</span>
                {typeof driverLocation.accuracy === 'number' && (
                  <span className="font-mono-tabular">
                    ±{driverLocation.accuracy} {t.meterUnit}
                  </span>
                )}
              </span>

              {speedText && (
                <span className="rounded-md bg-[var(--dz-surface)] px-2 py-0.5 font-mono-tabular text-[11px] font-bold text-[var(--dz-primary)]">
                  {speedText}
                </span>
              )}

              <span className="font-mono-tabular font-semibold text-[var(--dz-ink)]">
                {formatCoordinates(driverLocation.lat, driverLocation.lng)}
              </span>

              {closestCity && (
                <span className="text-[11px] font-medium text-[var(--dz-ink-secondary)]">
                  ({localizeCity(closestCity)})
                </span>
              )}

              {driverLocation.updatedAt && (
                <span
                  data-testid={`${testId}-updated-at`}
                  className="font-mono-tabular text-[11px] text-[var(--dz-ink-secondary)]"
                >
                  {t.gpsUpdatedAtTimeLabel}: {formatExactClockTime(driverLocation.updatedAt, lang)} ·{' '}
                  {formatLocationAge(driverLocation.updatedAt, nowMs, lang)}
                </span>
              )}
            </>
          ) : driverLocation ? (
            <>
              <span
                data-testid={`${testId}-source-badge`}
                className="inline-flex items-center gap-1 rounded-md bg-[var(--dz-surface)] px-2 py-0.5 font-bold text-[var(--dz-primary)]"
              >
                {isCustom ? (
                  <Navigation className="h-3 w-3 shrink-0" aria-hidden="true" />
                ) : (
                  <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
                )}
                <span>
                  {isCustom
                    ? t.gpsSourceMapPointLabel
                    : `${t.gpsSourceCityLabel}: ${
                        selectedCity !== 'all'
                          ? localizeCity(selectedCity)
                          : driverLocation.label
                            ? localizeCity(driverLocation.label)
                            : closestCity
                              ? localizeCity(closestCity)
                              : t.allCities
                      }`}
                </span>
              </span>

              <span className="font-mono-tabular font-semibold text-[var(--dz-ink)]">
                {formatCoordinates(driverLocation.lat, driverLocation.lng)}
              </span>

              {(effectiveErrorCode || gpsError) && (
                <span
                  data-testid={`${testId}-gps-reason`}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold"
                >
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                  <span>{errorCodeDetail || gpsError}</span>
                </span>
              )}
            </>
          ) : (
            <div className="flex flex-wrap items-center gap-1.5 font-medium">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
              <span data-testid={`${testId}-gps-reason`} className="font-semibold">
                {errorCodeDetail || gpsError || t.gpsStatusNoCoords}
              </span>
              {!compact && (
                <span className="opacity-85">· {t.gpsUnavailableNoFakeStatus}</span>
              )}
            </div>
          )}
        </div>

        {onRetryGps && (
          <button
            type="button"
            data-testid={`${testId}-retry-gps-btn`}
            disabled={locatingGps}
            onClick={onRetryGps}
            className="dz-focus inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[var(--dz-primary)]/40 bg-[var(--dz-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--dz-primary)] hover:bg-[var(--dz-surface-tint)] disabled:opacity-60"
          >
            {locatingGps ? (
              <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
            ) : (
              <Crosshair className="h-3 w-3" aria-hidden="true" />
            )}
            <span>
              {locatingGps ? t.locatingGps : isLive ? t.locationModeMyLocation : t.retryGpsBtn}
            </span>
          </button>
        )}
      </div>

      {showCityQuickPick && onSelectCity && !driverLocation && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-amber-300/50 dark:border-amber-800/70 pt-2">
          <span className="text-[11px] font-semibold">{t.quickCitySelectLabel}</span>
          {STATION_CITIES.map((city) => (
            <button
              key={city}
              type="button"
              onClick={() => onSelectCity(city)}
              className="dz-focus rounded-lg border border-amber-400/70 dark:border-amber-700 bg-[var(--dz-surface)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--dz-ink)] hover:border-[var(--dz-primary)]"
            >
              {localizeCity(city)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
