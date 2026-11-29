import { useState, type PointerEvent } from 'react';
import { motion } from 'motion/react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Edit3,
  MapPin,
  Mic,
  RefreshCw,
  Send,
  Sparkles,
  UserCheck,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { api } from '../services/api';
import { speakAloud, stopSpeaking } from '../services/speechTts';
import { parseSpokenConfirmation, startBrowserVoiceCapture } from '../services/voiceAdapter';
import type { AppLanguage, ExtractionResult } from '../types';
import { COPY } from '../utils/i18n';

interface ComplaintReviewCardProps {
  draft: ExtractionResult;
  language: AppLanguage;
  muted: boolean;
  voiceTierUsed: string;
  canRememberDetails: boolean;
  submitting: boolean;
  onUpdateDraft: (updated: ExtractionResult) => void;
  onRememberDetails: () => void;
  onApproveAndDispatch: () => void;
  onStartOver: () => void;
}

export function ComplaintReviewCard({
  draft,
  language,
  muted,
  voiceTierUsed,
  canRememberDetails,
  submitting,
  onUpdateDraft,
  onRememberDetails,
  onApproveAndDispatch,
  onStartOver,
}: ComplaintReviewCardProps) {
  const isHi = language === 'hi';
  const [letterLang, setLetterLang] = useState<'en' | 'hi'>(language === 'hi' ? 'hi' : 'en');
  const [showCleanupDiff, setShowCleanupDiff] = useState(true);
  const [editingLetter, setEditingLetter] = useState(false);
  const [showPatchPanel, setShowPatchPanel] = useState(false);
  const [patchField, setPatchField] = useState<'location' | 'problem' | 'name'>('location');
  const [patchInput, setPatchInput] = useState('');
  const [patching, setPatching] = useState(false);
  const [remembered, setRemembered] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [listeningConfirm, setListeningConfirm] = useState(false);
  const [confirmFeedback, setConfirmFeedback] = useState<string | null>(null);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width - 0.5;
    const py = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({ rx: -py * 4.5, ry: px * 4.5 });
  };

  const handlePointerLeave = () => setTilt({ rx: 0, ry: 0 });

  const handleListenLetter = () => {
    if (speaking) {
      stopSpeaking();
      setSpeaking(false);
      return;
    }
    const textToRead =
      letterLang === 'hi'
        ? `${draft.cleaned_summary_hi} ${draft.formal_letter_hi}`
        : `${draft.cleaned_summary_en} ${draft.formal_letter_en}`;
    setSpeaking(true);
    speakAloud(textToRead, letterLang, false, () => setSpeaking(false));
  };

  const handleAskSpokenPermission = async () => {
    setConfirmFeedback(null);
    const prompt = COPY[language].permissionPrompt(
      draft.location || 'your ward',
      draft.category,
      draft.department,
    );

    setListeningConfirm(true);
    setConfirmFeedback(
      isHi
        ? 'सुन रहे हैं... "हाँ / भेज दो" या "नहीं / बदलो" बोलिए'
        : 'Listening... Say "Yes / Send" or "No / Edit"',
    );

    speakAloud(prompt, language, muted, async () => {
      try {
        const handle = await startBrowserVoiceCapture({
          language,
          silenceTimeoutMs: 5500,
          onInterimTranscript: (txt) => {
            const intent = parseSpokenConfirmation(txt);
            if (intent === 'approve') {
              handle.abort();
              setListeningConfirm(false);
              setConfirmFeedback(isHi ? 'पुष्टि प्राप्त हुई — भेजा जा रहा है...' : 'Confirmed — dispatching...');
              onApproveAndDispatch();
            } else if (intent === 'reject') {
              handle.abort();
              setListeningConfirm(false);
              setShowPatchPanel(true);
              setConfirmFeedback(
                isHi ? 'क्या बदलना है — जगह, समस्या, या नाम?' : 'What would you like to change — location, problem, or name?',
              );
            }
          },
          onSilenceTimeout: () => {
            setListeningConfirm(false);
            setConfirmFeedback(
              isHi
                ? 'आवाज़ नहीं मिली — आप नीचे बटन से पुष्टि या संपादन कर सकते हैं।'
                : 'No voice response detected — tap Approve & Send or Edit Details below.',
            );
          },
          onError: () => {
            setListeningConfirm(false);
            setConfirmFeedback(
              isHi
                ? 'माइक उपलब्ध नहीं है — नीचे बटन से सीधे पुष्टि करें।'
                : 'Microphone unavailable — confirm directly using the buttons below.',
            );
          },
        });

        window.setTimeout(async () => {
          const res = await handle.stop();
          setListeningConfirm(false);
          if (res.transcript) {
            const intent = parseSpokenConfirmation(res.transcript);
            if (intent === 'approve') {
              onApproveAndDispatch();
            } else if (intent === 'reject') {
              setShowPatchPanel(true);
            }
          }
        }, 5800);
      } catch {
        setListeningConfirm(false);
      }
    });
  };

  const handleApplyPatch = async () => {
    if (!patchInput.trim()) return;
    setPatching(true);
    try {
      const updated = await api.patchGrievance({
        current: draft,
        field: patchField,
        value: patchInput.trim(),
      });
      onUpdateDraft(updated);
      setPatchInput('');
      setShowPatchPanel(false);
    } catch {
      // keep existing draft intact
    } finally {
      setPatching(false);
    }
  };

  const urgencyColor =
    draft.urgency === 'High'
      ? 'text-[var(--v2w-accent)]'
      : draft.urgency === 'Medium'
        ? 'text-[var(--v2w-highlight)]'
        : 'text-[var(--v2w-success)]';

  return (
    <motion.div
      initial={{ opacity: 0, y: 18, rotateX: 6 }}
      animate={{ opacity: 1, y: 0, rotateX: 0 }}
      transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
      className="v2w-perspective space-y-4"
      data-testid="complaint-review-card"
    >
      {/* 3D Tilt Official Summary Header Card */}
      <div
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        style={{
          transform: `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
          transition: 'transform 160ms ease-out',
        }}
        className="rounded-2xl border border-[var(--v2w-border)] bg-[var(--v2w-card)] p-4 shadow-md"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-[var(--v2w-muted)]">
              <span>{draft.category}</span>
              <span aria-hidden="true"> · </span>
              <span className={`font-semibold ${urgencyColor}`}>{draft.urgency} Priority</span>
              <span aria-hidden="true"> · </span>
              <span>{draft.duration}</span>
            </p>
            <h2 className="font-display mt-1 text-xl font-bold text-[var(--v2w-text)]">
              {draft.department}
            </h2>
          </div>

          <button
            type="button"
            onClick={handleListenLetter}
            aria-label={speaking ? 'Stop reading letter' : 'Listen to letter'}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--v2w-border)] bg-[var(--v2w-surface)] px-3 text-xs font-semibold text-[var(--v2w-text)] hover:border-[var(--v2w-accent)]/50 shrink-0"
          >
            {speaking ? <VolumeX className="h-4 w-4 text-[var(--v2w-accent)]" /> : <Volume2 className="h-4 w-4 text-[var(--v2w-accent)]" />}
            {isHi ? 'सुनें' : 'Listen'}
          </button>
        </div>

        <p className="mt-2.5 text-sm leading-relaxed text-[var(--v2w-text)]">
          {isHi ? draft.cleaned_summary_hi : draft.cleaned_summary_en}
        </p>

        {/* Citizen & Location Metadata */}
        <div className="mt-3.5 grid grid-cols-1 gap-2 border-t border-[var(--v2w-border)] pt-3 text-xs text-[var(--v2w-muted)]">
          <div className="flex items-center gap-2">
            <UserCheck className="h-3.5 w-3.5 shrink-0 text-[var(--v2w-accent)]" />
            <span className="font-medium text-[var(--v2w-text)]">{draft.citizen_name}</span>
            {draft.citizen_phone && <span>· {draft.citizen_phone}</span>}
          </div>
          <div className="flex items-start gap-2">
            <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--v2w-accent)]" />
            <div className="min-w-0">
              <span className="font-medium text-[var(--v2w-text)]">{draft.location}</span>
              {draft.ward && <span> · {draft.ward}</span>}
              {draft.gps_coordinates && (
                <span className="font-mono-data block text-[11px] text-[var(--v2w-muted)]">
                  GPS {draft.gps_coordinates.lat.toFixed(4)}° N, {draft.gps_coordinates.lng.toFixed(4)}° E
                </span>
              )}
            </div>
          </div>
          <p className="text-[11px] text-[var(--v2w-muted)]">
            {draft.engine_notice} · {voiceTierUsed}
          </p>
        </div>

        {canRememberDetails && !remembered && (
          <button
            type="button"
            onClick={() => {
              onRememberDetails();
              setRemembered(true);
            }}
            className="mt-3 flex min-h-[36px] items-center gap-1.5 text-left text-xs font-semibold text-[var(--v2w-accent)] underline underline-offset-4 hover:opacity-80"
          >
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            <span>
              {isHi
                ? 'भविष्य के लिए मेरा नाम और पता सहेजें'
                : 'Save extracted details for future complaints'}
            </span>
          </button>
        )}
      </div>

      {/* Collapsible Voice Cleanup: Before -> After Comparison */}
      <div className="rounded-2xl border border-[var(--v2w-border)] bg-[var(--v2w-surface)]/80">
        <button
          type="button"
          onClick={() => setShowCleanupDiff((v) => !v)}
          aria-expanded={showCleanupDiff}
          className="flex min-h-[44px] w-full items-center justify-between px-4 py-2.5 text-left text-xs font-semibold text-[var(--v2w-text)]"
        >
          <span>{isHi ? 'वॉइस सुधार: पहले → बाद में' : 'Voice Cleanup: Before → After'}</span>
          {showCleanupDiff ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>

        {showCleanupDiff && (
          <div className="space-y-2.5 border-t border-[var(--v2w-border)] px-4 py-3 text-xs">
            <div>
              <p className="font-semibold text-[var(--v2w-muted)]">
                {isHi ? 'बोला गया (Before):' : 'Raw Speech (Before):'}
              </p>
              <p className="mt-0.5 italic text-[var(--v2w-muted)]">“{draft.raw_transcript}”</p>
            </div>
            <div>
              <p className="font-semibold text-[var(--v2w-success)]">
                {isHi ? 'सुधारा गया (After):' : 'Cleaned Civic Draft (After):'}
              </p>
              <p className="mt-0.5 font-medium text-[var(--v2w-text)]">“{draft.cleaned_transcript}”</p>
            </div>
            {draft.cleanup_notes.length > 0 && (
              <ul className="space-y-1 pt-1 text-[11px] text-[var(--v2w-muted)]">
                {draft.cleanup_notes.map((note, idx) => (
                  <li key={idx}>• {note}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      {/* 3D Flippable Formal English / Hindi Letter View */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex rounded-xl bg-[var(--v2w-surface)] p-1 border border-[var(--v2w-border)]">
            <button
              type="button"
              onClick={() => setLetterLang('en')}
              data-testid="flip-letter-en"
              className={`min-h-[36px] rounded-lg px-3 text-xs font-semibold transition-all whitespace-nowrap ${
                letterLang === 'en'
                  ? 'bg-[var(--v2w-card)] text-[var(--v2w-text)] shadow-xs'
                  : 'text-[var(--v2w-muted)]'
              }`}
            >
              English Letter
            </button>
            <button
              type="button"
              onClick={() => setLetterLang('hi')}
              data-testid="flip-letter-hi"
              className={`min-h-[36px] rounded-lg px-3 text-xs font-semibold transition-all whitespace-nowrap ${
                letterLang === 'hi'
                  ? 'bg-[var(--v2w-card)] text-[var(--v2w-text)] shadow-xs'
                  : 'text-[var(--v2w-muted)]'
              }`}
            >
              हिन्दी पत्र (Devanagari)
            </button>
          </div>

          <button
            type="button"
            onClick={() => setEditingLetter((e) => !e)}
            className="inline-flex min-h-[36px] items-center gap-1 text-xs font-semibold text-[var(--v2w-accent)] hover:underline whitespace-nowrap"
          >
            <Edit3 className="h-3.5 w-3.5" />
            {editingLetter ? (isHi ? 'पूर्ण' : 'Done') : isHi ? 'पत्र संपादित करें' : 'Edit Text'}
          </button>
        </div>

        {/* 3D Card-Flip Container */}
        <div className="v2w-perspective">
          <div
            className="v2w-preserve-3d relative transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)]"
            style={{ transform: letterLang === 'hi' ? 'rotateY(180deg)' : 'rotateY(0deg)' }}
          >
            {/* Front Face: English Official Letter */}
            <div
              className={`v2w-backface-hidden rounded-2xl border border-[var(--v2w-border)] bg-[var(--v2w-card)] p-4 shadow-xs ${
                letterLang === 'hi' ? 'pointer-events-none' : ''
              }`}
            >
              <p className="mb-2 text-[11px] font-semibold text-[var(--v2w-muted)]">
                Official Municipal Draft · English
              </p>
              {editingLetter ? (
                <textarea
                  rows={11}
                  aria-label="Edit English formal letter"
                  value={draft.formal_letter_en}
                  onChange={(e) => onUpdateDraft({ ...draft, formal_letter_en: e.target.value })}
                  className="w-full rounded-xl border border-[var(--v2w-border)] bg-[var(--v2w-bg)] p-3 text-xs leading-relaxed text-[var(--v2w-text)] focus:border-[var(--v2w-accent)] focus:outline-none"
                />
              ) : (
                <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-[var(--v2w-text)]">
                  {draft.formal_letter_en}
                </pre>
              )}
            </div>

            {/* Back Face: Formal Hindi Letter (Devanagari) */}
            <div
              className={`v2w-backface-hidden v2w-rotate-y-180 absolute inset-0 overflow-y-auto rounded-2xl border border-[var(--v2w-border)] bg-[var(--v2w-card)] p-4 shadow-xs ${
                letterLang === 'en' ? 'pointer-events-none' : ''
              }`}
            >
              <p className="mb-2 text-[11px] font-semibold text-[var(--v2w-muted)]">
                औपचारिक नगर निगम पत्र · हिन्दी
              </p>
              {editingLetter ? (
                <textarea
                  rows={11}
                  aria-label="Edit Hindi formal letter"
                  value={draft.formal_letter_hi}
                  onChange={(e) => onUpdateDraft({ ...draft, formal_letter_hi: e.target.value })}
                  className="w-full rounded-xl border border-[var(--v2w-border)] bg-[var(--v2w-bg)] p-3 text-xs leading-relaxed text-[var(--v2w-text)] focus:border-[var(--v2w-accent)] focus:outline-none"
                />
              ) : (
                <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-[var(--v2w-text)]">
                  {draft.formal_letter_hi}
                </pre>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Partial Edit Without Wiping Panel */}
      {showPatchPanel && (
        <div
          data-testid="partial-patch-panel"
          className="rounded-2xl border border-[var(--v2w-highlight)]/60 bg-[var(--v2w-surface)] p-4 space-y-3"
        >
          <p className="text-sm font-semibold text-[var(--v2w-text)]">
            {isHi
              ? 'क्या बदलना है — जगह, समस्या, या नाम? (बाकी विवरण सुरक्षित रहेंगे)'
              : 'Patch a single field without resetting the complaint:'}
          </p>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                ['location', isHi ? 'जगह' : 'Location'],
                ['problem', isHi ? 'समस्या' : 'Problem'],
                ['name', isHi ? 'नाम' : 'Name'],
              ] as const
            ).map(([key, lbl]) => (
              <button
                key={key}
                type="button"
                onClick={() => setPatchField(key)}
                className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors ${
                  patchField === key
                    ? 'bg-[var(--v2w-accent)] text-white'
                    : 'border border-[var(--v2w-border)] bg-[var(--v2w-card)] text-[var(--v2w-text)]'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              value={patchInput}
              onChange={(e) => setPatchInput(e.target.value)}
              placeholder={
                patchField === 'location'
                  ? isHi
                    ? 'नई जगह लिखें (उदा. सेक्टर 8, वार्ड 14)'
                    : 'New ward / street (e.g. Sector 8, Ward 14)'
                  : patchField === 'name'
                    ? isHi
                      ? 'सही नाम लिखें'
                      : 'Updated citizen name'
                    : isHi
                      ? 'समस्या का नया विवरण'
                      : 'Updated civic problem'
              }
              className="min-h-[42px] flex-1 rounded-xl border border-[var(--v2w-border)] bg-[var(--v2w-card)] px-3 text-sm text-[var(--v2w-text)] focus:border-[var(--v2w-accent)] focus:outline-none"
            />
            <button
              type="button"
              disabled={!patchInput.trim() || patching}
              onClick={handleApplyPatch}
              className="min-h-[42px] rounded-xl bg-[var(--v2w-text)] px-4 text-xs font-semibold text-[var(--v2w-bg)] disabled:opacity-50"
            >
              {patching ? '...' : isHi ? 'अपडेट करें' : 'Patch'}
            </button>
          </div>
        </div>
      )}

      {/* Mandatory Explicit Permission Gate */}
      <div className="rounded-2xl border border-[var(--v2w-border)] bg-[var(--v2w-card)] p-4 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-xs font-semibold text-[var(--v2w-accent)]">
              {isHi ? 'अनिवार्य नागरिक अनुमति' : 'Mandatory Citizen Permission'}
            </p>
            <p className="mt-0.5 text-sm leading-snug text-[var(--v2w-text)]">
              {isHi
                ? `${draft.location} की शिकायत ${draft.department} सर्वर पर भेजें?`
                : `Approve dispatch to ${draft.department} for ${draft.location}?`}
            </p>
          </div>

          <button
            type="button"
            onClick={handleAskSpokenPermission}
            disabled={listeningConfirm || submitting}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--v2w-border)] bg-[var(--v2w-surface)] px-3 text-xs font-semibold text-[var(--v2w-text)] hover:border-[var(--v2w-accent)]/60 shrink-0"
          >
            <Mic className={`h-3.5 w-3.5 ${listeningConfirm ? 'text-[var(--v2w-accent)]' : ''}`} />
            {isHi ? 'बोलकर हाँ कहें' : 'Voice Confirm'}
          </button>
        </div>

        {confirmFeedback && (
          <p className="rounded-xl bg-[var(--v2w-surface)] px-3 py-2 text-xs font-medium text-[var(--v2w-text)]">
            {confirmFeedback}
          </p>
        )}

        <div className="space-y-2">
          <button
            type="button"
            onClick={onApproveAndDispatch}
            disabled={submitting}
            data-testid="approve-dispatch-button"
            className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--v2w-accent)] px-4 text-base font-semibold text-white shadow-md transition-all hover:bg-[var(--v2w-accent-hover)] active:scale-[0.98] disabled:opacity-60"
          >
            {submitting ? (
              <>
                <RefreshCw className="h-4 w-4 animate-spin" />
                {isHi ? 'सर्वर पर भेजा जा रहा है...' : 'Dispatching to Authority...'}
              </>
            ) : (
              <>
                <Send className="h-4 w-4" />
                {isHi ? 'अनुमति दें और विभाग को भेजें' : 'Approve & Send to Authority'}
              </>
            )}
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setShowPatchPanel((v) => !v)}
              disabled={submitting}
              data-testid="edit-details-button"
              className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[var(--v2w-border)] bg-[var(--v2w-surface)] px-3 text-sm font-semibold text-[var(--v2w-text)] hover:border-[var(--v2w-accent)]/50"
            >
              <Edit3 className="h-4 w-4" />
              {isHi ? 'विवरण बदलें' : 'Edit Details'}
            </button>

            <button
              type="button"
              onClick={onStartOver}
              disabled={submitting}
              className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[var(--v2w-border)] bg-[var(--v2w-bg)] px-3 text-sm font-semibold text-[var(--v2w-muted)] hover:text-[var(--v2w-text)]"
            >
              <CheckCircle2 className="h-4 w-4 opacity-0 w-0" />
              {isHi ? 'नई आवाज़ दर्ज करें' : 'Record Again'}
            </button>
          </div>
        </div>
      </div>
    </motion.div>
  );
}
