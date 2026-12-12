import { ArrowRight, CheckCircle2 } from 'lucide-react';
import { useI18n } from '../lib/i18n';
import { AppIcon } from './AppIcon';
import { LanguageSelector } from './LanguageSelector';
import { ThemeToggle } from './ThemeToggle';

interface AppLoadingSplashProps {
  subtitle?: string;
  isLoading?: boolean;
  onProceed?: () => void;
}

export function AppLoadingSplash({
  subtitle,
  isLoading = true,
  onProceed,
}: AppLoadingSplashProps) {
  const { t } = useI18n();

  const effectiveSubtitle = isLoading
    ? subtitle || t.loadingSubtitle
    : t.loadingReadySubtitle;

  return (
    <div
      data-testid="app-loading-splash"
      className="flex min-h-screen flex-col items-center justify-center bg-[var(--dz-bg)] px-4 py-8 text-[var(--dz-ink)]"
    >
      <div className="dz-card-enter w-full max-w-md rounded-2xl border border-[var(--dz-border)] bg-[var(--dz-surface)] p-7 text-center shadow-[var(--dz-shadow-card)] sm:p-9">
        {onProceed && (
          <div className="mb-7 flex items-center justify-between gap-2 border-b border-[var(--dz-border)] pb-4 text-left">
            <span className="whitespace-nowrap text-xs font-medium text-[var(--dz-ink-muted)]">
              {t.open24h}
            </span>
            <div className="flex shrink-0 items-center gap-2">
              <ThemeToggle compact />
              <LanguageSelector compact />
            </div>
          </div>
        )}

        <div className="flex flex-col items-center">
          <AppIcon size="xl" />

          <h1 className="mt-6 text-2xl font-bold tracking-tight text-[var(--dz-ink)] sm:text-3xl">
            {t.loadingTitle}
          </h1>

          <p
            data-testid="splash-status-text"
            className="mt-2 max-w-xs text-sm leading-relaxed text-[var(--dz-ink-secondary)]"
          >
            {effectiveSubtitle}
          </p>

          {/* Clean progress indicator */}
          <div
            aria-label={isLoading ? t.loadingWaitBtn : t.loadingReadySubtitle}
            className="mt-6 h-1.5 w-full max-w-[220px] overflow-hidden rounded-full bg-[var(--dz-surface-subtle)]"
          >
            {isLoading ? (
              <div className="dz-loading-bar h-full rounded-full bg-[var(--dz-primary)]" />
            ) : (
              <div className="h-full w-full rounded-full bg-[var(--dz-primary)] transition-all duration-300" />
            )}
          </div>

          {!isLoading && onProceed && (
            <div className="dz-panel-enter mt-3 flex items-center justify-center gap-1.5 text-xs font-medium text-[var(--dz-success)]">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.splashFooterMeta}</span>
            </div>
          )}

          {onProceed && (
            <button
              type="button"
              data-testid="enter-app-btn"
              disabled={isLoading}
              onClick={onProceed}
              className="dz-focus group mt-7 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--dz-primary)] px-6 text-sm font-semibold text-white transition-colors hover:bg-[var(--dz-primary-hover)] disabled:cursor-wait disabled:opacity-60"
            >
              <span>{isLoading ? t.loadingWaitBtn : t.enterAppBtn}</span>
              {!isLoading && (
                <ArrowRight
                  className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5"
                  aria-hidden="true"
                />
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
