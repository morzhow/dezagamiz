import { useMemo, useState } from 'react';
import {
  CreditCard,
  Fuel,
  QrCode,
  Receipt,
  RotateCcw,
  Search,
  Sparkles,
  Wallet,
  X,
} from 'lucide-react';
import {
  buildUnifiedOperations,
  filterUnifiedOperations,
} from '../lib/dezagamiz';
import { useI18n } from '../lib/i18n';
import type {
  DezagamizPersonalCard,
  FuelOrder,
  GeoPermissionState,
  GpsErrorCode,
  LatLngPoint,
  LocationSourceMode,
  OperationFilterType,
  StationCityFilter,
  UnifiedOperationItem,
} from '../types/dezagamiz';
import { FiscalReceiptCard } from './FiscalReceiptCard';
import { GeolocationStatusBar } from './GeolocationStatusBar';

interface HistoryLedgerProps {
  orders: FuelOrder[];
  personalCard?: DezagamizPersonalCard | null;
  driverLocation?: LatLngPoint | null;
  locationMode?: LocationSourceMode;
  selectedCity?: StationCityFilter;
  geoPermission?: GeoPermissionState;
  gpsError?: string | null;
  gpsErrorCode?: GpsErrorCode | null;
  locatingGps?: boolean;
  onToggleLiveGps?: (enable?: boolean) => void;
  onGoToFuel: () => void;
  onGoToCards?: () => void;
  onRepeatOrder?: (order: FuelOrder) => void;
}

export function HistoryLedger({
  orders,
  personalCard = null,
  driverLocation = null,
  locationMode = 'city',
  selectedCity = 'all',
  geoPermission = 'unknown',
  gpsError = null,
  gpsErrorCode = null,
  locatingGps = false,
  onToggleLiveGps,
  onGoToFuel,
  onGoToCards,
  onRepeatOrder,
}: HistoryLedgerProps) {
  const {
    t,
    lang,
    formatMoney,
    fuelFullLabel,
    fuelUnit,
    localizeCity,
    localizeStationName,
    localizeAttendantName,
  } = useI18n();
  const [filterType, setFilterType] = useState<OperationFilterType>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedOperation, setSelectedOperation] =
    useState<UnifiedOperationItem | null>(null);

  const completedOrders = orders.filter((o) => o.stage === 'completed');
  const totalSpent = completedOrders.reduce((acc, o) => acc + o.amountUzs, 0);
  const totalGasM3 = completedOrders
    .filter((o) => o.fuelCode === 'metan' || o.unit === 'м³')
    .reduce((acc, o) => acc + o.dispensedVolume, 0);

  const unifiedOperations = useMemo(
    () => buildUnifiedOperations(orders, personalCard),
    [orders, personalCard],
  );
  const filterCounts = useMemo(
    () => ({
      all: unifiedOperations.length,
      refuels: filterUnifiedOperations(unifiedOperations, 'refuels', '').length,
      topups: filterUnifiedOperations(unifiedOperations, 'topups', '').length,
      cashback: filterUnifiedOperations(unifiedOperations, 'cashback', '').length,
    }),
    [unifiedOperations],
  );
  const filteredOperations = useMemo(
    () => filterUnifiedOperations(unifiedOperations, filterType, searchQuery),
    [unifiedOperations, filterType, searchQuery],
  );

  const dateLocale =
    lang === 'en'
      ? 'en-GB'
      : lang === 'tr'
        ? 'tr-TR'
        : lang === 'uz'
          ? 'uz-UZ'
          : lang === 'kk'
            ? 'kk-KZ'
            : 'ru-RU';

  function operationKindLabel(item: UnifiedOperationItem): string {
    if (item.kind === 'topup') return t.operationTypeTopupLabel;
    if (item.kind === 'cashback') return t.operationTypeCashbackLabel;
    if (!item.order && item.transaction?.type === 'payment') {
      return t.operationTypePaymentLabel;
    }
    return item.order ? fuelFullLabel(item.order.fuelCode) : t.historyFilterRefuels;
  }

  function operationStatusInfo(item: UnifiedOperationItem): {
    label: string;
    isActive: boolean;
  } {
    if (item.order && item.order.stage !== 'completed') {
      return { label: t.operationStatusActive, isActive: true };
    }
    if (item.kind === 'topup' || item.kind === 'cashback') {
      return { label: t.operationStatusCredited, isActive: false };
    }
    return { label: t.operationStatusCompleted, isActive: false };
  }

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[var(--dz-ink)] sm:text-3xl">
            {t.historyTitle}
          </h1>
          <p className="mt-1 text-sm text-[var(--dz-ink-secondary)]">
            {t.historySubtitle}
          </p>
        </div>
        {personalCard && onGoToCards && (
          <button
            type="button"
            onClick={onGoToCards}
            className="dz-focus inline-flex items-center gap-2 rounded-xl border border-[var(--dz-border)] bg-[var(--dz-surface-tint)] px-3.5 py-2 text-xs font-bold text-[var(--dz-primary)] dark:text-[#60A5FA] hover:border-[var(--dz-primary)]"
          >
            <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="font-mono-tabular">
              Veltrix · {formatMoney(personalCard.balanceUzs)}
            </span>
          </button>
        )}
      </div>

      <GeolocationStatusBar
        driverLocation={driverLocation}
        locationMode={locationMode}
        selectedCity={selectedCity}
        geoPermission={geoPermission}
        gpsError={gpsError}
        gpsErrorCode={gpsErrorCode}
        locatingGps={locatingGps}
        onRetryGps={onToggleLiveGps ? () => onToggleLiveGps(true) : undefined}
        compact
        testId="history-geo-status-bar"
      />

      {/* Summary strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="dz-card-enter dz-stagger-1 dz-card-hover rounded-2xl border border-[var(--dz-border)] bg-[var(--dz-surface)] p-5">
          <div className="text-xs font-medium text-[var(--dz-ink-muted)]">
            {t.totalOrders}
          </div>
          <div className="mt-1.5 font-mono-tabular text-2xl font-bold text-[var(--dz-ink)]">
            {completedOrders.length}
          </div>
        </div>
        <div className="dz-card-enter dz-stagger-2 dz-card-hover rounded-2xl border border-[var(--dz-border)] bg-[var(--dz-surface)] p-5">
          <div className="text-xs font-medium text-[var(--dz-ink-muted)]">
            {t.totalMethane}
          </div>
          <div className="mt-1.5 font-mono-tabular text-2xl font-bold text-[var(--dz-primary)]">
            {totalGasM3.toFixed(2)} {t.unitM3}
          </div>
        </div>
        <div className="dz-card-enter dz-stagger-3 dz-card-hover rounded-2xl border border-[var(--dz-border)] bg-[var(--dz-surface)] p-5">
          <div className="text-xs font-medium text-[var(--dz-ink-muted)]">
            {t.totalPaid}
          </div>
          <div className="mt-1.5 font-mono-tabular text-2xl font-bold text-[var(--dz-ink)]">
            {formatMoney(totalSpent)}
          </div>
        </div>
      </div>

      {unifiedOperations.length === 0 ? (
        <div className="rounded-2xl border border-[var(--dz-border)] bg-[var(--dz-surface)] p-10 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--dz-surface-tint)] text-[var(--dz-primary)] dark:text-[#60A5FA]">
            <Receipt className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="mt-4 font-display text-lg font-bold text-[var(--dz-ink)]">
            {t.noOrdersTitle}
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-[var(--dz-ink-secondary)]">
            {t.noOrdersSubtitle}
          </p>
          <button
            type="button"
            onClick={onGoToFuel}
            className="dz-focus mt-5 inline-flex h-11 items-center gap-2 rounded-xl bg-[var(--dz-primary)] px-6 text-sm font-semibold text-white transition-colors hover:bg-[var(--dz-primary-hover)]"
          >
            <Fuel className="h-4 w-4" aria-hidden="true" />
            <span>{t.goToFueling}</span>
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Unified Filter Tabs & Search Bar */}
          <div className="flex flex-col gap-3 rounded-2xl border border-[var(--dz-border)] bg-[var(--dz-surface)] p-4 sm:flex-row sm:items-center sm:justify-between">
            <div
              role="group"
              aria-label={t.historyTitle}
              className="flex flex-wrap gap-1.5"
            >
              {(
                [
                  { id: 'all', label: t.historyFilterAll },
                  { id: 'refuels', label: t.historyFilterRefuels },
                  { id: 'topups', label: t.historyFilterTopups },
                  { id: 'cashback', label: t.historyFilterCashback },
                ] as { id: OperationFilterType; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  data-testid={`history-filter-${tab.id}`}
                  onClick={() => setFilterType(tab.id)}
                  className={`dz-focus inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                    filterType === tab.id
                      ? 'bg-[var(--dz-primary)] text-white'
                      : 'border border-[var(--dz-border)] bg-[var(--dz-surface-subtle)] text-[var(--dz-ink-secondary)] hover:border-[var(--dz-border-strong)] hover:text-[var(--dz-ink)]'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`rounded-md px-1.5 py-0.5 font-mono-tabular text-[10px] ${
                      filterType === tab.id
                        ? 'bg-white/20 text-white'
                        : 'bg-[var(--dz-surface)] text-[var(--dz-ink-muted)]'
                    }`}
                  >
                    {filterCounts[tab.id]}
                  </span>
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-72">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--dz-ink-muted)]"
                aria-hidden="true"
              />
              <input
                type="search"
                data-testid="history-search-input"
                aria-label={t.historySearchPlaceholder}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t.historySearchPlaceholder}
                className="dz-focus h-10 w-full rounded-xl border border-[var(--dz-border)] bg-[var(--dz-bg)] pl-9 pr-8 text-xs font-medium text-[var(--dz-ink)] placeholder:text-[var(--dz-ink-muted)]"
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label={t.closeAria}
                  onClick={() => setSearchQuery('')}
                  className="dz-focus absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-lg text-[var(--dz-ink-muted)] hover:text-[var(--dz-ink)]"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          {filteredOperations.length === 0 ? (
            <div
              data-testid="history-empty-filter"
              className="rounded-2xl border border-[var(--dz-border)] bg-[var(--dz-surface)] p-8 text-center"
            >
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--dz-surface-tint)] text-[var(--dz-primary)]">
                <Search className="h-5 w-5" aria-hidden="true" />
              </div>
              <h3 className="mt-3 font-display text-base font-bold text-[var(--dz-ink)]">
                {t.historyFilterEmptyTitle}
              </h3>
              <p className="mx-auto mt-1 max-w-md text-xs text-[var(--dz-ink-secondary)]">
                {t.historyFilterEmptySubtitle}
              </p>
              <button
                type="button"
                data-testid="history-reset-filters-btn"
                onClick={() => {
                  setFilterType('all');
                  setSearchQuery('');
                }}
                className="dz-focus mt-4 inline-flex h-10 items-center gap-1.5 rounded-xl bg-[var(--dz-primary)] px-4 text-xs font-semibold text-white hover:bg-[var(--dz-primary-hover)]"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t.resetFiltersBtn}</span>
              </button>
            </div>
          ) : (
            <div className="dz-section-enter dz-stagger-2 overflow-hidden rounded-2xl border border-[var(--dz-border)] bg-[var(--dz-surface)] shadow-[var(--dz-shadow-sm)]">
              {/* Mobile Compact Cards */}
              <div className="divide-y divide-[var(--dz-border)] md:hidden">
                {filteredOperations.map((item) => {
                  const dt = new Date(item.createdAt);
                  const dateLabel = dt.toLocaleDateString(dateLocale, {
                    day: '2-digit',
                    month: '2-digit',
                    year: 'numeric',
                  });
                  const order = item.order;
                  const statusInfo = operationStatusInfo(item);
                  return (
                    <div
                      key={item.id}
                      data-testid={`history-mobile-row-${item.id}`}
                      className="space-y-2.5 p-4"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5 font-mono-tabular text-xs font-bold text-[var(--dz-ink)]">
                            <span>{item.receiptCode || item.id} · {dateLabel}</span>
                            <span
                              className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                                statusInfo.isActive
                                  ? 'bg-[var(--dz-surface-tint)] text-[var(--dz-primary)]'
                                  : 'bg-[var(--dz-success-bg)] text-[var(--dz-success)]'
                              }`}
                            >
                              {statusInfo.label}
                            </span>
                          </div>
                          <div className="mt-0.5 truncate text-sm font-bold text-[var(--dz-ink)]">
                            {order
                              ? localizeStationName(order.stationId, order.stationName)
                              : item.stationName || item.title}
                          </div>
                          <div className="text-xs text-[var(--dz-ink-secondary)]">
                            {operationKindLabel(item)}
                            {order
                              ? ` · ${order.dispensedVolume.toFixed(2)} ${fuelUnit(order.fuelCode)}`
                              : ''}
                          </div>
                        </div>
                        <div className="text-right font-mono-tabular">
                          <div
                            className={`text-sm font-extrabold ${
                              item.direction === 'in'
                                ? 'text-[var(--dz-success)]'
                                : 'text-[var(--dz-primary)]'
                            }`}
                          >
                            {item.direction === 'in'
                              ? `+${formatMoney(item.amountUzs)}`
                              : formatMoney(item.amountUzs)}
                          </div>
                          {item.cashbackUzs && item.cashbackUzs > 0 ? (
                            <div className="text-[11px] font-semibold text-[var(--dz-success)]">
                              +{formatMoney(item.cashbackUzs)}
                            </div>
                          ) : null}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {order && onRepeatOrder && (
                          <button
                            type="button"
                            onClick={() => onRepeatOrder(order)}
                            className="dz-focus inline-flex items-center gap-1 rounded-lg bg-[var(--dz-primary)] px-3 py-1.5 text-xs font-semibold text-white"
                          >
                            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{t.repeatOrderShortBtn}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setSelectedOperation(item)}
                          className="dz-focus inline-flex items-center gap-1 rounded-lg border border-[var(--dz-border)] bg-[var(--dz-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--dz-primary)]"
                        >
                          <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{order ? t.receiptBtn : t.operationModalTitle}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop / Tablet Table */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-[var(--dz-border)] bg-[var(--dz-surface-subtle)] text-xs font-semibold text-[var(--dz-ink-secondary)]">
                      <th className="px-5 py-3.5">{t.historyColReceiptDate}</th>
                      <th className="px-5 py-3.5">{t.historyColStationBay}</th>
                      <th className="px-5 py-3.5">{t.historyColFuel}</th>
                      <th className="px-5 py-3.5 text-right">{t.historyColVolume}</th>
                      <th className="px-5 py-3.5 text-right">{t.historyColAmount}</th>
                      <th className="px-5 py-3.5">{t.historyColAttendant}</th>
                      <th className="px-5 py-3.5 text-right">{t.historyColAction}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--dz-border)]">
                    {filteredOperations.map((item) => {
                      const dt = new Date(item.createdAt);
                      const dateLabel = dt.toLocaleDateString(dateLocale, {
                        day: '2-digit',
                        month: '2-digit',
                        year: 'numeric',
                      });
                      const order = item.order;
                      const unitLabel = order ? fuelUnit(order.fuelCode) : '';
                      const statusInfo = operationStatusInfo(item);
                      return (
                        <tr
                          key={item.id}
                          data-testid={`history-operation-row-${item.id}`}
                          onClick={() => setSelectedOperation(item)}
                          className="cursor-pointer transition-colors hover:bg-[var(--dz-bg)]"
                        >
                          <td className="px-5 py-4">
                            <div className="font-mono-tabular text-xs font-bold text-[var(--dz-ink)]">
                              {item.receiptCode || item.id}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-mono-tabular text-xs text-[var(--dz-ink-muted)]">
                              <span>{dateLabel}</span>
                              <span
                                className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                                  statusInfo.isActive
                                    ? 'bg-[var(--dz-surface-tint)] text-[var(--dz-primary)]'
                                    : 'bg-[var(--dz-success-bg)] text-[var(--dz-success)]'
                                }`}
                              >
                                {statusInfo.label}
                              </span>
                            </div>
                          </td>
                          <td className="px-5 py-4">
                            <div className="font-semibold text-[var(--dz-ink)]">
                              {order
                                ? localizeStationName(order.stationId, order.stationName)
                                : item.stationName || item.title}
                            </div>
                            <div className="mt-0.5 text-xs text-[var(--dz-ink-muted)]">
                              {order
                                ? `${localizeCity(order.city)} · ${t.bayShortLabel}${order.bayNumber}`
                                : item.subtitle || 'Veltrix'}
                            </div>
                          </td>
                          <td className="px-5 py-4 font-medium text-[var(--dz-ink)]">
                            <span
                              className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-0.5 text-xs font-semibold ${
                                item.kind === 'topup'
                                  ? 'bg-[var(--dz-surface-tint)] text-[var(--dz-primary)] dark:text-[#60A5FA]'
                                  : item.kind === 'cashback'
                                    ? 'bg-[var(--dz-success-bg)] text-[var(--dz-success)]'
                                    : 'text-[var(--dz-ink)]'
                              }`}
                            >
                              {item.kind === 'topup' && (
                                <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
                              )}
                              {item.kind === 'cashback' && (
                                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                              )}
                              <span>{operationKindLabel(item)}</span>
                            </span>
                          </td>
                          <td className="px-5 py-4 text-right font-mono-tabular font-semibold text-[var(--dz-ink)]">
                            {order
                              ? `${order.dispensedVolume.toFixed(2)} ${unitLabel}`
                              : '—'}
                          </td>
                          <td
                            className={`px-5 py-4 text-right font-mono-tabular font-bold ${
                              item.direction === 'in'
                                ? 'text-[var(--dz-success)]'
                                : 'text-[var(--dz-primary)]'
                            }`}
                          >
                            <div>
                              {item.direction === 'in'
                                ? `+${formatMoney(item.amountUzs)}`
                                : formatMoney(item.amountUzs)}
                            </div>
                            {item.cashbackUzs && item.cashbackUzs > 0 ? (
                              <div className="mt-0.5 text-[11px] font-semibold text-[var(--dz-success)]">
                                +{formatMoney(item.cashbackUzs)}
                              </div>
                            ) : null}
                            {typeof item.balanceAfterUzs === 'number' && !order ? (
                              <div className="mt-0.5 text-[11px] font-medium text-[var(--dz-ink-muted)]">
                                {formatMoney(item.balanceAfterUzs)}
                              </div>
                            ) : null}
                          </td>
                          <td className="px-5 py-4 text-xs text-[var(--dz-ink-secondary)]">
                            {order
                              ? localizeAttendantName(order.attendant.id, order.attendant.name)
                              : 'Veltrix'}
                          </td>
                          <td
                            className="px-5 py-4 text-right"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                              {order && onRepeatOrder && (
                                <button
                                  type="button"
                                  data-testid={`repeat-order-btn-${order.id}`}
                                  onClick={() => onRepeatOrder(order)}
                                  className="dz-focus inline-flex items-center gap-1 rounded-lg bg-[var(--dz-primary)] px-2.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[var(--dz-primary-hover)] whitespace-nowrap"
                                >
                                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>{t.repeatOrderShortBtn}</span>
                                </button>
                              )}
                              <button
                                type="button"
                                data-testid={
                                  order
                                    ? `history-receipt-btn-${order.id}`
                                    : `history-operation-btn-${item.id}`
                                }
                                onClick={() => setSelectedOperation(item)}
                                className="dz-focus inline-flex items-center gap-1.5 rounded-lg border border-[var(--dz-border)] bg-[var(--dz-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--dz-primary)] hover:bg-[var(--dz-surface-tint)] whitespace-nowrap"
                              >
                                <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>{order ? t.receiptBtn : t.operationModalTitle}</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Fiscal receipt / Unified Operation Detail modal */}
      {selectedOperation && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="receipt-modal-title"
          data-testid="operation-detail-modal"
          className="dz-modal-backdrop fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/50 p-4 backdrop-blur-xs"
        >
          <div className="dz-modal-card w-full max-w-md space-y-3">
            <div className="flex items-center justify-between rounded-2xl border border-[var(--dz-border)] bg-[var(--dz-surface)] px-4 py-2.5 shadow-md">
              <h2
                id="receipt-modal-title"
                className="font-mono-tabular text-sm font-bold text-[var(--dz-ink)]"
              >
                {selectedOperation.order
                  ? `${t.receiptTitle} · ${selectedOperation.order.receiptCode}`
                  : `${t.operationModalTitle} · ${selectedOperation.receiptCode || selectedOperation.id}`}
              </h2>
              <button
                type="button"
                aria-label={t.historyCloseReceiptAria}
                onClick={() => setSelectedOperation(null)}
                className="dz-focus flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--dz-border)] text-[var(--dz-ink-secondary)] hover:bg-[var(--dz-surface-subtle)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {selectedOperation.order ? (
              <>
                <FiscalReceiptCard order={selectedOperation.order} />

                {onRepeatOrder && (
                  <button
                    type="button"
                    data-testid="modal-repeat-order-btn"
                    onClick={() => {
                      const target = selectedOperation.order!;
                      setSelectedOperation(null);
                      onRepeatOrder(target);
                    }}
                    className="dz-focus flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--dz-primary)] px-4 text-sm font-bold text-white transition-colors hover:bg-[var(--dz-primary-hover)]"
                  >
                    <RotateCcw className="h-4 w-4" aria-hidden="true" />
                    <span>{t.repeatOrderBtn}</span>
                  </button>
                )}
              </>
            ) : (
              <div className="rounded-2xl border border-[var(--dz-border)] bg-[var(--dz-surface)] p-6 shadow-xl">
                <div className="flex items-center justify-between gap-2 border-b border-[var(--dz-border)] pb-3">
                  <span className="font-display text-base font-bold text-[var(--dz-ink)]">
                    {operationKindLabel(selectedOperation)}
                  </span>
                  <span
                    className={`font-mono-tabular text-base font-extrabold ${
                      selectedOperation.direction === 'in'
                        ? 'text-[var(--dz-success)]'
                        : 'text-[var(--dz-primary)]'
                    }`}
                  >
                    {selectedOperation.direction === 'in'
                      ? `+${formatMoney(selectedOperation.amountUzs)}`
                      : `-${formatMoney(selectedOperation.amountUzs)}`}
                  </span>
                </div>
                <dl className="mt-4 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-[var(--dz-ink-secondary)]">ID</dt>
                    <dd className="font-mono-tabular font-semibold text-[var(--dz-ink)]">
                      {selectedOperation.id}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-[var(--dz-ink-secondary)]">{t.operationStatusLabel}</dt>
                    <dd>
                      <span
                        className={`rounded-md px-2 py-0.5 font-semibold ${
                          operationStatusInfo(selectedOperation).isActive
                            ? 'bg-[var(--dz-surface-tint)] text-[var(--dz-primary)]'
                            : 'bg-[var(--dz-success-bg)] text-[var(--dz-success)]'
                        }`}
                      >
                        {operationStatusInfo(selectedOperation).label}
                      </span>
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-[var(--dz-ink-secondary)]">{t.operationDateTimeLabel}</dt>
                    <dd className="font-mono-tabular font-medium text-[var(--dz-ink)]">
                      {new Date(selectedOperation.createdAt).toLocaleString(dateLocale, {
                        day: '2-digit',
                        month: '2-digit',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-[var(--dz-ink-secondary)]">{t.operationMethodLabel}</dt>
                    <dd className="font-mono-tabular font-semibold text-[var(--dz-ink)]">
                      {personalCard ? `Veltrix ·••• ${personalCard.last4}` : 'Veltrix'}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-[var(--dz-ink-secondary)]">{t.personalCardTxTitle}</dt>
                    <dd className="text-right font-semibold text-[var(--dz-ink)]">
                      {selectedOperation.stationName || selectedOperation.title}
                    </dd>
                  </div>
                  {typeof selectedOperation.balanceAfterUzs === 'number' && (
                    <div className="flex items-center justify-between gap-3 border-t border-[var(--dz-border)] pt-2.5">
                      <dt className="text-[var(--dz-ink-secondary)]">
                        {t.operationBalanceAfterLabel}
                      </dt>
                      <dd className="font-mono-tabular font-bold text-[var(--dz-primary)]">
                        {formatMoney(selectedOperation.balanceAfterUzs)}
                      </dd>
                    </div>
                  )}
                </dl>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
