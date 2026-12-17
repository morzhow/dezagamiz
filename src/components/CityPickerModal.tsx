import { Crosshair, Loader2, MapPin, Navigation, X } from 'lucide-react';
import {
  filterStationsByCity,
  STATION_CITIES,
  UZBEKISTAN_CITY_CENTERS,
} from '../lib/dezagamiz';
import { useI18n } from '../lib/i18n';
import type {
  FuelStation,
  StationCity,
  StationCityFilter,
} from '../types/dezagamiz';

interface CityPickerModalProps {
  open: boolean;
  detectingIp: boolean;
  gpsBlocked?: boolean;
  stations: FuelStation[];
  onSelectCity: (city: StationCityFilter) => void;
  onRetryGps?: () => void;
  onDismiss?: () => void;
}

export function CityPickerModal({
  open,
  detectingIp,
  gpsBlocked = false,
  stations,
  onSelectCity,
  onRetryGps,
  onDismiss,
}: CityPickerModalProps) {
  const { t, localizeCity, formatMoney, fuelUnit } = useI18n();

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="city-picker-title"
      data-testid="first-visit-city-picker"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
    >
      <div className="dz-panel-enter max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[var(--dz-border)] bg-[var(--dz-surface)] p-5 shadow-xl sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--dz-surface-tint)] text-[var(--dz-primary)]">
              <MapPin className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="city-picker-title"
                className="font-display text-lg font-bold text-[var(--dz-ink)] sm:text-xl"
              >
                {t.cityPickerTitle}
              </h2>
              <p className="mt-0.5 text-xs text-[var(--dz-ink-secondary)]">
                {t.cityPickerSubtitle}
              </p>
            </div>
          </div>

          {onDismiss && (
            <button
              type="button"
              data-testid="city-picker-close-btn"
              aria-label={t.closeAria}
              onClick={onDismiss}
              className="dz-focus flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[var(--dz-border)] bg-[var(--dz-bg)] text-[var(--dz-ink-muted)] hover:text-[var(--dz-ink)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>

        {detectingIp && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-[var(--dz-border)] bg-[var(--dz-bg)] px-3.5 py-2.5 text-xs font-medium text-[var(--dz-ink-secondary)]">
            <Loader2
              className="h-3.5 w-3.5 animate-spin text-[var(--dz-primary)]"
              aria-hidden="true"
            />
            <span>{t.cityPickerDetectingIp}</span>
          </div>
        )}

        <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {STATION_CITIES.map((city: StationCity) => {
            const cityStations = filterStationsByCity(stations, city);
            const metanPrices = cityStations
              .map((s) => s.prices.metan)
              .filter((p): p is number => typeof p === 'number' && p > 0);
            const minMetan =
              metanPrices.length > 0 ? Math.min(...metanPrices) : null;
            const center = UZBEKISTAN_CITY_CENTERS[city];

            return (
              <button
                key={city}
                type="button"
                data-testid={`city-picker-btn-${city}`}
                onClick={() => onSelectCity(city)}
                className="dz-focus group flex items-center justify-between gap-3 rounded-2xl border border-[var(--dz-border)] bg-[var(--dz-bg)] p-4 text-left transition-all hover:border-[var(--dz-primary)] hover:bg-[var(--dz-surface-tint)]"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-display text-base font-bold text-[var(--dz-ink)] group-hover:text-[var(--dz-primary)]">
                      {localizeCity(city)}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--dz-ink-secondary)]">
                    <span className="font-mono-tabular font-semibold">
                      {cityStations.length} {t.cityPickerStationCountSuffix}
                    </span>
                    {minMetan !== null && (
                      <>
                        <span>·</span>
                        <span className="font-mono-tabular text-[var(--dz-primary)] font-semibold">
                          {formatMoney(minMetan)}/{fuelUnit('metan')}
                        </span>
                      </>
                    )}
                  </div>
                  <div className="mt-1 font-mono-tabular text-[10px] text-[var(--dz-ink-muted)]">
                    {center.lat.toFixed(4)}, {center.lng.toFixed(4)}
                  </div>
                </div>
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[var(--dz-border)] bg-[var(--dz-surface)] text-[var(--dz-primary)] transition-colors group-hover:border-[var(--dz-primary)] group-hover:bg-[var(--dz-primary)] group-hover:text-white">
                  <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </button>
            );
          })}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--dz-border)] pt-3.5">
          <p className="text-[11px] text-[var(--dz-ink-muted)]">
            {gpsBlocked ? t.locationBlockedHint : t.cityPickerConfirmHint}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {onRetryGps && (
              <button
                type="button"
                data-testid="city-picker-retry-gps-btn"
                onClick={onRetryGps}
                className="dz-focus inline-flex items-center gap-1 rounded-xl border border-[var(--dz-primary)]/40 bg-[var(--dz-surface-tint)] px-3 py-1.5 text-xs font-semibold text-[var(--dz-primary)] hover:bg-[var(--dz-primary)] hover:text-white whitespace-nowrap transition-colors"
              >
                <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t.retryGpsBtn}</span>
              </button>
            )}
            <button
              type="button"
              data-testid="city-picker-all-btn"
              onClick={() => onSelectCity('all')}
              className="dz-focus rounded-xl border border-[var(--dz-border)] bg-[var(--dz-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--dz-ink-secondary)] hover:border-[var(--dz-primary)] hover:text-[var(--dz-ink)] whitespace-nowrap"
            >
              {t.cityPickerAllCitiesOption}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
