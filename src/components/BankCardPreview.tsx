import { useI18n } from '../lib/i18n';
import type { CardNetwork } from '../types/dezagamiz';

interface BankCardPreviewProps {
  cardNumber: string;
  holderName: string;
  expiry: string;
  network: CardNetwork | null;
  compact?: boolean;
}

export function BankCardPreview({
  cardNumber,
  holderName,
  expiry,
  network,
  compact = false,
}: BankCardPreviewProps) {
  const { t, localizePersonName } = useI18n();
  const cleanChars = cardNumber.replace(/[^0-9•]/g, '');
  const displayGroups = [0, 4, 8, 12].map((start) => {
    const chunk = cleanChars.slice(start, start + 4);
    if (!chunk) return '••••';
    return chunk.padEnd(4, '•');
  });

  return (
    <div
      className={`relative overflow-hidden rounded-2xl border border-[#27272A] bg-[#18181B] text-white shadow-[var(--dz-shadow-card)] ${
        compact ? 'p-5' : 'p-6'
      }`}
    >
      <div className="flex items-center justify-between gap-4">
        <span className="text-xs font-medium tracking-wide text-zinc-400">
          {t.cardPreviewLabel}
        </span>
        <span className="font-display text-base font-bold tracking-tight text-white">
          {network || 'Uzcard / Humo'}
        </span>
      </div>

      <div
        className={`font-mono-tabular text-xl sm:text-2xl font-semibold tracking-wider text-white ${
          compact ? 'mt-4' : 'mt-7'
        }`}
      >
        {displayGroups.join(' ')}
      </div>

      <div
        className={`flex items-end justify-between gap-4 ${
          compact ? 'mt-4' : 'mt-7'
        }`}
      >
        <div className="min-w-0">
          <div className="text-[11px] text-zinc-400">{t.cardHolderLabel}</div>
          <div className="mt-0.5 truncate font-mono-tabular text-sm font-medium uppercase text-white">
            {holderName.trim()
              ? localizePersonName(holderName)
              : t.sampleCardHolderPlaceholder}
          </div>
        </div>
        <div className="shrink-0 text-right">
          <div className="text-[11px] text-zinc-400">{t.cardPreviewExpiryLabel}</div>
          <div className="mt-0.5 font-mono-tabular text-sm font-medium text-white">
            {expiry.trim() || t.cardExpiryLabel}
          </div>
        </div>
      </div>
    </div>
  );
}
