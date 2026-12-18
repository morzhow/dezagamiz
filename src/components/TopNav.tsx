import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
} from 'react';
import {
  Car,
  KeyRound,
  LogOut,
  MapPin,
  ShoppingBag,
  User,
} from 'lucide-react';
import { useI18n } from '../lib/i18n';
import type {
  AccessRole,
  AdminProfileRole,
  AppView,
  DriverUser,
} from '../types/dezagamiz';
import { BrandLogo } from './BrandLogo';
import { LanguageSelector } from './LanguageSelector';
import { ThemeToggle } from './ThemeToggle';

interface TopNavProps {
  activeView: AppView;
  user: DriverUser | null;
  isCreator: boolean;
  creatorRole: AccessRole | null;
  adminProfileRole?: AdminProfileRole | null;
  onSelectView: (view: AppView) => void;
  onOpenProfile: () => void;
  onSwitchCreatorRole: (role: AccessRole) => void;
  onLogout: () => void;
  onLogoTap?: () => void;
}

interface NavItem {
  id: AppView;
  label: string;
  mobileLabel: string;
}

interface SlidingIndicatorState {
  visible: boolean;
  left: number;
  width: number;
  animate: boolean;
  durationMs: number;
  isMoving: boolean;
  sweepIndex: number | null;
}

const INITIAL_INDICATOR_STATE: SlidingIndicatorState = {
  visible: false,
  left: 0,
  width: 0,
  animate: false,
  durationMs: 320,
  isMoving: false,
  sweepIndex: null,
};

function getInitials(name: string | undefined | null): string {
  const parts = (name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'V';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function computeIndicatorRect(
  btn: HTMLButtonElement,
  variant: 'desktop' | 'mobile',
): { left: number; width: number } {
  const rawLeft = btn.offsetLeft;
  const rawWidth = btn.offsetWidth;
  if (variant === 'mobile') {
    const width = Math.min(
      Math.max(36, rawWidth - 24),
      Math.max(44, Math.round(rawWidth * 0.45)),
    );
    const left = rawLeft + Math.round((rawWidth - width) / 2);
    return { left, width };
  }
  return { left: rawLeft, width: rawWidth };
}

function useSlidingNavIndicator(params: {
  containerRef: MutableRefObject<HTMLElement | null>;
  buttonRefs: MutableRefObject<Partial<Record<AppView, HTMLButtonElement | null>>>;
  navItems: NavItem[];
  activeView: AppView;
  structureKey: string;
  reflowKey: string;
  variant: 'desktop' | 'mobile';
}) {
  const {
    containerRef,
    buttonRefs,
    navItems,
    activeView,
    structureKey,
    reflowKey,
    variant,
  } = params;

  const [state, setState] = useState<SlidingIndicatorState>(INITIAL_INDICATOR_STATE);
  const navItemsRef = useRef(navItems);
  navItemsRef.current = navItems;
  const hasPositionedRef = useRef(false);
  const prevActiveIndexRef = useRef(-1);
  const prevStructureKeyRef = useRef(structureKey);
  const sweepTimersRef = useRef<number[]>([]);
  const moveEndTimerRef = useRef<number | null>(null);
  const armRafRef = useRef<number | null>(null);

  const activeIndex = navItems.findIndex((item) => item.id === activeView);

  const clearAnimationTimers = useCallback(() => {
    for (const timerId of sweepTimersRef.current) {
      window.clearTimeout(timerId);
    }
    sweepTimersRef.current = [];
    if (moveEndTimerRef.current !== null) {
      window.clearTimeout(moveEndTimerRef.current);
      moveEndTimerRef.current = null;
    }
    if (armRafRef.current !== null) {
      window.cancelAnimationFrame(armRafRef.current);
      armRafRef.current = null;
    }
  }, []);

  const armTransitionAfterPaint = useCallback(() => {
    if (armRafRef.current !== null) {
      window.cancelAnimationFrame(armRafRef.current);
    }
    armRafRef.current = window.requestAnimationFrame(() => {
      armRafRef.current = window.requestAnimationFrame(() => {
        armRafRef.current = null;
        setState((curr) =>
          curr.visible && !curr.animate ? { ...curr, animate: true } : curr,
        );
      });
    });
  }, []);

  const measureActiveRect = useCallback((): {
    left: number;
    width: number;
    btn: HTMLButtonElement;
  } | null => {
    const containerEl = containerRef.current;
    if (!containerEl || activeIndex < 0) return null;
    if (containerEl.offsetWidth === 0 || containerEl.offsetHeight === 0) return null;
    const item = navItemsRef.current[activeIndex];
    const btn = item ? buttonRefs.current[item.id] : null;
    if (!btn || btn.offsetWidth === 0) return null;
    return {
      ...computeIndicatorRect(btn, variant),
      btn,
    };
  }, [activeIndex, buttonRefs, containerRef, variant]);

  useEffect(() => {
    return () => {
      clearAnimationTimers();
    };
  }, [clearAnimationTimers]);

  useLayoutEffect(() => {
    if (activeIndex < 0) {
      clearAnimationTimers();
      hasPositionedRef.current = false;
      prevActiveIndexRef.current = -1;
      prevStructureKeyRef.current = structureKey;
      setState((prev) =>
        prev.visible || prev.isMoving || prev.sweepIndex !== null
          ? INITIAL_INDICATOR_STATE
          : prev,
      );
      return;
    }

    const rect = measureActiveRect();
    if (!rect) {
      clearAnimationTimers();
      hasPositionedRef.current = false;
      prevStructureKeyRef.current = structureKey;
      setState((prev) =>
        prev.visible ? { ...INITIAL_INDICATOR_STATE } : prev,
      );
      return;
    }

    const structureChanged = prevStructureKeyRef.current !== structureKey;
    const isInitialPosition = !hasPositionedRef.current;
    const prevIndex = prevActiveIndexRef.current;
    const tabChanged = !structureChanged && !isInitialPosition && prevIndex !== activeIndex;

    prevStructureKeyRef.current = structureKey;
    prevActiveIndexRef.current = activeIndex;
    hasPositionedRef.current = true;

    if (!tabChanged) {
      clearAnimationTimers();
      setState((curr) => {
        if (
          curr.visible &&
          curr.left === rect.left &&
          curr.width === rect.width &&
          !curr.isMoving &&
          curr.sweepIndex === null
        ) {
          return curr;
        }
        return {
          visible: true,
          left: rect.left,
          width: rect.width,
          animate: false,
          durationMs: 300,
          isMoving: false,
          sweepIndex: null,
        };
      });
      armTransitionAfterPaint();
      return;
    }

    clearAnimationTimers();

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (prefersReducedMotion) {
      setState({
        visible: true,
        left: rect.left,
        width: rect.width,
        animate: false,
        durationMs: 0,
        isMoving: false,
        sweepIndex: null,
      });
      return;
    }

    const distance = Math.abs(activeIndex - prevIndex);
    const durationMs = Math.min(420, 260 + distance * 45);

    setState({
      visible: true,
      left: rect.left,
      width: rect.width,
      animate: true,
      durationMs,
      isMoving: true,
      sweepIndex: null,
    });

    moveEndTimerRef.current = window.setTimeout(() => {
      moveEndTimerRef.current = null;
      setState((curr) => ({
        ...curr,
        isMoving: false,
        sweepIndex: null,
      }));
    }, durationMs);
  }, [
    activeIndex,
    armTransitionAfterPaint,
    clearAnimationTimers,
    measureActiveRect,
    reflowKey,
    structureKey,
  ]);

  useEffect(() => {
    const containerEl = containerRef.current;
    if (!containerEl) return;

    const handleReflow = () => {
      if (activeIndex < 0) {
        hasPositionedRef.current = false;
        setState((prev) => (prev.visible ? INITIAL_INDICATOR_STATE : prev));
        return;
      }

      const rect = measureActiveRect();
      if (!rect) {
        hasPositionedRef.current = false;
        setState((prev) => (prev.visible ? INITIAL_INDICATOR_STATE : prev));
        return;
      }

      const becameVisible = !hasPositionedRef.current;
      hasPositionedRef.current = true;
      if (becameVisible) {
        prevActiveIndexRef.current = activeIndex;
      }

      let didChange = false;
      setState((curr) => {
        if (
          !becameVisible &&
          curr.visible &&
          curr.left === rect.left &&
          curr.width === rect.width
        ) {
          return curr;
        }
        didChange = true;
        return {
          ...curr,
          visible: true,
          left: rect.left,
          width: rect.width,
          animate: false,
          isMoving: becameVisible ? false : curr.isMoving,
          sweepIndex: becameVisible ? null : curr.sweepIndex,
        };
      });
      if (didChange || becameVisible) {
        armTransitionAfterPaint();
      }
    };

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(handleReflow);
      observer.observe(containerEl);
      for (const item of navItemsRef.current) {
        const btn = buttonRefs.current[item.id];
        if (btn) observer.observe(btn);
      }
    }

    window.addEventListener('resize', handleReflow);
    let cancelled = false;
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      void document.fonts.ready.then(() => {
        if (!cancelled) handleReflow();
      });
    }

    return () => {
      cancelled = true;
      observer?.disconnect();
      window.removeEventListener('resize', handleReflow);
    };
  }, [
    activeIndex,
    armTransitionAfterPaint,
    buttonRefs,
    containerRef,
    measureActiveRect,
    structureKey,
  ]);

  return state;
}

export function TopNav({
  activeView,
  user,
  isCreator,
  creatorRole,
  adminProfileRole,
  onSelectView,
  onOpenProfile,
  onSwitchCreatorRole,
  onLogout,
  onLogoTap,
}: TopNavProps) {
  const { t, lang, localizePersonName } = useI18n();
  const isAdminView = isCreator && creatorRole === 'admin';
  const adminRoleLabel =
    adminProfileRole === 'admin'
      ? t.adminRoleDirectorTitle
      : adminProfileRole === 'operator'
        ? t.adminRoleOperatorTitle
        : adminProfileRole === 'moderator'
          ? t.adminRoleJuryTitle
          : t.adminRoleSuperAdminTitle;

  const navItems: NavItem[] = useMemo(
    () =>
      isAdminView
        ? [
            { id: 'creator', label: t.navAdminPanel, mobileLabel: t.navAdminShort },
            { id: 'stations', label: t.navStationsAndPrices, mobileLabel: t.navStationsShort },
          ]
        : [
            { id: 'stations', label: t.navStationsAndPrices, mobileLabel: t.navStationsShort },
            { id: 'fuel', label: t.navPurchaseAndServices, mobileLabel: t.navPurchaseShort },
          ],
    [
      isAdminView,
      t.navAdminPanel,
      t.navAdminShort,
      t.navPurchaseAndServices,
      t.navPurchaseShort,
      t.navStationsAndPrices,
      t.navStationsShort,
    ],
  );
  const structureKey = `${isAdminView ? 'admin' : 'driver'}:${navItems.map((i) => i.id).join(',')}`;
  const reflowKey = `${lang}:${adminRoleLabel}`;

  const desktopNavRef = useRef<HTMLElement | null>(null);
  const desktopButtonRefs = useRef<Partial<Record<AppView, HTMLButtonElement | null>>>({});
  const mobileNavRef = useRef<HTMLElement | null>(null);
  const mobileTrackInnerRef = useRef<HTMLDivElement | null>(null);
  const mobileButtonRefs = useRef<Partial<Record<AppView, HTMLButtonElement | null>>>({});

  const desktopIndicator = useSlidingNavIndicator({
    containerRef: desktopNavRef,
    buttonRefs: desktopButtonRefs,
    navItems,
    activeView,
    structureKey,
    reflowKey,
    variant: 'desktop',
  });

  const mobileIndicator = useSlidingNavIndicator({
    containerRef: mobileTrackInnerRef,
    buttonRefs: mobileButtonRefs,
    navItems,
    activeView,
    structureKey,
    reflowKey,
    variant: 'mobile',
  });

  const displayName = user?.fullName ? localizePersonName(user.fullName) : 'Veltrix';
  const initials = getInitials(displayName);
  const isProfileOpen = activeView === 'profile';

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-[var(--dz-border)] bg-[var(--dz-surface)]/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-4 sm:h-16 sm:px-6 lg:px-8">
          {/* Zone 1: Brand wordmark + rotating app icon (5 clicks arm hidden Admin entry) */}
          <a
            href={isAdminView ? '#creator' : '#stations'}
            data-testid="brand-logo-trigger"
            onClick={(e) => {
              e.preventDefault();
              onLogoTap?.();
            }}
            className="dz-focus select-none rounded-lg whitespace-nowrap shrink-0"
          >
            <BrandLogo />
          </a>

          {/* Zone 2: Clean two-part segmented section nav with continuous sliding track indicator */}
          <nav
            ref={desktopNavRef}
            aria-label={t.primaryNavAria}
            className="relative hidden lg:flex h-full items-center gap-6"
          >
            {navItems.map((item) => {
              const isActive = activeView === item.id;
              return (
                <button
                  key={item.id}
                  ref={(el) => {
                    desktopButtonRefs.current[item.id] = el;
                  }}
                  type="button"
                  data-testid={`nav-tab-${item.id}`}
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => onSelectView(item.id)}
                  className={`dz-focus relative flex items-center gap-2 py-2 text-sm font-semibold transition-colors duration-100 whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'text-[var(--dz-primary)] dark:text-[#60A5FA]'
                      : 'text-[var(--dz-ink-secondary)] hover:text-[var(--dz-ink)]'
                  }`}
                >
                  {item.id === 'stations' ? (
                    <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : item.id === 'fuel' ? (
                    <ShoppingBag className="h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : (
                    <KeyRound className="h-4 w-4 shrink-0" aria-hidden="true" />
                  )}
                  <span>{item.label}</span>
                </button>
              );
            })}

            {/* Continuous horizontal track rail */}
            <span
              aria-hidden="true"
              data-testid="desktop-nav-track"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-[var(--dz-border)]"
            />

            {/* Persistent sliding active tab indicator */}
            <span
              aria-hidden="true"
              data-testid="desktop-nav-indicator"
              data-active-view={activeView}
              data-moving={desktopIndicator.isMoving ? 'true' : 'false'}
              style={{
                width: `${desktopIndicator.width}px`,
                transform: `translate3d(${desktopIndicator.left}px, 0, 0)`,
                opacity: desktopIndicator.visible ? 1 : 0,
                transition: desktopIndicator.animate
                  ? `transform ${desktopIndicator.durationMs}ms cubic-bezier(0.36, 0.06, 0.22, 1.04), width ${Math.max(240, desktopIndicator.durationMs - 20)}ms cubic-bezier(0.32, 0.08, 0.24, 1), opacity 160ms ease`
                  : 'none',
              }}
              className="dz-nav-slider pointer-events-none absolute bottom-0 left-0 h-[3px] will-change-transform"
            >
              <span
                className={`block h-full w-full origin-bottom rounded-full bg-[var(--dz-primary)] transition-transform duration-200 ease-out ${
                  desktopIndicator.isMoving ? 'scale-y-115' : 'scale-y-100'
                }`}
              />
            </span>
          </nav>

          {/* Zone 3: Theme + Language + Admin controls (if active) + Circular Account Avatar */}
          <div className="flex items-center gap-2 shrink-0">
            <ThemeToggle compact />
            <LanguageSelector compact />

            {isAdminView ? (
              <>
                <span
                  data-testid="topnav-admin-role-badge"
                  className="hidden sm:inline-flex items-center gap-1 rounded-xl border border-[var(--dz-border-strong)] bg-[var(--dz-surface-subtle)] px-2.5 py-1.5 text-[11px] font-bold text-[var(--dz-ink)] whitespace-nowrap shrink-0"
                >
                  <KeyRound className="h-3 w-3 text-[var(--dz-primary)]" aria-hidden="true" />
                  <span>{adminRoleLabel}</span>
                </span>
                <button
                  type="button"
                  onClick={() => onSwitchCreatorRole('driver')}
                  className="dz-focus hidden sm:inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[var(--dz-border-strong)] bg-[var(--dz-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--dz-ink)] transition-colors hover:bg-[var(--dz-surface-subtle)] whitespace-nowrap shrink-0"
                >
                  <User className="h-3.5 w-3.5 text-[var(--dz-primary)]" aria-hidden="true" />
                  <span>{t.switchToDriver}</span>
                </button>
                <button
                  type="button"
                  onClick={onLogout}
                  aria-label={t.logout}
                  className="dz-focus inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[var(--dz-border)] bg-[var(--dz-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--dz-ink)] transition-colors hover:bg-[var(--dz-surface-subtle)] whitespace-nowrap shrink-0"
                >
                  <LogOut className="h-3.5 w-3.5 text-[var(--dz-primary)]" aria-hidden="true" />
                  <span className="hidden sm:inline">{t.logout}</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                data-testid="header-profile-avatar-btn"
                aria-label={t.accountAvatarAria}
                aria-pressed={isProfileOpen}
                title={displayName}
                onClick={onOpenProfile}
                className={`dz-focus group relative flex h-9 w-9 items-center justify-center overflow-hidden rounded-full border transition-all duration-150 sm:h-10 sm:w-10 shrink-0 ${
                  isProfileOpen
                    ? 'border-[var(--dz-primary)] ring-2 ring-[var(--dz-primary)]/35 shadow-sm'
                    : 'border-[var(--dz-border-strong)] hover:border-[var(--dz-primary)]'
                }`}
              >
                {user?.avatarUrl ? (
                  <img
                    src={user.avatarUrl}
                    alt={displayName}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <span className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#2563EB] to-[#1D4ED8] font-display text-xs font-bold tracking-tight text-white sm:text-sm">
                    {initials}
                  </span>
                )}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Mobile & tablet bottom 2-tab bar with continuous sliding top track indicator */}
      <nav
        ref={mobileNavRef}
        aria-label={t.mobileNavAria}
        className="fixed bottom-0 left-0 right-0 z-40 flex h-14 items-stretch border-t border-[var(--dz-border)] bg-[var(--dz-surface)]/95 backdrop-blur-md lg:hidden"
      >
        <div
          ref={mobileTrackInnerRef}
          className="relative flex w-full items-stretch"
        >
          {/* Continuous horizontal track rail */}
          <span
            aria-hidden="true"
            data-testid="mobile-nav-track"
            className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-[var(--dz-border)]"
          />

          {/* Persistent sliding active mobile indicator */}
          <span
            aria-hidden="true"
            data-testid="mobile-nav-indicator"
            data-active-view={activeView}
            data-moving={mobileIndicator.isMoving ? 'true' : 'false'}
            style={{
              width: `${mobileIndicator.width}px`,
              transform: `translate3d(${mobileIndicator.left}px, 0, 0)`,
              opacity: mobileIndicator.visible ? 1 : 0,
              transition: mobileIndicator.animate
                ? `transform ${mobileIndicator.durationMs}ms cubic-bezier(0.36, 0.06, 0.22, 1.04), width ${Math.max(240, mobileIndicator.durationMs - 20)}ms cubic-bezier(0.32, 0.08, 0.24, 1), opacity 160ms ease`
                : 'none',
            }}
            className="dz-nav-slider pointer-events-none absolute top-0 left-0 h-[3px] will-change-transform"
          >
            <span
              className={`block h-full w-full origin-top rounded-b-full bg-[var(--dz-primary)] transition-transform duration-200 ease-out ${
                mobileIndicator.isMoving ? 'scale-y-115' : 'scale-y-100'
              }`}
            />
          </span>

          {navItems.map((item) => {
            const isActive = activeView === item.id;
            const Icon =
              item.id === 'stations'
                ? MapPin
                : item.id === 'fuel'
                  ? ShoppingBag
                  : KeyRound;
            return (
              <button
                key={item.id}
                ref={(el) => {
                  mobileButtonRefs.current[item.id] = el;
                }}
                type="button"
                data-testid={`mobile-nav-tab-${item.id}`}
                aria-current={isActive ? 'page' : undefined}
                onClick={() => onSelectView(item.id)}
                className={`dz-focus relative flex flex-1 flex-col items-center justify-center gap-0.5 px-2 text-[11px] font-semibold transition-colors duration-100 ${
                  isActive
                    ? 'text-[var(--dz-primary)] dark:text-[#60A5FA]'
                    : 'text-[var(--dz-ink-muted)] hover:text-[var(--dz-ink)]'
                }`}
              >
                <Icon
                  className={`h-5 w-5 transition-transform duration-200 ${
                    isActive ? 'scale-105' : ''
                  }`}
                  aria-hidden="true"
                />
                <span className="truncate max-w-full px-1">{item.mobileLabel}</span>
              </button>
            );
          })}
          {isAdminView && (
            <button
              type="button"
              onClick={() => onSwitchCreatorRole('driver')}
              className="dz-focus flex flex-1 flex-col items-center justify-center gap-0.5 px-2 text-[11px] font-semibold text-[var(--dz-primary)] transition-colors"
            >
              <User className="h-5 w-5" aria-hidden="true" />
              <span className="truncate max-w-full px-1">{t.navDriverShort}</span>
            </button>
          )}
        </div>
      </nav>
    </>
  );
}

export { Car };

