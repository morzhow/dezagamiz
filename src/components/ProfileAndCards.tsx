import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  CarFront,
  Check,
  CreditCard,
  Globe,
  Lock,
  LogOut,
  Palette,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Unlock,
  Wallet,
  X,
} from 'lucide-react';
import {
  addDriverVehicle,
  addLinkedCard,
  deleteDriverVehicle,
  deleteLinkedCard,
  issuePersonalCard,
  setDefaultCard,
  setDefaultVehicle,
  togglePersonalCardFreeze,
  topUpPersonalCard,
  updateDriverProfile,
  updatePersonalCardDesign,
} from '../api/client';
import {
  ALL_FUEL_CODES,
  canDeleteLinkedCard,
  CAR_MODEL_SUGGESTIONS,
  detectCardNetwork,
  displayCardNetwork,
  filterPersonalCardTransactions,
  formatCardNumberInput,
  formatExpiryInput,
  formatUzbekPhone,
  getDriverVehicles,
  getVehicleFuelProfile,
  normalizeUzbekPlate,
  PERSONAL_CARD_CASHBACK_RATE,
  validateCardExpiry,
  validateCardNumber,
  validatePersonalCardTopUp,
  validateUzbekPhone,
  validateUzbekPlate,
} from '../lib/dezagamiz';
import {
  translateCarModel,
  translatePersonName,
  useI18n,
} from '../lib/i18n';
import { useTheme } from '../lib/theme';
import type {
  DriverUser,
  FuelCode,
  OperationFilterType,
  PersonalCardStyle,
  PersonalCardTier,
  PersonalCardTransaction,
  SessionPayload,
} from '../types/dezagamiz';
import { BankCardPreview } from './BankCardPreview';
import { DezagamizPersonalCardVisual } from './DezagamizPersonalCardVisual';
import { LanguageSelector } from './LanguageSelector';
import { ThemeToggle } from './ThemeToggle';

function getInitials(fullName: string): string {
  const parts = fullName
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'VT';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ''}${parts[1][0] || ''}`.toUpperCase();
}

async function resizeAvatarImageToDataUrl(file: File): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image load failed'));
      el.src = objectUrl;
    });
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas unavailable');
    }
    const minSide = Math.min(img.width, img.height);
    const sx = (img.width - minSide) / 2;
    const sy = (img.height - minSide) / 2;
    ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
    return canvas.toDataURL('image/jpeg', 0.86);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export interface PersonalCardWalletPanelProps {
  user: DriverUser;
  isGuest?: boolean;
  onUpgradeFromGuest?: () => void;
  onUpdateSession: (payload: SessionPayload) => void;
}

export function PersonalCardWalletPanel({
  user,
  isGuest = false,
  onUpgradeFromGuest,
  onUpdateSession,
}: PersonalCardWalletPanelProps) {
  const {
    t,
    lang,
    formatMoney,
    localizePersonName,
    localizeTopUpError,
  } = useI18n();

  const [issueTier, setIssueTier] = useState<PersonalCardTier>('prime');
  const [issueStyle, setIssueStyle] = useState<PersonalCardStyle>('cobalt');
  const [issueHolder, setIssueHolder] = useState(() =>
    localizePersonName(user.fullName).toUpperCase(),
  );
  const [initialTopUpUzs, setInitialTopUpUzs] = useState<number>(100000);
  const [topUpAmountUzs, setTopUpAmountUzs] = useState<number>(100000);
  const [personalCardMsg, setPersonalCardMsg] = useState<string | null>(null);
  const [personalCardErr, setPersonalCardErr] = useState<string | null>(null);
  const [personalCardBusy, setPersonalCardBusy] = useState(false);
  const [txFilter, setTxFilter] = useState<OperationFilterType>('all');
  const [txQuery, setTxQuery] = useState('');
  const [selectedTx, setSelectedTx] = useState<PersonalCardTransaction | null>(
    null,
  );

  useEffect(() => {
    setIssueHolder(translatePersonName(user.fullName, lang).toUpperCase());
  }, [user.fullName, lang]);

  async function handleIssuePersonalCard(e: FormEvent) {
    e.preventDefault();
    setPersonalCardErr(null);
    setPersonalCardMsg(null);
    setPersonalCardBusy(true);
    try {
      const payload = await issuePersonalCard({
        tier: issueTier,
        style: issueStyle,
        holderName: issueHolder.trim().toUpperCase(),
        initialTopUpUzs,
      });
      onUpdateSession(payload);
      setPersonalCardMsg(t.personalCardIssuedSuccess);
    } catch (err) {
      setPersonalCardErr(
        err instanceof Error ? err.message : t.errIssueCardFailed,
      );
    } finally {
      setPersonalCardBusy(false);
    }
  }

  async function handleTopUpPersonalCard(e: FormEvent) {
    e.preventDefault();
    setPersonalCardErr(null);
    setPersonalCardMsg(null);
    const check = validatePersonalCardTopUp(topUpAmountUzs);
    if (!check.valid) {
      setPersonalCardErr(localizeTopUpError(check.error));
      return;
    }
    setPersonalCardBusy(true);
    try {
      const payload = await topUpPersonalCard(topUpAmountUzs);
      onUpdateSession(payload);
      setPersonalCardMsg(t.personalCardTopUpSuccess);
    } catch (err) {
      setPersonalCardErr(
        err instanceof Error ? err.message : t.errTopUpFailed,
      );
    } finally {
      setPersonalCardBusy(false);
    }
  }

  async function handleChangeCardDesign(updates: {
    style?: PersonalCardStyle;
    tier?: PersonalCardTier;
  }) {
    setPersonalCardErr(null);
    setPersonalCardMsg(null);
    setPersonalCardBusy(true);
    try {
      const payload = await updatePersonalCardDesign(updates);
      onUpdateSession(payload);
    } catch (err) {
      setPersonalCardErr(
        err instanceof Error ? err.message : t.errCardDesignFailed,
      );
    } finally {
      setPersonalCardBusy(false);
    }
  }

  async function handleToggleFreezePersonalCard() {
    if (!user.personalCard) return;
    setPersonalCardErr(null);
    setPersonalCardMsg(null);
    setPersonalCardBusy(true);
    try {
      const payload = await togglePersonalCardFreeze(!user.personalCard.isFrozen);
      onUpdateSession(payload);
    } catch (err) {
      setPersonalCardErr(
        err instanceof Error ? err.message : t.errCardFreezeFailed,
      );
    } finally {
      setPersonalCardBusy(false);
    }
  }

  const defaultCard = user.cards.find((c) => c.isDefault) || user.cards[0];
  const personalCard = user.personalCard || null;
  const topUpValidation = validatePersonalCardTopUp(topUpAmountUzs);
  const filteredPersonalTxs = useMemo(
    () =>
      filterPersonalCardTransactions(
        personalCard?.transactions || [],
        txFilter,
        txQuery,
      ),
    [personalCard?.transactions, txFilter, txQuery],
  );

  const STYLE_OPTIONS: {
    id: PersonalCardStyle;
    label: string;
    swatch: string;
  }[] = [
    {
      id: 'cobalt',
      label: t.personalCardStyleCobalt,
      swatch: '#2563EB',
    },
    {
      id: 'arctic',
      label: t.personalCardStyleArctic,
      swatch: '#FFFFFF',
    },
    {
      id: 'night',
      label: t.personalCardStyleNight,
      swatch: '#18181B',
    },
  ];

  return (
    <>
      <section
        data-testid="personal-card-section"
        className="dz-section-enter rounded-2xl border border-[var(--dz-border)] bg-[var(--dz-surface)] p-6 shadow-[var(--dz-shadow-card)] sm:p-8"
      >
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--dz-border)] pb-4">
          <div>
            <div className="text-xs font-semibold text-[var(--dz-primary)]">
              {t.personalCardEyebrow}
            </div>
            <h2 className="mt-1 font-display text-2xl font-bold text-[var(--dz-ink)]">
              {t.personalCardTitle}
            </h2>
            <p className="mt-1 max-w-2xl text-sm text-[var(--dz-ink-secondary)]">
              {t.personalCardSubtitle}
            </p>
          </div>
          {personalCard && (
            <div className="text-right font-mono-tabular">
              <div className="text-[11px] font-medium text-[var(--dz-ink-muted)]">
                {personalCard.isFrozen
                  ? t.personalCardFrozenBadge
                  : t.personalCardActiveBadge}{' '}
                · {t.personalCardCashbackLabel}{' '}
                {Math.round(PERSONAL_CARD_CASHBACK_RATE[personalCard.tier] * 100)}%
              </div>
              <div className="mt-0.5 text-lg font-extrabold text-[var(--dz-primary)]">
                {formatMoney(personalCard.balanceUzs)}
              </div>
            </div>
          )}
        </div>

        {isGuest && (
          <div
            data-testid="wallet-guest-limit-notice"
            className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--dz-border-strong)] bg-[var(--dz-surface-subtle)] px-4 py-3 text-xs"
          >
            <span className="min-w-0 flex-1 text-[var(--dz-ink-secondary)]">
              {t.guestPaymentLimitNote}
            </span>
            {onUpgradeFromGuest && (
              <button
                type="button"
                data-testid="wallet-guest-upgrade-btn"
                onClick={onUpgradeFromGuest}
                className="dz-focus shrink-0 rounded-lg bg-[var(--dz-primary)] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[var(--dz-primary-hover)]"
              >
                {t.guestUpgradeButton}
              </button>
            )}
          </div>
        )}

        {personalCardErr && (
          <div
            role="alert"
            className="dz-feedback-enter mt-4 rounded-xl border border-[#F5C2C2] dark:border-[#7A2830] bg-[var(--dz-danger-bg)] px-4 py-3 text-sm font-medium text-[var(--dz-danger)]"
          >
            {personalCardErr}
          </div>
        )}
        {personalCardMsg && (
          <div className="dz-feedback-enter mt-4 rounded-xl border border-[#BCE3D3] dark:border-[#1E6B50] bg-[var(--dz-success-bg)] px-4 py-3 text-sm font-medium text-[var(--dz-success)]">
            {personalCardMsg}
          </div>
        )}

        {!personalCard ? (
          <form
            onSubmit={handleIssuePersonalCard}
            className="mt-6 grid grid-cols-1 items-start gap-6 lg:grid-cols-12"
          >
            <div className="lg:col-span-5">
              <DezagamizPersonalCardVisual
                cardNumber="7788000000000000"
                holderName={issueHolder}
                expiry="11/31"
                tier={issueTier}
                style={issueStyle}
                balanceUzs={initialTopUpUzs}
                carModel={user.carModel}
                plateNumber={user.plateNumber}
                isPreview
              />
            </div>

            <div className="space-y-4 lg:col-span-7">
              <div>
                <div className="text-xs font-semibold text-[var(--dz-ink-secondary)]">
                  {t.personalCardTierLabel}
                </div>
                <div className="mt-2 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {(['standard', 'prime'] as PersonalCardTier[]).map((tierId) => {
                    const active = issueTier === tierId;
                    const title =
                      tierId === 'prime'
                        ? t.personalCardTierPrime
                        : t.personalCardTierStandard;
                    const desc =
                      tierId === 'prime'
                        ? t.personalCardTierPrimeDesc
                        : t.personalCardTierStandardDesc;
                    return (
                      <button
                        key={tierId}
                        type="button"
                        data-testid={`personal-card-tier-${tierId}`}
                        onClick={() => setIssueTier(tierId)}
                        className={`dz-focus rounded-2xl border p-3.5 text-left transition-all duration-200 ${
                          active
                            ? 'border-[var(--dz-primary)] bg-[var(--dz-surface-tint)]'
                            : 'border-[var(--dz-border)] bg-[var(--dz-surface)] hover:border-[var(--dz-border-strong)]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-display text-sm font-bold text-[var(--dz-ink)]">
                            {title}
                          </span>
                          {active && (
                            <Check
                              className="dz-icon-pop h-4 w-4 text-[var(--dz-primary)]"
                              aria-hidden="true"
                            />
                          )}
                        </div>
                        <div className="mt-1 text-xs text-[var(--dz-ink-secondary)]">
                          {desc}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="text-xs font-semibold text-[var(--dz-ink-secondary)]">
                  {t.personalCardStyleLabel}
                </div>
                <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {STYLE_OPTIONS.map((opt) => {
                    const active = issueStyle === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        data-testid={`personal-card-style-${opt.id}`}
                        onClick={() => setIssueStyle(opt.id)}
                        className={`dz-focus flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition-all duration-200 ${
                          active
                            ? 'border-[var(--dz-primary)] bg-[var(--dz-surface-tint)] text-[var(--dz-primary)] dark:text-[#60A5FA]'
                            : 'border-[var(--dz-border)] bg-[var(--dz-surface)] text-[var(--dz-ink)] hover:border-[var(--dz-border-strong)]'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className="h-5 w-7 shrink-0 rounded-md border border-[var(--dz-border-strong)]"
                          style={{ background: opt.swatch }}
                        />
                        <span className="truncate">{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="personal-card-holder"
                    className="block text-xs font-semibold text-[var(--dz-ink-secondary)]"
                  >
                    {t.cardHolderLabel}
                  </label>
                  <input
                    id="personal-card-holder"
                    type="text"
                    required
                    value={issueHolder}
                    onChange={(e) => setIssueHolder(e.target.value.toUpperCase())}
                    className="dz-focus mt-1.5 h-11 w-full rounded-xl border border-[var(--dz-border)] bg-[var(--dz-surface)] px-3.5 font-mono-tabular text-sm uppercase text-[var(--dz-ink)]"
                  />
                </div>

                <div>
                  <div className="text-xs font-semibold text-[var(--dz-ink-secondary)]">
                    {t.personalCardInitialTopUp}
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {[0, 100000, 250000, 500000].map((amt) => {
                      const active = initialTopUpUzs === amt;
                      return (
                        <button
                          key={amt}
                          type="button"
                          onClick={() => setInitialTopUpUzs(amt)}
                          className={`dz-focus h-11 rounded-xl border px-3 font-mono-tabular text-xs font-semibold transition-all duration-200 ${
                            active
                              ? 'border-[var(--dz-primary)] bg-[var(--dz-primary)] text-white'
                              : 'border-[var(--dz-border)] bg-[var(--dz-surface)] text-[var(--dz-ink)] hover:border-[var(--dz-primary)]'
                          }`}
                        >
                          {amt === 0 ? '0' : `${amt / 1000}k`}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <button
                type="submit"
                data-testid="issue-personal-card-btn"
                disabled={personalCardBusy}
                className="dz-focus flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[var(--dz-primary)] px-5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-[var(--dz-primary-hover)] disabled:opacity-60"
              >
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                <span>
                  {personalCardBusy ? t.personalCardIssuing : t.personalCardCta}
                </span>
              </button>
            </div>
          </form>
        ) : (
          <div className="mt-6 grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <DezagamizPersonalCardVisual
                cardNumber={personalCard.cardNumber}
                holderName={personalCard.holderName}
                expiry={personalCard.expiry}
                tier={personalCard.tier}
                style={personalCard.style}
                balanceUzs={personalCard.balanceUzs}
                bonusUzs={personalCard.bonusUzs}
                carModel={user.carModel}
                plateNumber={user.plateNumber}
                isFrozen={personalCard.isFrozen}
              />
            </div>

            <div className="space-y-4 lg:col-span-7">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <div className="rounded-2xl border border-[var(--dz-border)] bg-[var(--dz-surface-subtle)] p-3.5">
                  <div className="text-[11px] font-medium text-[var(--dz-ink-muted)]">
                    {t.personalCardBalanceLabel}
                  </div>
                  <div
                    data-testid="personal-card-balance-stat"
                    className="mt-1 font-mono-tabular text-base font-bold text-[var(--dz-ink)]"
                  >
                    {formatMoney(personalCard.balanceUzs)}
                  </div>
                </div>

                <div className="rounded-2xl border border-[var(--dz-border)] bg-[var(--dz-surface-subtle)] p-3.5">
                  <div className="text-[11px] font-medium text-[var(--dz-ink-muted)]">
                    {t.personalCardBonusLabel}
                  </div>
                  <div
                    data-testid="personal-card-bonus-stat"
                    className="mt-1 font-mono-tabular text-base font-bold text-[var(--dz-primary)]"
                  >
                    {formatMoney(personalCard.bonusUzs)}
                  </div>
                </div>

                <div className="col-span-2 rounded-2xl border border-[var(--dz-border)] bg-[var(--dz-surface-subtle)] p-3.5 sm:col-span-1">
                  <div className="text-[11px] font-medium text-[var(--dz-ink-muted)]">
                    {t.personalCardTierLabel}
                  </div>
                  <div className="mt-1 font-display text-sm font-bold text-[var(--dz-ink)]">
                    {personalCard.tier === 'prime'
                      ? `${t.personalCardTierPrime} · 5%`
                      : `${t.personalCardTierStandard} · 3%`}
                  </div>
                </div>
              </div>

              <form
                onSubmit={handleTopUpPersonalCard}
                className="rounded-2xl border border-[var(--dz-border)] bg-[var(--dz-surface-subtle)] p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[var(--dz-ink)]">
                    {t.personalCardTopUpBtn}
                  </span>
                  {defaultCard && (
                    <span className="font-mono-tabular text-[11px] text-[var(--dz-ink-muted)]">
                      {defaultCard.network} ·••• {defaultCard.last4}
                    </span>
                  )}
                </div>

                <div className="mt-2.5 flex flex-wrap gap-2">
                  {[50000, 100000, 250000].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setTopUpAmountUzs(preset)}
                      className={`dz-focus rounded-xl border px-3 py-1.5 font-mono-tabular text-xs font-semibold transition-all duration-200 ${
                        topUpAmountUzs === preset
                          ? 'border-[var(--dz-primary)] bg-[var(--dz-primary)] text-white'
                          : 'border-[var(--dz-border)] bg-[var(--dz-surface)] text-[var(--dz-ink)] hover:border-[var(--dz-primary)]'
                      }`}
                    >
                      +{formatMoney(preset)}
                    </button>
                  ))}
                </div>

                <div className="mt-3 flex flex-col gap-2.5 sm:flex-row">
                  <input
                    data-testid="topup-amount-input"
                    type="number"
                    min={10000}
                    max={5000000}
                    step={10000}
                    aria-label={t.personalCardTopUpBtn}
                    value={topUpAmountUzs}
                    onChange={(e) => {
                      setPersonalCardErr(null);
                      setTopUpAmountUzs(Number(e.target.value) || 0);
                    }}
                    className="dz-focus h-11 flex-1 rounded-xl border border-[var(--dz-border)] bg-[var(--dz-surface)] px-3.5 font-mono-tabular text-sm font-bold text-[var(--dz-ink)]"
                  />
                  <button
                    type="submit"
                    data-testid="topup-personal-card-btn"
                    disabled={personalCardBusy || !topUpValidation.valid}
                    className="dz-focus inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-[var(--dz-primary)] px-5 text-xs font-bold text-white transition-colors hover:bg-[var(--dz-primary-hover)] disabled:cursor-not-allowed disabled:opacity-55"
                  >
                    <Wallet className="h-4 w-4" aria-hidden="true" />
                    <span>{t.personalCardTopUpConfirm}</span>
                  </button>
                </div>
                {!topUpValidation.valid && (
                  <p
                    data-testid="topup-range-error-hint"
                    role="alert"
                    className="mt-2 text-xs font-semibold text-[var(--dz-danger)]"
                  >
                    {t.topUpRangeErrorHint}
                  </p>
                )}
              </form>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  {STYLE_OPTIONS.map((opt) => {
                    const active = personalCard.style === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={personalCardBusy}
                        data-testid={`switch-style-${opt.id}`}
                        onClick={() => void handleChangeCardDesign({ style: opt.id })}
                        className={`dz-focus inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-all duration-200 ${
                          active
                            ? 'border-[var(--dz-primary)] bg-[var(--dz-surface-tint)] text-[var(--dz-primary)] dark:text-[#60A5FA]'
                            : 'border-[var(--dz-border)] bg-[var(--dz-surface)] text-[var(--dz-ink)] hover:border-[var(--dz-border-strong)]'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className="h-3.5 w-5 rounded border border-[var(--dz-border-strong)]"
                          style={{ background: opt.swatch }}
                        />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={personalCardBusy}
                    onClick={() =>
                      void handleChangeCardDesign({
                        tier: personalCard.tier === 'prime' ? 'standard' : 'prime',
                      })
                    }
                    className="dz-focus rounded-xl border border-[var(--dz-border)] bg-[var(--dz-surface)] px-3 py-2 text-xs font-semibold text-[var(--dz-primary)] hover:bg-[var(--dz-surface-tint)]"
                  >
                    {personalCard.tier === 'prime'
                      ? `${t.personalCardTierStandard} (3%)`
                      : `${t.personalCardTierPrime} (5%)`}
                  </button>

                  <button
                    type="button"
                    data-testid="freeze-personal-card-btn"
                    disabled={personalCardBusy}
                    onClick={() => void handleToggleFreezePersonalCard()}
                    className={`dz-focus inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-all duration-200 ${
                      personalCard.isFrozen
                        ? 'border-[#BCE3D3] dark:border-[#1E6B50] bg-[var(--dz-success-bg)] text-[var(--dz-success)]'
                        : 'border-[var(--dz-border)] bg-[var(--dz-surface)] text-[var(--dz-ink-secondary)] hover:border-[#F5C2C2] dark:hover:border-[#7A2830] hover:bg-[var(--dz-danger-bg)] hover:text-[var(--dz-danger)]'
                    }`}
                  >
                    {personalCard.isFrozen ? (
                      <>
                        <Unlock key="unfreeze" className="dz-icon-pop h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t.personalCardUnfreezeBtn}</span>
                      </>
                    ) : (
                      <>
                        <Lock key="freeze" className="dz-icon-pop h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t.personalCardFreezeBtn}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div
                data-testid="personal-card-transactions"
                className="rounded-2xl border border-[var(--dz-border)] bg-[var(--dz-surface-subtle)] p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[var(--dz-ink)]">
                    {t.personalCardTxTitle}
                  </span>
                  <span className="rounded-md bg-[var(--dz-surface)] px-2 py-0.5 font-mono-tabular text-[11px] font-semibold text-[var(--dz-ink-muted)]">
                    {filteredPersonalTxs.length}
                  </span>
                </div>

                {personalCard.transactions && personalCard.transactions.length > 0 && (
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex flex-wrap gap-1" role="group" aria-label={t.personalCardTxTitle}>
                      {(
                        [
                          {
                            id: 'all',
                            label: t.historyFilterAll,
                            count: (personalCard.transactions || []).length,
                          },
                          {
                            id: 'refuels',
                            label: t.historyFilterRefuels,
                            count: filterPersonalCardTransactions(
                              personalCard.transactions || [],
                              'refuels',
                              '',
                            ).length,
                          },
                          {
                            id: 'topups',
                            label: t.historyFilterTopups,
                            count: filterPersonalCardTransactions(
                              personalCard.transactions || [],
                              'topups',
                              '',
                            ).length,
                          },
                          {
                            id: 'cashback',
                            label: t.historyFilterCashback,
                            count: filterPersonalCardTransactions(
                              personalCard.transactions || [],
                              'cashback',
                              '',
                            ).length,
                          },
                        ] as { id: OperationFilterType; label: string; count: number }[]
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          data-testid={`card-tx-filter-${tab.id}`}
                          onClick={() => setTxFilter(tab.id)}
                          className={`dz-focus inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                            txFilter === tab.id
                              ? 'bg-[var(--dz-primary)] text-white'
                              : 'border border-[var(--dz-border)] bg-[var(--dz-surface)] text-[var(--dz-ink-secondary)] hover:text-[var(--dz-ink)]'
                          }`}
                        >
                          <span>{tab.label}</span>
                          <span
                            className={`rounded px-1 font-mono-tabular text-[10px] ${
                              txFilter === tab.id
                                ? 'bg-white/20 text-white'
                                : 'bg-[var(--dz-surface-subtle)] text-[var(--dz-ink-muted)]'
                            }`}
                          >
                            {tab.count}
                          </span>
                        </button>
                      ))}
                    </div>

                    <div className="relative sm:w-52">
                      <Search
                        className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--dz-ink-muted)]"
                        aria-hidden="true"
                      />
                      <input
                        type="search"
                        data-testid="card-tx-search"
                        value={txQuery}
                        onChange={(e) => setTxQuery(e.target.value)}
                        placeholder={t.historySearchPlaceholder}
                        className="dz-focus h-8 w-full rounded-lg border border-[var(--dz-border)] bg-[var(--dz-surface)] pl-8 pr-3 text-[11px] text-[var(--dz-ink)] placeholder:text-[var(--dz-ink-muted)]"
                      />
                    </div>
                  </div>
                )}

                {!personalCard.transactions || personalCard.transactions.length === 0 ? (
                  <div
                    data-testid="wallet-tx-empty"
                    className="rounded-xl border border-dashed border-[var(--dz-border)] bg-[var(--dz-surface)] p-5 text-center"
                  >
                    <Wallet
                      className="mx-auto h-5 w-5 text-[var(--dz-primary)]"
                      aria-hidden="true"
                    />
                    <div className="mt-2 text-xs font-bold text-[var(--dz-ink)]">
                      {t.walletEmptyTitle}
                    </div>
                    <p className="mt-1 text-[11px] text-[var(--dz-ink-secondary)]">
                      {t.walletEmptyHint}
                    </p>
                  </div>
                ) : filteredPersonalTxs.length === 0 ? (
                  <div
                    data-testid="wallet-tx-empty-filter"
                    className="rounded-xl border border-dashed border-[var(--dz-border)] bg-[var(--dz-surface)] p-5 text-center"
                  >
                    <Search
                      className="mx-auto h-5 w-5 text-[var(--dz-primary)]"
                      aria-hidden="true"
                    />
                    <div className="mt-2 text-xs font-bold text-[var(--dz-ink)]">
                      {t.historyFilterEmptyTitle}
                    </div>
                    <p className="mt-1 text-[11px] text-[var(--dz-ink-secondary)]">
                      {t.historyFilterEmptySubtitle}
                    </p>
                    <button
                      type="button"
                      data-testid="wallet-tx-reset-filter-btn"
                      onClick={() => {
                        setTxFilter('all');
                        setTxQuery('');
                      }}
                      className="dz-focus mt-3 inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--dz-primary)] px-3 text-[11px] font-semibold text-white hover:bg-[var(--dz-primary-hover)]"
                    >
                      <RotateCcw className="h-3 w-3" aria-hidden="true" />
                      <span>{t.resetFiltersBtn}</span>
                    </button>
                  </div>
                ) : (
                  <div className="max-h-60 divide-y divide-[var(--dz-border)] overflow-y-auto pr-1">
                    {filteredPersonalTxs.slice(0, 20).map((tx) => {
                      const typeLabel =
                        tx.type === 'issue_topup'
                          ? t.personalCardTxTypeIssue
                          : tx.type === 'topup'
                            ? t.personalCardTxTypeTopup
                            : tx.type === 'cashback'
                              ? t.personalCardTxTypeCashback
                              : t.personalCardTxTypePayment;
                      const statusLabel =
                        tx.type === 'payment'
                          ? t.operationStatusCompleted
                          : t.operationStatusCredited;
                      const isPositive = tx.amountUzs >= 0;
                      const dateStr = new Intl.DateTimeFormat(
                        lang === 'en'
                          ? 'en-US'
                          : lang === 'uz'
                            ? 'uz-UZ'
                            : lang === 'tr'
                              ? 'tr-TR'
                              : lang === 'kk'
                                ? 'kk-KZ'
                                : 'ru-RU',
                        {
                          day: '2-digit',
                          month: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                        },
                      ).format(new Date(tx.createdAt));

                      return (
                        <button
                          key={tx.id}
                          type="button"
                          data-testid={`card-tx-row-${tx.id}`}
                          onClick={() => setSelectedTx(tx)}
                          className="dz-focus flex w-full items-center justify-between gap-3 rounded-lg px-2 py-2.5 text-left text-xs transition-colors hover:bg-[var(--dz-surface)]"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                                  tx.type === 'cashback'
                                    ? 'bg-[var(--dz-success-bg)] text-[var(--dz-success)]'
                                    : tx.type === 'payment'
                                      ? 'bg-[var(--dz-surface)] text-[var(--dz-ink-secondary)]'
                                      : 'bg-[var(--dz-surface-tint)] text-[var(--dz-primary)] dark:text-[#60A5FA]'
                                }`}
                              >
                                {typeLabel}
                              </span>
                              <span className="truncate font-medium text-[var(--dz-ink)]">
                                {tx.stationName || tx.description}
                              </span>
                            </div>
                            <div className="mt-0.5 font-mono-tabular text-[11px] text-[var(--dz-ink-muted)]">
                              {dateStr} · {statusLabel}
                              {tx.receiptCode ? ` · ${tx.receiptCode}` : ''} ·{' '}
                              {t.personalCardTxBalanceAfter}: {formatMoney(tx.balanceAfterUzs)}
                            </div>
                          </div>

                          <div
                            className={`shrink-0 font-mono-tabular text-xs font-extrabold ${
                              isPositive
                                ? 'text-[var(--dz-success)]'
                                : 'text-[var(--dz-ink)]'
                            }`}
                          >
                            {isPositive ? `+${formatMoney(tx.amountUzs)}` : `-${formatMoney(Math.abs(tx.amountUzs))}`}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </section>

      {selectedTx && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="card-tx-detail-modal"
          className="dz-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
        >
          <div className="dz-modal-card w-full max-w-md rounded-2xl border border-[var(--dz-border)] bg-[var(--dz-surface)] p-6 shadow-2xl">
            <div className="flex items-center justify-between gap-3 border-b border-[var(--dz-border)] pb-3">
              <h2 className="font-display text-base font-bold text-[var(--dz-ink)]">
                {t.operationModalTitle}
              </h2>
              <button
                type="button"
                aria-label={t.closeAria}
                onClick={() => setSelectedTx(null)}
                className="dz-focus flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--dz-border)] text-[var(--dz-ink-secondary)] hover:bg-[var(--dz-surface-subtle)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <dl className="mt-4 space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-[var(--dz-ink-secondary)]">ID</dt>
                <dd className="font-mono-tabular font-semibold text-[var(--dz-ink)]">
                  {selectedTx.id}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-[var(--dz-ink-secondary)]">{t.operationStatusLabel}</dt>
                <dd>
                  <span className="rounded-md bg-[var(--dz-success-bg)] px-2 py-0.5 font-semibold text-[var(--dz-success)]">
                    {selectedTx.type === 'payment'
                      ? t.operationStatusCompleted
                      : t.operationStatusCredited}
                  </span>
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-[var(--dz-ink-secondary)]">{t.operationDateTimeLabel}</dt>
                <dd className="font-mono-tabular font-medium text-[var(--dz-ink)]">
                  {new Date(selectedTx.createdAt).toLocaleString(
                    lang === 'en'
                      ? 'en-GB'
                      : lang === 'uz'
                        ? 'uz-UZ'
                        : lang === 'tr'
                          ? 'tr-TR'
                          : lang === 'kk'
                            ? 'kk-KZ'
                            : 'ru-RU',
                    {
                      day: '2-digit',
                      month: '2-digit',
                      year: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    },
                  )}
                </dd>
              </div>
              {selectedTx.receiptCode && (
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-[var(--dz-ink-secondary)]">{t.receiptBtn}</dt>
                  <dd className="font-mono-tabular font-bold text-[var(--dz-primary)]">
                    {selectedTx.receiptCode}
                  </dd>
                </div>
              )}
              <div className="flex items-center justify-between gap-3">
                <dt className="text-[var(--dz-ink-secondary)]">{t.personalCardTxTitle}</dt>
                <dd className="text-right font-semibold text-[var(--dz-ink)]">
                  {selectedTx.stationName || selectedTx.description}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-[var(--dz-ink-secondary)]">{t.historyColAmount}</dt>
                <dd
                  className={`font-mono-tabular text-sm font-extrabold ${
                    selectedTx.amountUzs >= 0
                      ? 'text-[var(--dz-success)]'
                      : 'text-[var(--dz-ink)]'
                  }`}
                >
                  {selectedTx.amountUzs >= 0
                    ? `+${formatMoney(selectedTx.amountUzs)}`
                    : `-${formatMoney(Math.abs(selectedTx.amountUzs))}`}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3 border-t border-[var(--dz-border)] pt-2.5">
                <dt className="text-[var(--dz-ink-secondary)]">{t.operationBalanceAfterLabel}</dt>
                <dd className="font-mono-tabular font-bold text-[var(--dz-primary)]">
                  {formatMoney(selectedTx.balanceAfterUzs)}
                </dd>
              </div>
            </dl>
          </div>
        </div>
      )}
    </>
  );
}

interface ProfileAndCardsProps {
  user: DriverUser;
  isGuest?: boolean;
  onUpgradeFromGuest?: () => void;
  onUpdateSession: (payload: SessionPayload) => void;
  onVehicleSwitched?: (carModel: string, supportedFuels: FuelCode[]) => void;
  mode?: 'full' | 'wallet_only' | 'account_only';
  onBack?: () => void;
  onLogout?: () => void;
}

export function ProfileAndCards({
  user,
  isGuest = false,
  onUpgradeFromGuest,
  onUpdateSession,
  onVehicleSwitched,
  mode = 'account_only',
  onBack,
  onLogout,
}: ProfileAndCardsProps) {
  const {
    t,
    lang,
    fuelShortLabel,
    fuelFullLabel,
    localizePersonName,
    localizeCarModel,
    localizeCardError,
  } = useI18n();
  const { isDark } = useTheme();
  const [fullName, setFullName] = useState(() => localizePersonName(user.fullName));
  const [phoneInput, setPhoneInput] = useState(user.phone);
  const [carModel, setCarModel] = useState(() => localizeCarModel(user.carModel));
  const [plateNumber, setPlateNumber] = useState(user.plateNumber);
  const [preferredFuel, setPreferredFuel] = useState<FuelCode>(user.preferredFuel);
  const [profileDirty, setProfileDirty] = useState(false);
  const [profileMsg, setProfileMsg] = useState<string | null>(null);
  const [profileErr, setProfileErr] = useState<string | null>(null);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const avatarFileInputRef = useRef<HTMLInputElement | null>(null);

  const [showAddCar, setShowAddCar] = useState(false);
  const [newCarModel, setNewCarModel] = useState('');
  const [newCarPlate, setNewCarPlate] = useState('');
  const [newCarFuel, setNewCarFuel] = useState<FuelCode>('metan');

  const [showAddCard, setShowAddCard] = useState(false);
  const [cardNumber, setCardNumber] = useState('');
  const [expiry, setExpiry] = useState('');
  const [holderName, setHolderName] = useState(() =>
    localizePersonName(user.fullName).toUpperCase(),
  );
  const [cvc, setCvc] = useState('');
  const [cardErr, setCardErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setFullName(translatePersonName(user.fullName, lang));
    setPhoneInput(user.phone);
    setCarModel(translateCarModel(user.carModel, lang));
    setPlateNumber(user.plateNumber);
    setPreferredFuel(user.preferredFuel);
    setProfileDirty(false);
    setHolderName(translatePersonName(user.fullName, lang).toUpperCase());
  }, [user.fullName, user.phone, user.carModel, user.plateNumber, user.preferredFuel, lang]);

  useEffect(() => {
    if (!profileDirty) {
      setFullName(translatePersonName(user.fullName, lang));
      setPhoneInput(user.phone);
      setCarModel(translateCarModel(user.carModel, lang));
      setHolderName(translatePersonName(user.fullName, lang).toUpperCase());
    }
  }, [profileDirty, user.fullName, user.phone, user.carModel, lang]);

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    setProfileMsg(null);
    setProfileErr(null);

    if (fullName.trim().length < 2) {
      setProfileErr(t.errEnterFullName);
      return;
    }
    if (!validateUzbekPhone(phoneInput)) {
      setProfileErr(t.errEnterUzPhone);
      return;
    }
    if (!validateUzbekPlate(plateNumber)) {
      setProfileErr(t.errEnterUzPlate);
      return;
    }

    setBusy(true);
    try {
      const payload = await updateDriverProfile({
        fullName: fullName.trim(),
        phone: formatUzbekPhone(phoneInput),
        carModel: carModel.trim(),
        plateNumber: normalizeUzbekPlate(plateNumber),
        preferredFuel,
      });
      onUpdateSession(payload);
      setProfileDirty(false);
      setProfileMsg(t.profileUpdatedSuccess);
    } catch (err) {
      setProfileErr(err instanceof Error ? err.message : t.profileSaveBtnError);
    } finally {
      setBusy(false);
    }
  }

  async function handleAvatarFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setProfileMsg(null);
    setProfileErr(null);
    setAvatarBusy(true);
    try {
      const dataUrl = await resizeAvatarImageToDataUrl(file);
      const payload = await updateDriverProfile({ avatarUrl: dataUrl });
      onUpdateSession(payload);
      setProfileMsg(t.profileUpdatedSuccess);
    } catch (err) {
      setProfileErr(err instanceof Error ? err.message : t.profileSaveBtnError);
    } finally {
      setAvatarBusy(false);
    }
  }

  async function handleRemoveAvatar() {
    setProfileMsg(null);
    setProfileErr(null);
    setAvatarBusy(true);
    try {
      const payload = await updateDriverProfile({ avatarUrl: null });
      onUpdateSession(payload);
      setProfileMsg(t.profileUpdatedSuccess);
    } catch (err) {
      setProfileErr(err instanceof Error ? err.message : t.profileSaveBtnError);
    } finally {
      setAvatarBusy(false);
    }
  }

  async function handleAddNewCar(e: FormEvent) {
    e.preventDefault();
    setProfileMsg(null);
    setProfileErr(null);

    if (newCarModel.trim().length < 2) {
      setProfileErr(t.errEnterCarModel);
      return;
    }
    if (!validateUzbekPlate(newCarPlate)) {
      setProfileErr(t.errEnterUzPlate);
      return;
    }

    setBusy(true);
    try {
      const payload = await addDriverVehicle({
        carModel: newCarModel.trim(),
        plateNumber: normalizeUzbekPlate(newCarPlate),
        preferredFuel: newCarFuel,
        makeDefault: true,
      });
      onUpdateSession(payload);
      const addedCar = payload.user?.carModel || newCarModel.trim();
      onVehicleSwitched?.(addedCar, getVehicleFuelProfile(addedCar).supportedFuels);
      setNewCarModel('');
      setNewCarPlate('');
      setNewCarFuel('metan');
      setShowAddCar(false);
      setProfileMsg(t.carAddedSuccess);
    } catch (err) {
      setProfileErr(err instanceof Error ? err.message : t.errAddCarFailed);
    } finally {
      setBusy(false);
    }
  }

  async function handleSwitchVehicle(vehicleId: string) {
    setProfileMsg(null);
    setProfileErr(null);
    setBusy(true);
    try {
      const payload = await setDefaultVehicle(vehicleId);
      onUpdateSession(payload);
      const activeCar = payload.user?.carModel || user.carModel;
      setProfileMsg(`${t.vehicleSwitchedSuccessMsg} (${localizeCarModel(activeCar)})`);
      onVehicleSwitched?.(activeCar, getVehicleFuelProfile(activeCar).supportedFuels);
    } catch (err) {
      setProfileErr(err instanceof Error ? err.message : t.errSwitchCarProfileFailed);
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteVehicle(vehicleId: string) {
    setProfileMsg(null);
    setProfileErr(null);
    setBusy(true);
    try {
      const payload = await deleteDriverVehicle(vehicleId);
      onUpdateSession(payload);
    } catch (err) {
      setProfileErr(err instanceof Error ? err.message : t.errDeleteCarFailed);
    } finally {
      setBusy(false);
    }
  }

  async function handleAddCard(e: FormEvent) {
    e.preventDefault();
    setCardErr(null);

    const check = validateCardNumber(cardNumber);
    if (!check.valid) {
      setCardErr(localizeCardError(check.error));
      return;
    }
    if (!validateCardExpiry(expiry)) {
      setCardErr(t.errEnterCardExpiry);
      return;
    }
    if (!/^\d{3,4}$/.test(cvc.trim())) {
      setCardErr(t.errEnterCardCvc);
      return;
    }

    setBusy(true);
    try {
      const payload = await addLinkedCard({
        cardNumber,
        expiry,
        holderName: holderName.trim().toUpperCase(),
        cvc: cvc.trim(),
        makeDefault: true,
      });
      onUpdateSession(payload);
      setCardNumber('');
      setExpiry('');
      setCvc('');
      setShowAddCard(false);
    } catch (err) {
      setCardErr(err instanceof Error ? err.message : t.errAddCardFailed);
    } finally {
      setBusy(false);
    }
  }

  async function handleSetDefault(cardId: string) {
    setCardErr(null);
    setBusy(true);
    try {
      const payload = await setDefaultCard(cardId);
      onUpdateSession(payload);
    } catch (err) {
      setCardErr(err instanceof Error ? err.message : t.errSwitchCardFailed);
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteCard(cardId: string) {
    setCardErr(null);
    setBusy(true);
    try {
      const payload = await deleteLinkedCard(cardId);
      onUpdateSession(payload);
    } catch (err) {
      setCardErr(err instanceof Error ? err.message : t.errDeleteLastCard);
    } finally {
      setBusy(false);
    }
  }

  const defaultCard = user.cards.find((c) => c.isDefault) || user.cards[0];
  const allowDeleteCard = canDeleteLinkedCard(user.cards);
  const vehicles = getDriverVehicles(user);

  if (mode === 'wallet_only') {
    return (
      <PersonalCardWalletPanel
        user={user}
        isGuest={isGuest}
        onUpgradeFromGuest={onUpgradeFromGuest}
        onUpdateSession={onUpdateSession}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Account Screen Header with Back Button + Circular Avatar Photo + Summary */}
      <section
        data-testid="account-header-card"
        className="dz-section-enter rounded-2xl border border-[var(--dz-border)] bg-[var(--dz-surface)] p-5 shadow-[var(--dz-shadow-card)] sm:p-7"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--dz-border)] pb-4">
          <div className="flex items-center gap-3">
            {onBack && (
              <button
                type="button"
                data-testid="account-back-btn"
                onClick={onBack}
                className="dz-focus inline-flex h-10 items-center gap-1.5 rounded-xl border border-[var(--dz-border)] bg-[var(--dz-bg)] px-3.5 text-xs font-semibold text-[var(--dz-ink)] transition-colors hover:border-[var(--dz-primary)] hover:text-[var(--dz-primary)]"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                <span>{t.accountBackBtn}</span>
              </button>
            )}
            <div>
              <div className="text-xs font-semibold text-[var(--dz-primary)]">
                {t.accountScreenEyebrow}
              </div>
              <h1 className="font-display text-xl font-bold text-[var(--dz-ink)] sm:text-2xl">
                {t.accountScreenTitle}
              </h1>
            </div>
          </div>

          {onLogout && (
            <button
              type="button"
              data-testid="account-logout-top-btn"
              onClick={onLogout}
              className="dz-focus inline-flex h-10 items-center gap-2 rounded-xl border border-[#F5C2C2] dark:border-[#7A2830] bg-[var(--dz-danger-bg)] px-4 text-xs font-semibold text-[var(--dz-danger)] transition-opacity hover:opacity-90 whitespace-nowrap"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>{t.logout}</span>
            </button>
          )}
        </div>

        <div className="mt-5 flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-full border-2 border-[var(--dz-primary)]/35 bg-[var(--dz-surface-tint)] shadow-sm">
              {user.avatarUrl ? (
                <img
                  data-testid="account-avatar-image"
                  src={user.avatarUrl}
                  alt={localizePersonName(user.fullName)}
                  className="h-full w-full object-cover"
                />
              ) : (
                <span
                  data-testid="account-avatar-initials"
                  className="flex h-full w-full items-center justify-center font-display text-xl font-extrabold text-[var(--dz-primary)] dark:text-[#60A5FA]"
                >
                  {getInitials(localizePersonName(user.fullName))}
                </span>
              )}
            </div>

            <div className="min-w-0">
              <div className="truncate font-display text-lg font-bold text-[var(--dz-ink)] sm:text-xl">
                {localizePersonName(user.fullName)}
              </div>
              <div className="mt-0.5 font-mono-tabular text-xs font-medium text-[var(--dz-ink-secondary)]">
                {user.phone}
              </div>
              <div className="mt-1 inline-flex items-center gap-1.5 rounded-lg bg-[var(--dz-surface-subtle)] px-2.5 py-1 text-xs font-semibold text-[var(--dz-ink)]">
                <CarFront className="h-3.5 w-3.5 text-[var(--dz-primary)]" aria-hidden="true" />
                <span className="truncate">
                  {localizeCarModel(user.carModel)} · {user.plateNumber}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-col items-start gap-2 sm:items-end">
            <input
              ref={avatarFileInputRef}
              data-testid="account-photo-input"
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => void handleAvatarFileChange(e)}
              className="hidden"
            />
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="account-upload-photo-btn"
                disabled={avatarBusy}
                onClick={() => avatarFileInputRef.current?.click()}
                className="dz-focus inline-flex h-10 items-center gap-2 rounded-xl bg-[var(--dz-primary)] px-4 text-xs font-semibold text-white transition-colors hover:bg-[var(--dz-primary-hover)] disabled:opacity-60 whitespace-nowrap"
              >
                <Camera className="h-4 w-4" aria-hidden="true" />
                <span>{t.accountChangePhotoBtn}</span>
              </button>
              {user.avatarUrl && (
                <button
                  type="button"
                  data-testid="account-remove-photo-btn"
                  disabled={avatarBusy}
                  onClick={() => void handleRemoveAvatar()}
                  className="dz-focus inline-flex h-10 items-center gap-1.5 rounded-xl border border-[var(--dz-border)] bg-[var(--dz-surface)] px-3.5 text-xs font-semibold text-[var(--dz-ink-secondary)] transition-colors hover:border-[#F5C2C2] hover:bg-[var(--dz-danger-bg)] hover:text-[var(--dz-danger)] disabled:opacity-60 whitespace-nowrap"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t.accountRemovePhotoBtn}</span>
                </button>
              )}
            </div>
            <p className="text-[11px] text-[var(--dz-ink-muted)]">
              {t.accountPhotoHint}
            </p>
          </div>
        </div>
      </section>

      {mode === 'full' && (
        <PersonalCardWalletPanel
          user={user}
          isGuest={isGuest}
          onUpgradeFromGuest={onUpgradeFromGuest}
          onUpdateSession={onUpdateSession}
        />
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Linked cards column */}
      <section className="dz-section-enter dz-stagger-1 rounded-2xl border border-[var(--dz-border)] bg-[var(--dz-surface)] p-6 shadow-[var(--dz-shadow-card)] sm:p-8 lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--dz-border)] pb-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-[var(--dz-ink)]">
              {t.linkedCardsTitle}
            </h1>
            <p className="mt-1 text-sm text-[var(--dz-ink-secondary)]">
              {t.linkedCardsSubtitle}
            </p>
            <div className="mt-1.5 font-mono-tabular text-[11px] font-semibold text-[var(--dz-ink-muted)]">
              {t.supportedNetworksLabel}
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setShowAddCard((v) => !v);
              setCardErr(null);
            }}
            className="dz-focus inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[var(--dz-primary)] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[var(--dz-primary-hover)] whitespace-nowrap"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{showAddCard ? t.hideForm : t.addCardBtn}</span>
          </button>
        </div>

        {defaultCard && !showAddCard && (
          <div className="mt-6">
            <BankCardPreview
              cardNumber={defaultCard.maskedNumber}
              holderName={defaultCard.holderName}
              expiry={defaultCard.expiry}
              network={defaultCard.network}
            />
          </div>
        )}

        {cardErr && (
          <div
            role="alert"
            className="dz-feedback-enter mt-5 rounded-xl border border-[#F5C2C2] dark:border-[#7A2830] bg-[var(--dz-danger-bg)] px-4 py-3 text-sm font-medium text-[var(--dz-danger)]"
          >
            {cardErr}
          </div>
        )}

        {showAddCard && (
          <form
            onSubmit={handleAddCard}
            className="dz-panel-enter mt-6 space-y-4 rounded-2xl border border-[var(--dz-border)] bg-[var(--dz-surface-subtle)] p-5"
          >
            <BankCardPreview
              cardNumber={cardNumber}
              holderName={holderName}
              expiry={expiry}
              network={detectCardNetwork(cardNumber)}
            />
            <div>
              <label
                htmlFor="new-card-number"
                className="block text-sm font-semibold text-[var(--dz-ink)]"
              >
                {t.profileNewCardNumberLabel}
              </label>
              <input
                id="new-card-number"
                type="text"
                inputMode="numeric"
                required
                value={cardNumber}
                onChange={(e) => setCardNumber(formatCardNumberInput(e.target.value))}
                placeholder="9860 0102 3456 7898"
                className="dz-focus mt-1.5 h-11 w-full rounded-xl border border-[var(--dz-border)] bg-[var(--dz-surface)] px-3.5 font-mono-tabular text-sm text-[var(--dz-ink)]"
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="new-card-expiry"
                  className="block text-sm font-semibold text-[var(--dz-ink)]"
                >
                  {t.cardExpiryLabel}
                </label>
                <input
                  id="new-card-expiry"
                  type="text"
                  inputMode="numeric"
                  required
                  value={expiry}
                  onChange={(e) => setExpiry(formatExpiryInput(e.target.value))}
                  placeholder="09/29"
                  className="dz-focus mt-1.5 h-11 w-full rounded-xl border border-[var(--dz-border)] bg-[var(--dz-surface)] px-3.5 font-mono-tabular text-sm text-[var(--dz-ink)]"
                />
              </div>
              <div>
                <label
                  htmlFor="new-card-cvc"
                  className="block text-sm font-semibold text-[var(--dz-ink)]"
                >
                  {t.cardCvcLabel}
                </label>
                <input
                  id="new-card-cvc"
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  required
                  value={cvc}
                  onChange={(e) =>
                    setCvc(e.target.value.replace(/\D/g, '').slice(0, 4))
                  }
                  placeholder="777"
                  className="dz-focus mt-1.5 h-11 w-full rounded-xl border border-[var(--dz-border)] bg-[var(--dz-surface)] px-3.5 font-mono-tabular text-sm text-[var(--dz-ink)]"
                />
              </div>
            </div>
            <div>
              <label
                htmlFor="new-card-holder"
                className="block text-sm font-semibold text-[var(--dz-ink)]"
              >
                {t.cardHolderLabel}
              </label>
              <input
                id="new-card-holder"
                type="text"
                required
                value={holderName}
                onChange={(e) => setHolderName(e.target.value.toUpperCase())}
                className="dz-focus mt-1.5 h-11 w-full rounded-xl border border-[var(--dz-border)] bg-[var(--dz-surface)] px-3.5 font-mono-tabular text-sm uppercase text-[var(--dz-ink)]"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="dz-focus flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--dz-primary)] text-sm font-semibold text-white hover:bg-[var(--dz-primary-hover)] disabled:opacity-60"
            >
              <CreditCard className="h-4 w-4" aria-hidden="true" />
              <span>{t.profileBindNewCardBtn}</span>
            </button>
          </form>
        )}

        <div className="mt-6 divide-y divide-[var(--dz-border)] border-t border-[var(--dz-border)]">
          {user.cards.map((card) => (
            <div
              key={card.id}
              className="flex flex-wrap items-center justify-between gap-4 py-4"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-display text-sm font-bold text-[var(--dz-ink)]">
                    {displayCardNetwork(card.network)}
                  </span>
                  <span className="font-mono-tabular text-sm font-medium text-[var(--dz-ink-secondary)]">
                    {card.maskedNumber}
                  </span>
                </div>
                <div className="mt-0.5 font-mono-tabular text-xs text-[var(--dz-ink-muted)]">
                  {t.profileExpiryPrefix} {card.expiry} · {localizePersonName(card.holderName)}
                </div>
              </div>

              <div className="flex items-center gap-2">
                {card.isDefault ? (
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--dz-success)]">
                    <Check className="h-4 w-4" aria-hidden="true" />
                    {t.primaryCard}
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleSetDefault(card.id)}
                    className="dz-focus rounded-lg border border-[var(--dz-border)] bg-[var(--dz-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--dz-primary)] hover:bg-[var(--dz-surface-tint)]"
                  >
                    {t.makePrimary}
                  </button>
                )}

                <button
                  type="button"
                  data-testid={`delete-linked-card-${card.id}`}
                  disabled={busy || !allowDeleteCard}
                  title={!allowDeleteCard ? t.cannotDeleteLastCardHint : undefined}
                  aria-label={`${t.profileDeleteCardAriaPrefix} ${card.network} ${card.last4}`}
                  onClick={() => handleDeleteCard(card.id)}
                  className="dz-focus flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--dz-border)] text-[var(--dz-ink-muted)] hover:border-[#F5C2C2] dark:hover:border-[#7A2830] hover:bg-[var(--dz-danger-bg)] hover:text-[var(--dz-danger)] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          ))}
        </div>
        {!allowDeleteCard && (
          <p
            data-testid="last-card-guard-hint"
            className="mt-3 flex items-center gap-2 rounded-xl border border-[var(--dz-border)] bg-[var(--dz-surface-subtle)] px-3.5 py-2 text-xs font-medium text-[var(--dz-ink-secondary)]"
          >
            <ShieldCheck className="h-4 w-4 shrink-0 text-[var(--dz-primary)]" aria-hidden="true" />
            <span>{t.cannotDeleteLastCardHint}</span>
          </p>
        )}
      </section>

      {/* Driver & Vehicle profile */}
      <section className="dz-section-enter dz-stagger-2 rounded-2xl border border-[var(--dz-border)] bg-[var(--dz-surface)] p-6 shadow-[var(--dz-shadow-sm)] sm:p-8 lg:col-span-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--dz-primary)] dark:text-[#60A5FA]">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              <span>{t.profileAttendantSectionEyebrow}</span>
            </div>
            <h2 className="mt-1 font-display text-xl font-bold text-[var(--dz-ink)]">
              {t.profileDriverCarTitle}
            </h2>
          </div>

          <button
            type="button"
            onClick={() => {
              setShowAddCar((v) => !v);
              setProfileErr(null);
              setProfileMsg(null);
            }}
            className="dz-focus inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[var(--dz-surface-tint)] px-3 py-1.5 text-xs font-semibold text-[var(--dz-primary)] dark:text-[#60A5FA] transition-colors hover:bg-[var(--dz-primary)]/15 whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{showAddCar ? t.hideForm : t.addNewCarBtn}</span>
          </button>
        </div>

        <p className="mt-1 text-xs text-[var(--dz-ink-secondary)]">
          {t.profileAttendantCarHint}
        </p>

        {profileErr && (
          <div
            role="alert"
            className="dz-feedback-enter mt-4 rounded-xl border border-[#F5C2C2] dark:border-[#7A2830] bg-[var(--dz-danger-bg)] px-4 py-3 text-sm font-medium text-[var(--dz-danger)]"
          >
            {profileErr}
          </div>
        )}
        {profileMsg && (
          <div className="dz-feedback-enter mt-4 rounded-xl border border-[#BCE3D3] dark:border-[#1E6B50] bg-[var(--dz-success-bg)] px-4 py-3 text-sm font-medium text-[var(--dz-success)]">
            {profileMsg}
          </div>
        )}

        {showAddCar && (
          <form
            onSubmit={handleAddNewCar}
            className="dz-panel-enter mt-4 space-y-3 rounded-2xl border border-[var(--dz-primary)]/25 bg-[var(--dz-surface-subtle)] p-4"
          >
            <div className="flex items-center gap-2 text-xs font-bold text-[var(--dz-ink)]">
              <CarFront className="h-4 w-4 text-[var(--dz-primary)]" aria-hidden="true" />
              <span>{t.addNewCarBtn}</span>
            </div>
            <div>
              <label
                htmlFor="new-car-model"
                className="block text-xs font-semibold text-[var(--dz-ink-secondary)]"
              >
                {t.newCarModelLabel}
              </label>
              <input
                id="new-car-model"
                type="text"
                list="profile-car-models"
                required
                value={newCarModel}
                onChange={(e) => {
                  const val = e.target.value;
                  setNewCarModel(val);
                  const prof = getVehicleFuelProfile(val);
                  if (
                    !prof.supportsGas &&
                    (newCarFuel === 'metan' || newCarFuel === 'propan')
                  ) {
                    setNewCarFuel(prof.recommendedFuel);
                  }
                }}
                placeholder="BYD Song Plus / Chevrolet Cobalt"
                className="dz-focus mt-1 h-10 w-full rounded-xl border border-[var(--dz-border)] bg-[var(--dz-surface)] px-3 text-sm text-[var(--dz-ink)]"
              />
              <datalist id="profile-car-models">
                {CAR_MODEL_SUGGESTIONS.map((m) => (
                  <option key={m} value={m} />
                ))}
              </datalist>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="new-car-plate"
                  className="block text-xs font-semibold text-[var(--dz-ink-secondary)]"
                >
                  {t.newCarPlateLabel}
                </label>
                <input
                  id="new-car-plate"
                  type="text"
                  required
                  value={newCarPlate}
                  onChange={(e) => setNewCarPlate(e.target.value.toUpperCase())}
                  placeholder="01 B 909 AA"
                  className="dz-focus mt-1 h-10 w-full rounded-xl border border-[var(--dz-border)] bg-[var(--dz-surface)] px-3 font-mono-tabular text-sm uppercase text-[var(--dz-ink)]"
                />
              </div>
              <div>
                <label
                  htmlFor="new-car-fuel"
                  className="block text-xs font-semibold text-[var(--dz-ink-secondary)]"
                >
                  {t.preferredFuelLabel}
                </label>
                <select
                  id="new-car-fuel"
                  value={newCarFuel}
                  onChange={(e) => {
                    const nextFuel = e.target.value as FuelCode;
                    const prof = getVehicleFuelProfile(newCarModel);
                    if (prof.powertrain === 'ev_only') {
                      setProfileErr(t.carEvOnlyWarn);
                      return;
                    }
                    if (!prof.supportsGas && (nextFuel === 'metan' || nextFuel === 'propan')) {
                      setProfileErr(t.carNoGboHybridWarn);
                      setNewCarFuel(prof.recommendedFuel);
                      return;
                    }
                    setProfileErr(null);
                    setNewCarFuel(nextFuel);
                  }}
                  className="dz-focus mt-1 h-10 w-full rounded-xl border border-[var(--dz-border)] bg-[var(--dz-surface)] px-3 text-sm font-medium text-[var(--dz-ink)]"
                >
                  {ALL_FUEL_CODES.map((code) => (
                    <option key={code} value={code}>
                      {fuelShortLabel(code)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {newCarFuel === 'metan' && getVehicleFuelProfile(newCarModel).supportsGas && (
              <div
                data-testid="new-car-metan-safety-notice"
                className="dz-feedback-enter flex items-start gap-2 rounded-xl border border-amber-400/70 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/60 px-3 py-2 text-xs font-semibold text-amber-950 dark:text-amber-100"
              >
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                <span>{t.metanProfileSafetyWarning}</span>
              </div>
            )}
            <button
              type="submit"
              disabled={busy}
              className="dz-focus flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-[var(--dz-primary)] text-xs font-bold text-white transition-colors hover:bg-[var(--dz-primary-hover)] disabled:opacity-60"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>{t.saveNewCarBtn}</span>
            </button>
          </form>
        )}

        {/* Saved garage vehicles */}
        <div className="mt-4 space-y-2">
          <div className="text-xs font-semibold text-[var(--dz-ink-secondary)]">
            {t.myVehiclesTitle} ({vehicles.length})
          </div>
          <div className="space-y-2">
            {vehicles.map((veh) => (
              <div
                key={veh.id}
                className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 text-xs transition-all duration-200 ${
                  veh.isDefault
                    ? 'border-[var(--dz-primary)]/40 bg-[var(--dz-surface-tint)]/60'
                    : 'border-[var(--dz-border)] bg-[var(--dz-surface-subtle)]'
                }`}
              >
                <div className="min-w-0">
                  <div className="font-semibold text-[var(--dz-ink)]">
                    {localizeCarModel(veh.carModel)}
                  </div>
                  <div className="font-mono-tabular text-[11px] text-[var(--dz-ink-secondary)]">
                    {veh.plateNumber} · {fuelShortLabel(veh.preferredFuel)}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  {veh.isDefault ? (
                    <span className="dz-panel-enter inline-flex items-center gap-1 text-[11px] font-bold text-[var(--dz-success)]">
                      <Check className="dz-icon-pop h-3.5 w-3.5" aria-hidden="true" />
                      {t.activeCarBadge}
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleSwitchVehicle(veh.id)}
                      className="dz-focus rounded-lg border border-[var(--dz-border)] bg-[var(--dz-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--dz-primary)] hover:bg-[var(--dz-surface-tint)]"
                    >
                      {t.selectCarBtn}
                    </button>
                  )}
                  {vehicles.length > 1 && (
                    <button
                      type="button"
                      disabled={busy}
                      aria-label={`${t.deleteCarLabel} ${localizeCarModel(veh.carModel)} ${veh.plateNumber}`}
                      onClick={() => handleDeleteVehicle(veh.id)}
                      className="dz-focus flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--dz-border)] bg-[var(--dz-surface)] text-[var(--dz-ink-muted)] hover:border-[#F5C2C2] dark:hover:border-[#7A2830] hover:bg-[var(--dz-danger-bg)] hover:text-[var(--dz-danger)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        <form onSubmit={handleSaveProfile} className="mt-5 space-y-4 border-t border-[var(--dz-border)] pt-4">
          <div>
            <label
              htmlFor="prof-phone"
              className="block text-xs font-semibold text-[var(--dz-ink-secondary)]"
            >
              {t.profileAccountPhoneLabel}
            </label>
            <input
              id="prof-phone"
              data-testid="prof-phone-input"
              type="tel"
              required
              value={phoneInput}
              onChange={(e) => {
                setProfileDirty(true);
                setPhoneInput(formatUzbekPhone(e.target.value));
              }}
              placeholder="+998 90 123 45 67"
              className="dz-focus mt-1 h-11 w-full rounded-xl border border-[var(--dz-border)] bg-[var(--dz-surface)] px-3.5 font-mono-tabular text-sm text-[var(--dz-ink)]"
            />
            <p className="mt-1 text-[11px] text-[var(--dz-ink-muted)]">
              {t.accountPhoneEditableHint}
            </p>
          </div>

          <div>
            <label
              htmlFor="prof-name"
              className="block text-xs font-semibold text-[var(--dz-ink-secondary)]"
            >
              {t.profileDriverNameLabel}
            </label>
            <input
              id="prof-name"
              type="text"
              required
              value={fullName}
              onChange={(e) => {
                setProfileDirty(true);
                setFullName(e.target.value);
              }}
              className="dz-focus mt-1 h-11 w-full rounded-xl border border-[var(--dz-border)] bg-[var(--dz-surface)] px-3.5 text-sm text-[var(--dz-ink)]"
            />
          </div>

          <div>
            <label
              htmlFor="prof-car"
              className="block text-xs font-semibold text-[var(--dz-ink-secondary)]"
            >
              {t.carModelLabel}
            </label>
            <input
              id="prof-car"
              type="text"
              list="profile-car-models"
              required
              value={carModel}
              onChange={(e) => {
                const nextCar = e.target.value;
                setProfileDirty(true);
                setCarModel(nextCar);
                const prof = getVehicleFuelProfile(nextCar);
                if (
                  !prof.supportsGas &&
                  (preferredFuel === 'metan' || preferredFuel === 'propan')
                ) {
                  setPreferredFuel(prof.recommendedFuel);
                }
              }}
              className="dz-focus mt-1 h-11 w-full rounded-xl border border-[var(--dz-border)] bg-[var(--dz-surface)] px-3.5 text-sm text-[var(--dz-ink)]"
            />
          </div>

          <div>
            <label
              htmlFor="prof-plate"
              className="block text-xs font-semibold text-[var(--dz-ink-secondary)]"
            >
              {t.plateNumberLabel}
            </label>
            <input
              id="prof-plate"
              type="text"
              required
              value={plateNumber}
              onChange={(e) => setPlateNumber(e.target.value.toUpperCase())}
              className="dz-focus mt-1 h-11 w-full rounded-xl border border-[var(--dz-border)] bg-[var(--dz-surface)] px-3.5 font-mono-tabular text-sm uppercase text-[var(--dz-ink)]"
            />
          </div>

          <div>
            <label
              htmlFor="prof-fuel"
              className="block text-xs font-semibold text-[var(--dz-ink-secondary)]"
            >
              {t.preferredFuelLabel}
            </label>
            <select
              id="prof-fuel"
              value={preferredFuel}
              onChange={(e) => {
                const nextFuel = e.target.value as FuelCode;
                const prof = getVehicleFuelProfile(carModel);
                if (prof.powertrain === 'ev_only') {
                  setProfileErr(t.carEvOnlyWarn);
                  return;
                }
                if (!prof.supportsGas && (nextFuel === 'metan' || nextFuel === 'propan')) {
                  setProfileErr(t.carNoGboHybridWarn);
                  setPreferredFuel(prof.recommendedFuel);
                  return;
                }
                setProfileErr(null);
                setPreferredFuel(nextFuel);
              }}
              className="dz-focus mt-1 h-11 w-full rounded-xl border border-[var(--dz-border)] bg-[var(--dz-surface)] px-3.5 text-sm font-medium text-[var(--dz-ink)]"
            >
              {ALL_FUEL_CODES.map((code) => (
                <option key={code} value={code}>
                  {fuelFullLabel(code)}
                </option>
              ))}
            </select>
            {preferredFuel === 'metan' && getVehicleFuelProfile(carModel).supportsGas && (
              <div
                data-testid="profile-metan-safety-notice"
                className="dz-feedback-enter mt-2.5 flex items-start gap-2 rounded-xl border border-amber-400/70 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/60 px-3 py-2.5 text-xs font-semibold text-amber-950 dark:text-amber-100"
              >
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                <span>{t.metanProfileSafetyWarning}</span>
              </div>
            )}
          </div>

          <button
            type="submit"
            data-testid="account-save-profile-btn"
            disabled={busy}
            className="dz-focus flex h-11 w-full items-center justify-center rounded-xl border border-[var(--dz-primary)] bg-[var(--dz-surface-tint)] text-sm font-semibold text-[var(--dz-primary)] dark:text-[#60A5FA] transition-colors hover:bg-[var(--dz-primary)]/15 disabled:opacity-60"
          >
            {t.accountSaveProfileBtn}
          </button>
        </form>
      </section>
      </div>

      {/* Language & Theme Settings Card */}
      <section
        data-testid="account-settings-section"
        className="dz-section-enter rounded-2xl border border-[var(--dz-border)] bg-[var(--dz-surface)] p-6 shadow-[var(--dz-shadow-sm)] sm:p-7"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-lg font-bold text-[var(--dz-ink)]">
              {t.accountSettingsTitle}
            </h2>
            {onLogout && (
              <p className="mt-1 text-xs text-[var(--dz-ink-secondary)]">
                {t.accountLogoutSectionHint}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 rounded-xl border border-[var(--dz-border)] bg-[var(--dz-surface-subtle)] px-3 py-2">
              <Globe className="h-4 w-4 text-[var(--dz-primary)]" aria-hidden="true" />
              <span className="text-xs font-semibold text-[var(--dz-ink-secondary)]">
                {t.accountLanguageLabel}:
              </span>
              <LanguageSelector />
            </div>

            <div className="flex items-center gap-2 rounded-xl border border-[var(--dz-border)] bg-[var(--dz-surface-subtle)] px-3 py-2">
              <Palette className="h-4 w-4 text-[var(--dz-primary)]" aria-hidden="true" />
              <span className="text-xs font-semibold text-[var(--dz-ink-secondary)]">
                {t.accountThemeLabel} ({isDark ? t.accountThemeDarkName : t.accountThemeLightName}):
              </span>
              <ThemeToggle />
            </div>
          </div>
        </div>

        {onLogout && (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--dz-border)] pt-4">
            <span className="text-xs text-[var(--dz-ink-muted)]">
              {user.phone}
            </span>
            <button
              type="button"
              data-testid="account-logout-btn"
              onClick={onLogout}
              className="dz-focus inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-[#F5C2C2] dark:border-[#7A2830] bg-[var(--dz-danger-bg)] px-5 text-xs font-bold text-[var(--dz-danger)] transition-opacity hover:opacity-90 whitespace-nowrap"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>{t.logout}</span>
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
