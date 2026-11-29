import { useState } from 'react';
import { motion } from 'motion/react';
import { Crosshair, Mic, MapPin, Loader2, Send } from 'lucide-react';
import { COPY } from '../utils/i18n';
import type { AppLanguage } from '../types';

interface LocationPromptCardProps {
  language: AppLanguage;
  busy: boolean;
  onAllowGps: () => void;
  onSpeakLocation: () => void;
  onPickOnMap: () => void;
  onTypeLocation: (text: string) => void;
}

export function LocationPromptCard({
  language,
  busy,
  onAllowGps,
  onSpeakLocation,
  onPickOnMap,
  onTypeLocation,
}: LocationPromptCardProps) {
  const isHi = language === 'hi';
  const [typedLoc, setTypedLoc] = useState('');

  return (
    <motion.div
      initial={{ opacity: 0, y: 16, rotateX: 8 }}
      animate={{ opacity: 1, y: 0, rotateX: 0 }}
      transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
      data-testid="location-prompt-card"
      className="rounded-2xl border border-[var(--v2w-highlight)]/60 bg-[var(--v2w-card)] p-5 shadow-lg"
    >
      <div className="mb-3 flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--v2w-highlight)]/18 text-[var(--v2w-accent)]">
          <MapPin className="h-5 w-5" />
        </div>
        <div>
          <h2 className="font-display text-lg font-bold text-[var(--v2w-text)]">
            {COPY[language].locationPromptTitle}
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-[var(--v2w-muted)]">
            {COPY[language].locationPromptDesc}
          </p>
        </div>
      </div>

      <div className="mt-4 space-y-2.5">
        <button
          type="button"
          onClick={onAllowGps}
          disabled={busy}
          data-testid="allow-current-location-btn"
          className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--v2w-accent)] px-4 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[var(--v2w-accent-hover)] active:scale-[0.98] disabled:opacity-60"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Crosshair className="h-4 w-4" />}
          {isHi ? 'वर्तमान GPS लोकेशन की अनुमति दें' : 'Allow Current Location'}
        </button>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onSpeakLocation}
            disabled={busy}
            className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[var(--v2w-border)] bg-[var(--v2w-surface)] px-3 text-sm font-semibold text-[var(--v2w-text)] transition-colors hover:border-[var(--v2w-accent)]/50"
          >
            <Mic className="h-4 w-4 text-[var(--v2w-accent)]" />
            {isHi ? 'जगह बोलकर बताएं' : 'Speak Location'}
          </button>

          <button
            type="button"
            onClick={onPickOnMap}
            disabled={busy}
            data-testid="pick-on-map-btn"
            className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[var(--v2w-border)] bg-[var(--v2w-surface)] px-3 text-sm font-semibold text-[var(--v2w-text)] transition-colors hover:border-[var(--v2w-accent)]/50"
          >
            <MapPin className="h-4 w-4 text-[var(--v2w-highlight)]" />
            {isHi ? 'मैप पर चुनें' : 'Pick on Map'}
          </button>
        </div>

        {/* Direct quick landmark input fallback */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (typedLoc.trim()) {
              onTypeLocation(typedLoc.trim());
            }
          }}
          className="flex items-center gap-2 pt-1"
        >
          <input
            type="text"
            value={typedLoc}
            onChange={(e) => setTypedLoc(e.target.value)}
            placeholder={
              isHi ? 'या गली / वार्ड लिखें (उदा. सेक्टर 5, वार्ड 12)' : 'Or type ward / landmark (e.g. Sector 5, Ward 12)'
            }
            className="min-h-[42px] flex-1 rounded-xl border border-[var(--v2w-border)] bg-[var(--v2w-bg)] px-3 text-sm text-[var(--v2w-text)] placeholder:text-[var(--v2w-muted)]/70 focus:border-[var(--v2w-accent)] focus:outline-none"
          />
          <button
            type="submit"
            disabled={!typedLoc.trim() || busy}
            aria-label="Apply typed location"
            className="flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl bg-[var(--v2w-text)] text-[var(--v2w-bg)] disabled:opacity-40"
          >
            <Send className="h-4 w-4" />
          </button>
        </form>
      </div>
    </motion.div>
  );
}
