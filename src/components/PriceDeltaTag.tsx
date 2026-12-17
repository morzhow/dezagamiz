import { formatLocationAge } from '../lib/dezagamiz';
import { useI18n } from '../lib/i18n';
import type {
  FuelPriceSnapshot,
  MarketPricingMode,
} from '../types/dezagamiz';

interface PriceDeltaTagProps {
  snapshot?: FuelPriceSnapshot | null;
  compact?: boolean;
  showFlat?: boolean;
  className?: string;
  testId?: string;
}

export function PriceDeltaTag({
  snapshot,
  compact = false,
  showFlat = false,
  className = '',
  testId,
}: PriceDeltaTagProps) {
  const { formatMoney } = useI18n();
  if (!snapshot) return null;

  if (snapshot.deltaUzs === 0) {
    if (!showFlat) return null;
    return (
      <span
        data-testid={testId}
        className={`font-mono-tabular text-[10px] font-medium text-[var(--dz-ink-muted)] ${className}`}
      >
        0%
      </span>
    );
  }

  const isUp = snapshot.deltaUzs > 0;
  const arrow = isUp ? '▲' : '▼';
  const sign = isUp ? '+' : '';
  const pctSign = snapshot.deltaPct > 0 ? '+' : '';
  const absDeltaFormatted = formatMoney(Math.abs(snapshot.deltaUzs));
  const signedMoney = isUp ? `+${absDeltaFormatted}` : `-${absDeltaFormatted}`;
  const colorClass = isUp
    ? 'text-[#B45309] dark:text-[#FBBF24]'
    : 'text-[#15803D] dark:text-[#4ADE80]';

  if (compact) {
    return (
      <span
        data-testid={testId}
        className={`inline-flex items-center gap-0.5 font-mono-tabular text-[10px] font-semibold leading-none ${colorClass} ${className}`}
      >
        <span aria-hidden="true">{arrow}</span>
        <span>
          {sign}
          {snapshot.deltaUzs} ({pctSign}
          {snapshot.deltaPct}%)
        </span>
      </span>
    );
  }

  return (
    <span
      data-testid={testId}
      className={`inline-flex items-center gap-1 font-mono-tabular text-[11px] font-semibold leading-tight ${colorClass} ${className}`}
    >
      <span aria-hidden="true">{arrow}</span>
      <span>
        {signedMoney} ({pctSign}
        {snapshot.deltaPct}%)
      </span>
    </span>
  );
}

interface MarketLiveIndicatorProps {
  marketMode?: MarketPricingMode;
  lastUpdatedAt?: number;
  nowMs?: number;
  compact?: boolean;
  forceLightSurface?: boolean;
  testId?: string;
}

export function MarketLiveIndicator({
  marketMode = 'standard',
  lastUpdatedAt,
  nowMs,
  compact = false,
  forceLightSurface = false,
  testId,
}: MarketLiveIndicatorProps) {
  const { t, lang } = useI18n();

  const modeLabel =
    marketMode === 'winter_peak'
      ? t.marketModeWinterPeak
      : marketMode === 'night_tariff'
        ? t.marketModeNightTariff
        : marketMode === 'discount'
          ? t.marketModeDiscount
          : t.marketModeStandard;

  const refNow = nowMs ?? Date.now();
  const isFresh =
    typeof lastUpdatedAt === 'number'
      ? Math.max(0, refNow - lastUpdatedAt) < 12000
      : true;
  const ageText = isFresh
    ? t.priceUpdatedJustNow
    : formatLocationAge(lastUpdatedAt, refNow, lang);

  const modeToneClass =
    marketMode === 'winter_peak'
      ? forceLightSurface
        ? 'text-[#B45309]'
        : 'text-[#B45309] dark:text-[#FBBF24]'
      : marketMode === 'night_tariff' || marketMode === 'discount'
        ? forceLightSurface
          ? 'text-[#15803D]'
          : 'text-[#15803D] dark:text-[#4ADE80]'
        : forceLightSurface
          ? 'text-[#2563EB]'
          : 'text-[var(--dz-primary)] dark:text-[#60A5FA]';

  return (
    <div
      data-testid={testId}
      className={`inline-flex flex-wrap items-center gap-1.5 font-medium ${
        compact ? 'text-[10px]' : 'text-[11px]'
      } ${forceLightSurface ? 'text-[#475569]' : 'text-[var(--dz-ink-secondary)]'}`}
    >
      <span
        aria-hidden="true"
        className="inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-[#16A34A]"
      />
      <span
        className={`font-semibold ${
          forceLightSurface ? 'text-[#0F172A]' : 'text-[var(--dz-ink)]'
        }`}
      >
        {t.livePriceBadge}
      </span>
      <span aria-hidden="true">·</span>
      <span className={`font-semibold ${modeToneClass}`}>{modeLabel}</span>
      <span aria-hidden="true">·</span>
      <span>{ageText}</span>
    </div>
  );
}
