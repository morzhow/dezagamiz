import type { MouseEvent } from 'react';
import { Moon, Sun } from 'lucide-react';
import { useI18n } from '../lib/i18n';
import { useTheme } from '../lib/theme';

interface ThemeToggleProps {
  compact?: boolean;
}

export function ThemeToggle({ compact = false }: ThemeToggleProps) {
  const { theme, isDark, toggleTheme } = useTheme();
  const { t } = useI18n();

  const label = isDark ? t.themeLight : t.themeDark;

  function handleClick(e: MouseEvent<HTMLButtonElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const x =
      e.clientX && e.clientX > 0 ? e.clientX : rect.left + rect.width / 2;
    const y =
      e.clientY && e.clientY > 0 ? e.clientY : rect.top + rect.height / 2;
    toggleTheme({ x, y });
  }

  return (
    <button
      type="button"
      data-testid="theme-toggle-btn"
      data-theme={theme}
      aria-pressed={isDark}
      aria-label={t.themeSwitchAria}
      title={label}
      onClick={handleClick}
      className={`dz-focus inline-flex h-9 shrink-0 items-center justify-center gap-2 rounded-xl border border-[var(--dz-border)] bg-[var(--dz-surface)] text-xs font-semibold text-[var(--dz-ink)] transition-colors duration-150 hover:border-[var(--dz-border-strong)] hover:bg-[var(--dz-surface-subtle)] whitespace-nowrap ${
        compact ? 'px-2 sm:px-3' : 'px-3'
      }`}
    >
      <span
        aria-hidden="true"
        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors duration-200 ${
          isDark
            ? 'border-[#2563EB] bg-[#2563EB]'
            : 'border-[#CBD5E1] bg-[#E2E8F0]'
        }`}
      >
        <span
          className={`dz-toggle-thumb flex h-4 w-4 items-center justify-center rounded-full shadow-xs ${
            isDark
              ? 'translate-x-[17px] bg-[#09090B]'
              : 'translate-x-[2px] bg-white'
          }`}
        >
          {isDark ? (
            <Sun
              key="sun"
              className="dz-icon-pop h-2.5 w-2.5 text-amber-400"
              aria-hidden="true"
            />
          ) : (
            <Moon
              key="moon"
              className="dz-icon-pop h-2.5 w-2.5 text-[#2563EB]"
              aria-hidden="true"
            />
          )}
        </span>
      </span>
      <span className={compact ? 'hidden sm:inline' : 'inline'}>{label}</span>
    </button>
  );
}
