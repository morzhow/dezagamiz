import { useMemo, useState } from 'react';
import { CheckCircle2, Download, Share2, ShieldCheck } from 'lucide-react';
import {
  computeSoliqFiscalId,
  displayCardNetwork,
  generateDeterministicQrMatrix,
} from '../lib/dezagamiz';
import { useI18n } from '../lib/i18n';
import type { FuelOrder } from '../types/dezagamiz';
import { AppIcon } from './AppIcon';

interface FiscalReceiptCardProps {
  order: FuelOrder;
  compact?: boolean;
}

export function FiscalReceiptCard({
  order,
  compact = false,
}: FiscalReceiptCardProps) {
  const {
    t,
    lang,
    formatMoney,
    fuelFullLabel,
    fuelUnit,
    localizeCity,
    localizeStationName,
    localizeAttendantName,
    localizeCarModel,
  } = useI18n();
  const [downloaded, setDownloaded] = useState(false);
  const [shared, setShared] = useState(false);

  const fiscalId = useMemo(
    () => computeSoliqFiscalId(order.receiptCode, order.stationId),
    [order.receiptCode, order.stationId],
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

  const dt = new Date(order.completedAt || order.createdAt);
  const formattedDateTime = dt.toLocaleString(dateLocale, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const volumeValue =
    order.dispensedVolume > 0 ? order.dispensedVolume : order.targetVolume;
  const localizedFuel = fuelFullLabel(order.fuelCode);
  const localizedUnit = fuelUnit(order.fuelCode);
  const localizedStation = localizeStationName(
    order.stationId,
    order.stationName,
  );
  const localizedCity = localizeCity(order.city);
  const localizedAttendant = localizeAttendantName(
    order.attendant.id,
    order.attendant.name,
  );
  const localizedCar = `${localizeCarModel(order.carModel)} · ${order.plateNumber}`;

  const qrPayload = `https://ofd.soliq.uz/check?t=Veltrix&r=${encodeURIComponent(order.receiptCode)}&fm=${encodeURIComponent(fiscalId)}&s=${order.amountUzs}&st=${encodeURIComponent(order.stationId)}`;
  const qrMatrix = useMemo(
    () => generateDeterministicQrMatrix(qrPayload, 25),
    [qrPayload],
  );

  function handleDownloadPng() {
    try {
      const width = 760;
      const height = 1080;
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Crisp receipt paper background
      ctx.fillStyle = '#F8FAFC';
      ctx.fillRect(0, 0, width, height);

      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(32, 32, width - 64, height - 64, 20);
      ctx.fill();
      ctx.stroke();

      // Top brand & Soliq header band
      ctx.fillStyle = '#18181B';
      ctx.beginPath();
      ctx.roundRect(32, 32, width - 64, 140, [20, 20, 0, 0]);
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 34px Inter, system-ui, -apple-system, sans-serif';
      ctx.fillText('Veltrix', 64, 92);

      ctx.fillStyle = '#A1A1AA';
      ctx.font = '600 18px Inter, system-ui, -apple-system, sans-serif';
      ctx.fillText(t.receiptGatewayBadge, 64, 126);

      // Soliq badge inside top header
      ctx.fillStyle = '#16A34A';
      ctx.beginPath();
      ctx.roundRect(width - 270, 62, 206, 40, 10);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 14px Inter, system-ui, -apple-system, sans-serif';
      ctx.fillText('SOLIQ FISCAL', width - 230, 87);

      // Receipt title + total
      ctx.fillStyle = '#475569';
      ctx.font = '600 17px Inter, system-ui, -apple-system, sans-serif';
      ctx.fillText(`${t.receiptTitle} · ${order.receiptCode}`, 64, 218);

      ctx.fillStyle = '#2563EB';
      ctx.font = 'bold 42px "JetBrains Mono", ui-monospace, SFMono-Regular, monospace';
      ctx.fillText(formatMoney(order.amountUzs), 64, 268);

      // Divider
      ctx.strokeStyle = '#E2E8F0';
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(64, 298);
      ctx.lineTo(width - 64, 298);
      ctx.stroke();
      ctx.setLineDash([]);

      const rows: Array<[string, string, string?]> = [
        [t.receiptDateTimeLabel, formattedDateTime],
        [t.trackerDetailStation, `${localizedStation} (${localizedCity})`],
        [t.historyDetailBayFuel, `№${order.bayNumber} · ${localizedFuel}`],
        [
          t.historyColVolume,
          `${volumeValue.toFixed(2)} ${localizedUnit} × ${formatMoney(order.pricePerUnit)}`,
        ],
        [t.historyDetailCar, localizedCar],
        [t.historyDetailAttendant, localizedAttendant],
        [
          t.historyDetailCardPay,
          `${displayCardNetwork(order.cardNetwork)} •••• ${order.cardMasked.slice(-4)}`,
        ],
        ...(order.cashbackUzs && order.cashbackUzs > 0
          ? [
              [
                t.trackerDetailCashback,
                `+${formatMoney(order.cashbackUzs)}`,
                '#16A34A',
              ] as [string, string, string],
            ]
          : []),
        [t.receiptFiscalIdLabel, fiscalId],
      ];

      let y = 342;
      for (const [label, value, color] of rows) {
        ctx.fillStyle = '#475569';
        ctx.font = '500 19px Inter, system-ui, -apple-system, sans-serif';
        ctx.fillText(label, 64, y);

        ctx.fillStyle = color || '#0F172A';
        ctx.font = 'bold 19px Inter, system-ui, -apple-system, sans-serif';
        const measured = ctx.measureText(value).width;
        ctx.fillText(value, Math.max(300, width - 64 - measured), y);
        y += 42;
      }

      // Dashed divider before QR
      ctx.strokeStyle = '#E2E8F0';
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(64, y + 8);
      ctx.lineTo(width - 64, y + 8);
      ctx.stroke();
      ctx.setLineDash([]);

      // Draw crisp QR code
      const qrBoxSize = 210;
      const qrX = (width - qrBoxSize) / 2;
      const qrY = y + 34;
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(qrX - 16, qrY - 16, qrBoxSize + 32, qrBoxSize + 32, 16);
      ctx.fill();
      ctx.stroke();

      const cell = qrBoxSize / qrMatrix.length;
      ctx.fillStyle = '#0F172A';
      qrMatrix.forEach((row, rIdx) => {
        row.forEach((on, cIdx) => {
          if (on) {
            ctx.fillRect(
              qrX + cIdx * cell,
              qrY + rIdx * cell,
              Math.ceil(cell),
              Math.ceil(cell),
            );
          }
        });
      });

      ctx.fillStyle = '#64748B';
      ctx.font = '600 16px Inter, system-ui, -apple-system, sans-serif';
      const caption = t.receiptScanQrLabel;
      const captionW = ctx.measureText(caption).width;
      ctx.fillText(caption, (width - captionW) / 2, qrY + qrBoxSize + 44);

      const url = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = url;
      a.download = `veltrix-${order.receiptCode}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setDownloaded(true);
      window.setTimeout(() => setDownloaded(false), 3200);
    } catch {
      // Ignore unexpected canvas export failures cleanly
    }
  }

  async function handleShareReceipt() {
    const summaryText = [
      `Veltrix · ${t.receiptTitle} ${order.receiptCode}`,
      `${t.trackerDetailStation}: ${localizedStation} (${localizedCity})`,
      `${t.historyDetailBayFuel}: №${order.bayNumber} · ${localizedFuel}`,
      `${t.historyColVolume}: ${volumeValue.toFixed(2)} ${localizedUnit}`,
      `${t.historyDetailTotalCharged}: ${formatMoney(order.amountUzs)}`,
      `${t.receiptDateTimeLabel}: ${formattedDateTime}`,
      `${t.receiptFiscalIdLabel}: ${fiscalId}`,
      qrPayload,
    ].join('\n');

    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({
          title: `Veltrix ${order.receiptCode}`,
          text: summaryText,
        });
        setShared(true);
        window.setTimeout(() => setShared(false), 2600);
        return;
      }
    } catch {
      // Fallback to clipboard copy if share sheet was dismissed or unsupported
    }

    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(summaryText);
        setShared(true);
        window.setTimeout(() => setShared(false), 2600);
      }
    } catch {
      // Ignore clipboard failures
    }
  }

  return (
    <div
      data-testid="fiscal-receipt-card"
      className="overflow-hidden rounded-2xl border border-[var(--dz-border)] bg-[var(--dz-surface)] shadow-[var(--dz-shadow-card)]"
    >
      {/* Top Uzbek payment gateway & Soliq fiscal header */}
      <div className="bg-[#18181B] px-5 py-4 text-white dark:bg-[#09090B] dark:border-b dark:border-[#27272A]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <AppIcon size="sm" className="ring-1 ring-white/25" />
            <div>
              <div className="font-display text-lg font-extrabold tracking-tight">
                Veltrix
              </div>
              <div className="text-[11px] font-medium text-zinc-400">
                {t.receiptGatewayBadge}
              </div>
            </div>
          </div>

          <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#16A34A] px-2.5 py-1 text-[11px] font-bold text-white">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t.receiptSoliqBadge}</span>
          </span>
        </div>

        <div className="mt-3 flex flex-wrap items-baseline justify-between gap-2 border-t border-white/10 pt-3">
          <div>
            <div className="text-[11px] text-zinc-400">
              {t.historyDetailTotalCharged}
            </div>
            <div className="font-mono-tabular text-2xl font-extrabold text-white">
              {formatMoney(order.amountUzs)}
            </div>
          </div>
          <div className="text-right font-mono-tabular">
            <div className="text-[11px] text-zinc-400">{order.receiptCode}</div>
            <div className="text-xs font-semibold text-white">
              {formattedDateTime}
            </div>
          </div>
        </div>
      </div>

      {/* Itemized receipt body */}
      <div className={compact ? 'p-4 space-y-3' : 'p-5 space-y-4'}>
        <dl className="space-y-2 text-xs sm:text-sm">
          <div className="flex justify-between gap-3">
            <dt className="text-[var(--dz-ink-secondary)]">
              {t.trackerDetailStation}
            </dt>
            <dd className="text-right font-semibold text-[var(--dz-ink)]">
              {localizedStation} · {localizedCity}
            </dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-[var(--dz-ink-secondary)]">
              {t.historyDetailBayFuel}
            </dt>
            <dd className="font-semibold text-[var(--dz-ink)]">
              №{order.bayNumber} · {localizedFuel}
            </dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-[var(--dz-ink-secondary)]">
              {t.historyColVolume}
            </dt>
            <dd className="text-right font-mono-tabular font-semibold text-[var(--dz-ink)]">
              <div>
                {volumeValue.toFixed(2)} {localizedUnit} ({t.receiptTariffRateLabel}:{' '}
                {formatMoney(order.pricePerUnit)})
              </div>
              <div
                data-testid="receipt-price-locked-note"
                className="mt-0.5 font-sans text-[11px] font-medium text-[var(--dz-success)]"
              >
                {t.priceLockedForOrderNote}
              </div>
            </dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-[var(--dz-ink-secondary)]">
              {t.historyDetailCar}
            </dt>
            <dd className="font-mono-tabular font-semibold text-[var(--dz-ink)]">
              {localizedCar}
            </dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-[var(--dz-ink-secondary)]">
              {t.historyDetailAttendant}
            </dt>
            <dd className="font-medium text-[var(--dz-ink)]">
              {localizedAttendant}
            </dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-[var(--dz-ink-secondary)]">
              {t.historyDetailCardPay}
            </dt>
            <dd className="font-mono-tabular font-medium text-[var(--dz-ink)]">
              {displayCardNetwork(order.cardNetwork)} ·••• {order.cardMasked.slice(-4)}
            </dd>
          </div>
          {order.cashbackUzs && order.cashbackUzs > 0 ? (
            <div className="flex justify-between gap-3">
              <dt className="text-[var(--dz-ink-secondary)]">
                {t.trackerDetailCashback}
              </dt>
              <dd className="font-mono-tabular font-bold text-[var(--dz-success)]">
                +{formatMoney(order.cashbackUzs)}
              </dd>
            </div>
          ) : null}
          <div className="flex justify-between gap-3 border-t border-dashed border-[var(--dz-border)] pt-2">
            <dt className="text-[var(--dz-ink-muted)]">
              {t.receiptFiscalIdLabel}
            </dt>
            <dd className="font-mono-tabular font-semibold text-[var(--dz-ink)]">
              {fiscalId}
            </dd>
          </div>
        </dl>

        {/* Soliq QR verification + Download button */}
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-[var(--dz-border)] bg-[var(--dz-surface-subtle)] p-4 sm:flex-row sm:items-center">
          <div
            data-testid="fiscal-receipt-qr"
            className="shrink-0 rounded-xl border border-[#E2E8F0] bg-white p-2 shadow-xs"
          >
            <svg
              width={compact ? 92 : 108}
              height={compact ? 92 : 108}
              viewBox={`0 0 ${qrMatrix.length} ${qrMatrix.length}`}
              shapeRendering="crispEdges"
              role="img"
              aria-label={t.receiptScanQrLabel}
            >
              <rect
                width={qrMatrix.length}
                height={qrMatrix.length}
                fill="#FFFFFF"
              />
              {qrMatrix.map((row, rIdx) =>
                row.map((on, cIdx) =>
                  on ? (
                    <rect
                      key={`${rIdx}-${cIdx}`}
                      x={cIdx}
                      y={rIdx}
                      width={1}
                      height={1}
                      fill="#0F172A"
                    />
                  ) : null,
                ),
              )}
            </svg>
          </div>

          <div className="min-w-0 flex-1 space-y-2.5 text-center sm:text-left">
            <p className="text-xs leading-snug text-[var(--dz-ink-secondary)]">
              {t.receiptScanQrLabel}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
              <button
                type="button"
                data-testid="download-fiscal-receipt-btn"
                onClick={handleDownloadPng}
                className="dz-focus inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--dz-primary)] px-4 text-xs font-bold text-white transition-colors hover:bg-[var(--dz-primary-hover)] sm:flex-none whitespace-nowrap"
              >
                {downloaded ? (
                  <>
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    <span>{t.receiptDownloadedMsg}</span>
                  </>
                ) : (
                  <>
                    <Download className="h-4 w-4" aria-hidden="true" />
                    <span>{t.receiptDownloadBtn}</span>
                  </>
                )}
              </button>

              <button
                type="button"
                data-testid="share-fiscal-receipt-btn"
                onClick={() => void handleShareReceipt()}
                className="dz-focus inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-xl border border-[var(--dz-border)] bg-[var(--dz-surface)] px-3.5 text-xs font-bold text-[var(--dz-ink)] transition-colors hover:border-[var(--dz-primary)] hover:text-[var(--dz-primary)] sm:flex-none whitespace-nowrap"
              >
                {shared ? (
                  <>
                    <CheckCircle2 className="h-4 w-4 text-[var(--dz-success)]" aria-hidden="true" />
                    <span className="text-[var(--dz-success)]">{t.receiptSharedCopiedMsg}</span>
                  </>
                ) : (
                  <>
                    <Share2 className="h-4 w-4" aria-hidden="true" />
                    <span>{t.receiptShareBtn}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
