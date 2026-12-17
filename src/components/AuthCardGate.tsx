import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CarFront,
  Check,
  Clock,
  CreditCard,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  ShieldCheck,
  SlidersHorizontal,
  UserCheck,
} from 'lucide-react';
import {
  enterGuestMode,
  loginWithPhone,
  registerAndBindCard,
  sendSmsCode,
  switchCreatorRole,
  unlockCreatorSection,
  verifySmsCodeWithServer,
} from '../api/client';
import {
  CAR_MODEL_SUGGESTIONS,
  detectCardNetwork,
  formatCardNumberInput,
  formatExpiryInput,
  formatUzbekPhone,
  getVehicleFuelProfile,
  normalizeUzbekPlate,
  validateCardExpiry,
  validateCardNumber,
  validateUzbekPhone,
  validateUzbekPlate,
} from '../lib/dezagamiz';
import { useI18n } from '../lib/i18n';
import type { AccessRole, AdminProfileRole, FuelCode, SessionPayload } from '../types/dezagamiz';
import { AppIcon } from './AppIcon';
import { BankCardPreview } from './BankCardPreview';
import { BrandLogo } from './BrandLogo';
import { LanguageSelector } from './LanguageSelector';
import heroStationImg from '../assets/images/hero_station_uzbekistan_1794645013755.jpg';
import { ThemeToggle } from './ThemeToggle';

interface AuthCardGateProps {
  onSuccess: (payload: SessionPayload) => void;
  initialMode?: 'register' | 'login' | 'guest' | 'creator';
  secretAdminUnlocked?: boolean;
  onExitSecretAdmin?: () => void;
  guestExpiredNotice?: boolean;
}

export function AuthCardGate({
  onSuccess,
  initialMode = 'register',
  secretAdminUnlocked = false,
  onExitSecretAdmin,
  guestExpiredNotice = false,
}: AuthCardGateProps) {
  const { t, fuelShortLabel, localizeCardError } = useI18n();
  const [secretRevealed, setSecretRevealed] = useState(
    Boolean(secretAdminUnlocked || initialMode === 'creator'),
  );
  const [mode, setMode] = useState<'register' | 'login' | 'guest' | 'creator'>(
    secretAdminUnlocked || initialMode === 'creator'
      ? 'creator'
      : initialMode,
  );
  const [regGasWarning, setRegGasWarning] = useState<string | null>(null);
  const gateLogoClicksRef = useRef(0);
  const gateLogoTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (secretAdminUnlocked || initialMode === 'creator') {
      setSecretRevealed(true);
      setMode('creator');
    } else if (initialMode) {
      setMode(initialMode);
    }
  }, [secretAdminUnlocked, initialMode]);

  useEffect(() => {
    return () => {
      if (gateLogoTimerRef.current !== null) {
        window.clearTimeout(gateLogoTimerRef.current);
      }
    };
  }, []);

  function handleGateLogoTap() {
    if (gateLogoTimerRef.current !== null) {
      window.clearTimeout(gateLogoTimerRef.current);
      gateLogoTimerRef.current = null;
    }
    const next = gateLogoClicksRef.current + 1;
    if (next >= 5) {
      gateLogoClicksRef.current = 0;
      setSecretRevealed(true);
      setMode('creator');
      setError(null);
      return;
    }
    gateLogoClicksRef.current = next;
    gateLogoTimerRef.current = window.setTimeout(() => {
      gateLogoClicksRef.current = 0;
      gateLogoTimerRef.current = null;
    }, 2500);
  }
  const [step, setStep] = useState<1 | 2 | 3>(1);

  // Step 1: Driver & Vehicle registration
  const [fullName, setFullName] = useState('');
  const [carModel, setCarModel] = useState('');
  const [plateNumber, setPlateNumber] = useState('');
  const [preferredFuel, setPreferredFuel] = useState<FuelCode>('metan');

  // Step 2: Phone & SMS verification
  const [phone, setPhone] = useState('+998 ');
  const [smsSent, setSmsSent] = useState(false);
  const [smsInput, setSmsInput] = useState('');
  const [resendTimer, setResendTimer] = useState(0);
  const [isSendingSms, setIsSendingSms] = useState(false);
  const [isVerifyingSms, setIsVerifyingSms] = useState(false);
  const [isPhoneVerified, setIsPhoneVerified] = useState(false);

  // Step 3: Credit / Bank card binding
  const [cardNumber, setCardNumber] = useState('');
  const [expiry, setExpiry] = useState('');
  const [holderName, setHolderName] = useState('');
  const [cvc, setCvc] = useState('');

  // Login mode
  const [loginPhone, setLoginPhone] = useState('+998 ');

  // Creator mode
  const [creatorCode, setCreatorCode] = useState('');
  const [showCreatorCode, setShowCreatorCode] = useState(false);
  const [creatorVerified, setCreatorVerified] = useState(false);
  const [verifiedAdminProfileRole, setVerifiedAdminProfileRole] =
    useState<AdminProfileRole | null>(null);
  const [availableAdminRoles, setAvailableAdminRoles] = useState<
    AdminProfileRole[]
  >([]);

  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (resendTimer <= 0) return;
    const id = window.setInterval(() => {
      setResendTimer((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [resendTimer]);

  const detectedNetwork = detectCardNetwork(cardNumber);

  function handleStep1Submit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (fullName.trim().length < 2) {
      setError(t.errEnterFullName);
      return;
    }
    if (carModel.trim().length < 2) {
      setError(t.errEnterCarModel);
      return;
    }
    if (!validateUzbekPlate(plateNumber)) {
      setError(t.errEnterUzPlate);
      return;
    }

    if (!holderName.trim()) {
      setHolderName(fullName.trim().toUpperCase());
    }
    setStep(2);
  }

  async function handleSendSms() {
    setError(null);
    const cleanPhone = phone.replace(/\D/g, '');
    if (cleanPhone.length < 9 || !validateUzbekPhone(phone)) {
      setError(t.errEnterUzPhone);
      return;
    }

    setIsSendingSms(true);
    try {
      await sendSmsCode(`+${cleanPhone}`);
      setSmsInput('');
      setSmsSent(true);
      setIsPhoneVerified(false);
      setResendTimer(60);
    } catch {
      setError(t.errSmsSendFailed);
    } finally {
      setIsSendingSms(false);
    }
  }

  async function handleVerifySmsSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const cleanPhone = phone.replace(/\D/g, '');
    if (cleanPhone.length < 9 || !validateUzbekPhone(phone)) {
      setError(t.errEnterUzPhone);
      return;
    }
    if (!smsSent) {
      setError(t.errSendSmsFirst);
      return;
    }
    if (smsInput.trim().length < 4) {
      setError(t.errEnterSmsCode);
      return;
    }

    setIsVerifyingSms(true);
    try {
      const result = await verifySmsCodeWithServer(
        `+${cleanPhone}`,
        smsInput.trim(),
      );
      if (!result.ok || !result.verified) {
        setError(t.errSmsCodeInvalid);
        return;
      }
      setIsPhoneVerified(true);
      setStep(3);
    } catch {
      setError(t.errSmsVerifyNetworkFailed);
    } finally {
      setIsVerifyingSms(false);
    }
  }

  async function handleStep3Submit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (!isPhoneVerified) {
      setError(t.errVerifyPhoneFirst);
      setStep(2);
      return;
    }

    const cardCheck = validateCardNumber(cardNumber);
    if (!cardCheck.valid) {
      setError(localizeCardError(cardCheck.error));
      return;
    }
    if (!validateCardExpiry(expiry)) {
      setError(t.errEnterCardExpiry);
      return;
    }
    if (holderName.trim().length < 3) {
      setError(t.errEnterCardHolder);
      return;
    }
    if (!/^\d{3,4}$/.test(cvc.trim())) {
      setError(t.errEnterCardCvc);
      return;
    }

    setSubmitting(true);
    try {
      const payload = await registerAndBindCard({
        fullName: fullName.trim(),
        phone,
        carModel: carModel.trim(),
        plateNumber: normalizeUzbekPlate(plateNumber),
        preferredFuel,
        cardNumber,
        expiry,
        holderName: holderName.trim().toUpperCase(),
        cvc: cvc.trim(),
      });
      onSuccess(payload);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.errRegisterFailed);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLoginSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (!validateUzbekPhone(loginPhone)) {
      setError(t.errEnterUzPhone);
      return;
    }

    setSubmitting(true);
    try {
      const payload = await loginWithPhone(loginPhone);
      onSuccess(payload);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t.errLoginFailed,
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleEnterGuest() {
    setError(null);
    setSubmitting(true);
    try {
      const payload = await enterGuestMode();
      onSuccess(payload);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t.guestExpiredNotice,
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreatorSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await unlockCreatorSection(creatorCode, 'admin');
      const resolvedRole = res.adminProfileRole ?? 'boss';
      setVerifiedAdminProfileRole(resolvedRole);
      setAvailableAdminRoles(
        res.availableAdminRoles && res.availableAdminRoles.length > 0
          ? res.availableAdminRoles
          : [resolvedRole],
      );
      setCreatorVerified(true);
    } catch (err) {
      const apiErr = err as { errorCode?: string; status?: number };
      if (apiErr?.errorCode === 'INVALID_CREATOR_CODE' || apiErr?.status === 403) {
        setError(t.errCreatorCodeInvalid);
      } else {
        setError(err instanceof Error ? err.message : t.errCreatorCodeInvalid);
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleChooseCreatorRole(
    role: AccessRole,
    adminProfileRole?: AdminProfileRole,
  ) {
    setError(null);
    setSubmitting(true);
    try {
      const payload = await switchCreatorRole(role, adminProfileRole);
      onSuccess(payload);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t.errChooseRoleFailed,
      );
    } finally {
      setSubmitting(false);
    }
  }

  function getRoleMeta(role: AdminProfileRole) {
    switch (role) {
      case 'admin':
        return { title: t.adminRoleDirectorTitle, scope: t.adminRoleDirectorScope };
      case 'operator':
        return { title: t.adminRoleOperatorTitle, scope: t.adminRoleOperatorScope };
      case 'moderator':
        return { title: t.adminRoleJuryTitle, scope: t.adminRoleJuryScope };
      case 'boss':
      default:
        return { title: t.adminRoleSuperAdminTitle, scope: t.adminRoleSuperAdminScope };
    }
  }

  function fillSampleCard(sampleNumber: string) {
    setCardNumber(formatCardNumberInput(sampleNumber));
    setExpiry('08/29');
    if (!holderName.trim()) {
      setHolderName((fullName.trim() || t.sampleCardHolderPlaceholder).toUpperCase());
    }
    setCvc('777');
    setError(null);
  }

  return (
    <div className="min-h-screen bg-[var(--dz-bg)] text-[var(--dz-ink)]">
      {/* Compact brand header with app icon, theme toggle and language switcher */}
      <header className="border-b border-[var(--dz-border)] bg-[var(--dz-surface)]">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3.5 sm:px-8">
          <button
            type="button"
            data-testid="gate-brand-logo-trigger"
            onClick={handleGateLogoTap}
            className="dz-focus select-none rounded-lg text-left"
          >
            <BrandLogo />
          </button>
          <div className="flex items-center gap-2.5 sm:gap-3">
            <div className="hidden sm:flex items-center gap-2 text-xs font-medium text-[var(--dz-ink-secondary)]">
              <Lock className="h-4 w-4 shrink-0 text-[var(--dz-primary)]" aria-hidden="true" />
              <span>{t.gateBadge}</span>
            </div>
            <ThemeToggle compact />
            <LanguageSelector />
          </div>
        </div>
      </header>

      <main className="mx-auto grid max-w-7xl grid-cols-1 items-stretch gap-8 px-4 py-6 sm:px-8 lg:grid-cols-12 lg:py-10">
        {/* Left column: Clean modern architectural showcase */}
        <section
          data-testid="gate-steps-showcase"
          className="dz-section-enter flex flex-col justify-between overflow-hidden rounded-2xl border border-[var(--dz-border)] bg-[var(--dz-surface)] text-[var(--dz-ink)] shadow-[var(--dz-shadow-card)] lg:col-span-6"
        >
          <div className="p-6 sm:p-8 lg:p-10">
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--dz-primary)] dark:text-[#60A5FA]">
              {t.heroEyebrow}
            </p>
            <h1 className="mt-3 text-3xl font-bold leading-tight text-[var(--dz-ink)] sm:text-4xl">
              {t.heroTitle}
            </h1>
            <p className="mt-4 max-w-xl text-base leading-relaxed text-[var(--dz-ink-secondary)]">
              {t.heroSubtitle}
            </p>

            <div className="mt-8 grid grid-cols-1 gap-3.5 sm:grid-cols-3">
              <div
                data-testid="landing-step-card-1"
                className="rounded-xl border border-[var(--dz-border)] bg-[var(--dz-bg)] dark:bg-[#202024] p-4 transition-colors"
              >
                <div className="font-mono-tabular text-xs font-semibold text-[var(--dz-primary)] dark:text-[#60A5FA]">
                  {t.step1Label}
                </div>
                <div className="mt-1.5 text-sm font-semibold text-[var(--dz-ink)]">
                  {t.step1Title}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-[var(--dz-ink-secondary)]">
                  {t.step1Desc}
                </p>
              </div>
              <div
                data-testid="landing-step-card-2"
                className="rounded-xl border border-[var(--dz-border)] bg-[var(--dz-bg)] dark:bg-[#202024] p-4 transition-colors"
              >
                <div className="font-mono-tabular text-xs font-semibold text-[var(--dz-primary)] dark:text-[#60A5FA]">
                  {t.step2Label}
                </div>
                <div className="mt-1.5 text-sm font-semibold text-[var(--dz-ink)]">
                  {t.step2Title}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-[var(--dz-ink-secondary)]">
                  {t.step2Desc}
                </p>
              </div>
              <div
                data-testid="landing-step-card-3"
                className="rounded-xl border border-[var(--dz-border)] bg-[var(--dz-bg)] dark:bg-[#202024] p-4 transition-colors"
              >
                <div className="font-mono-tabular text-xs font-semibold text-[var(--dz-primary)] dark:text-[#60A5FA]">
                  {t.step3Label}
                </div>
                <div className="mt-1.5 text-sm font-semibold text-[var(--dz-ink)]">
                  {t.step3Title}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-[var(--dz-ink-secondary)]">
                  {t.step3Desc}
                </p>
              </div>
            </div>

            {/* Fuel safety distinction badges: Methane (exit car) vs Propane/Petrol (stay in cabin) */}
            <div
              data-testid="landing-safety-badges"
              className="mt-6 space-y-2.5 rounded-xl border border-[var(--dz-border)] bg-[var(--dz-bg)] dark:bg-[#202024] p-4 text-xs leading-relaxed"
            >
              <div className="flex items-start gap-2.5 font-semibold text-[#B45309] dark:text-amber-300">
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 shrink-0 text-[#D97706] dark:text-amber-400"
                  aria-hidden="true"
                />
                <span>{t.heroSafetyMetanBadge}</span>
              </div>
              <div className="flex items-start gap-2.5 border-t border-[var(--dz-border)] pt-2.5 font-medium text-[#15803D] dark:text-emerald-300">
                <ShieldCheck
                  className="mt-0.5 h-4 w-4 shrink-0 text-[#16A34A] dark:text-emerald-400"
                  aria-hidden="true"
                />
                <span>{t.heroSafetyCabinBadge}</span>
              </div>
            </div>
          </div>

          <div className="relative mt-2 h-60 w-full overflow-hidden border-t border-[var(--dz-border)] bg-[var(--dz-surface-subtle)] sm:h-72">
            <img
              src={heroStationImg}
              alt={t.heroImageAlt}
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover transition-transform duration-500 ease-out hover:scale-[1.02]"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent"
            />
            <div className="absolute bottom-4 left-6 right-6 flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-white">
              <span>{t.heroCities}</span>
              <span className="font-mono-tabular text-zinc-200">
                {t.heroPriceFrom}
              </span>
            </div>
          </div>
        </section>

        {/* Right column: Mandatory Registration & Card Gate + 3-Day Guest + Creator */}
        <section className="dz-card-enter dz-stagger-1 flex flex-col justify-start rounded-2xl border border-[var(--dz-border)] bg-[var(--dz-surface)] p-6 shadow-[var(--dz-shadow-card)] sm:p-8 lg:col-span-6">
          {guestExpiredNotice && (
            <div
              role="alert"
              className="dz-feedback-enter mb-4 rounded-xl border border-[var(--dz-danger)]/30 bg-[var(--dz-danger-bg)] px-4 py-3 text-sm font-medium text-[var(--dz-danger)]"
            >
              {t.guestExpiredNotice}
            </div>
          )}

          {/* Visible Mode Switcher: ONLY driver modes (Register, Login, Guest 3d) — Admin entry is hidden */}
          {!(mode === 'creator' && secretRevealed) && (
            <div
              role="tablist"
              aria-label={t.entryModeAria}
              className="grid grid-cols-3 gap-1 rounded-xl bg-[var(--dz-surface-subtle)] p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'register'}
                onClick={() => {
                  setMode('register');
                  setError(null);
                }}
                className={`min-h-[42px] rounded-lg px-2 py-2 text-xs font-semibold transition-all duration-150 whitespace-nowrap ${
                  mode === 'register'
                    ? 'bg-[var(--dz-surface)] text-[var(--dz-primary)] dark:text-[#60A5FA] shadow-xs'
                    : 'text-[var(--dz-ink-secondary)] hover:text-[var(--dz-ink)]'
                }`}
              >
                {t.tabRegister}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'login'}
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
                className={`min-h-[42px] rounded-lg px-2 py-2 text-xs font-semibold transition-all duration-150 whitespace-nowrap ${
                  mode === 'login'
                    ? 'bg-[var(--dz-surface)] text-[var(--dz-primary)] dark:text-[#60A5FA] shadow-xs'
                    : 'text-[var(--dz-ink-secondary)] hover:text-[var(--dz-ink)]'
                }`}
              >
                {t.tabLogin}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'guest'}
                onClick={() => {
                  setMode('guest');
                  setError(null);
                }}
                className={`min-h-[42px] rounded-lg px-2 py-2 text-xs font-semibold transition-all duration-150 whitespace-nowrap ${
                  mode === 'guest'
                    ? 'bg-[var(--dz-surface)] text-[var(--dz-primary)] dark:text-[#60A5FA] shadow-xs'
                    : 'text-[var(--dz-ink-secondary)] hover:text-[var(--dz-ink)]'
                }`}
              >
                {t.tabGuest}
              </button>
            </div>
          )}

          <div
            key={`${mode}-${step}-${creatorVerified ? 'verified' : 'locked'}`}
            className="dz-panel-enter"
          >
          {mode === 'register' ? (
            <div className="mt-6">
              {/* 3-Step progress bar */}
              <div className="grid grid-cols-3 gap-2 border-b border-[var(--dz-border)] pb-4">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full font-mono-tabular text-xs font-bold ${
                      step === 1
                        ? 'bg-[var(--dz-primary)] text-white'
                        : 'bg-[var(--dz-success-bg)] text-[var(--dz-success)]'
                    }`}
                  >
                    {step > 1 ? <Check className="h-3.5 w-3.5" /> : '1'}
                  </span>
                  <div className="min-w-0">
                    <div className="truncate text-[10px] font-medium text-[var(--dz-ink-muted)]">
                      {t.stage1Of3}
                    </div>
                    <div className="truncate text-xs font-semibold text-[var(--dz-ink)]">
                      {t.driverAndCar}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full font-mono-tabular text-xs font-bold ${
                      step === 2
                        ? 'bg-[var(--dz-primary)] text-white'
                        : step > 2
                          ? 'bg-[var(--dz-success-bg)] text-[var(--dz-success)]'
                          : 'bg-[var(--dz-surface-subtle)] text-[var(--dz-ink-muted)]'
                    }`}
                  >
                    {step > 2 ? <Check className="h-3.5 w-3.5" /> : '2'}
                  </span>
                  <div className="min-w-0">
                    <div className="truncate text-[10px] font-medium text-[var(--dz-ink-muted)]">
                      {t.stage2Of3}
                    </div>
                    <div className="truncate text-xs font-semibold text-[var(--dz-ink)]">
                      {t.stepPhoneSmsTitle}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full font-mono-tabular text-xs font-bold ${
                      step === 3
                        ? 'bg-[var(--dz-primary)] text-white'
                        : 'bg-[var(--dz-surface-subtle)] text-[var(--dz-ink-muted)]'
                    }`}
                  >
                    3
                  </span>
                  <div className="min-w-0">
                    <div className="truncate text-[10px] font-medium text-[var(--dz-ink-muted)]">
                      {t.stage3Of3}
                    </div>
                    <div className="truncate text-xs font-semibold text-[var(--dz-ink)]">
                      {t.cardBinding}
                    </div>
                  </div>
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className="dz-feedback-enter mt-5 rounded-xl border border-[#F5C2C2] dark:border-[#7A2830] bg-[var(--dz-danger-bg)] px-4 py-3 text-sm font-medium text-[var(--dz-danger)]"
                >
                  {error}
                </div>
              )}

              {step === 1 ? (
                <form onSubmit={handleStep1Submit} className="mt-6 space-y-4">
                  <div>
                    <label
                      htmlFor="reg-fullname"
                      className="block text-sm font-semibold text-[var(--dz-ink)]"
                    >
                      {t.fullNameLabel}
                    </label>
                    <input
                      id="reg-fullname"
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => {
                        setFullName(e.target.value);
                        if (error) setError(null);
                      }}
                      placeholder={t.sampleFullNamePlaceholder}
                      className="dz-focus mt-1.5 h-11 w-full rounded-xl border border-[var(--dz-border)] bg-[var(--dz-surface)] px-3.5 text-sm text-[var(--dz-ink)] placeholder:text-[var(--dz-ink-muted)]"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="reg-car"
                        className="block text-sm font-semibold text-[var(--dz-ink)]"
                      >
                        {t.carModelLabel}
                      </label>
                      <input
                        id="reg-car"
                        type="text"
                        list="reg-car-models"
                        required
                        value={carModel}
                        onChange={(e) => {
                          const nextCar = e.target.value;
                          setCarModel(nextCar);
                          const profile = getVehicleFuelProfile(nextCar);
                          if (profile.powertrain === 'ev_only') {
                            setRegGasWarning(t.carEvOnlyWarn);
                          } else if (
                            !profile.supportsGas &&
                            (preferredFuel === 'metan' || preferredFuel === 'propan')
                          ) {
                            setPreferredFuel(profile.recommendedFuel);
                            setRegGasWarning(null);
                          } else {
                            setRegGasWarning(null);
                          }
                        }}
                        placeholder="Chevrolet Cobalt / BYD Song Plus"
                        className="dz-focus mt-1.5 h-11 w-full rounded-xl border border-[var(--dz-border)] bg-[var(--dz-surface)] px-3.5 text-sm text-[var(--dz-ink)] placeholder:text-[var(--dz-ink-muted)]"
                      />
                      <datalist id="reg-car-models">
                        {CAR_MODEL_SUGGESTIONS.map((modelName) => (
                          <option key={modelName} value={modelName} />
                        ))}
                      </datalist>
                    </div>

                    <div>
                      <label
                        htmlFor="reg-plate"
                        className="block text-sm font-semibold text-[var(--dz-ink)]"
                      >
                        {t.plateNumberLabel}
                      </label>
                      <input
                        id="reg-plate"
                        type="text"
                        required
                        value={plateNumber}
                        onChange={(e) =>
                          setPlateNumber(e.target.value.toUpperCase())
                        }
                        placeholder="01 A 777 AA"
                        className="dz-focus mt-1.5 h-11 w-full rounded-xl border border-[var(--dz-border)] bg-[var(--dz-surface)] px-3.5 font-mono-tabular text-sm uppercase text-[var(--dz-ink)] placeholder:text-[var(--dz-ink-muted)]"
                      />
                    </div>
                  </div>

                  <div>
                    <span className="block text-sm font-semibold text-[var(--dz-ink)]">
                      {t.preferredFuelLabel}
                    </span>
                    <div className="mt-1.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {(['metan', 'propan', 'ai92', 'ai95'] as FuelCode[]).map(
                        (code) => {
                          const profile = getVehicleFuelProfile(carModel);
                          const gasBlocked =
                            !profile.supportsGas &&
                            (code === 'metan' || code === 'propan');
                          return (
                            <button
                              key={code}
                              type="button"
                              onClick={() => {
                                if (profile.powertrain === 'ev_only') {
                                  setRegGasWarning(t.carEvOnlyWarn);
                                  return;
                                }
                                if (gasBlocked) {
                                  setRegGasWarning(t.carNoGboHybridWarn);
                                  setPreferredFuel(profile.recommendedFuel);
                                  return;
                                }
                                setRegGasWarning(null);
                                setPreferredFuel(code);
                              }}
                              className={`min-h-[44px] rounded-xl border px-3 py-2 text-xs font-semibold transition-colors duration-150 whitespace-nowrap ${
                                gasBlocked
                                  ? 'border-amber-300/70 dark:border-amber-800/70 bg-amber-50/40 dark:bg-amber-950/20 text-[var(--dz-ink-muted)]'
                                  : preferredFuel === code
                                    ? 'border-[var(--dz-primary)] bg-[var(--dz-surface-tint)] text-[var(--dz-primary)] dark:text-[#60A5FA]'
                                    : 'border-[var(--dz-border)] bg-[var(--dz-surface)] text-[var(--dz-ink-secondary)] hover:border-[var(--dz-border-strong)]'
                              }`}
                            >
                              {fuelShortLabel(code)}
                            </button>
                          );
                        },
                      )}
                    </div>
                    {regGasWarning ? (
                      <div className="dz-feedback-enter mt-2 flex items-start gap-2 rounded-xl border border-amber-400/70 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/60 px-3 py-2 text-xs font-semibold text-amber-950 dark:text-amber-100">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                        <span>{regGasWarning}</span>
                      </div>
                    ) : preferredFuel === 'metan' && getVehicleFuelProfile(carModel).supportsGas ? (
                      <div
                        data-testid="reg-metan-safety-notice"
                        className="dz-feedback-enter mt-2 flex items-start gap-2 rounded-xl border border-amber-400/70 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/60 px-3 py-2.5 text-xs font-semibold text-amber-950 dark:text-amber-100"
                      >
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                        <span>{t.metanProfileSafetyWarning}</span>
                      </div>
                    ) : null}
                  </div>

                  <button
                    type="submit"
                    data-testid="reg-step1-next-btn"
                    className="dz-focus mt-2 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--dz-primary)] px-6 text-sm font-semibold text-white transition-colors hover:bg-[var(--dz-primary-hover)]"
                  >
                    <span>{t.nextToPhoneBtn}</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </form>
              ) : step === 2 ? (
                <form onSubmit={handleVerifySmsSubmit} className="mt-6 space-y-4">
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--dz-border)] bg-[var(--dz-surface-subtle)] px-3.5 py-2.5 text-xs text-[var(--dz-ink-secondary)]">
                    <span className="truncate font-medium">
                      {fullName} · {carModel} ({normalizeUzbekPlate(plateNumber)})
                    </span>
                    <button
                      type="button"
                      data-testid="reg-edit-step1-btn"
                      onClick={() => {
                        setStep(1);
                        setError(null);
                      }}
                      className="dz-focus shrink-0 font-semibold text-[var(--dz-primary)] underline"
                    >
                      {t.editStepBtn}
                    </button>
                  </div>

                  <div>
                    <label
                      htmlFor="reg-phone"
                      className="block text-sm font-semibold text-[var(--dz-ink)]"
                    >
                      {t.phoneLabel}
                    </label>
                    <div className="mt-1.5 flex flex-col gap-2 sm:flex-row">
                      <input
                        id="reg-phone"
                        data-testid="reg-phone-input"
                        type="tel"
                        required
                        value={phone}
                        onChange={(e) => {
                          const nextPhone = formatUzbekPhone(e.target.value);
                          setPhone(nextPhone);
                          setIsPhoneVerified(false);
                          if (smsSent) setSmsSent(false);
                          if (error) setError(null);
                        }}
                        placeholder="+998 90 123 45 67"
                        className="dz-focus h-11 flex-1 rounded-xl border border-[var(--dz-border)] bg-[var(--dz-surface)] px-3.5 font-mono-tabular text-sm text-[var(--dz-ink)] placeholder:text-[var(--dz-ink-muted)]"
                      />
                      <button
                        type="button"
                        data-testid="reg-send-sms-btn"
                        disabled={isSendingSms || resendTimer > 0}
                        onClick={handleSendSms}
                        className="dz-focus h-11 shrink-0 rounded-xl bg-[var(--dz-primary)] px-4 text-xs font-semibold text-white transition-colors hover:bg-[var(--dz-primary-hover)] disabled:opacity-50 whitespace-nowrap"
                      >
                        {isSendingSms
                          ? t.sendingSmsBtn
                          : resendTimer > 0
                            ? `${t.resendSmsPrefix} (${resendTimer}s)`
                            : t.getSmsCodeBtn}
                      </button>
                    </div>
                  </div>

                  {smsSent && (
                    <div
                      data-testid="reg-sms-sent-hint"
                      className="dz-feedback-enter rounded-xl border border-[#B9E2CC] dark:border-[#1E6045] bg-[var(--dz-success-bg)] px-3.5 py-2.5 text-xs font-medium text-[var(--dz-success)]"
                    >
                      {t.smsSentHintPrefix}
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="reg-sms-code"
                      className="block text-sm font-semibold text-[var(--dz-ink)]"
                    >
                      {t.smsCodeLabel}
                    </label>
                    <input
                      id="reg-sms-code"
                      data-testid="reg-sms-input"
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={smsInput}
                      onChange={(e) => {
                        setSmsInput(e.target.value.replace(/\D/g, ''));
                        if (error) setError(null);
                      }}
                      placeholder={t.smsCodePlaceholder}
                      className="dz-focus mt-1.5 h-11 w-full rounded-xl border border-[var(--dz-border)] bg-[var(--dz-surface)] px-3.5 font-mono-tabular text-sm tracking-widest text-[var(--dz-ink)] placeholder:text-[var(--dz-ink-muted)]"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-3">
                    <button
                      type="button"
                      onClick={() => {
                        setStep(1);
                        setError(null);
                      }}
                      className="dz-focus flex h-12 items-center justify-center gap-2 rounded-xl border border-[var(--dz-border)] bg-[var(--dz-surface)] px-4 text-sm font-semibold text-[var(--dz-ink)] transition-colors hover:bg-[var(--dz-surface-subtle)]"
                    >
                      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                      <span>{t.back}</span>
                    </button>
                    <button
                      type="submit"
                      data-testid="reg-verify-sms-btn"
                      disabled={isVerifyingSms}
                      className="dz-focus flex h-12 items-center justify-center gap-2 rounded-xl bg-[var(--dz-primary)] px-6 text-sm font-semibold text-white transition-colors hover:bg-[var(--dz-primary-hover)] disabled:opacity-60 sm:col-span-2"
                    >
                      <span>
                        {isVerifyingSms ? t.verifyingSmsBtn : t.verifySmsContinueBtn}
                      </span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </form>
              ) : (
                <form onSubmit={handleStep3Submit} className="mt-4 space-y-3.5">
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--dz-border)] bg-[var(--dz-surface-subtle)] px-3.5 py-2.5 text-xs text-[var(--dz-ink-secondary)]">
                    <span className="truncate font-medium">
                      {fullName} · {phone} ({t.smsVerifiedBadge})
                    </span>
                    <button
                      type="button"
                      data-testid="reg-back-step2-btn"
                      onClick={() => {
                        setStep(2);
                        setError(null);
                      }}
                      className="dz-focus shrink-0 font-semibold text-[var(--dz-primary)] underline"
                    >
                      {t.back}
                    </button>
                  </div>
                  <BankCardPreview
                    cardNumber={cardNumber}
                    holderName={holderName}
                    expiry={expiry}
                    network={detectedNetwork}
                    compact
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--dz-surface-subtle)] px-3.5 py-2.5 text-xs text-[var(--dz-ink-secondary)]">
                    <span>Uzcard / Humo:</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => fillSampleCard('8600 0609 1234 5676')}
                        className="rounded-lg border border-[var(--dz-border-strong)] bg-[var(--dz-surface)] px-2.5 py-1 font-mono-tabular font-semibold text-[var(--dz-primary)] hover:bg-[var(--dz-surface-tint)]"
                      >
                        Uzcard 8600
                      </button>
                      <button
                        type="button"
                        onClick={() => fillSampleCard('9860 0102 3456 7898')}
                        className="rounded-lg border border-[var(--dz-border-strong)] bg-[var(--dz-surface)] px-2.5 py-1 font-mono-tabular font-semibold text-[var(--dz-primary)] hover:bg-[var(--dz-surface-tint)]"
                      >
                        Humo 9860
                      </button>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="card-number"
                      className="block text-sm font-semibold text-[var(--dz-ink)]"
                    >
                      {t.cardBinding} (Uzcard, Humo, Visa, Mastercard)
                    </label>
                    <input
                      id="card-number"
                      type="text"
                      inputMode="numeric"
                      required
                      value={cardNumber}
                      onChange={(e) =>
                        setCardNumber(formatCardNumberInput(e.target.value))
                      }
                      placeholder="8600 0609 1234 5676"
                      className="dz-focus mt-1.5 h-11 w-full rounded-xl border border-[var(--dz-border)] bg-[var(--dz-surface)] px-3.5 font-mono-tabular text-sm text-[var(--dz-ink)] placeholder:text-[var(--dz-ink-muted)]"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="card-expiry"
                        className="block text-sm font-semibold text-[var(--dz-ink)]"
                      >
                        {t.cardExpiryLabel}
                      </label>
                      <input
                        id="card-expiry"
                        type="text"
                        inputMode="numeric"
                        required
                        value={expiry}
                        onChange={(e) =>
                          setExpiry(formatExpiryInput(e.target.value))
                        }
                        placeholder="08/29"
                        className="dz-focus mt-1.5 h-11 w-full rounded-xl border border-[var(--dz-border)] bg-[var(--dz-surface)] px-3.5 font-mono-tabular text-sm text-[var(--dz-ink)] placeholder:text-[var(--dz-ink-muted)]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="card-cvc"
                        className="block text-sm font-semibold text-[var(--dz-ink)]"
                      >
                        {t.cardCvcLabel}
                      </label>
                      <input
                        id="card-cvc"
                        type="password"
                        inputMode="numeric"
                        maxLength={4}
                        required
                        value={cvc}
                        onChange={(e) =>
                          setCvc(e.target.value.replace(/\D/g, '').slice(0, 4))
                        }
                        placeholder="777"
                        className="dz-focus mt-1.5 h-11 w-full rounded-xl border border-[var(--dz-border)] bg-[var(--dz-surface)] px-3.5 font-mono-tabular text-sm text-[var(--dz-ink)] placeholder:text-[var(--dz-ink-muted)]"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="card-holder"
                      className="block text-sm font-semibold text-[var(--dz-ink)]"
                    >
                      {t.cardHolderLabel}
                    </label>
                    <input
                      id="card-holder"
                      type="text"
                      required
                      value={holderName}
                      onChange={(e) => setHolderName(e.target.value.toUpperCase())}
                      placeholder={t.sampleCardHolderPlaceholder}
                      className="dz-focus mt-1.5 h-11 w-full rounded-xl border border-[var(--dz-border)] bg-[var(--dz-surface)] px-3.5 font-mono-tabular text-sm uppercase text-[var(--dz-ink)] placeholder:text-[var(--dz-ink-muted)]"
                    />
                  </div>

                  <div className="flex items-center gap-2 text-xs text-[var(--dz-ink-secondary)]">
                    <ShieldCheck
                      className="h-4 w-4 shrink-0 text-[var(--dz-primary)]"
                      aria-hidden="true"
                    />
                    <span>{t.cardVerifiedText}</span>
                  </div>

                  <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-3">
                    <button
                      type="button"
                      onClick={() => {
                        setStep(2);
                        setError(null);
                      }}
                      className="dz-focus flex h-12 items-center justify-center gap-2 rounded-xl border border-[var(--dz-border)] bg-[var(--dz-surface)] px-4 text-sm font-semibold text-[var(--dz-ink)] transition-colors hover:bg-[var(--dz-surface-subtle)]"
                    >
                      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                      <span>{t.back}</span>
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="dz-focus flex h-12 items-center justify-center gap-2 rounded-xl bg-[var(--dz-primary)] px-6 text-sm font-semibold text-white transition-colors hover:bg-[var(--dz-primary-hover)] disabled:opacity-60 sm:col-span-2"
                    >
                      <CreditCard className="h-4 w-4" aria-hidden="true" />
                      <span>
                        {submitting ? t.checkingCard : t.bindCardAndEnter}
                      </span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          ) : mode === 'login' ? (
            <form onSubmit={handleLoginSubmit} className="mt-6 space-y-5">
              <div>
                <h2 className="font-display text-xl font-bold text-[var(--dz-ink)]">
                  {t.loginTitle}
                </h2>
                <p className="mt-1.5 text-sm text-[var(--dz-ink-secondary)]">
                  {t.loginSubtitle}
                </p>
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-xl border border-[#F5C2C2] dark:border-[#7A2830] bg-[var(--dz-danger-bg)] px-4 py-3 text-sm font-medium text-[var(--dz-danger)]"
                >
                  {error}
                </div>
              )}

              <div>
                <label
                  htmlFor="login-phone"
                  className="block text-sm font-semibold text-[var(--dz-ink)]"
                >
                  {t.phoneLabel}
                </label>
                <input
                  id="login-phone"
                  type="tel"
                  required
                  value={loginPhone}
                  onChange={(e) => setLoginPhone(formatUzbekPhone(e.target.value))}
                  placeholder="+998 90 123 45 67"
                  className="dz-focus mt-1.5 h-11 w-full rounded-xl border border-[var(--dz-border)] bg-[var(--dz-surface)] px-3.5 font-mono-tabular text-sm text-[var(--dz-ink)] placeholder:text-[var(--dz-ink-muted)]"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="dz-focus flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--dz-primary)] px-6 text-sm font-semibold text-white transition-colors hover:bg-[var(--dz-primary-hover)] disabled:opacity-60"
              >
                <UserCheck className="h-4 w-4" aria-hidden="true" />
                <span>{submitting ? t.checkingAccount : t.loginButton}</span>
              </button>

              <div className="flex items-center gap-2 border-t border-[var(--dz-border)] pt-4 text-xs text-[var(--dz-ink-muted)]">
                <CarFront className="h-4 w-4 shrink-0 text-[var(--dz-primary)]" aria-hidden="true" />
                <span>{t.firstTimeHint}</span>
              </div>
            </form>
          ) : mode === 'guest' ? (
            <div className="mt-6 space-y-5">
              <div className="flex items-start gap-3.5">
                <AppIcon size="md" />
                <div>
                  <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--dz-primary)]">
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t.guestRuleBadge}</span>
                  </div>
                  <h2 className="mt-1 font-display text-xl font-bold text-[var(--dz-ink)]">
                    {t.guestTitle}
                  </h2>
                </div>
              </div>

              <p className="text-sm leading-relaxed text-[var(--dz-ink-secondary)]">
                {t.guestSubtitle}
              </p>

              {error && (
                <div
                  role="alert"
                  className="rounded-xl border border-[#F5C2C2] dark:border-[#7A2830] bg-[var(--dz-danger-bg)] px-4 py-3 text-sm font-medium text-[var(--dz-danger)]"
                >
                  {error}
                </div>
              )}

              <ul className="space-y-2.5 rounded-2xl border border-[var(--dz-border)] bg-[var(--dz-surface-subtle)] p-4 text-xs font-medium text-[var(--dz-ink-secondary)]">
                <li className="flex items-start gap-2.5">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-[var(--dz-primary)]" aria-hidden="true" />
                  <span>{t.guestLimitItem1}</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[var(--dz-primary)]" aria-hidden="true" />
                  <span>{t.guestLimitItem2}</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--dz-primary)]" aria-hidden="true" />
                  <span>{t.guestLimitItem3}</span>
                </li>
              </ul>

              <button
                type="button"
                disabled={submitting}
                onClick={handleEnterGuest}
                className="dz-focus flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--dz-primary)] px-6 text-sm font-semibold text-white transition-colors hover:bg-[var(--dz-primary-hover)] disabled:opacity-60"
              >
                <Clock className="h-4 w-4" aria-hidden="true" />
                <span>{submitting ? t.guestStarting : t.guestStartButton}</span>
              </button>
            </div>
          ) : creatorVerified ? (
            <div className="mt-6 space-y-5">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--dz-success)]">
                    <Check className="h-4 w-4" aria-hidden="true" />
                    <span>{t.passwordConfirmed}</span>
                  </div>
                  {verifiedAdminProfileRole && (
                    <span
                      data-testid="gate-verified-role-badge"
                      className="inline-flex items-center rounded-lg border border-[var(--dz-primary)]/30 bg-[var(--dz-surface-tint)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--dz-primary)]"
                    >
                      {(availableAdminRoles.length > 0
                        ? availableAdminRoles
                        : [verifiedAdminProfileRole]
                      )
                        .map((r) => getRoleMeta(r).title)
                        .join(' / ')}
                    </span>
                  )}
                </div>
                <h2 className="mt-1 font-display text-xl font-bold text-[var(--dz-ink)]">
                  {t.chooseRoleTitle}
                </h2>
                <p className="mt-1.5 text-sm text-[var(--dz-ink-secondary)]">
                  {t.chooseRoleSubtitle}
                </p>
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-xl border border-[#F5C2C2] dark:border-[#7A2830] bg-[var(--dz-danger-bg)] px-4 py-3 text-sm font-medium text-[var(--dz-danger)]"
                >
                  {error}
                </div>
              )}

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                {(availableAdminRoles.length > 0
                  ? availableAdminRoles
                  : verifiedAdminProfileRole
                    ? [verifiedAdminProfileRole]
                    : ['boss' as AdminProfileRole]
                ).map((profileRole) => {
                  const meta = getRoleMeta(profileRole);
                  return (
                    <button
                      key={profileRole}
                      type="button"
                      data-testid={`gate-choose-role-${profileRole}`}
                      disabled={submitting}
                      onClick={() => handleChooseCreatorRole('admin', profileRole)}
                      className="dz-focus flex flex-col items-start justify-between rounded-2xl border border-[var(--dz-primary)] bg-[var(--dz-surface-tint)] p-5 text-left transition-colors hover:bg-[var(--dz-surface-subtle)] disabled:opacity-60"
                    >
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--dz-primary)] text-white">
                        <SlidersHorizontal className="h-5 w-5" aria-hidden="true" />
                      </div>
                      <div className="mt-4">
                        <div className="text-base font-bold text-[var(--dz-ink)]">
                          {meta.title}
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-[var(--dz-ink-secondary)]">
                          {meta.scope}
                        </p>
                      </div>
                      <div className="mt-4 inline-flex items-center gap-1.5 text-xs font-bold text-[var(--dz-primary)] dark:text-[#60A5FA]">
                        <span>{meta.title}</span>
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </div>
                    </button>
                  );
                })}

                <button
                  type="button"
                  data-testid="gate-choose-role-driver"
                  disabled={submitting}
                  onClick={() => handleChooseCreatorRole('driver')}
                  className="dz-focus flex flex-col items-start justify-between rounded-2xl border border-[var(--dz-border-strong)] bg-[var(--dz-surface)] p-5 text-left transition-colors hover:border-[var(--dz-primary)] hover:bg-[var(--dz-surface-subtle)] disabled:opacity-60"
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--dz-border)] bg-[var(--dz-surface-subtle)] text-[var(--dz-primary)] dark:text-[#60A5FA]">
                    <CarFront className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div className="mt-4">
                    <div className="text-base font-bold text-[var(--dz-ink)]">
                      {t.roleDriverTitle}
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-[var(--dz-ink-secondary)]">
                      {t.roleDriverDesc}
                    </p>
                  </div>
                  <div className="mt-4 inline-flex items-center gap-1.5 text-xs font-bold text-[var(--dz-ink)]">
                    <span>{t.enterAsDriver}</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </div>
                </button>
              </div>
            </div>
          ) : (
            <form
              data-testid="secret-admin-gate-form"
              onSubmit={handleCreatorSubmit}
              className="mt-4 space-y-5"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-xl font-bold text-[var(--dz-ink)]">
                    {t.creatorTitle}
                  </h2>
                  <p className="mt-1.5 text-sm text-[var(--dz-ink-secondary)]">
                    {t.creatorSubtitle}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSecretRevealed(false);
                    setMode('register');
                    setCreatorCode('');
                    setError(null);
                    onExitSecretAdmin?.();
                  }}
                  className="dz-focus inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[var(--dz-border)] bg-[var(--dz-surface-subtle)] px-3 py-1.5 text-xs font-semibold text-[var(--dz-ink-secondary)] hover:text-[var(--dz-ink)] whitespace-nowrap"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t.secretAdminBackToDriverBtn}</span>
                </button>
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-xl border border-[#F5C2C2] dark:border-[#7A2830] bg-[var(--dz-danger-bg)] px-4 py-3 text-sm font-medium text-[var(--dz-danger)]"
                >
                  {error}
                </div>
              )}

              <div>
                <label
                  htmlFor="gate-creator-code"
                  className="block text-sm font-semibold text-[var(--dz-ink)]"
                >
                  {t.creatorCodeLabel}
                </label>
                <div className="relative mt-1.5">
                  <input
                    id="gate-creator-code"
                    type={showCreatorCode ? 'text' : 'password'}
                    required
                    value={creatorCode}
                    onChange={(e) => {
                      setCreatorCode(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder={t.creatorCodePlaceholder}
                    className="dz-focus h-11 w-full rounded-xl border border-[var(--dz-border)] bg-[var(--dz-surface)] pl-3.5 pr-11 font-mono-tabular text-sm text-[var(--dz-ink)] placeholder:text-[var(--dz-ink-muted)]"
                  />
                  <button
                    type="button"
                    aria-label={showCreatorCode ? t.creatorHideCodeAria : t.creatorShowCodeAria}
                    onClick={() => setShowCreatorCode((v) => !v)}
                    className="dz-focus absolute right-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-[var(--dz-ink-muted)] hover:bg-[var(--dz-surface-subtle)] hover:text-[var(--dz-ink)]"
                  >
                    {showCreatorCode ? (
                      <EyeOff key="hide-code" className="dz-icon-pop h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye key="show-code" className="dz-icon-pop h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="dz-focus flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--dz-primary)] px-6 text-sm font-semibold text-white transition-colors hover:bg-[var(--dz-primary-hover)] disabled:opacity-60"
              >
                <KeyRound className="h-4 w-4" aria-hidden="true" />
                <span>{submitting ? t.verifyingPassword : t.verifyPassword}</span>
              </button>
            </form>
          )}
          </div>
        </section>
      </main>
    </div>
  );
}
