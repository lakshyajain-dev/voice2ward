import { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  Code2,
  Download,
  FastForward,
  Search,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { api } from '../services/api';
import { downloadOfficialReceiptPdf } from '../services/pdfReceipt';
import { formatTrackingIdForSpeech, speakAloud, stopSpeaking } from '../services/speechTts';
import type { AppLanguage, GrievanceRecord, GrievanceStatus } from '../types';

interface HistoryTabProps {
  grievances: GrievanceRecord[];
  language: AppLanguage;
  initialSelectedId?: string | null;
  onClearInitialSelectedId?: () => void;
  onGrievanceUpdated: (updated: GrievanceRecord) => void;
}

const ALL_STATUSES: GrievanceStatus[] = [
  'Submitted',
  'Acknowledged',
  'Officer Assigned',
  'In Progress',
  'Resolved',
];

type FilterBucket = 'all' | 'submitted' | 'in_progress' | 'resolved';

function getDaysUntilEscalation(iso: string): number {
  const diff = new Date(iso).getTime() - Date.now();
  return Math.max(0, Math.ceil(diff / 86400000));
}

export function HistoryTab({
  grievances,
  language,
  initialSelectedId,
  onClearInitialSelectedId,
  onGrievanceUpdated,
}: HistoryTabProps) {
  const isHi = language === 'hi';
  const [filter, setFilter] = useState<FilterBucket>('all');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(initialSelectedId ?? null);
  const [advancing, setAdvancing] = useState(false);
  const [showDispatchLog, setShowDispatchLog] = useState(false);
  const [letterLang, setLetterLang] = useState<'en' | 'hi'>(isHi ? 'hi' : 'en');
  const [speaking, setSpeaking] = useState(false);

  useEffect(() => {
    if (initialSelectedId) {
      setSelectedId(initialSelectedId);
      setShowDispatchLog(false);
      onClearInitialSelectedId?.();
    }
  }, [initialSelectedId, onClearInitialSelectedId]);

  const selected = useMemo(
    () => grievances.find((g) => g.id === selectedId) || null,
    [grievances, selectedId],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return grievances.filter((g) => {
      if (filter === 'submitted' && g.status !== 'Submitted') return false;
      if (
        filter === 'in_progress' &&
        !['Acknowledged', 'Officer Assigned', 'In Progress'].includes(g.status)
      ) {
        return false;
      }
      if (filter === 'resolved' && g.status !== 'Resolved') return false;

      if (!q) return true;
      return (
        g.trackingId.toLowerCase().includes(q) ||
        g.location.toLowerCase().includes(q) ||
        g.department.toLowerCase().includes(q) ||
        g.category.toLowerCase().includes(q)
      );
    });
  }, [grievances, filter, query]);

  const handleStatusVoiceReadout = (g: GrievanceRecord) => {
    if (speaking) {
      stopSpeaking();
      setSpeaking(false);
      return;
    }
    const latestEvent = g.timeline[g.timeline.length - 1];
    const escalationStr = new Date(g.escalationDate).toLocaleDateString(isHi ? 'hi-IN' : 'en-IN', {
      day: '2-digit',
      month: 'long',
    });
    const spokenId = formatTrackingIdForSpeech(g.trackingId, language);
    const statusHiMap: Record<GrievanceStatus, string> = {
      Submitted: 'दर्ज हो चुकी है',
      Acknowledged: 'विभाग द्वारा स्वीकार कर ली गई है',
      'Officer Assigned': 'अधिकारी नियुक्त हो चुके हैं',
      'In Progress': 'मरम्मत कार्य प्रगति पर है',
      Resolved: 'हल हो चुकी है',
    };
    const text = isHi
      ? `शिकायत नंबर ${spokenId}, विभाग ${g.department}। वर्तमान स्थिति ${statusHiMap[g.status]}। नियुक्त अधिकारी ${g.dispatchLog.assignedOfficer} हैं। ${latestEvent?.note_hi || ''} एस्केलेशन तारीख ${escalationStr} है।`
      : `Complaint ${spokenId} with ${g.department}. Current status is ${g.status}. Assigned officer is ${g.dispatchLog.assignedOfficer}. ${latestEvent?.note_en || ''} Escalation date is ${escalationStr}.`;
    setSpeaking(true);
    speakAloud(text, language, false, () => setSpeaking(false));
  };

  const handleAdvanceStatus = async (g: GrievanceRecord) => {
    setAdvancing(true);
    try {
      const res = await api.advanceGrievanceStatus(g.id);
      onGrievanceUpdated(res.grievance);
      if (res.advanced) {
        handleStatusVoiceReadout(res.grievance);
      }
    } finally {
      setAdvancing(false);
    }
  };

  return (
    <div className="v2w-perspective pb-6">
      <AnimatePresence mode="wait">
        {!selected ? (
          <motion.div
            key="list"
            initial={{ opacity: 0, x: -12 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -16 }}
            transition={{ duration: 0.25 }}
            className="space-y-4"
          >
            <div>
              <h1 className="font-display text-2xl font-bold text-[var(--v2w-text)]">
                {isHi ? 'मेरी शिकायतें' : 'My Complaints'}
              </h1>
              <p className="mt-0.5 text-xs text-[var(--v2w-muted)]">
                {grievances.length} {isHi ? 'कुल दर्ज शिकायतें' : 'tracked civic records'}
              </p>
            </div>

            {/* Search Bar */}
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--v2w-muted)]" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  isHi
                    ? 'ट्रैकिंग ID या क्षेत्र खोजें (उदा. V2W-2026)...'
                    : 'Search tracking ID, department, or locality...'
                }
                className="min-h-[44px] w-full rounded-xl border border-[var(--v2w-border)] bg-[var(--v2w-card)] pl-10 pr-3.5 text-sm text-[var(--v2w-text)] placeholder:text-[var(--v2w-muted)]/70 focus:border-[var(--v2w-accent)] focus:outline-none"
              />
            </div>

            {/* Filter Segmented Bar */}
            <div className="grid grid-cols-4 gap-1 rounded-xl border border-[var(--v2w-border)] bg-[var(--v2w-surface)] p-1">
              {(
                [
                  ['all', isHi ? 'सभी' : 'All'],
                  ['submitted', isHi ? 'दर्ज' : 'Submitted'],
                  ['in_progress', isHi ? 'प्रगति पर' : 'In Progress'],
                  ['resolved', isHi ? 'हल' : 'Resolved'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilter(key)}
                  className={`min-h-[36px] rounded-lg px-2 text-xs font-semibold transition-all whitespace-nowrap ${
                    filter === key
                      ? 'bg-[var(--v2w-card)] text-[var(--v2w-text)] shadow-xs'
                      : 'text-[var(--v2w-muted)] hover:text-[var(--v2w-text)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Complaints List */}
            {filtered.length === 0 ? (
              <div className="rounded-2xl border border-[var(--v2w-border)] bg-[var(--v2w-card)] p-8 text-center">
                <p className="text-sm font-semibold text-[var(--v2w-text)]">
                  {isHi ? 'कोई शिकायत नहीं मिली' : 'No complaints match this filter'}
                </p>
                <p className="mt-1 text-xs text-[var(--v2w-muted)]">
                  {isHi
                    ? 'नई शिकायत दर्ज करने के लिए बोलें टैब पर जाएं।'
                    : 'Use the Speak tab to voice-file a new municipal grievance.'}
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {filtered.map((g) => {
                  const daysLeft = getDaysUntilEscalation(g.escalationDate);
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => {
                        setSelectedId(g.id);
                        setShowDispatchLog(false);
                      }}
                      data-testid={`history-item-${g.trackingId}`}
                      className="flex w-full items-center justify-between gap-3 rounded-2xl border border-[var(--v2w-border)] bg-[var(--v2w-card)] p-4 text-left transition-colors hover:border-[var(--v2w-accent)]/50 hover:bg-[var(--v2w-surface)]/50"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 text-xs text-[var(--v2w-muted)]">
                          <span className="font-mono-data font-semibold text-[var(--v2w-accent)]">
                            {g.trackingId}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="truncate">{g.department}</span>
                        </div>
                        <p className="mt-1 truncate text-base font-semibold text-[var(--v2w-text)]">
                          {g.location}
                        </p>
                        <p className="mt-1 text-xs text-[var(--v2w-muted)]">
                          <span
                            className={`font-semibold ${
                              g.status === 'Resolved'
                                ? 'text-[var(--v2w-success)]'
                                : 'text-[var(--v2w-text)]'
                            }`}
                          >
                            {g.status}
                          </span>
                          <span aria-hidden="true"> · </span>
                          <span>
                            {g.status === 'Resolved'
                              ? isHi
                                ? 'निस्तारित'
                                : 'Closed'
                              : isHi
                                ? `एस्केलेशन: ${daysLeft} दिन शेष`
                                : `Escalates in ${daysLeft}d`}
                          </span>
                        </p>
                      </div>
                      <ChevronRight className="h-5 w-5 shrink-0 text-[var(--v2w-muted)]" />
                    </button>
                  );
                })}
              </div>
            )}
          </motion.div>
        ) : (
          /* 3D Slide-Over Complaint Detail View */
          <motion.div
            key="detail"
            initial={{ opacity: 0, rotateY: -8, x: 24 }}
            animate={{ opacity: 1, rotateY: 0, x: 0 }}
            exit={{ opacity: 0, rotateY: 8, x: 24 }}
            transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
            data-testid="complaint-detail-view"
            className="space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  stopSpeaking();
                  setSpeaking(false);
                  setSelectedId(null);
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--v2w-border)] bg-[var(--v2w-card)] px-3 text-sm font-semibold text-[var(--v2w-text)] hover:bg-[var(--v2w-surface)]"
              >
                <ArrowLeft className="h-4 w-4" />
                {isHi ? 'वापस' : 'Back'}
              </button>

              <button
                type="button"
                onClick={() => handleStatusVoiceReadout(selected)}
                data-testid="status-sunein-button"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[var(--v2w-accent)] px-3.5 text-xs font-semibold text-white hover:bg-[var(--v2w-accent-hover)]"
              >
                {speaking ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                {isHi ? 'स्थिति सुनें (Status Sunein)' : 'Status Sunein (Voice)'}
              </button>
            </div>

            {/* Header Card */}
            <div className="rounded-2xl border border-[var(--v2w-border)] bg-[var(--v2w-card)] p-4 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-mono-data text-sm font-bold text-[var(--v2w-accent)]">
                    {selected.trackingId}
                  </p>
                  <h2 className="font-display text-xl font-bold text-[var(--v2w-text)]">
                    {selected.department}
                  </h2>
                </div>
                <span className="text-xs font-semibold text-[var(--v2w-muted)]">
                  {selected.urgency} Priority
                </span>
              </div>

              <p className="text-sm leading-relaxed text-[var(--v2w-text)]">
                {isHi ? selected.cleanedSummaryHi : selected.cleanedSummaryEn}
              </p>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-[var(--v2w-border)] pt-2.5 text-xs text-[var(--v2w-muted)]">
                <span>{selected.location}</span>
                <span>·</span>
                <span>{selected.dispatchLog.assignedOfficer}</span>
              </div>

              <div className="flex items-center justify-between rounded-xl bg-[var(--v2w-surface)] px-3 py-2 text-xs">
                <span className="flex items-center gap-1.5 font-medium text-[var(--v2w-text)]">
                  <CalendarClock className="h-4 w-4 text-[var(--v2w-highlight)]" />
                  {isHi ? '7-दिवसीय एस्केलेशन काउंटडाउन' : '7-Day Escalation Countdown'}
                </span>
                <span className="font-mono-data font-semibold text-[var(--v2w-text)]">
                  {selected.status === 'Resolved'
                    ? isHi
                      ? 'पूर्ण'
                      : 'Resolved'
                    : `${getDaysUntilEscalation(selected.escalationDate)}d left`}
                </span>
              </div>
            </div>

            {/* 5-Step Visual Status Timeline */}
            <div className="rounded-2xl border border-[var(--v2w-border)] bg-[var(--v2w-card)] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[var(--v2w-text)]">
                  {isHi ? 'लाइव शिकायत प्रगति' : 'Live Status Timeline'}
                </h3>
                {selected.status !== 'Resolved' && (
                  <button
                    type="button"
                    disabled={advancing}
                    onClick={() => handleAdvanceStatus(selected)}
                    data-testid="simulate-next-update-btn"
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[var(--v2w-accent)]/40 bg-[var(--v2w-accent)]/10 px-3 text-xs font-semibold text-[var(--v2w-accent)] hover:bg-[var(--v2w-accent)]/18 disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    <FastForward className="h-3.5 w-3.5 shrink-0" />
                    {advancing
                      ? '...'
                      : isHi
                        ? 'अगला अपडेट'
                        : 'Simulate Next Update'}
                  </button>
                )}
              </div>

              <ol className="space-y-3 pt-1">
                {ALL_STATUSES.map((stepStatus, idx) => {
                  const event = selected.timeline.find((e) => e.status === stepStatus);
                  const reached = Boolean(event);
                  const isCurrent = selected.status === stepStatus;
                  return (
                    <li key={stepStatus} className="flex items-start gap-3">
                      <div className="flex flex-col items-center">
                        <div
                          className={`flex h-6 w-6 items-center justify-center rounded-full border text-[11px] font-bold ${
                            reached
                              ? 'border-[var(--v2w-success)] bg-[var(--v2w-success)] text-white'
                              : 'border-[var(--v2w-border)] bg-[var(--v2w-surface)] text-[var(--v2w-muted)]'
                          }`}
                        >
                          {reached ? <CheckCircle2 className="h-3.5 w-3.5" /> : idx + 1}
                        </div>
                        {idx < ALL_STATUSES.length - 1 && (
                          <div
                            className={`mt-1 h-7 w-0.5 ${
                              reached ? 'bg-[var(--v2w-success)]/50' : 'bg-[var(--v2w-border)]'
                            }`}
                          />
                        )}
                      </div>
                      <div className="min-w-0 flex-1 pb-1">
                        <div className="flex items-center justify-between gap-2">
                          <p
                            className={`text-sm font-semibold ${
                              isCurrent
                                ? 'text-[var(--v2w-accent)]'
                                : reached
                                  ? 'text-[var(--v2w-text)]'
                                  : 'text-[var(--v2w-muted)]'
                            }`}
                          >
                            {stepStatus}
                          </p>
                          {event && (
                            <span className="font-mono-data text-[11px] text-[var(--v2w-muted)]">
                              {new Date(event.timestamp).toLocaleDateString('en-IN', {
                                day: '2-digit',
                                month: 'short',
                              })}
                            </span>
                          )}
                        </div>
                        {event && (
                          <p className="mt-0.5 text-xs leading-relaxed text-[var(--v2w-muted)]">
                            {isHi ? event.note_hi : event.note_en}
                          </p>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </div>

            {/* Bilingual Formal Letter + PDF Receipt */}
            <div className="rounded-2xl border border-[var(--v2w-border)] bg-[var(--v2w-card)] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex rounded-lg bg-[var(--v2w-surface)] p-0.5 border border-[var(--v2w-border)]">
                  <button
                    type="button"
                    onClick={() => setLetterLang('en')}
                    className={`min-h-[32px] rounded-md px-2.5 text-xs font-semibold ${
                      letterLang === 'en'
                        ? 'bg-[var(--v2w-card)] text-[var(--v2w-text)]'
                        : 'text-[var(--v2w-muted)]'
                    }`}
                  >
                    English
                  </button>
                  <button
                    type="button"
                    onClick={() => setLetterLang('hi')}
                    className={`min-h-[32px] rounded-md px-2.5 text-xs font-semibold ${
                      letterLang === 'hi'
                        ? 'bg-[var(--v2w-card)] text-[var(--v2w-text)]'
                        : 'text-[var(--v2w-muted)]'
                    }`}
                  >
                    हिन्दी
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => downloadOfficialReceiptPdf(selected)}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[var(--v2w-border)] bg-[var(--v2w-surface)] px-3 text-xs font-semibold text-[var(--v2w-text)] hover:border-[var(--v2w-accent)]/50"
                >
                  <Download className="h-3.5 w-3.5 text-[var(--v2w-accent)]" />
                  PDF Receipt
                </button>
              </div>

              <pre className="max-h-56 overflow-y-auto whitespace-pre-wrap rounded-xl bg-[var(--v2w-bg)] p-3 font-sans text-xs leading-relaxed text-[var(--v2w-text)]">
                {letterLang === 'hi' ? selected.formalLetterHi : selected.formalLetterEn}
              </pre>
            </div>

            {/* Server Dispatch Log Drawer */}
            <div className="rounded-2xl border border-[var(--v2w-border)] bg-[var(--v2w-surface)]">
              <button
                type="button"
                onClick={() => setShowDispatchLog((v) => !v)}
                aria-expanded={showDispatchLog}
                data-testid="toggle-dispatch-log-btn"
                className="flex min-h-[44px] w-full items-center justify-between px-4 py-2.5 text-xs font-semibold text-[var(--v2w-text)]"
              >
                <span className="flex items-center gap-2">
                  <Code2 className="h-4 w-4 text-[var(--v2w-accent)]" />
                  {isHi ? 'सरकारी सर्वर डिस्पैच लॉग देखें' : 'Server Dispatch Log (JSON Payload & Response)'}
                </span>
                <span className="font-mono-data text-[11px] text-[var(--v2w-success)]">
                  HTTP {selected.dispatchLog.httpStatus}
                </span>
              </button>

              {showDispatchLog && (
                <div className="space-y-3 border-t border-[var(--v2w-border)] p-4 text-[11px]">
                  <p className="font-mono-data text-[var(--v2w-text)]">
                    {selected.dispatchLog.method} {selected.dispatchLog.endpoint}
                  </p>
                  <div>
                    <p className="mb-1 font-semibold text-[var(--v2w-muted)]">Request Payload:</p>
                    <pre className="font-mono-data max-h-40 overflow-auto rounded-xl bg-[var(--v2w-card)] p-2.5 text-[var(--v2w-text)]">
                      {JSON.stringify(selected.dispatchLog.requestPayload, null, 2)}
                    </pre>
                  </div>
                  <div>
                    <p className="mb-1 font-semibold text-[var(--v2w-muted)]">Authority Server Response:</p>
                    <pre className="font-mono-data max-h-40 overflow-auto rounded-xl bg-[var(--v2w-card)] p-2.5 text-[var(--v2w-success)]">
                      {JSON.stringify(selected.dispatchLog.responseBody, null, 2)}
                    </pre>
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
