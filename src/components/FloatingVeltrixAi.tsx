import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import {
  Bot,
  Loader2,
  MapPin,
  Navigation,
  RotateCcw,
  Send,
  X,
} from 'lucide-react';
import { formatCoordinates } from '../lib/dezagamiz';
import { sendAssistantChatMessage } from '../api/client';
import { evaluateLocalAssistantQuery } from '../lib/assistantEngine';
import { useI18n } from '../lib/i18n';
import type {
  AppView,
  AssistantAction,
  AssistantChatMessage,
  DriverUser,
  FuelCode,
  FuelOrder,
  FuelStation,
  GeoPermissionState,
  GpsErrorCode,
  LatLngPoint,
  LocationSourceMode,
  StationCityFilter,
} from '../types/dezagamiz';

interface FloatingVeltrixAiProps {
  visible: boolean;
  user: DriverUser | null;
  orders: FuelOrder[];
  activeOrder: FuelOrder | null;
  stations: FuelStation[];
  selectedStationId: string;
  selectedCity: StationCityFilter;
  driverLocation: LatLngPoint | null;
  locationMode?: LocationSourceMode;
  geoPermission: GeoPermissionState;
  gpsErrorCode?: GpsErrorCode | null;
  onSelectStationFromAssistant: (
    stationId: string,
    fuelCode?: FuelCode,
    navigateTo?: 'fuel' | 'stations',
  ) => void;
  onNavigateView: (view: AppView) => void;
}

export function FloatingVeltrixAi({
  visible,
  user,
  orders,
  activeOrder,
  stations,
  selectedStationId,
  selectedCity,
  driverLocation,
  locationMode = 'city',
  geoPermission,
  gpsErrorCode = null,
  onSelectStationFromAssistant,
  onNavigateView,
}: FloatingVeltrixAiProps) {
  const { t, lang, localizeCity, localizeCarModel, localizeStationName } =
    useI18n();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<AssistantChatMessage[]>(() => [
    {
      id: 'floating-welcome',
      role: 'assistant',
      text: t.assistantWelcome,
      createdAt: new Date().toISOString(),
    },
  ]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const quickChips = useMemo(
    () => [
      { id: 'today', label: t.aiChipTodaySpent },
      { id: 'month', label: t.aiChipMonthStats },
      { id: 'cheapest', label: t.aiChipCheapestNearby },
      { id: 'safety', label: t.aiChipSafetyRules },
    ],
    [
      t.aiChipTodaySpent,
      t.aiChipMonthStats,
      t.aiChipCheapestNearby,
      t.aiChipSafetyRules,
    ],
  );

  useEffect(() => {
    const el = scrollRef.current;
    if (el && open) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages, open, sending]);

  if (!visible) return null;

  const locationSummary = driverLocation?.isLive
    ? `${t.gpsSourceLiveLabel}${typeof driverLocation.accuracy === 'number' ? ` ±${driverLocation.accuracy}${t.meterUnit}` : ''} · ${formatCoordinates(driverLocation.lat, driverLocation.lng)}`
    : locationMode === 'custom' && driverLocation
      ? `${t.gpsSourceMapPointLabel} (${formatCoordinates(driverLocation.lat, driverLocation.lng)})`
      : selectedCity !== 'all'
        ? `${t.gpsSourceCityLabel}: ${localizeCity(selectedCity)}`
        : driverLocation?.label
          ? localizeCity(driverLocation.label)
          : gpsErrorCode || geoPermission === 'denied'
            ? `GPS: ${gpsErrorCode || 'PERMISSION_DENIED'}`
            : t.assistantAllCitiesLabel;

  async function handleSubmitText(rawText: string) {
    const clean = rawText.trim();
    if (!clean || sending) return;

    const userMsg: AssistantChatMessage = {
      id: `f-usr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      role: 'user',
      text: clean,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');

    // 1. Instant zero-latency local analytics & intent engine
    const localResult = evaluateLocalAssistantQuery({
      query: clean,
      lang,
      user,
      orders,
      activeOrder,
      stations,
      driverLocation,
      locationMode,
      selectedCity,
      selectedStationId,
      geoPermission,
      gpsErrorCode,
    });

    if (localResult) {
      const assistantMsg: AssistantChatMessage = {
        id: `f-loc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        role: 'assistant',
        text: localResult.reply,
        createdAt: new Date().toISOString(),
        actions: localResult.actions,
      };
      setMessages((prev) => [...prev, assistantMsg]);
      return;
    }

    // 2. Fallback to backend Gemini assistant for open-ended conversation
    setSending(true);
    try {
      const historyPayload = messages
        .filter((m) => m.id !== 'floating-welcome')
        .slice(-8)
        .map((m) => ({ role: m.role, text: m.text }));
      const res = await sendAssistantChatMessage({
        message: clean,
        history: historyPayload,
        context: {
          selectedStationId,
          selectedCity,
          driverLocation,
          lang,
        },
      });
      const assistantMsg: AssistantChatMessage = {
        id: `f-ai-${Date.now().toString(36)}`,
        role: 'assistant',
        text: res.reply,
        createdAt: new Date().toISOString(),
        actions: res.actions,
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `f-err-${Date.now().toString(36)}`,
          role: 'assistant',
          text: t.assistantErrReply,
          createdAt: new Date().toISOString(),
        },
      ]);
    } finally {
      setSending(false);
    }
  }

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    void handleSubmitText(input);
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSubmitText(input);
    }
  }

  function handleActionClick(act: AssistantAction) {
    if (act.type === 'select_station') {
      onSelectStationFromAssistant(
        act.stationId,
        act.fuelCode,
        act.navigateTo || (act.actionKind === 'map' ? 'stations' : 'fuel'),
      );
      setOpen(false);
    } else if (act.type === 'navigate') {
      onNavigateView(act.view);
      setOpen(false);
    }
  }

  function handleResetChat() {
    setMessages([
      {
        id: 'floating-welcome',
        role: 'assistant',
        text: t.assistantWelcome,
        createdAt: new Date().toISOString(),
      },
    ]);
  }

  return (
    <div className="pointer-events-none fixed bottom-[70px] right-3 z-40 flex flex-col items-end gap-2.5 sm:right-5 lg:bottom-6 lg:right-6">
      {open && (
        <section
          role="dialog"
          aria-label={t.veltrixAiFloatingBtn}
          data-testid="floating-veltrix-ai-drawer"
          className="dz-panel-enter pointer-events-auto flex max-h-[min(74dvh,560px)] w-[min(calc(100vw-24px),400px)] flex-col overflow-hidden rounded-2xl border border-[var(--dz-border)] bg-[var(--dz-surface)] shadow-2xl"
        >
          {/* Drawer Header */}
          <div className="flex items-start justify-between gap-2 border-b border-[var(--dz-border)] px-4 py-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--dz-primary)] text-white">
                <Bot className="h-4.5 w-4.5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h2 className="truncate font-display text-sm font-bold text-[var(--dz-ink)]">
                  {t.veltrixAiFloatingBtn}
                </h2>
                <p className="truncate text-[11px] text-[var(--dz-ink-secondary)]">
                  {user
                    ? `${localizeCarModel(user.carModel)} · ${locationSummary}`
                    : t.veltrixAiFloatingSubtitle}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                aria-label={t.assistantClearBtn}
                title={t.assistantClearBtn}
                onClick={handleResetChat}
                className="dz-focus flex h-8 w-8 items-center justify-center rounded-lg text-[var(--dz-ink-muted)] hover:bg-[var(--dz-surface-subtle)] hover:text-[var(--dz-ink)]"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                data-testid="floating-ai-close-btn"
                aria-label={t.closeAria}
                onClick={() => setOpen(false)}
                className="dz-focus flex h-8 w-8 items-center justify-center rounded-lg text-[var(--dz-ink-muted)] hover:bg-[var(--dz-surface-subtle)] hover:text-[var(--dz-ink)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* 1-Click Quick Prompt Chips */}
          <div
            data-testid="floating-ai-quick-chips"
            className="flex flex-wrap gap-1.5 border-b border-[var(--dz-border)] bg-[var(--dz-bg)] px-3.5 py-2.5"
          >
            {quickChips.map((chip) => (
              <button
                key={chip.id}
                type="button"
                data-testid={`ai-quick-chip-${chip.id}`}
                disabled={sending}
                onClick={() => void handleSubmitText(chip.label)}
                className="dz-focus rounded-xl border border-[var(--dz-border)] bg-[var(--dz-surface)] px-2.5 py-1.5 text-left text-[11px] font-medium text-[var(--dz-ink-secondary)] transition-colors hover:border-[var(--dz-primary)] hover:text-[var(--dz-primary)] disabled:opacity-60"
              >
                {chip.label}
              </button>
            ))}
          </div>

          {/* Conversation Feed */}
          <div
            ref={scrollRef}
            data-testid="floating-ai-messages"
            className="flex-1 space-y-2.5 overflow-y-auto bg-[var(--dz-bg)]/60 p-3.5"
          >
            {messages.map((msg) => {
              const isUser = msg.role === 'user';
              const text =
                msg.id === 'floating-welcome' ? t.assistantWelcome : msg.text;
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${
                    isUser ? 'items-end' : 'items-start'
                  }`}
                >
                  <div
                    className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                      isUser
                        ? 'bg-[var(--dz-primary)] text-white'
                        : 'border border-[var(--dz-border)] bg-[var(--dz-surface)] text-[var(--dz-ink)]'
                    }`}
                  >
                    {text}

                    {!isUser && msg.actions && msg.actions.length > 0 && (
                      <div className="mt-2.5 flex min-w-0 flex-wrap gap-1.5 border-t border-[var(--dz-border)] pt-2">
                        {msg.actions.map((act, idx) => {
                          if (act.type === 'select_station') {
                            const isRoute = act.actionKind === 'route';
                            return (
                              <button
                                key={`${act.stationId}-${idx}`}
                                type="button"
                                data-testid={`floating-ai-action-${act.actionKind || 'station'}-${act.stationId}`}
                                onClick={() => handleActionClick(act)}
                                className={`dz-focus box-border inline-flex min-h-[34px] max-w-full items-center justify-center gap-1.5 overflow-hidden rounded-xl px-3 py-1.5 text-[11px] font-semibold leading-tight transition-colors ${
                                  isRoute
                                    ? 'bg-[var(--dz-primary)] text-white hover:bg-[var(--dz-primary-hover)]'
                                    : 'border border-[var(--dz-primary)] bg-[var(--dz-surface-tint)] text-[var(--dz-primary)] hover:bg-[var(--dz-primary)] hover:text-white'
                                }`}
                              >
                                {isRoute ? (
                                  <Navigation
                                    className="h-3 w-3 shrink-0"
                                    aria-hidden="true"
                                  />
                                ) : (
                                  <MapPin
                                    className="h-3 w-3 shrink-0"
                                    aria-hidden="true"
                                  />
                                )}
                                <span className="min-w-0 truncate whitespace-nowrap">
                                  {act.label ||
                                    localizeStationName(
                                      act.stationId,
                                      act.stationName,
                                    ) ||
                                    t.assistantActionOpenStation}
                                </span>
                              </button>
                            );
                          }
                          if (act.type === 'navigate') {
                            return (
                              <button
                                key={`f-nav-${act.view}-${idx}`}
                                type="button"
                                onClick={() => handleActionClick(act)}
                                className="dz-focus box-border inline-flex min-h-[34px] max-w-full items-center justify-center gap-1.5 overflow-hidden rounded-xl border border-[var(--dz-border)] bg-[var(--dz-surface-subtle)] px-3 py-1.5 text-[11px] font-semibold leading-tight text-[var(--dz-ink)] hover:border-[var(--dz-primary)] hover:text-[var(--dz-primary)]"
                              >
                                <span className="min-w-0 truncate whitespace-nowrap">{act.label || act.view}</span>
                              </button>
                            );
                          }
                          return null;
                        })}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}

            {sending && (
              <div className="flex items-center gap-2 text-xs text-[var(--dz-ink-secondary)]">
                <Loader2
                  className="h-3.5 w-3.5 animate-spin text-[var(--dz-primary)]"
                  aria-hidden="true"
                />
                <span>{t.assistantThinking}</span>
              </div>
            )}
          </div>

          {/* Input Form */}
          <form
            onSubmit={handleFormSubmit}
            className="flex items-end gap-2 border-t border-[var(--dz-border)] bg-[var(--dz-surface)] p-3"
          >
            <textarea
              data-testid="floating-ai-input"
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={t.assistantPlaceholder}
              className="dz-focus max-h-24 min-h-[40px] flex-1 resize-none rounded-xl border border-[var(--dz-border)] bg-[var(--dz-bg)] px-3 py-2 text-xs text-[var(--dz-ink)] placeholder:text-[var(--dz-ink-muted)]"
            />
            <button
              type="submit"
              data-testid="floating-ai-send-btn"
              disabled={sending || !input.trim()}
              aria-label={t.assistantSendBtn}
              className="dz-focus flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--dz-primary)] text-white transition-colors hover:bg-[var(--dz-primary-hover)] disabled:cursor-not-allowed disabled:opacity-55"
            >
              {sending ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Send className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </form>
        </section>
      )}

      {/* Compact Floating Trigger Button */}
      <button
        type="button"
        data-testid="floating-veltrix-ai-btn"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="dz-focus pointer-events-auto inline-flex min-h-[44px] items-center gap-2 rounded-2xl border border-[#1D4ED8] bg-[var(--dz-primary)] px-4 py-2.5 text-xs font-bold text-white shadow-lg transition-transform hover:scale-[1.02] hover:bg-[var(--dz-primary-hover)] active:scale-[0.98]"
      >
        {open ? (
          <X className="h-4 w-4" aria-hidden="true" />
        ) : (
          <Bot className="h-4 w-4" aria-hidden="true" />
        )}
        <span className="whitespace-nowrap">{t.veltrixAiFloatingBtn}</span>
      </button>
    </div>
  );
}
