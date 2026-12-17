import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Footprints,
  Fuel,
  Gauge,
  Receipt,
  ShieldCheck,
  Star,
  UserRoundCheck,
} from 'lucide-react';
import { advanceFuelOrder, rateFuelOrder } from '../api/client';
import { displayCardNetwork } from '../lib/dezagamiz';
import { useI18n } from '../lib/i18n';
import type { FuelOrder, OrderStage, SessionPayload } from '../types/dezagamiz';
import { FiscalReceiptCard } from './FiscalReceiptCard';

interface LiveFuelingTrackerProps {
  order: FuelOrder;
  onUpdateSession: (payload: SessionPayload) => void;
  onStartNewOrder: () => void;
}

export function LiveFuelingTracker({
  order,
  onUpdateSession,
  onStartNewOrder,
}: LiveFuelingTrackerProps) {
  const {
    t,
    formatMoney,
    fuelFullLabel,
    fuelUnit,
    fuelPressure,
    localizeCity,
    localizeStationName,
    localizeAttendantName,
    localizeShiftBadge,
    localizeCarModel,
  } = useI18n();
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [liveVolume, setLiveVolume] = useState(order.dispensedVolume);
  const [countdown, setCountdown] = useState(order.etaSeconds || 4);

  const isMethaneOrder = order.fuelCode === 'metan';

  const stageSteps: {
    id: OrderStage;
    title: string;
    subtitle: string;
  }[] = [
    {
      id: 'paid',
      title: t.trackerStage1Title,
      subtitle: isMethaneOrder ? t.trackerMetanPaidStatus : t.trackerStage1Sub,
    },
    {
      id: 'attendant_approaching',
      title: t.trackerStage2Title,
      subtitle: t.trackerStage2Sub,
    },
    {
      id: 'fueling',
      title: t.trackerStage3Title,
      subtitle: isMethaneOrder ? t.trackerMetanFuelingSub : t.trackerStage3Sub,
    },
    {
      id: 'completed',
      title: t.trackerStage4Title,
      subtitle: t.trackerStage4Sub,
    },
  ];

  const stageIndex = stageSteps.findIndex((s) => s.id === order.stage);
  const localizedFuelName = fuelFullLabel(order.fuelCode);
  const localizedUnit = fuelUnit(order.fuelCode);
  const pressure = fuelPressure(order.fuelCode);

  // Smooth real-time 0 -> target dispenser animation while fueling
  useEffect(() => {
    if (order.stage === 'fueling') {
      const target = Math.max(0, order.targetVolume);
      const prefersReduced =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      if (prefersReduced || target === 0) {
        setLiveVolume(target);
        return;
      }

      setLiveVolume(0);
      const durationMs = 3800;
      const startTs = performance.now();
      let rafId = 0;

      const step = (now: number) => {
        const elapsed = now - startTs;
        const tNorm = Math.min(1, elapsed / durationMs);
        // Smooth ease-out-cubic ramp
        const eased = 1 - Math.pow(1 - tNorm, 2.2);
        const current = Math.round(target * eased * 100) / 100;
        setLiveVolume(tNorm >= 1 ? target : current);
        if (tNorm < 1) {
          rafId = window.requestAnimationFrame(step);
        }
      };

      rafId = window.requestAnimationFrame(step);
      return () => window.cancelAnimationFrame(rafId);
    }
    if (order.stage === 'completed') {
      setLiveVolume(order.targetVolume);
    } else {
      setLiveVolume(0);
    }
  }, [order.id, order.stage, order.targetVolume]);

  // Countdown while attendant is approaching
  useEffect(() => {
    if (order.stage !== 'attendant_approaching') return;
    setCountdown(4);
    const timer = window.setInterval(() => {
      setCountdown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [order.stage, order.id]);

  // Automatic realistic stage progression so drivers don't have to click anything
  useEffect(() => {
    if (order.stage === 'completed') return;
    const delayMs =
      order.stage === 'paid'
        ? 2500
        : order.stage === 'attendant_approaching'
          ? 4200
          : 4400;

    const timeout = window.setTimeout(async () => {
      try {
        const updated = await advanceFuelOrder(order.id);
        onUpdateSession(updated);
      } catch {
        // Ignore transient errors
      }
    }, delayMs);

    return () => window.clearTimeout(timeout);
  }, [order.id, order.stage, onUpdateSession]);

  async function handleManualAdvance() {
    if (busy || order.stage === 'completed') return;
    setBusy(true);
    setActionError(null);
    try {
      const updated = await advanceFuelOrder(order.id);
      onUpdateSession(updated);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : t.errPaymentFailed,
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleRate(stars: number) {
    setBusy(true);
    setActionError(null);
    try {
      const updated = await rateFuelOrder(order.id, stars);
      onUpdateSession(updated);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : t.profileSaveBtnError,
      );
    } finally {
      setBusy(false);
    }
  }

  const progressPct =
    order.stage === 'completed'
      ? 100
      : order.targetVolume > 0
        ? Math.min(100, Math.round((liveVolume / order.targetVolume) * 100))
        : 0;

  const currentChargedUzs =
    order.stage === 'completed'
      ? order.amountUzs
      : order.stage === 'fueling'
        ? Math.min(order.amountUzs, Math.round(liveVolume * order.pricePerUnit))
        : 0;

  const simulatedFlowRatePerMin =
    order.stage === 'fueling'
      ? order.fuelCode === 'metan'
        ? 18.4
        : order.fuelCode === 'propan'
          ? 24.5
          : 34.0
      : 0;

  return (
    <div
      data-testid="live-fueling-tracker"
      data-stage={order.stage}
      className="dz-section-enter grid grid-cols-1 gap-6 lg:grid-cols-12"
    >
      {/* Main live dispenser & status column */}
      <section className="rounded-2xl border border-[var(--dz-border)] bg-[var(--dz-surface)] p-6 shadow-[var(--dz-shadow-card)] sm:p-8 lg:col-span-8">
        <ol
          data-testid="fueling-journey-stepper"
          className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-4"
        >
          {[
            { num: '01', label: t.fuelJourneyStep1, state: 'done' as const },
            { num: '02', label: t.fuelJourneyStep2, state: 'done' as const },
            {
              num: '03',
              label: t.fuelJourneyStep3,
              state: order.stage === 'completed' ? ('done' as const) : ('active' as const),
            },
            {
              num: '04',
              label: t.fuelJourneyStep4,
              state: order.stage === 'completed' ? ('done' as const) : ('pending' as const),
            },
          ].map((step) => (
            <li
              key={step.num}
              className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs transition-colors ${
                step.state === 'done'
                  ? 'border-[var(--dz-success)]/45 bg-[var(--dz-success-bg)]/65 text-[var(--dz-ink)]'
                  : step.state === 'active'
                    ? 'border-[var(--dz-primary)] bg-[var(--dz-surface-tint)] text-[var(--dz-ink)]'
                    : 'border-[var(--dz-border)] bg-[var(--dz-surface-subtle)] text-[var(--dz-ink-muted)]'
              }`}
            >
              <span
                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md font-mono-tabular text-[10px] font-bold ${
                  step.state === 'done'
                    ? 'bg-[var(--dz-success)] text-white'
                    : step.state === 'active'
                      ? 'bg-[var(--dz-primary)] text-white'
                      : 'bg-[var(--dz-surface)] text-[var(--dz-ink-muted)]'
                }`}
              >
                {step.state === 'done' ? (
                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                ) : (
                  step.num
                )}
              </span>
              <span className="min-w-0 truncate font-semibold">{step.label}</span>
            </li>
          ))}
        </ol>

        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--dz-border)] pb-5">
          <div>
            <div className="text-xs font-semibold text-[var(--dz-primary)]">
              {localizeStationName(order.stationId, order.stationName)} · {t.bayShortLabel}
              {order.bayNumber}
            </div>
            <h2 className="mt-1 font-display text-2xl font-bold text-[var(--dz-ink)] sm:text-3xl">
              {order.stage === 'paid' && t.trackerHeadlinePaid}
              {order.stage === 'attendant_approaching' &&
                t.trackerHeadlineApproaching}
              {order.stage === 'fueling' &&
                `${t.trackerHeadlineFuelingPrefix} ${localizedFuelName}`}
              {order.stage === 'completed' && t.trackerHeadlineCompleted}
            </h2>
            <p className="mt-1.5 text-sm text-[var(--dz-ink-secondary)]">
              {order.stage === 'paid' &&
                (isMethaneOrder ? t.trackerMetanPaidStatus : t.trackerDescPaid)}
              {order.stage === 'attendant_approaching' &&
                `${localizeAttendantName(order.attendant.id, order.attendant.name)} ${t.trackerDescApproachingSuffix} ${localizeCarModel(order.carModel)} (${order.plateNumber}).`}
              {order.stage === 'fueling' &&
                `${t.trackerDescFuelingMid} №${order.bayNumber}.`}
              {order.stage === 'completed' && t.trackerDescCompleted}
            </p>
          </div>

          <div className="text-left sm:text-right font-mono-tabular">
            <div className="text-xs text-[var(--dz-ink-muted)]">{t.receiptBtn}</div>
            <div className="text-sm font-bold text-[var(--dz-ink)]">
              {order.receiptCode}
            </div>
          </div>
        </div>

        {isMethaneOrder && order.stage !== 'completed' && (
          <div
            role="status"
            data-testid="metan-live-exit-status"
            className="dz-feedback-enter mt-5 flex items-start gap-3 rounded-2xl border border-amber-400/80 dark:border-amber-600/80 bg-amber-50 dark:bg-amber-950/60 px-4 py-3.5 text-sm font-bold text-amber-950 dark:text-amber-100"
          >
            <AlertTriangle
              className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400"
              aria-hidden="true"
            />
            <span>
              {order.stage === 'fueling'
                ? t.trackerMetanFuelingSub
                : t.trackerMetanPaidStatus}
            </span>
          </div>
        )}

        {/* 4-step visual timeline */}
        <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-4">
          {stageSteps.map((step, idx) => {
            const isDone = idx < stageIndex || order.stage === 'completed';
            const isCurrent = idx === stageIndex && order.stage !== 'completed';
            return (
              <div
                key={step.id}
                className={`rounded-xl border p-4 transition-colors duration-200 ${
                  isCurrent
                    ? 'border-[var(--dz-primary)] bg-[var(--dz-surface-tint)]'
                    : isDone
                      ? 'border-[var(--dz-success)]/35 bg-[var(--dz-success-bg)]'
                      : 'border-[var(--dz-border)] bg-[var(--dz-bg)]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-tabular text-xs font-bold text-[var(--dz-ink-secondary)]">
                    0{idx + 1}
                  </span>
                  {isDone ? (
                    <CheckCircle2
                      key="done"
                      className="dz-icon-pop h-4 w-4 text-[var(--dz-success)]"
                      aria-hidden="true"
                    />
                  ) : isCurrent ? (
                    <Clock
                      key="current"
                      className="dz-icon-pop h-4 w-4 text-[var(--dz-primary)]"
                      aria-hidden="true"
                    />
                  ) : null}
                </div>
                <div className="mt-2 text-sm font-semibold text-[var(--dz-ink)]">
                  {step.title}
                </div>
                <div className="mt-0.5 text-xs text-[var(--dz-ink-secondary)]">
                  {step.subtitle}
                </div>
              </div>
            );
          })}
        </div>

        {/* Digital Minimalist Dispenser Console */}
        <div
          data-testid="tracker-dispenser-card"
          className="mt-6 rounded-2xl border border-[var(--dz-border)] bg-[var(--dz-bg)] dark:bg-[#09090B] p-6 text-[var(--dz-ink)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2.5 text-xs font-semibold text-[var(--dz-ink-secondary)]">
              <Gauge className="h-4 w-4 text-[var(--dz-primary)] dark:text-[#60A5FA]" aria-hidden="true" />
              <span>
                {t.bayShortLabel}
                {order.bayNumber} · {localizedFuelName}
                {pressure ? ` · ${pressure}` : ''}
              </span>
            </div>
            <div className="text-right font-mono-tabular text-xs text-[var(--dz-ink-secondary)]">
              <div data-testid="tracker-locked-tariff">
                {t.trackerTariffLabel}: {formatMoney(order.pricePerUnit)} / {localizedUnit}
              </div>
              <div
                data-testid="tracker-price-locked-note"
                className="mt-0.5 font-sans text-[11px] font-medium text-[#15803D] dark:text-[#4ADE80]"
              >
                {t.priceLockedForOrderNote}
              </div>
            </div>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-3">
            <div>
              <div className="text-xs text-[var(--dz-ink-muted)]">{t.trackerVolumeFilledLabel}</div>
              <div
                data-testid="dispensed-volume"
                className="mt-1 font-mono-tabular text-3xl font-bold text-[var(--dz-ink)]"
              >
                {liveVolume.toFixed(2)} {localizedUnit}
              </div>
              <div className="mt-1 font-mono-tabular text-xs text-[var(--dz-ink-secondary)]">
                {t.trackerGoalLabel}: {order.targetVolume.toFixed(2)} {localizedUnit}
              </div>
            </div>

            <div>
              <div className="text-xs text-[var(--dz-ink-muted)]">{t.trackerPaidFromCardLabel}</div>
              <div
                data-testid="live-charged-amount"
                className="mt-1 font-mono-tabular text-3xl font-bold text-[var(--dz-ink)]"
              >
                {formatMoney(
                  order.stage === 'fueling' || order.stage === 'completed'
                    ? currentChargedUzs
                    : order.amountUzs,
                )}
              </div>
              <div className="mt-1 font-mono-tabular text-xs text-[var(--dz-ink-secondary)]">
                {displayCardNetwork(order.cardNetwork)} · {order.cardMasked}
              </div>
            </div>

            <div className="flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-[var(--dz-ink-muted)]">{t.trackerStatusLabel}</span>
                {order.stage === 'fueling' && (
                  <span
                    data-testid="live-flow-rate"
                    className="rounded-md border border-[var(--dz-border)] bg-[var(--dz-surface)] px-2 py-0.5 font-mono-tabular text-[11px] font-semibold text-[var(--dz-ink)]"
                  >
                    {simulatedFlowRatePerMin.toFixed(1)} {localizedUnit}/{t.unitMinShort}
                  </span>
                )}
              </div>
              <div className="mt-1 text-lg font-bold text-[var(--dz-ink)]">
                {order.stage === 'paid' && t.trackerStatusPaid}
                {order.stage === 'attendant_approaching' &&
                  `${t.trackerStatusEtaPrefix}${countdown} ${t.trackerStatusEtaSec}`}
                {order.stage === 'fueling' &&
                  `${t.trackerStatusFuelingPrefix} · ${progressPct}%`}
                {order.stage === 'completed' && t.trackerStatusDone}
              </div>
              <div
                data-testid="live-progress-bar"
                className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[var(--dz-border)]"
              >
                <div
                  className="h-full rounded-full bg-[var(--dz-primary)] transition-[width] duration-150 ease-out"
                  style={{
                    width: `${
                      order.stage === 'paid'
                        ? 12
                        : order.stage === 'attendant_approaching'
                          ? 25
                          : progressPct
                    }%`,
                  }}
                />
              </div>
              {order.stage === 'fueling' && (
                <div className="mt-1.5 flex items-center gap-1.5 text-[11px] font-medium text-zinc-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#16A34A] animate-pulse" />
                  <span>{t.trackerDispensingLive}</span>
                </div>
              )}
            </div>
          </div>
        </div>

        {actionError && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-[#F5C2C2] dark:border-[#7A2830] bg-[var(--dz-danger-bg)] px-4 py-2.5 text-xs font-medium text-[var(--dz-danger)]"
          >
            {actionError}
          </div>
        )}

        {/* Action footer */}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
          {order.stage !== 'completed' ? (
            <>
              <div className="flex items-center gap-2 text-xs text-[var(--dz-ink-secondary)]">
                {order.fuelCode === 'metan' ? (
                  <>
                    <AlertTriangle
                      className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400"
                      aria-hidden="true"
                    />
                    <span className="font-semibold text-amber-900 dark:text-amber-200">
                      {t.trackerExitForMetanHint}
                    </span>
                  </>
                ) : (
                  <>
                    <ShieldCheck
                      className="h-4 w-4 shrink-0 text-[var(--dz-primary)]"
                      aria-hidden="true"
                    />
                    <span>{t.trackerStayInsideHint}</span>
                  </>
                )}
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={handleManualAdvance}
                className="dz-focus inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--dz-primary)] bg-[var(--dz-surface-tint)] px-5 py-2.5 text-sm font-semibold text-[var(--dz-primary)] dark:text-[#60A5FA] transition-colors hover:bg-[var(--dz-surface-subtle)] disabled:opacity-60"
              >
                <span>
                  {order.stage === 'paid' && t.trackerBtnAtCar}
                  {order.stage === 'attendant_approaching' && t.trackerBtnStartFuel}
                  {order.stage === 'fueling' && t.trackerBtnFinishFuel}
                </span>
              </button>
            </>
          ) : (
            <div className="flex w-full flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-sm font-semibold text-[var(--dz-ink)]">
                  {t.trackerRateLabel} ({localizeAttendantName(order.attendant.id, order.attendant.name)})
                </div>
                <div className="mt-2 flex items-center gap-1.5">
                  {[1, 2, 3, 4, 5].map((star) => {
                    const active = (order.rating || 0) >= star;
                    return (
                      <button
                        key={star}
                        type="button"
                        aria-label={`${t.trackerRateAriaPrefix} ${star} / 5`}
                        onClick={() => handleRate(star)}
                        className={`dz-focus flex h-10 w-10 items-center justify-center rounded-xl border transition-colors duration-150 ${
                          active
                            ? 'border-[var(--dz-primary)] bg-[var(--dz-primary)] text-white'
                            : 'border-[var(--dz-border)] bg-[var(--dz-surface)] text-[var(--dz-ink-muted)] hover:border-[var(--dz-primary)]'
                        }`}
                      >
                        <Star
                          key={active ? `star-on-${star}` : `star-off-${star}`}
                          className={active ? 'dz-icon-pop h-4 w-4' : 'h-4 w-4'}
                          fill={active ? 'currentColor' : 'none'}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="button"
                onClick={onStartNewOrder}
                className="dz-focus group inline-flex h-12 items-center gap-2 rounded-xl bg-[var(--dz-primary)] px-6 text-sm font-semibold text-white transition-colors hover:bg-[var(--dz-primary-hover)]"
              >
                <Fuel className="h-4 w-4" aria-hidden="true" />
                <span>{t.trackerNewOrderBtn}</span>
              </button>
            </div>
          )}
        </div>

        {order.stage === 'completed' && (
          <div className="dz-panel-enter mt-6">
            <FiscalReceiptCard order={order} compact />
          </div>
        )}
      </section>

      {/* Right column: Attendant & Vehicle Identification Card */}
      <aside className="flex flex-col gap-6 lg:col-span-4">
        <div className="rounded-2xl border border-[var(--dz-border)] bg-[var(--dz-surface)] p-6 shadow-[var(--dz-shadow-sm)]">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-base font-bold text-[var(--dz-ink)]">
              {t.trackerAttendantCardTitle}
            </h3>
            <span className="font-mono-tabular text-xs font-semibold text-[var(--dz-primary)]">
              ★ {order.attendant.rating.toFixed(1)}
            </span>
          </div>

          <div className="mt-4 flex items-center gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-[var(--dz-primary)] text-white">
              <UserRoundCheck className="h-7 w-7" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="truncate text-base font-bold text-[var(--dz-ink)]">
                {localizeAttendantName(order.attendant.id, order.attendant.name)}
              </div>
              <div className="mt-0.5 text-xs text-[var(--dz-ink-secondary)]">
                {localizeShiftBadge(order.attendant.id, order.attendant.shiftBadge)}
              </div>
              <div className="mt-1 text-xs text-[var(--dz-ink-muted)]">
                {t.trackerExperiencePrefix} {order.attendant.experienceYears}{' '}
                {t.trackerExperienceUnit} · {t.trackerUniformLabel}
              </div>
            </div>
          </div>

          <div className="mt-5 rounded-xl bg-[var(--dz-surface-subtle)] p-4 text-xs leading-relaxed text-[var(--dz-ink-secondary)]">
            <div className="flex items-center gap-2 font-semibold text-[var(--dz-ink)]">
              <Footprints className="h-4 w-4 text-[var(--dz-primary)]" aria-hidden="true" />
              <span>
                {order.stage === 'paid' && t.trackerRolePaid}
                {order.stage === 'attendant_approaching' && t.trackerRoleApproaching}
                {order.stage === 'fueling' && t.trackerRoleFueling}
                {order.stage === 'completed' && t.trackerRoleCompleted}
              </span>
            </div>
            <p className="mt-1.5">
              {t.trackerCarVerifyPrefix} №{order.bayNumber}:{' '}
              <strong className="text-[var(--dz-ink)]">
                {localizeCarModel(order.carModel)} · {order.plateNumber}
              </strong>
              .
            </p>
          </div>
        </div>

        <div className="rounded-2xl border border-[var(--dz-border)] bg-[var(--dz-surface)] p-6 shadow-[var(--dz-shadow-sm)]">
          <div className="flex items-center gap-2 text-sm font-bold text-[var(--dz-ink)]">
            <Receipt className="h-4 w-4 text-[var(--dz-primary)]" aria-hidden="true" />
            <span>{t.trackerPaymentDetailsTitle}</span>
          </div>
          <dl className="mt-4 space-y-2.5 text-sm">
            <div className="flex items-center justify-between gap-4">
              <dt className="text-[var(--dz-ink-secondary)]">{t.trackerDetailStation}</dt>
              <dd className="text-right font-medium text-[var(--dz-ink)]">
                {localizeCity(order.city)}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <dt className="text-[var(--dz-ink-secondary)]">{t.trackerDetailBay}</dt>
              <dd className="font-mono-tabular font-semibold text-[var(--dz-ink)]">
                №{order.bayNumber}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <dt className="text-[var(--dz-ink-secondary)]">{t.trackerDetailFuel}</dt>
              <dd className="font-semibold text-[var(--dz-ink)]">
                {localizedFuelName}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <dt className="text-[var(--dz-ink-secondary)]">{t.trackerDetailCard}</dt>
              <dd className="font-mono-tabular font-medium text-[var(--dz-ink)]">
                {displayCardNetwork(order.cardNetwork)} ·••• {order.cardMasked.slice(-4)}
              </dd>
            </div>
            {order.cashbackUzs && order.cashbackUzs > 0 ? (
              <div className="flex items-center justify-between gap-4">
                <dt className="text-[var(--dz-ink-secondary)]">{t.trackerDetailCashback}</dt>
                <dd className="font-mono-tabular font-semibold text-[var(--dz-success)]">
                  +{formatMoney(order.cashbackUzs)}
                </dd>
              </div>
            ) : null}
            <div className="flex items-center justify-between gap-4 border-t border-[var(--dz-border)] pt-2.5">
              <dt className="font-semibold text-[var(--dz-ink)]">{t.trackerDetailTotal}</dt>
              <dd className="font-mono-tabular text-base font-bold text-[var(--dz-primary)]">
                {formatMoney(order.amountUzs)}
              </dd>
            </div>
          </dl>
        </div>
      </aside>
    </div>
  );
}
