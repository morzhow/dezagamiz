import { useState } from 'react';
import { Eye, EyeOff, Lock } from 'lucide-react';
import { formatDezagamizCardGroups, PERSONAL_CARD_CASHBACK_RATE } from '../lib/dezagamiz';
import { useI18n } from '../lib/i18n';
import type { PersonalCardStyle, PersonalCardTier } from '../types/dezagamiz';
import { AppIcon } from './AppIcon';

interface DezagamizPersonalCardVisualProps {
  cardNumber: string;
  holderName: string;
  expiry: string;
  tier: PersonalCardTier;
  style: PersonalCardStyle;
  balanceUzs: number;
  bonusUzs?: number;
  carModel?: string;
  plateNumber?: string;
  isFrozen?: boolean;
  isPreview?: boolean;
  compact?: boolean;
}

const STYLE_CONFIG: Record<
  PersonalCardStyle,
  {
    surfaceClass: string;
    border: string;
    primaryText: string;
    mutedText: string;
    chipBg: string;
    chipBorder: string;
    buttonBg: string;
  }
> = {
  cobalt: {
    surfaceClass: 'bg-[#2563EB]',
    border: 'border-[#1D4ED8]',
    primaryText: 'text-white',
    mutedText: 'text-blue-100',
    chipBg: 'bg-[#EAB308]',
    chipBorder: 'border-amber-200/50',
    buttonBg: 'bg-white/15 hover:bg-white/25 text-white',
  },
  arctic: {
    surfaceClass: 'bg-[#FFFFFF]',
    border: 'border-[#E2E8F0]',
    primaryText: 'text-[#0F172A]',
    mutedText: 'text-[#64748B]',
    chipBg: 'bg-[#E2E8F0]',
    chipBorder: 'border-[#CBD5E1]',
    buttonBg: 'bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#0F172A]',
  },
  night: {
    surfaceClass: 'bg-[#18181B]',
    border: 'border-[#27272A]',
    primaryText: 'text-[#FAFAFA]',
    mutedText: 'text-[#A1A1AA]',
    chipBg: 'bg-[#D4D4D8]',
    chipBorder: 'border-white/20',
    buttonBg: 'bg-white/10 hover:bg-white/20 text-white',
  },
};

export function DezagamizPersonalCardVisual({
  cardNumber,
  holderName,
  expiry,
  tier,
  style,
  balanceUzs,
  bonusUzs = 0,
  carModel,
  plateNumber,
  isFrozen = false,
  isPreview = false,
  compact = false,
}: DezagamizPersonalCardVisualProps) {
  const { t, formatMoney, localizePersonName, localizeCarModel } = useI18n();
  const [revealNumber, setRevealNumber] = useState(false);

  const theme = STYLE_CONFIG[style] || STYLE_CONFIG.cobalt;
  const cashbackPct = Math.round((PERSONAL_CARD_CASHBACK_RATE[tier] ?? 0.03) * 100);
  const tierLabel = tier === 'prime' ? t.personalCardTierPrime : t.personalCardTierStandard;

  const digits = cardNumber.replace(/\D/g, '');
  const formattedNumber = isPreview
    ? '7788  ••••  ••••  ••••'
    : revealNumber && digits.length === 16
      ? formatDezagamizCardGroups(digits)
      : `7788  ••••  ••••  ${digits.slice(-4) || '••••'}`;

  return (
    <div
      data-testid="dezagamiz-personal-card-visual"
      data-card-style={style}
      data-card-tier={tier}
      className={`relative overflow-hidden rounded-2xl border shadow-[var(--dz-shadow-card)] transition-colors duration-200 ${theme.surfaceClass} ${theme.border} ${theme.primaryText} ${
        compact ? 'p-5' : 'p-6'
      }`}
    >
      {/* Frozen overlay tint */}
      {isFrozen && (
        <div
          aria-hidden="true"
          className="dz-modal-backdrop pointer-events-none absolute inset-0 bg-black/45 backdrop-blur-[1px]"
        />
      )}

      {/* Card header: Logo + Tier & Cashback */}
      <div className="relative flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <AppIcon size="sm" className={style === 'arctic' ? 'ring-1 ring-[#E2E8F0]' : 'ring-1 ring-white/25'} />
          <div>
            <div className="font-display text-base font-extrabold tracking-tight leading-none">
              Veltrix
            </div>
            <div className={`mt-0.5 text-[11px] font-medium ${theme.mutedText}`}>
              {tierLabel} · {t.personalCardCashbackLabel} {cashbackPct}%
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {isFrozen && (
            <span className="dz-panel-enter inline-flex items-center gap-1 rounded-lg bg-[#18181B]/90 px-2 py-1 text-[11px] font-bold text-white">
              <Lock className="dz-icon-pop h-3 w-3" aria-hidden="true" />
              {t.personalCardFrozenBadge}
            </span>
          )}
          {/* Contactless NFC waves */}
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className={`h-5 w-5 ${theme.mutedText}`}
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
          >
            <path d="M8.5 16.5a6.5 6.5 0 0 1 0-9" />
            <path d="M12 18.5a10 10 0 0 1 0-13" />
            <path d="M15.5 20.5a13.5 13.5 0 0 1 0-17" />
          </svg>
        </div>
      </div>

      {/* EMV chip + Live balance */}
      <div className={`relative flex items-center justify-between gap-4 ${compact ? 'mt-4' : 'mt-6'}`}>
        <div
          aria-hidden="true"
          className={`h-8 w-11 rounded-lg border shadow-inner ${theme.chipBg} ${theme.chipBorder} flex items-center justify-center`}
        >
          <div className="grid h-4 w-6 grid-cols-3 gap-0.5 opacity-45">
            <span className="border border-current/70 rounded-[1px]" />
            <span className="border border-current/70 rounded-[1px]" />
            <span className="border border-current/70 rounded-[1px]" />
          </div>
        </div>

        <div className="text-right">
          <div className={`text-[11px] font-medium ${theme.mutedText}`}>
            {t.personalCardBalanceLabel}
          </div>
          <div
            data-testid="personal-card-visual-balance"
            className="font-mono-tabular text-lg font-extrabold tracking-tight sm:text-xl"
          >
            {formatMoney(balanceUzs)}
          </div>
          {bonusUzs > 0 && (
            <div className={`font-mono-tabular text-[11px] font-semibold ${theme.mutedText}`}>
              {t.personalCardBonusLabel}: +{formatMoney(bonusUzs)}
            </div>
          )}
        </div>
      </div>

      {/* 16-digit PAN + Reveal toggle */}
      <div className={`relative flex items-center justify-between gap-2 ${compact ? 'mt-4' : 'mt-5'}`}>
        <div
          data-testid="personal-card-number-display"
          className="font-mono-tabular text-base font-bold tracking-[0.14em] sm:text-lg"
        >
          {formattedNumber}
        </div>

        {!isPreview && digits.length === 16 && (
          <button
            type="button"
            data-testid="toggle-personal-card-number"
            aria-label={revealNumber ? t.personalCardHideNumber : t.personalCardShowNumber}
            onClick={() => setRevealNumber((v) => !v)}
            className={`dz-focus flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors ${theme.buttonBg}`}
          >
            {revealNumber ? (
              <EyeOff key="hide" className="dz-icon-pop h-4 w-4" aria-hidden="true" />
            ) : (
              <Eye key="show" className="dz-icon-pop h-4 w-4" aria-hidden="true" />
            )}
          </button>
        )}
      </div>

      {/* Card footer: Holder + Auto + Expiry */}
      <div className={`relative flex items-end justify-between gap-3 ${compact ? 'mt-4' : 'mt-5'}`}>
        <div className="min-w-0">
          <div className={`truncate font-mono-tabular text-xs font-bold uppercase ${theme.primaryText}`}>
            {holderName.trim()
              ? localizePersonName(holderName)
              : t.personalCardDriverFallback}
          </div>
          {(carModel || plateNumber) && (
            <div className={`mt-0.5 truncate font-mono-tabular text-[11px] ${theme.mutedText}`}>
              {[carModel ? localizeCarModel(carModel) : '', plateNumber]
                .filter(Boolean)
                .join(' · ')}
            </div>
          )}
        </div>

        <div className="shrink-0 text-right">
          <div className={`text-[10px] uppercase ${theme.mutedText}`}>{t.cardPreviewExpiryLabel}</div>
          <div className="font-mono-tabular text-xs font-bold">{expiry}</div>
        </div>
      </div>
    </div>
  );
}
