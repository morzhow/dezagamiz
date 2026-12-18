import { useMemo } from 'react';
import {
  CarFront,
  CreditCard,
  Fuel,
  MapPin,
  Receipt,
  Sparkles,
  Star,
  User,
  Wallet,
} from 'lucide-react';
import {
  ALL_FUEL_CODES,
  formatDistanceShort,
  getEffectiveQueueLevel,
  haversineDistanceKm,
  isFuelEnabledOnStation,
  type RepeatOrderDraft,
} from '../lib/dezagamiz';
import { useI18n } from '../lib/i18n';
import type {
  AppView,
  DriverUser,
  FuelCode,
  FuelOrder,
  FuelStation,
  GeoPermissionState,
  GpsErrorCode,
  LatLngPoint,
  LocationSourceMode,
  MarketPricingMode,
  SessionPayload,
  StationCityFilter,
} from '../types/dezagamiz';
import { AssistantAndMusicView } from './AssistantAndMusicView';
import { FuelingWorkspace } from './FuelingWorkspace';
import { HistoryLedger } from './HistoryLedger';
import { PersonalCardWalletPanel } from './ProfileAndCards';

export type PurchaseSubTab = 'pay' | 'wallet' | 'history' | 'services';

interface PurchaseServicesHubProps {
  subTab: PurchaseSubTab;
  onChangeSubTab: (tab: PurchaseSubTab) => void;
  user: DriverUser;
  isGuest?: boolean;
  onUpgradeFromGuest?: () => void;
  onUpdateSession: (payload: SessionPayload) => void;
  stations: FuelStation[];
  selectedStationId: string;
  onSelectStationId: (id: string) => void;
  activeOrder: FuelOrder | null;
  orders: FuelOrder[];
  recentOrders: FuelOrder[];
  favoriteIds: string[];
  onToggleFavorite: (stationId: string) => void;
  mapsApiKey?: string;
  driverLocation?: LatLngPoint | null;
  locationMode?: LocationSourceMode;
  selectedCity?: StationCityFilter;
  cityCenterNonce?: number;
  geoPermission?: GeoPermissionState;
  locatingGps?: boolean;
  liveGpsActive?: boolean;
  gpsError?: string | null;
  gpsErrorCode?: GpsErrorCode | null;
  onToggleLiveGps?: (enable?: boolean) => void;
  onSelectCity?: (city: StationCityFilter) => void;
  onStationsResolved?: (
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
  onOriginSelected?: (point: LatLngPoint) => void;
  onQuotaExceeded?: () => void;
  showRouteMap?: boolean;
  onToggleRouteMap?: (show: boolean) => void;
  requestedFuel?: FuelCode | null;
  onClearRequestedFuel?: () => void;
  onOpenStationsMap?: (fuelCode?: FuelCode) => void;
  onSelectStationFromAssistant: (
    stationId: string,
    fuelCode?: FuelCode,
    navigateTo?: 'fuel' | 'stations',
  ) => void;
  onNavigateView: (view: AppView) => void;
  onOpenProfile: () => void;
  externalVehicleNotice?: string | null;
  onDismissExternalVehicleNotice?: () => void;
  repeatOrderDraft?: RepeatOrderDraft | null;
  onClearRepeatOrderDraft?: () => void;
  onRepeatOrder: (order: FuelOrder) => void;
  stationsLoading?: boolean;
  stationsError?: string | null;
  onRetryStations?: () => void;
  guestExpiresAt?: string | null;
  marketMode?: MarketPricingMode;
  lastPriceUpdateAt?: number;
}

export function PurchaseServicesHub({
  subTab,
  onChangeSubTab,
  user,
  isGuest = false,
  onUpgradeFromGuest,
  onUpdateSession,
  stations,
  selectedStationId,
  onSelectStationId,
  activeOrder,
  orders,
  recentOrders,
  favoriteIds,
  onToggleFavorite,
  mapsApiKey,
  driverLocation = null,
  locationMode = 'city',
  selectedCity = 'all',
  cityCenterNonce,
  geoPermission = 'unknown',
  locatingGps = false,
  liveGpsActive = false,
  gpsError = null,
  gpsErrorCode = null,
  onToggleLiveGps,
  onSelectCity,
  onStationsResolved,
  onOriginSelected,
  onQuotaExceeded,
  showRouteMap = false,
  onToggleRouteMap,
  requestedFuel = null,
  onClearRequestedFuel,
  onOpenStationsMap,
  onSelectStationFromAssistant,
  onNavigateView,
  onOpenProfile,
  externalVehicleNotice,
  onDismissExternalVehicleNotice,
  repeatOrderDraft,
  onClearRepeatOrderDraft,
  onRepeatOrder,
  stationsLoading,
  stationsError,
  onRetryStations,
  guestExpiresAt,
  marketMode,
  lastPriceUpdateAt,
}: PurchaseServicesHubProps) {
  const {
    t,
    lang,
    formatMoney,
    fuelShortLabel,
    localizeStationName,
    localizeStationAddress,
    localizeCity,
    localizeCarModel,
  } = useI18n();

  const favoriteStations = useMemo(
    () =>
      favoriteIds
        .map((id) => stations.find((st) => st.id === id))
        .filter((st): st is FuelStation => Boolean(st)),
    [favoriteIds, stations],
  );

  const selectedStation = useMemo(
    () => stations.find((s) => s.id === selectedStationId) || stations[0],
    [stations, selectedStationId],
  );

  const personalCard = user.personalCard || null;

  const subTabs: {
    id: PurchaseSubTab;
    label: string;
    icon: typeof Fuel;
    badge?: string;
    testId: string;
  }[] = [
    {
      id: 'pay',
      label: t.serviceTabPay,
      icon: Fuel,
      testId: 'hub-tab-pay',
    },
    {
      id: 'wallet',
      label: t.serviceTabWallet,
      icon: Wallet,
      badge: personalCard ? formatMoney(personalCard.balanceUzs) : undefined,
      testId: 'hub-tab-wallet',
    },
    {
      id: 'history',
      label: t.serviceTabHistory,
      icon: Receipt,
      badge: orders.length > 0 ? String(orders.length) : undefined,
      testId: 'hub-tab-history',
    },
    {
      id: 'services',
      label: t.serviceTabFavoritesAndMore,
      icon: Sparkles,
      badge:
        favoriteStations.length > 0 ? String(favoriteStations.length) : undefined,
      testId: 'hub-tab-services',
    },
  ];

  return (
    <div data-testid="purchase-services-hub" className="space-y-6">
      <section className="rounded-3xl border border-[var(--dz-border)] bg-[var(--dz-surface)] p-5 shadow-[var(--dz-shadow-sm)] sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <h1 className="font-display text-xl font-bold tracking-tight text-[var(--dz-ink)] sm:text-2xl">
              {t.hubTitle}
            </h1>
            <p className="mt-1 text-xs leading-relaxed text-[var(--dz-ink-secondary)] sm:text-sm">
              {t.hubSubtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onChangeSubTab('wallet')}
              className="dz-focus inline-flex items-center gap-2 rounded-xl border border-[var(--dz-border)] bg-[var(--dz-surface-subtle)] px-3 py-2 text-xs font-semibold text-[var(--dz-ink)] transition-colors hover:border-[var(--dz-primary)] whitespace-nowrap"
            >
              <CreditCard
                className="h-3.5 w-3.5 shrink-0 text-[var(--dz-primary)]"
                aria-hidden="true"
              />
              {personalCard ? (
                <span className="font-mono-tabular tabular-nums">
                  {formatMoney(personalCard.balanceUzs)}
                </span>
              ) : (
                <span>{t.personalCardIssuing.replace('...', '')}</span>
              )}
            </button>

            <button
              type="button"
              onClick={onOpenProfile}
              className="dz-focus inline-flex items-center gap-2 rounded-xl border border-[var(--dz-border)] bg-[var(--dz-surface-subtle)] px-3 py-2 text-xs font-semibold text-[var(--dz-ink)] transition-colors hover:border-[var(--dz-primary)] whitespace-nowrap"
            >
              <CarFront
                className="h-3.5 w-3.5 shrink-0 text-[var(--dz-primary)]"
                aria-hidden="true"
              />
              <span className="truncate max-w-[140px]">
                {localizeCarModel(user.carModel)}
              </span>
              <span className="text-[var(--dz-ink-muted)]">·</span>
              <User className="h-3.5 w-3.5 shrink-0 text-[var(--dz-ink-muted)]" aria-hidden="true" />
            </button>

            {selectedStation && (
              <button
                type="button"
                onClick={() => onNavigateView('stations')}
                className="dz-focus inline-flex items-center gap-1.5 rounded-xl border border-[var(--dz-border)] bg-[var(--dz-surface)] px-3 py-2 text-xs font-semibold text-[var(--dz-ink-secondary)] transition-colors hover:border-[var(--dz-primary)] hover:text-[var(--dz-primary)] whitespace-nowrap"
              >
                <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="max-w-[160px] truncate">
                  {localizeStationName(selectedStation.id, selectedStation.name)}
                </span>
              </button>
            )}
          </div>
        </div>

        <div
          role="tablist"
          aria-label={t.hubTitle}
          className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4"
        >
          {subTabs.map((tab) => {
            const Icon = tab.icon;
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={tab.testId}
                onClick={() => onChangeSubTab(tab.id)}
                className={`dz-focus flex items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 text-left text-xs font-semibold transition-all sm:text-[13px] ${
                  active
                    ? 'border-[var(--dz-primary)] bg-[var(--dz-primary)] text-white shadow-sm'
                    : 'border-[var(--dz-border)] bg-[var(--dz-surface-subtle)] text-[var(--dz-ink-secondary)] hover:border-[var(--dz-primary)]/50 hover:text-[var(--dz-ink)]'
                }`}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="truncate whitespace-nowrap">{tab.label}</span>
                </span>
                {tab.badge && (
                  <span
                    className={`shrink-0 rounded-lg px-1.5 py-0.5 font-mono-tabular tabular-nums text-[10px] font-bold whitespace-nowrap ${
                      active
                        ? 'bg-white/20 text-white'
                        : 'bg-[var(--dz-surface)] text-[var(--dz-ink-secondary)]'
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {subTab === 'pay' && (
        <FuelingWorkspace
          user={user}
          stations={stations}
          selectedStationId={selectedStationId}
          onSelectStationId={onSelectStationId}
          activeOrder={activeOrder}
          onUpdateSession={onUpdateSession}
          onGoToCards={() => onChangeSubTab('wallet')}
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
          onToggleLiveGps={onToggleLiveGps}
          onSelectCity={onSelectCity}
          onStationsResolved={onStationsResolved}
          onOriginSelected={onOriginSelected}
          onQuotaExceeded={onQuotaExceeded}
          showRouteMap={showRouteMap}
          onToggleRouteMap={onToggleRouteMap}
          requestedFuel={requestedFuel}
          onClearRequestedFuel={onClearRequestedFuel}
          onOpenStationsMap={onOpenStationsMap}
          onOpenAssistant={() => onChangeSubTab('services')}
          externalVehicleNotice={externalVehicleNotice}
          onDismissExternalVehicleNotice={onDismissExternalVehicleNotice}
          repeatOrderDraft={repeatOrderDraft}
          onClearRepeatOrderDraft={onClearRepeatOrderDraft}
          recentOrders={recentOrders}
          onRepeatOrder={onRepeatOrder}
          stationsLoading={stationsLoading}
          stationsError={stationsError}
          onRetryStations={onRetryStations}
          isGuest={isGuest}
          guestExpiresAt={guestExpiresAt}
          onUpgradeFromGuest={onUpgradeFromGuest}
          marketMode={marketMode}
          lastPriceUpdateAt={lastPriceUpdateAt}
        />
      )}

      {subTab === 'wallet' && (
        <PersonalCardWalletPanel
          user={user}
          isGuest={isGuest}
          onUpgradeFromGuest={onUpgradeFromGuest}
          onUpdateSession={onUpdateSession}
        />
      )}

      {subTab === 'history' && (
        <HistoryLedger
          orders={orders}
          personalCard={user.personalCard}
          driverLocation={driverLocation}
          locationMode={locationMode}
          selectedCity={selectedCity}
          geoPermission={geoPermission}
          gpsError={gpsError}
          gpsErrorCode={gpsErrorCode}
          locatingGps={locatingGps}
          onToggleLiveGps={onToggleLiveGps}
          onGoToFuel={() => onChangeSubTab('pay')}
          onGoToCards={() => onChangeSubTab('wallet')}
          onRepeatOrder={onRepeatOrder}
        />
      )}

      {subTab === 'services' && (
        <div className="space-y-6">
          <section
            data-testid="hub-favorites-section"
            className="rounded-3xl border border-[var(--dz-border)] bg-[var(--dz-surface)] p-5 shadow-[var(--dz-shadow-sm)] sm:p-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <Star
                    className="h-4 w-4 text-amber-500 fill-amber-400"
                    aria-hidden="true"
                  />
                  <h2 className="font-display text-base font-bold text-[var(--dz-ink)] sm:text-lg">
                    {t.favoritesHubTitle}
                  </h2>
                </div>
                <p className="mt-0.5 text-xs text-[var(--dz-ink-secondary)]">
                  {t.favoritesHubSubtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigateView('stations')}
                className="dz-focus inline-flex items-center gap-1.5 rounded-xl border border-[var(--dz-border)] bg-[var(--dz-surface-subtle)] px-3 py-1.5 text-xs font-semibold text-[var(--dz-ink)] hover:border-[var(--dz-primary)] hover:text-[var(--dz-primary)] whitespace-nowrap"
              >
                <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t.navStations}</span>
              </button>
            </div>

            {favoriteStations.length === 0 ? (
              <div
                data-testid="hub-favorites-empty"
                className="mt-4 rounded-2xl border border-dashed border-[var(--dz-border)] bg-[var(--dz-surface-subtle)] p-5 text-center"
              >
                <Star
                  className="mx-auto h-5 w-5 text-amber-500"
                  aria-hidden="true"
                />
                <p className="mt-2 text-xs text-[var(--dz-ink-secondary)]">
                  {t.favoritesHubEmpty}
                </p>
                <button
                  type="button"
                  onClick={() => onNavigateView('stations')}
                  className="dz-focus mt-3 inline-flex items-center gap-1.5 rounded-xl bg-[var(--dz-primary)] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[var(--dz-primary-hover)] whitespace-nowrap"
                >
                  <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t.navStations}</span>
                </button>
              </div>
            ) : (
              <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {favoriteStations.map((st) => {
                  const queue = getEffectiveQueueLevel(st);
                  const hasCoords =
                    typeof st.lat === 'number' && typeof st.lng === 'number';
                  const distKm =
                    driverLocation && hasCoords
                      ? haversineDistanceKm(driverLocation, {
                          lat: st.lat!,
                          lng: st.lng!,
                        })
                      : null;
                  const availableCodes = ALL_FUEL_CODES.filter((code) =>
                    isFuelEnabledOnStation(st, code),
                  );
                  return (
                    <div
                      key={st.id}
                      data-testid={`hub-favorite-card-${st.id}`}
                      className="flex flex-col justify-between rounded-2xl border border-[var(--dz-border)] bg-[var(--dz-surface-subtle)] p-4"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h3 className="truncate text-sm font-bold text-[var(--dz-ink)]">
                              {localizeStationName(st.id, st.name)}
                            </h3>
                            <p className="mt-0.5 text-[11px] text-[var(--dz-ink-secondary)]">
                              {localizeCity(st.city)} ·{' '}
                              {localizeStationAddress(st.id, st.address)}
                              {distKm !== null
                                ? ` · ${formatDistanceShort(distKm, lang)}`
                                : ''}
                            </p>
                          </div>
                          <button
                            type="button"
                            aria-label={t.favoriteRemoveAria}
                            onClick={() => onToggleFavorite(st.id)}
                            className="dz-focus flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-amber-300/60 bg-amber-50 text-amber-500 dark:border-amber-700/60 dark:bg-amber-950/30"
                          >
                            <Star className="h-4 w-4 fill-amber-400" aria-hidden="true" />
                          </button>
                        </div>

                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                              st.operationalStatus === 'maintenance'
                                ? 'bg-red-100 text-red-700 dark:bg-red-950/40 dark:text-red-300'
                                : queue === 'low'
                                  ? 'bg-[var(--dz-success-bg)] text-[var(--dz-success)]'
                                  : 'bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300'
                            }`}
                          >
                            {st.operationalStatus === 'maintenance'
                              ? t.stationStatusMaint
                              : queue === 'low'
                                ? t.queueLowLabel
                                : queue === 'medium'
                                  ? t.queueMediumLabel
                                  : t.queueHighLabel}
                          </span>
                          {hasCoords && (
                            <span className="font-mono-tabular text-[10px] text-[var(--dz-ink-muted)]">
                              {st.lat!.toFixed(4)}, {st.lng!.toFixed(4)}
                            </span>
                          )}
                        </div>

                        <div className="mt-3 grid grid-cols-3 gap-1.5">
                          {availableCodes.slice(0, 6).map((code) => (
                            <div
                              key={code}
                              className="rounded-lg border border-[var(--dz-border)] bg-[var(--dz-surface)] px-2 py-1"
                            >
                              <div className="text-[10px] font-medium text-[var(--dz-ink-muted)]">
                                {fuelShortLabel(code)}
                              </div>
                              <div className="font-mono-tabular tabular-nums text-[11px] font-bold text-[var(--dz-ink)]">
                                {formatMoney(st.prices[code] ?? 0)}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="mt-3 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            onSelectStationId(st.id);
                            onChangeSubTab('pay');
                          }}
                          className="dz-focus flex-1 rounded-xl bg-[var(--dz-primary)] px-3 py-2 text-xs font-semibold text-white hover:bg-[var(--dz-primary-hover)] whitespace-nowrap"
                        >
                          {t.favoritesSelectForPayBtn}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onSelectStationFromAssistant(st.id, undefined, 'stations')
                          }
                          className="dz-focus rounded-xl border border-[var(--dz-border)] bg-[var(--dz-surface)] px-3 py-2 text-xs font-semibold text-[var(--dz-ink)] hover:border-[var(--dz-primary)] whitespace-nowrap"
                        >
                          {t.assistantActionOpenStation}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <AssistantAndMusicView
            user={user}
            orders={orders}
            activeOrder={activeOrder}
            stations={stations}
            geoPermission={geoPermission}
            locationMode={locationMode}
            gpsError={gpsError}
            gpsErrorCode={gpsErrorCode}
            locatingGps={locatingGps}
            selectedStationId={selectedStationId}
            selectedCity={selectedCity}
            driverLocation={driverLocation}
            onSelectStationFromAssistant={onSelectStationFromAssistant}
            onNavigateView={onNavigateView}
            onToggleLiveGps={onToggleLiveGps}
          />
        </div>
      )}
    </div>
  );
}
