import { useEffect, useRef, useState, type FormEvent } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  Lock,
  Mail,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
  Languages,
  X,
  UserCheck,
  Info,
} from 'lucide-react';
import { api, type AuthResponse } from '../services/api';
import type { AppLanguage, AppTheme, SystemEngineStatus } from '../types';

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (config: {
            client_id: string;
            callback: (response: { credential?: string }) => void;
          }) => void;
          prompt: (momentListener?: (notification: { isNotDisplayed?: () => boolean; isSkippedMoment?: () => boolean }) => void) => void;
          renderButton?: (
            parent: HTMLElement,
            options: Record<string, unknown>,
          ) => void;
        };
      };
    };
  }
}

interface AuthScreenProps {
  language: AppLanguage;
  theme: AppTheme;
  systemStatus: SystemEngineStatus | null;
  onToggleLanguage: () => void;
  onToggleTheme: () => void;
  onAuthenticated: (res: AuthResponse) => void;
}

const PRESET_GOOGLE_ACCOUNTS = [
  {
    name: 'Aarav Sharma',
    email: 'aarav.sharma@gmail.com',
    initials: 'AS',
    subtitle: 'Verified Civic Resident · Jaipur / Jodhpur',
  },
  {
    name: 'Meera Patel',
    email: 'meera.patel@gmail.com',
    initials: 'MP',
    subtitle: 'Resident Welfare Member · Ahmedabad',
  },
];

function GoogleLogoSvg() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.45c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.58-5.17 3.58-8.82z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
}

export function AuthScreen({
  language,
  theme,
  systemStatus,
  onToggleLanguage,
  onToggleTheme,
  onAuthenticated,
}: AuthScreenProps) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Keyless Google Demo OAuth modal state
  const [googleDemoOpen, setGoogleDemoOpen] = useState(false);
  const [customGoogleName, setCustomGoogleName] = useState('');
  const [customGoogleEmail, setCustomGoogleEmail] = useState('');
  const [googleDemoError, setGoogleDemoError] = useState<string | null>(null);

  const gisReadyRef = useRef(false);
  const googleClientId = systemStatus?.googleClientId || null;
  const isHi = language === 'hi';

  // Load Google Identity Services script only when a real GOOGLE_CLIENT_ID is configured
  useEffect(() => {
    if (!googleClientId) return;

    const existing = document.getElementById('google-gsi-client');
    const initGis = () => {
      if (!window.google?.accounts?.id) return;
      window.google.accounts.id.initialize({
        client_id: googleClientId,
        callback: async (response: { credential?: string }) => {
          if (!response.credential) {
            setError('Google sign-in did not return a credential.');
            setGoogleLoading(false);
            return;
          }
          try {
            const authRes = await api.googleLogin(response.credential);
            onAuthenticated(authRes);
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Google authentication failed.');
          } finally {
            setGoogleLoading(false);
          }
        },
      });
      gisReadyRef.current = true;
    };

    if (existing) {
      initGis();
      return;
    }

    const script = document.createElement('script');
    script.id = 'google-gsi-client';
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = initGis;
    document.head.appendChild(script);
  }, [googleClientId, onAuthenticated]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!identifier.trim()) {
      setError(
        isHi
          ? 'कृपया फ़ोन नंबर या ईमेल दर्ज करें।'
          : 'Please enter your phone number or email address.',
      );
      return;
    }
    if (password.length < 6) {
      setError(
        isHi
          ? 'पासवर्ड कम से कम 6 अक्षरों का होना चाहिए।'
          : 'Password must be at least 6 characters long.',
      );
      return;
    }
    if (mode === 'signup' && password !== confirmPassword) {
      setError(isHi ? 'दोनों पासवर्ड मेल नहीं खाते।' : 'Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      const res =
        mode === 'signin'
          ? await api.login({ identifier: identifier.trim(), password })
          : await api.register({
              identifier: identifier.trim(),
              password,
              confirmPassword,
            });
      onAuthenticated(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleDemoLogin = async () => {
    setError(null);
    setDemoLoading(true);
    try {
      const res = await api.demoLogin();
      onAuthenticated(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demo sign-in failed.');
    } finally {
      setDemoLoading(false);
    }
  };

  const handleGoogleButtonClick = () => {
    setError(null);
    if (googleClientId && window.google?.accounts?.id && gisReadyRef.current) {
      setGoogleLoading(true);
      window.google.accounts.id.prompt((notification) => {
        if (notification?.isNotDisplayed?.() || notification?.isSkippedMoment?.()) {
          setGoogleLoading(false);
          setError(
            isHi
              ? 'ब्राउज़र ने Google पॉपअप रोका है। कृपया पॉपअप अनुमति दें या ईमेल से लॉगिन करें।'
              : 'Google One-Tap prompt was dismissed by the browser. Please allow Google prompts or sign in below.',
          );
        }
      });
      return;
    }

    // Zero-key fallback: open warm Keyless Google Demo OAuth modal
    setGoogleDemoError(null);
    setGoogleDemoOpen(true);
  };

  const handleGoogleDemoAccount = async (name: string, email: string) => {
    setGoogleDemoError(null);
    setGoogleLoading(true);
    try {
      const res = await api.googleDemoLogin({ name, email });
      setGoogleDemoOpen(false);
      onAuthenticated(res);
    } catch (err) {
      setGoogleDemoError(err instanceof Error ? err.message : 'Google Demo sign-in failed.');
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleCustomGoogleDemoSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!customGoogleName.trim() || customGoogleName.trim().length < 2) {
      setGoogleDemoError(isHi ? 'कृपया अपना नाम दर्ज करें।' : 'Please enter your full name.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customGoogleEmail.trim())) {
      setGoogleDemoError(
        isHi ? 'कृपया मान्य Gmail पता दर्ज करें।' : 'Please enter a valid Google email address.',
      );
      return;
    }
    await handleGoogleDemoAccount(customGoogleName.trim(), customGoogleEmail.trim());
  };

  return (
    <div className="v2w-perspective flex min-h-full flex-col justify-between px-5 py-6">
      {/* Top Bar Controls */}
      <div className="flex items-center justify-between gap-2">
        <span className="font-display text-xl font-bold tracking-tight text-[var(--v2w-text)]">
          Voice2Ward
        </span>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleLanguage}
            aria-label="Switch language"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--v2w-border)] bg-[var(--v2w-card)] px-3 text-xs font-semibold text-[var(--v2w-text)] transition-colors hover:bg-[var(--v2w-surface)] whitespace-nowrap shrink-0"
          >
            <Languages className="h-3.5 w-3.5 text-[var(--v2w-accent)]" />
            {isHi ? 'हिन्दी / Hinglish' : 'English'}
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'}
            className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-[var(--v2w-border)] bg-[var(--v2w-card)] text-[var(--v2w-text)] transition-colors hover:bg-[var(--v2w-surface)]"
          >
            {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4 text-[#F0B43C]" />}
          </button>
        </div>
      </div>

      {/* Main 3D Layered Auth Card */}
      <motion.div
        initial={{ opacity: 0, rotateX: 8, y: 18 }}
        animate={{ opacity: 1, rotateX: 0, y: 0 }}
        transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
        className="my-5"
      >
        <div className="mb-5">
          <p className="text-xs font-medium text-[var(--v2w-muted)]">
            {isHi ? 'नागरिक आवाज़ · नगर निगम शिकायत सहायक' : 'Voice-First Civic Grievance Assistant · India'}
          </p>
          <h1 className="font-display mt-2 text-3xl font-bold leading-tight tracking-tight text-[var(--v2w-text)] [text-wrap:balance]">
            {isHi
              ? 'अपनी बात बोलें, औपचारिक शिकायत तैयार पाएं।'
              : 'Speak your ward issue. Send a formal letter in seconds.'}
          </h1>
        </div>

        {/* One-Tap Demo Citizen Login (Top Priority for Hackathon Evaluators) */}
        <button
          type="button"
          onClick={handleDemoLogin}
          disabled={demoLoading || loading || googleLoading}
          data-testid="demo-login-button"
          className="mb-4 flex min-h-[54px] w-full items-center justify-between rounded-2xl bg-[var(--v2w-accent)] px-5 py-3.5 text-left text-white shadow-md transition-all hover:bg-[var(--v2w-accent-hover)] active:scale-[0.98] disabled:opacity-60"
        >
          <div>
            <span className="flex items-center gap-1.5 text-base font-semibold">
              <Sparkles className="h-4 w-4 text-[#FCE2A8]" />
              {demoLoading
                ? isHi
                  ? 'प्रवेश हो रहा है...'
                  : 'Signing in...'
                : isHi
                  ? 'डेमो नागरिक लॉगिन (1-टैप)'
                  : 'Demo Citizen Login (One-Tap)'}
            </span>
            <span className="mt-0.5 block text-xs text-white/85">
              {isHi
                ? 'SQL डेटाबेस में सहेजी गई शिकायतें और लाइव ट्रैकिंग तुरंत देखें'
                : 'Pre-loaded SQL profile & tracked ward complaints'}
            </span>
          </div>
          <ArrowRight className="h-5 w-5 shrink-0" />
        </button>

        {/* Auth Form Card */}
        <div className="rounded-2xl border border-[var(--v2w-border)] bg-[var(--v2w-card)] p-5 shadow-sm">
          {/* Segmented Mode Switch */}
          <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl bg-[var(--v2w-surface)] p-1">
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setError(null);
              }}
              className={`min-h-[40px] rounded-lg text-sm font-semibold transition-all whitespace-nowrap ${
                mode === 'signin'
                  ? 'bg-[var(--v2w-card)] text-[var(--v2w-text)] shadow-xs'
                  : 'text-[var(--v2w-muted)] hover:text-[var(--v2w-text)]'
              }`}
            >
              {isHi ? 'साइन इन' : 'Sign In'}
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setError(null);
              }}
              className={`min-h-[40px] rounded-lg text-sm font-semibold transition-all whitespace-nowrap ${
                mode === 'signup'
                  ? 'bg-[var(--v2w-card)] text-[var(--v2w-text)] shadow-xs'
                  : 'text-[var(--v2w-muted)] hover:text-[var(--v2w-text)]'
              }`}
            >
              {isHi ? 'नया खाता बनाएं' : 'Create Account'}
            </button>
          </div>

          {/* Branded Continue with Google Button */}
          <button
            type="button"
            onClick={handleGoogleButtonClick}
            disabled={loading || demoLoading || googleLoading}
            data-testid="google-signin-button"
            className="flex min-h-[48px] w-full items-center justify-center gap-3 rounded-xl border border-[var(--v2w-border)] bg-[var(--v2w-bg)] px-4 text-sm font-semibold text-[var(--v2w-text)] shadow-xs transition-all hover:border-[var(--v2w-text)]/30 hover:bg-[var(--v2w-surface)] active:scale-[0.98] disabled:opacity-60"
          >
            <GoogleLogoSvg />
            <span>
              {googleLoading
                ? isHi
                  ? 'Google से जुड़ रहा है...'
                  : 'Connecting to Google...'
                : isHi
                  ? 'Google के साथ जारी रखें'
                  : 'Continue with Google'}
            </span>
          </button>

          {/* Clean Divider */}
          <div className="my-4 flex items-center gap-3">
            <div className="h-px flex-1 bg-[var(--v2w-border)]" />
            <span className="text-xs font-medium text-[var(--v2w-muted)]">
              {isHi ? 'या जारी रखें' : 'or continue with'}
            </span>
            <div className="h-px flex-1 bg-[var(--v2w-border)]" />
          </div>

          <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
            <div>
              <label
                htmlFor="auth-identifier"
                className="mb-1.5 block text-sm font-medium text-[var(--v2w-text)]"
              >
                {isHi ? 'फ़ोन नंबर या ईमेल' : 'Phone Number or Email'}
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--v2w-muted)]" />
                <input
                  id="auth-identifier"
                  type="text"
                  autoComplete="username"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder={isHi ? 'उदा. 9810452190 या aarav@example.in' : 'e.g. 9810452190 or citizen@example.in'}
                  className="min-h-[46px] w-full rounded-xl border border-[var(--v2w-border)] bg-[var(--v2w-bg)] pl-10 pr-3.5 text-base text-[var(--v2w-text)] placeholder:text-[var(--v2w-muted)]/70 focus:border-[var(--v2w-accent)] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="auth-password"
                className="mb-1.5 block text-sm font-medium text-[var(--v2w-text)]"
              >
                {isHi ? 'पासवर्ड' : 'Password'}
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--v2w-muted)]" />
                <input
                  id="auth-password"
                  type="password"
                  autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="min-h-[46px] w-full rounded-xl border border-[var(--v2w-border)] bg-[var(--v2w-bg)] pl-10 pr-3.5 text-base text-[var(--v2w-text)] placeholder:text-[var(--v2w-muted)]/70 focus:border-[var(--v2w-accent)] focus:outline-none"
                />
              </div>
            </div>

            {mode === 'signup' && (
              <div>
                <label
                  htmlFor="auth-confirm-password"
                  className="mb-1.5 block text-sm font-medium text-[var(--v2w-text)]"
                >
                  {isHi ? 'पासवर्ड की पुष्टि करें' : 'Confirm Password'}
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--v2w-muted)]" />
                  <input
                    id="auth-confirm-password"
                    type="password"
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="••••••••"
                    className="min-h-[46px] w-full rounded-xl border border-[var(--v2w-border)] bg-[var(--v2w-bg)] pl-10 pr-3.5 text-base text-[var(--v2w-text)] placeholder:text-[var(--v2w-muted)]/70 focus:border-[var(--v2w-accent)] focus:outline-none"
                  />
                </div>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-[var(--v2w-accent)]/40 bg-[var(--v2w-accent)]/10 px-3.5 py-2.5 text-sm font-medium text-[var(--v2w-accent)]"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading || demoLoading || googleLoading}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--v2w-text)] bg-[var(--v2w-text)] px-4 text-base font-semibold text-[var(--v2w-bg)] transition-opacity hover:opacity-90 active:scale-[0.98] disabled:opacity-50"
            >
              {loading
                ? isHi
                  ? 'प्रतीक्षा करें...'
                  : 'Please wait...'
                : mode === 'signin'
                  ? isHi
                    ? 'आगे बढ़ें'
                    : 'Sign In'
                  : isHi
                    ? 'खाता बनाएं और आगे बढ़ें'
                    : 'Create Account'}
            </button>
          </form>
        </div>
      </motion.div>

      {/* Quiet Footer Trust Line */}
      <div className="flex items-center justify-center gap-2 text-xs text-[var(--v2w-muted)]">
        <ShieldCheck className="h-4 w-4 shrink-0 text-[var(--v2w-success)]" />
        <span>
          {isHi
            ? 'बिना आपकी स्पष्ट अनुमति कोई शिकायत नहीं भेजी जाती'
            : 'Persistent SQL storage · Zero accidental submissions'}
        </span>
      </div>

      {/* Zero-Key Fallback Modal: Sign in with Google — Keyless Demo Mode */}
      {googleDemoOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Sign in with Google — Keyless Demo Mode"
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 sm:items-center sm:p-4"
        >
          <motion.div
            initial={{ y: 18, scale: 0.98 }}
            animate={{ y: 0, scale: 1 }}
            transition={{ duration: 0.2 }}
            className="w-full max-w-[430px] rounded-t-3xl border border-[var(--v2w-border)] bg-[var(--v2w-card)] p-5 shadow-2xl sm:rounded-3xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--v2w-border)] bg-[var(--v2w-bg)]">
                  <GoogleLogoSvg />
                </div>
                <div>
                  <h2 className="font-display text-base font-bold text-[var(--v2w-text)]">
                    {isHi ? 'Google से साइन इन — कीलेस डेमो मोड' : 'Sign in with Google — Keyless Demo Mode'}
                  </h2>
                  <p className="text-xs text-[var(--v2w-muted)]">
                    {isHi ? 'Voice2Ward नागरिक खाते के लिए चुनें' : 'Choose a Google account to continue to Voice2Ward'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setGoogleDemoOpen(false)}
                aria-label="Close Google demo modal"
                className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl text-[var(--v2w-muted)] hover:bg-[var(--v2w-surface)] hover:text-[var(--v2w-text)]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Transparent Zero-Key Notice */}
            <div className="mt-3.5 flex items-start gap-2 rounded-xl border border-[var(--v2w-highlight)]/40 bg-[var(--v2w-highlight)]/10 px-3 py-2.5 text-xs text-[var(--v2w-text)]">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-[var(--v2w-highlight)]" />
              <span>
                GOOGLE_CLIENT_ID not set in environment — using simulated Google OAuth for evaluation.
                Account is persisted in the relational SQL database.
              </span>
            </div>

            {/* Preset Google Accounts */}
            <div className="mt-4 space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--v2w-muted)]">
                {isHi ? 'तुरंत चुनें (Preset Google Accounts)' : 'Choose an Account'}
              </p>
              {PRESET_GOOGLE_ACCOUNTS.map((acct) => (
                <button
                  key={acct.email}
                  type="button"
                  disabled={googleLoading}
                  data-testid={`google-demo-preset-${acct.email}`}
                  onClick={() => handleGoogleDemoAccount(acct.name, acct.email)}
                  className="flex min-h-[56px] w-full items-center gap-3 rounded-xl border border-[var(--v2w-border)] bg-[var(--v2w-bg)] px-3.5 py-2.5 text-left transition-all hover:border-[var(--v2w-accent)] hover:bg-[var(--v2w-surface)] active:scale-[0.99] disabled:opacity-60"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--v2w-accent)] text-sm font-bold text-white">
                    {acct.initials}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-[var(--v2w-text)]">{acct.name}</p>
                    <p className="truncate text-xs text-[var(--v2w-muted)]">{acct.email}</p>
                  </div>
                  <ArrowRight className="h-4 w-4 shrink-0 text-[var(--v2w-muted)]" />
                </button>
              ))}
            </div>

            {/* Custom Google Account Form */}
            <form onSubmit={handleCustomGoogleDemoSubmit} className="mt-4 border-t border-[var(--v2w-border)] pt-4">
              <p className="mb-2.5 text-xs font-semibold uppercase tracking-wide text-[var(--v2w-muted)]">
                {isHi ? 'या अपना नाम और Gmail दर्ज करें' : 'Or Use Another Google Account'}
              </p>
              <div className="space-y-2.5">
                <input
                  type="text"
                  value={customGoogleName}
                  onChange={(e) => setCustomGoogleName(e.target.value)}
                  placeholder={isHi ? 'पूरा नाम (उदा. Priya Verma)' : 'Full name (e.g. Priya Verma)'}
                  className="min-h-[42px] w-full rounded-xl border border-[var(--v2w-border)] bg-[var(--v2w-bg)] px-3.5 text-sm text-[var(--v2w-text)] focus:border-[var(--v2w-accent)] focus:outline-none"
                />
                <input
                  type="email"
                  value={customGoogleEmail}
                  onChange={(e) => setCustomGoogleEmail(e.target.value)}
                  placeholder="name@gmail.com"
                  className="min-h-[42px] w-full rounded-xl border border-[var(--v2w-border)] bg-[var(--v2w-bg)] px-3.5 text-sm text-[var(--v2w-text)] focus:border-[var(--v2w-accent)] focus:outline-none"
                />
                {googleDemoError && (
                  <p role="alert" className="text-xs font-medium text-[var(--v2w-accent)]">
                    {googleDemoError}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={googleLoading}
                  className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--v2w-accent)] px-4 text-sm font-semibold text-white hover:bg-[var(--v2w-accent-hover)] disabled:opacity-60"
                >
                  <UserCheck className="h-4 w-4" />
                  {googleLoading
                    ? isHi
                      ? 'साइन इन हो रहा है...'
                      : 'Signing in...'
                    : isHi
                      ? 'इस Google खाते से जारी रखें'
                      : 'Continue with This Google Account'}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </div>
  );
}
