import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Cpu,
  History,
  Languages,
  Map,
  Maximize2,
  Mic,
  Moon,
  Smartphone,
  Sun,
  User,
} from 'lucide-react';
import { AuthScreen } from './components/AuthScreen';
import { HistoryTab } from './components/HistoryTab';
import { ProfileOnboarding } from './components/ProfileOnboarding';
import { ProfileTab } from './components/ProfileTab';
import { SpeakHub } from './components/SpeakHub';
import { SystemStatusDrawer } from './components/SystemStatusDrawer';
import { WardMapTab } from './components/WardMapTab';
import { api, setAuthToken, type AuthResponse } from './services/api';
import type {
  AppLanguage,
  AppTab,
  AppTheme,
  CitizenLocation,
  GrievanceRecord,
  PublicUser,
  SystemEngineStatus,
  ViewportMode,
} from './types';
import { COPY } from './utils/i18n';

function readStoredTheme(): AppTheme {
  try {
    const val = window.localStorage.getItem('v2w_theme');
    return val === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

function readStoredLanguage(): AppLanguage {
  try {
    const val = window.localStorage.getItem('v2w_lang');
    return val === 'en' ? 'en' : 'hi';
  } catch {
    return 'hi';
  }
}

export default function App() {
  const [theme, setTheme] = useState<AppTheme>(readStoredTheme);
  const [language, setLanguage] = useState<AppLanguage>(readStoredLanguage);
  const [viewportMode, setViewportMode] = useState<ViewportMode>('mobile');

  const [user, setUser] = useState<PublicUser | null>(null);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);
  const [activeTab, setActiveTab] = useState<AppTab>('speak');
  const [grievances, setGrievances] = useState<GrievanceRecord[]>([]);
  const [systemStatus, setSystemStatus] = useState<SystemEngineStatus | null>(null);
  const [statusDrawerOpen, setStatusDrawerOpen] = useState(false);
  const [prefilledLocation, setPrefilledLocation] = useState<CitizenLocation | null>(null);
  const [selectedHistoryId, setSelectedHistoryId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Sync theme class on <html> and persist in localStorage
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      window.localStorage.setItem('v2w_theme', theme);
    } catch {
      // ignore
    }
  }, [theme]);

  useEffect(() => {
    try {
      window.localStorage.setItem('v2w_lang', language);
    } catch {
      // ignore
    }
  }, [language]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 4200);
  }, []);

  // Fetch zero-key engine transparency status on boot
  useEffect(() => {
    api
      .getSystemStatus()
      .then((st) => {
        setSystemStatus(st);
        if (!st.engines.ai.configured) {
          showToast(st.engines.ai.badge);
        }
      })
      .catch(() => {
        // non-fatal
      });
  }, [showToast]);

  const loadGrievances = useCallback(async () => {
    try {
      const res = await api.getGrievances();
      setGrievances(res.grievances);
    } catch {
      // non-fatal
    }
  }, []);

  const handleAuthenticated = useCallback(
    (res: AuthResponse) => {
      setAuthToken(res.token);
      setUser(res.user);
      setNeedsOnboarding(res.requiresOnboarding);
      setActiveTab('speak');
      void loadGrievances();
    },
    [loadGrievances],
  );

  // Support ?autostart=1 for instant Demo Citizen entry
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1' && !user) {
      api
        .demoLogin()
        .then(handleAuthenticated)
        .catch(() => {
          // ignore
        });
    }
  }, [user, handleAuthenticated]);

  const handleLogout = () => {
    setAuthToken(null);
    setUser(null);
    setGrievances([]);
    setNeedsOnboarding(false);
    setActiveTab('speak');
  };

  const toggleTheme = () => setTheme((t) => (t === 'light' ? 'dark' : 'light'));
  const toggleLanguage = () => setLanguage((l) => (l === 'hi' ? 'en' : 'hi'));

  const isExpanded = viewportMode === 'expanded';
  const navItems: Array<{ id: AppTab; label: string; icon: typeof Mic }> = [
    { id: 'speak', label: COPY[language].tabs.speak, icon: Mic },
    { id: 'history', label: COPY[language].tabs.history, icon: History },
    { id: 'map', label: COPY[language].tabs.map, icon: Map },
    { id: 'profile', label: COPY[language].tabs.profile, icon: User },
  ];

  const keylessCount = systemStatus
    ? [
        systemStatus.engines.ai.configured,
        systemStatus.engines.voice.configured,
        systemStatus.engines.maps.configured,
      ].filter((c) => !c).length
    : 0;

  return (
    <div className="v2w-desktop-backdrop min-h-screen w-full transition-colors duration-300 md:flex md:flex-col md:items-center md:justify-center md:px-6 md:py-6">
      {/* Desktop-Only Top-Right Frame Toggle (Mobile View vs Expanded View) */}
      <div className="hidden md:flex md:w-full md:max-w-5xl md:items-center md:justify-between md:pb-3">
        <p className="text-xs font-medium text-[var(--v2w-muted)]">
          Voice2Ward · Voice-First Civic Grievance Assistant (India)
        </p>
        <div className="inline-flex items-center gap-1 rounded-xl border border-[var(--v2w-border)] bg-[var(--v2w-card)] p-1 shadow-xs">
          <button
            type="button"
            onClick={() => setViewportMode('mobile')}
            data-testid="viewport-mobile-btn"
            className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
              !isExpanded
                ? 'bg-[var(--v2w-accent)] text-white'
                : 'text-[var(--v2w-muted)] hover:text-[var(--v2w-text)]'
            }`}
          >
            <Smartphone className="h-3.5 w-3.5" />
            Mobile View
          </button>
          <button
            type="button"
            onClick={() => setViewportMode('expanded')}
            data-testid="viewport-expanded-btn"
            className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
              isExpanded
                ? 'bg-[var(--v2w-accent)] text-white'
                : 'text-[var(--v2w-muted)] hover:text-[var(--v2w-text)]'
            }`}
          >
            <Maximize2 className="h-3.5 w-3.5" />
            Expanded View
          </button>
        </div>
      </div>

      {/* Main Mobile-First Frame Container */}
      <div
        style={{ boxShadow: 'var(--v2w-bezel-shadow)' }}
        className={`relative flex h-[100dvh] w-full flex-col overflow-hidden bg-[var(--v2w-bg)] text-[var(--v2w-text)] transition-[max-width] duration-300 md:h-[840px] md:max-h-[90vh] md:rounded-[34px] md:border md:border-[var(--v2w-border)] ${
          isExpanded ? 'md:max-w-5xl' : 'md:max-w-[430px]'
        }`}
      >
        {/* Non-Intrusive Zero-Key Status Toast */}
        <AnimatePresence>
          {toast && (
            <motion.div
              initial={{ opacity: 0, y: -12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              className="pointer-events-none absolute left-4 right-4 top-16 z-40 flex justify-center"
            >
              <div className="rounded-xl border border-[var(--v2w-border)] bg-[var(--v2w-card)] px-3.5 py-2 text-xs font-medium text-[var(--v2w-text)] shadow-lg">
                {toast}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Stage Routing: Auth -> Optional Profile Onboarding -> Authenticated App Shell */}
        <AnimatePresence mode="wait">
          {!user ? (
            <motion.div
              key="auth"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, scale: 0.97 }}
              transition={{ duration: 0.25 }}
              className="flex-1 overflow-y-auto"
            >
              <AuthScreen
                language={language}
                theme={theme}
                systemStatus={systemStatus}
                onToggleLanguage={toggleLanguage}
                onToggleTheme={toggleTheme}
                onAuthenticated={handleAuthenticated}
              />
            </motion.div>
          ) : needsOnboarding ? (
            <motion.div
              key="onboarding"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, x: -24 }}
              transition={{ duration: 0.28 }}
              className="flex-1 overflow-y-auto"
            >
              <ProfileOnboarding
                user={user}
                language={language}
                mapsBadge={systemStatus?.engines.maps.badge}
                onComplete={(updated) => {
                  setUser(updated);
                  setNeedsOnboarding(false);
                }}
              />
            </motion.div>
          ) : (
            <motion.div
              key="shell"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.24 }}
              className="flex h-full flex-1 flex-col overflow-hidden"
            >
              {/* Compact Sticky Mobile Top App Bar (54px height) */}
              <header className="sticky top-0 z-30 flex h-[54px] shrink-0 items-center justify-between gap-2 border-b border-[var(--v2w-border)] bg-[var(--v2w-bg)]/95 px-4">
                <span className="font-display text-lg font-bold tracking-tight text-[var(--v2w-text)] whitespace-nowrap shrink-0">
                  Voice2Ward
                </span>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setStatusDrawerOpen(true)}
                    data-testid="system-status-button"
                    aria-label="Open system engine status"
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--v2w-border)] bg-[var(--v2w-card)] px-2.5 text-[11px] font-semibold text-[var(--v2w-text)] hover:bg-[var(--v2w-surface)] whitespace-nowrap shrink-0"
                  >
                    <Cpu className="h-3.5 w-3.5 text-[var(--v2w-highlight)]" />
                    <span>{keylessCount > 0 ? 'Keyless AI' : 'Cloud AI'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={toggleLanguage}
                    aria-label="Toggle Hindi or English"
                    className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-[var(--v2w-border)] bg-[var(--v2w-card)] px-2.5 text-[11px] font-semibold text-[var(--v2w-text)] hover:bg-[var(--v2w-surface)] whitespace-nowrap shrink-0"
                  >
                    <Languages className="h-3.5 w-3.5 text-[var(--v2w-accent)]" />
                    {language === 'hi' ? 'हिं/En' : 'EN'}
                  </button>

                  <button
                    type="button"
                    onClick={toggleTheme}
                    aria-label={theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'}
                    data-testid="theme-toggle-button"
                    className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl border border-[var(--v2w-border)] bg-[var(--v2w-card)] text-[var(--v2w-text)] hover:bg-[var(--v2w-surface)] shrink-0"
                  >
                    {theme === 'light' ? (
                      <Moon className="h-4 w-4" />
                    ) : (
                      <Sun className="h-4 w-4 text-[#F0B43C]" />
                    )}
                  </button>
                </div>
              </header>

              {/* Scrollable Main Content Viewport */}
              <main className="v2w-perspective flex-1 overflow-y-auto px-4 pt-4">
                <div className={isExpanded ? 'mx-auto max-w-3xl' : ''}>
                  <AnimatePresence mode="wait">
                    {activeTab === 'speak' && (
                      <motion.div
                        key="tab-speak"
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -10 }}
                        transition={{ duration: 0.22 }}
                      >
                        <SpeakHub
                          user={user}
                          language={language}
                          theme={theme}
                          systemStatus={systemStatus}
                          prefilledLocation={prefilledLocation}
                          onClearPrefilledLocation={() => setPrefilledLocation(null)}
                          onUserUpdated={setUser}
                          onGrievanceCreated={(record) => {
                            setGrievances((prev) => [record, ...prev]);
                          }}
                          onOpenHistory={() => setActiveTab('history')}
                          onSetTheme={(nextTheme) => setTheme(nextTheme)}
                        />
                      </motion.div>
                    )}

                    {activeTab === 'history' && (
                      <motion.div
                        key="tab-history"
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -10 }}
                        transition={{ duration: 0.22 }}
                      >
                        <HistoryTab
                          grievances={grievances}
                          language={language}
                          initialSelectedId={selectedHistoryId}
                          onClearInitialSelectedId={() => setSelectedHistoryId(null)}
                          onGrievanceUpdated={(updated) => {
                            setGrievances((prev) =>
                              prev.map((item) => (item.id === updated.id ? updated : item)),
                            );
                          }}
                        />
                      </motion.div>
                    )}

                    {activeTab === 'map' && (
                      <motion.div
                        key="tab-map"
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -10 }}
                        transition={{ duration: 0.22 }}
                      >
                        <WardMapTab
                          grievances={grievances}
                          userLocation={user.profile.location}
                          mapsBadge={systemStatus?.engines.maps.badge}
                          language={language}
                          onReportAtLocation={(loc) => {
                            setPrefilledLocation(loc);
                            setActiveTab('speak');
                          }}
                          onOpenComplaintDetails={(grievanceId) => {
                            setSelectedHistoryId(grievanceId);
                            setActiveTab('history');
                          }}
                        />
                      </motion.div>
                    )}

                    {activeTab === 'profile' && (
                      <motion.div
                        key="tab-profile"
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -10 }}
                        transition={{ duration: 0.22 }}
                      >
                        <ProfileTab
                          user={user}
                          language={language}
                          theme={theme}
                          mapsBadge={systemStatus?.engines.maps.badge}
                          onUserUpdated={setUser}
                          onToggleLanguage={toggleLanguage}
                          onToggleTheme={toggleTheme}
                          onLogout={handleLogout}
                        />
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </main>

              {/* Fixed Bottom Thumb Navigation Bar (62px height, 44px+ hit targets) */}
              <nav
                aria-label="Primary navigation"
                className="sticky bottom-0 z-30 grid h-[62px] shrink-0 grid-cols-4 items-center border-t border-[var(--v2w-border)] bg-[var(--v2w-card)]/95 px-2"
              >
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveTab(item.id)}
                      data-testid={`nav-tab-${item.id}`}
                      aria-current={active ? 'page' : undefined}
                      className={`flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-xl transition-colors ${
                        active
                          ? 'text-[var(--v2w-accent)]'
                          : 'text-[var(--v2w-muted)] hover:text-[var(--v2w-text)]'
                      }`}
                    >
                      <Icon className={`h-5 w-5 ${active ? 'stroke-[2.4]' : 'stroke-[1.9]'}`} />
                      <span className="text-[11px] font-semibold tracking-tight whitespace-nowrap">
                        {item.label}
                      </span>
                    </button>
                  );
                })}
              </nav>
            </motion.div>
          )}
        </AnimatePresence>

        {/* System Engine Transparency Drawer */}
        <SystemStatusDrawer
          open={statusDrawerOpen}
          language={language}
          status={systemStatus}
          onClose={() => setStatusDrawerOpen(false)}
        />
      </div>
    </div>
  );
}
