import { X, Mic, Cpu, Map, Shield, Database, KeyRound, Volume2 } from 'lucide-react';
import type { AppLanguage, SystemEngineStatus } from '../types';

interface SystemStatusDrawerProps {
  open: boolean;
  language: AppLanguage;
  status: SystemEngineStatus | null;
  onClose: () => void;
}

export function SystemStatusDrawer({
  open,
  language,
  status,
  onClose,
}: SystemStatusDrawerProps) {
  if (!open || !status) return null;
  const isHi = language === 'hi';

  const rows = [
    {
      icon: Database,
      title: isHi ? 'रिलेशनल SQL डेटाबेस' : 'Relational SQL Database',
      active: status.engines.database.activeEngine,
      badge: status.engines.database.badge,
      configured: status.engines.database.configured,
      tag: status.engines.database.mode === 'postgres' ? 'PostgreSQL 16' : 'SQLite SQL',
      detail: '4 normalized tables: users, grievances, grievance_status_events, dispatch_logs',
    },
    {
      icon: Mic,
      title: isHi ? 'आवाज़ इंजन (Wispr Flow)' : 'Voice Engine (Wispr Flow)',
      active: status.engines.voice.activeEngine,
      badge: status.engines.voice.badge,
      configured: status.engines.voice.configured,
      tag: status.engines.voice.configured ? 'Cloud Key' : 'Keyless Mode',
      detail: `16kHz PCM WAV · ${status.engines.voice.dictionarySize} Indian civic terms`,
    },
    {
      icon: Volume2,
      title: isHi ? 'नेचुरल हिंदी वॉइस (TTS)' : 'Natural Hindi Voice (TTS)',
      active:
        status.engines.tts?.activeEngine ||
        'Microsoft Neural Hindi (Swara/Madhur) + Browser Devanagari Fallback',
      badge:
        status.engines.tts?.badge || 'Zero-Key Neural Hindi TTS Active (Swara & Madhur)',
      configured: true,
      tag: 'Neural Hindi',
      detail: 'hi-IN-SwaraNeural / hi-IN-MadhurNeural · 2-Way Hands-Free Loop + Devanagari Chunking',
    },
    {
      icon: Cpu,
      title: isHi ? 'सिविक AI इंजन (Gemini / Local)' : 'Civic AI Extraction Engine',
      active: status.engines.ai.activeEngine,
      badge: status.engines.ai.badge,
      configured: status.engines.ai.configured,
      tag: status.engines.ai.configured ? 'Cloud Key' : 'Keyless Mode',
      detail: 'Bilingual English + Devanagari formal drafting',
    },
    {
      icon: Map,
      title: isHi ? 'मैप एवं स्थान खोज इंजन' : 'Maps & Place Search Engine',
      active: status.engines.maps.activeEngine,
      badge: status.engines.maps.badge,
      configured: status.engines.maps.configured,
      tag: status.engines.maps.configured ? 'Cloud Key' : 'OpenStreetMap',
      detail: 'Live city/ward autocomplete, smooth zoom, reverse geocoding & 40+ Indian cities index',
    },
    {
      icon: KeyRound,
      title: isHi ? 'Google साइन-इन (OAuth)' : 'Sign in with Google (OAuth)',
      active: status.engines.googleAuth.activeEngine,
      badge: status.engines.googleAuth.badge,
      configured: status.engines.googleAuth.configured,
      tag: status.engines.googleAuth.configured ? 'GIS OAuth' : 'Keyless Demo',
      detail: 'google-auth-library verifyIdToken + automatic keyless demo fallback',
    },
    {
      icon: Shield,
      title: isHi ? 'सत्र एवं सुरक्षा' : 'Session Security',
      active: status.engines.auth.activeEngine,
      badge: status.engines.auth.badge,
      configured: status.engines.auth.configured,
      tag: status.engines.auth.configured ? 'Configured' : 'Auto Secret',
      detail: 'bcryptjs password hashing + signed JWT (in-memory session)',
    },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="System Engine Status"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-4"
    >
      <div className="flex max-h-[88dvh] w-full max-w-[440px] flex-col rounded-t-3xl border border-[var(--v2w-border)] bg-[var(--v2w-card)] p-5 shadow-2xl sm:rounded-3xl">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="font-display text-lg font-bold text-[var(--v2w-text)]">
              {isHi ? 'सक्रिय सिस्टम इंजन' : 'Active Civic Engines'}
            </h2>
            <p className="text-xs text-[var(--v2w-muted)]">
              {isHi
                ? 'ज़ीरो-की मोड सक्रिय — सभी सुविधाएं बिना API कुंजी के काम करती हैं'
                : 'Zero-key resilient architecture — all features run end-to-end'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close system status"
            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-[var(--v2w-muted)] hover:bg-[var(--v2w-surface)] hover:text-[var(--v2w-text)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="divide-y divide-[var(--v2w-border)] overflow-y-auto pr-1">
          {rows.map((row) => {
            const Icon = row.icon;
            return (
              <div key={row.title} className="flex items-start gap-3 py-3 first:pt-1 last:pb-1">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--v2w-surface)] text-[var(--v2w-accent)]">
                  <Icon className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-[var(--v2w-text)]">{row.title}</p>
                    <span
                      className={`shrink-0 text-xs font-semibold ${
                        row.configured ? 'text-[var(--v2w-success)]' : 'text-[var(--v2w-highlight)]'
                      }`}
                    >
                      {row.tag}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs font-medium text-[var(--v2w-text)]/85">{row.badge}</p>
                  <p className="mt-0.5 text-[11px] text-[var(--v2w-muted)]">{row.detail}</p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
