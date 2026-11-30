import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  CheckCircle2,
  Download,
  FileText,
  Headphones,
  Keyboard,
  MapPin,
  Mic,
  MicOff,
  Navigation,
  PhoneCall,
  PhoneOff,
  Play,
  RefreshCw,
  Send,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { api } from '../services/api';
import { downloadOfficialReceiptPdf } from '../services/pdfReceipt';
import {
  formatTrackingIdForSpeech,
  getPreferredVoiceGender,
  playSoftListenChime,
  setPreferredVoiceGender,
  speakWithNaturalVoice,
  stopSpeaking,
} from '../services/voiceOutput';
import {
  isEndCall,
  startBrowserVoiceCapture,
  type BrowserCaptureHandle,
} from '../services/voiceAdapter';
import type {
  AppLanguage,
  AppTheme,
  CitizenLocation,
  ConversationDraftState,
  ConversationMessage,
  ConversationQuickReply,
  DraftUpdatesSnapshot,
  ExtractionResult,
  GrievanceCategory,
  GrievanceRecord,
  PublicUser,
  SystemEngineStatus,
  UiActionCommand,
  VoiceGender,
} from '../types';
import { COPY, DEMO_VOICE_SCENARIOS } from '../utils/i18n';
import { ComplaintReviewCard } from './ComplaintReviewCard';
import { DispatchSealOverlay } from './DispatchSealOverlay';
import { LocationPickerModal } from './LocationPickerModal';
import { VoiceOrb3D, type OrbMode } from './VoiceOrb3D';

interface SpeakHubProps {
  user: PublicUser;
  language: AppLanguage;
  theme: AppTheme;
  systemStatus: SystemEngineStatus | null;
  prefilledLocation: CitizenLocation | null;
  onClearPrefilledLocation: () => void;
  onUserUpdated: (user: PublicUser) => void;
  onGrievanceCreated: (record: GrievanceRecord) => void;
  onOpenHistory: () => void;
  onSetTheme?: (theme: AppTheme) => void;
}

const CATEGORIES: Array<{ key: GrievanceCategory; labelHi: string; labelEn: string }> = [
  { key: 'Water Supply', labelHi: 'पानी', labelEn: 'Water' },
  { key: 'Electricity', labelHi: 'बिजली', labelEn: 'Electricity' },
  { key: 'Sanitation & Waste', labelHi: 'कचरा', labelEn: 'Garbage' },
  { key: 'Streetlights', labelHi: 'स्ट्रीटलाइट', labelEn: 'Streetlights' },
  { key: 'Roads & Drainage', labelHi: 'सड़क / नाली', labelEn: 'Roads' },
];

const SAMPLE_HUMAN_CALL_TURNS: Array<{ hi: string; en: string }> = [
  {
    hi: 'भाई तीन दिन से हमारी गली में गंदा पानी आ रहा है',
    en: 'Hey, dirty water has been coming in our lane for three days',
  },
  {
    hi: 'जोधपुर के सरदारपुरा में है',
    en: "It's in Sardarpura, Jodhpur",
  },
  {
    hi: 'अरे नहीं, सरदारपुरा नहीं शास्त्री नगर लिखो',
    en: 'Oh no, not Sardarpura, write Shastri Nagar Jodhpur',
  },
  {
    hi: 'हाँ भेज दो',
    en: 'Yes, go ahead and send it',
  },
];

function formatCallDuration(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function SpeakHub({
  user,
  language,
  theme,
  systemStatus,
  prefilledLocation,
  onClearPrefilledLocation,
  onUserUpdated,
  onGrievanceCreated,
  onOpenHistory,
  onSetTheme,
}: SpeakHubProps) {
  const isHi = language === 'hi';
  const wisprConfigured = Boolean(systemStatus?.engines.voice.configured);

  const [orbMode, setOrbMode] = useState<OrbMode>('idle');
  const [amplitude, setAmplitude] = useState(0);
  const [muted, setMuted] = useState(false);
  const [voiceGender, setVoiceGender] = useState<VoiceGender>(() => getPreferredVoiceGender());
  const [handsFree, setHandsFree] = useState(true);
  const [liveTranscript, setLiveTranscript] = useState('');
  const [nativeDictationOpen, setNativeDictationOpen] = useState(false);
  const [nativeInput, setNativeInput] = useState('');
  const [voiceTierUsed, setVoiceTierUsed] = useState('Voice2Ward Saathi (Live Call)');
  const [activeTtsTier, setActiveTtsTier] = useState<'neural' | 'browser' | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  // Live Phone Call State
  const [callActive, setCallActive] = useState(false);
  const [callSeconds, setCallSeconds] = useState(0);
  const [sampleCallRunning, setSampleCallRunning] = useState(false);
  const [sampleCallStep, setSampleCallStep] = useState<number>(0);

  // 2-Way Conversational State + Live Task Card Snapshot
  const [messages, setMessages] = useState<ConversationMessage[]>([]);
  const [draftState, setDraftState] = useState<ConversationDraftState | null>(null);
  const [liveTaskSnapshot, setLiveTaskSnapshot] = useState<DraftUpdatesSnapshot | null>(null);
  const [taskPulseKey, setTaskPulseKey] = useState(0);
  const [quickReplies, setQuickReplies] = useState<ConversationQuickReply[]>([]);

  // Active review draft & dispatched record
  const [draft, setDraft] = useState<ExtractionResult | null>(null);
  const [dispatchedRecord, setDispatchedRecord] = useState<GrievanceRecord | null>(null);
  const [pdfDownloadedToast, setPdfDownloadedToast] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [locatingGps, setLocatingGps] = useState(false);
  const [mapModalOpen, setMapModalOpen] = useState(false);

  const recognitionRef = useRef<BrowserCaptureHandle | null>(null);
  const simTimersRef = useRef<number[]>([]);
  const relistenTimerRef = useRef<number | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);

  // Refs to avoid stale closures & zombie loops across async voice callbacks
  const isCallActiveRef = useRef<boolean>(false);
  const sessionIdRef = useRef<number>(0);
  const fetchAbortRef = useRef<AbortController | null>(null);
  const draftStateRef = useRef<ConversationDraftState | null>(null);
  const draftRef = useRef<ExtractionResult | null>(null);
  const lastDispatchedRef = useRef<GrievanceRecord | null>(null);
  const messagesRef = useRef<ConversationMessage[]>([]);
  const handsFreeRef = useRef<boolean>(handsFree);
  const mutedRef = useRef<boolean>(muted);
  const voiceGenderRef = useRef<VoiceGender>(voiceGender);
  const languageRef = useRef<AppLanguage>(language);
  const micSessionActiveRef = useRef<boolean>(false);
  const silenceStreakRef = useRef<number>(0);
  const sampleCallAbortRef = useRef<boolean>(false);
  const sampleCallRunningRef = useRef<boolean>(false);

  draftStateRef.current = draftState;
  draftRef.current = draft;
  messagesRef.current = messages;
  handsFreeRef.current = handsFree;
  mutedRef.current = muted;
  voiceGenderRef.current = voiceGender;
  languageRef.current = language;
  sampleCallRunningRef.current = sampleCallRunning;

  const isSessionValid = (sid: number): boolean =>
    isCallActiveRef.current && sessionIdRef.current === sid;

  const ensureActiveSession = (bumpSession = false): number => {
    if (!isCallActiveRef.current || bumpSession) {
      isCallActiveRef.current = true;
      sessionIdRef.current += 1;
    }
    return sessionIdRef.current;
  };

  const abortInFlightFetch = () => {
    if (fetchAbortRef.current) {
      try {
        fetchAbortRef.current.abort();
      } catch {
        // ignore
      }
      fetchAbortRef.current = null;
    }
  };

  const clearTimers = () => {
    simTimersRef.current.forEach((id) => window.clearTimeout(id));
    simTimersRef.current = [];
    if (relistenTimerRef.current !== null) {
      window.clearTimeout(relistenTimerRef.current);
      relistenTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      isCallActiveRef.current = false;
      sessionIdRef.current += 1;
      sampleCallAbortRef.current = true;
      abortInFlightFetch();
      clearTimers();
      recognitionRef.current?.abort();
      recognitionRef.current = null;
      stopSpeaking();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  // Live Call duration ticker
  useEffect(() => {
    if (!callActive && !sampleCallRunning) {
      setCallSeconds(0);
      return;
    }
    const id = window.setInterval(() => {
      setCallSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [callActive, sampleCallRunning]);

  useEffect(() => {
    if (messages.length > 0 && chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [messages.length, quickReplies.length]);

  useEffect(() => {
    if (prefilledLocation?.formattedAddress) {
      setDraftState((prev) => ({
        ...(prev ?? { issueTranscript: '', expects: 'issue' }),
        locationText: prefilledLocation.formattedAddress,
        ward: prefilledLocation.ward,
        landmark: prefilledLocation.locality,
        coordinates: prefilledLocation.coordinates ?? null,
      }));
      setLiveTaskSnapshot((prev) => ({
        ...(prev ?? {}),
        location: prefilledLocation.formattedAddress,
        ward: prefilledLocation.ward,
        landmark: prefilledLocation.locality,
        gps_coordinates: prefilledLocation.coordinates ?? null,
      }));
      setTaskPulseKey((k) => k + 1);
      setStatusNotice(
        isHi
          ? `मैप से स्थान चुना गया: ${prefilledLocation.formattedAddress}`
          : `Location pre-filled from Map: ${prefilledLocation.formattedAddress}`,
      );
      onClearPrefilledLocation();
    }
  }, [prefilledLocation, isHi, onClearPrefilledLocation]);

  const handleToggleVoiceGender = (next: VoiceGender) => {
    setVoiceGender(next);
    setPreferredVoiceGender(next);
  };

  const pushMessage = (
    role: 'user' | 'assistant',
    displayText: string,
    spokenText?: string,
  ): ConversationMessage => {
    const msg: ConversationMessage = {
      id: `${role}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      role,
      displayText,
      spokenText,
      lang: languageRef.current,
      timestamp: Date.now(),
    };
    setMessages((prev) => [...prev.slice(-16), msg]);
    return msg;
  };

  /**
   * Bulletproof End-Call Teardown:
   * Marks the call inactive, invalidates all in-flight async sessions, aborts active fetch,
   * clears all relisten/silence/demo timers, detaches & aborts SpeechRecognition, stops TTS audio
   * & cancels speechSynthesis, and resets cleanly to IDLE. Never reopens the mic afterwards.
   */
  const endCall = (options?: { showEndedNotice?: boolean }) => {
    isCallActiveRef.current = false;
    sessionIdRef.current += 1;
    micSessionActiveRef.current = false;
    sampleCallAbortRef.current = true;
    sampleCallRunningRef.current = false;
    silenceStreakRef.current = 0;

    abortInFlightFetch();
    clearTimers();

    if (recognitionRef.current) {
      recognitionRef.current.abort();
      recognitionRef.current = null;
    }

    stopSpeaking();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }

    lastDispatchedRef.current = null;
    setSampleCallRunning(false);
    setSampleCallStep(0);
    setCallActive(false);
    setCallSeconds(0);
    setOrbMode('idle');
    setAmplitude(0);
    setLiveTranscript('');
    setDraft(null);
    setDraftState(null);
    setLiveTaskSnapshot(null);
    setQuickReplies([]);
    setMessages([]);
    setDispatchedRecord(null);
    setPdfDownloadedToast(false);
    setSubmitting(false);
    setLocatingGps(false);
    setStatusNotice(
      options?.showEndedNotice
        ? languageRef.current === 'hi'
          ? 'कॉल बंद कर दी गई है। नई बात शुरू करने के लिए ऑर्ब पर टैप करें।'
          : 'Call ended. Tap the orb whenever you want to start a new call.'
        : null,
    );
  };

  /**
   * Speaks assistant output through the 3-tier Natural Hindi Voice engine.
   * Strictly pauses any active mic capture during playback to guarantee zero self-echo,
   * verifies isCallActiveRef + sessionIdRef before and after playback, and triggers
   * a 400ms echo-safe cooldown + soft listen chime before reopening mic.
   */
  const speakAssistantReply = (
    spokenText: string,
    options?: {
      reopenMicAfter?: boolean;
      overrideLang?: AppLanguage;
      sessionId?: number;
      allowWhenIdle?: boolean;
      onComplete?: () => void;
    },
  ): Promise<void> => {
    const sid = options?.sessionId ?? sessionIdRef.current;

    if (!options?.allowWhenIdle && !isSessionValid(sid)) {
      return Promise.resolve();
    }

    // Strict echo prevention: ensure mic is completely closed while Saathi speaks
    if (recognitionRef.current) {
      recognitionRef.current.abort();
      recognitionRef.current = null;
    }

    const lang = options?.overrideLang ?? languageRef.current;
    const canRelistenNow = () =>
      Boolean(options?.reopenMicAfter) &&
      !options?.allowWhenIdle &&
      isSessionValid(sid) &&
      handsFreeRef.current &&
      micSessionActiveRef.current &&
      !sampleCallRunningRef.current;

    const scheduleRelistenIfValid = () => {
      if (!canRelistenNow()) return;
      if (relistenTimerRef.current !== null) {
        window.clearTimeout(relistenTimerRef.current);
      }
      relistenTimerRef.current = window.setTimeout(() => {
        relistenTimerRef.current = null;
        if (!canRelistenNow()) return;
        playSoftListenChime();
        void startListeningTurn(true, sid);
      }, 400);
    };

    if (mutedRef.current || !spokenText.trim()) {
      setOrbMode('idle');
      setAmplitude(0);
      if (options?.allowWhenIdle || isSessionValid(sid)) {
        options?.onComplete?.();
        scheduleRelistenIfValid();
      }
      return Promise.resolve();
    }

    setOrbMode('speaking');
    return new Promise<void>((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        setAmplitude(0);
        setOrbMode('idle');
        if (options?.allowWhenIdle || isSessionValid(sid)) {
          options?.onComplete?.();
          scheduleRelistenIfValid();
        }
        resolve();
      };

      void speakWithNaturalVoice({
        text: spokenText,
        lang,
        muted: mutedRef.current,
        voiceGender: voiceGenderRef.current,
        onStart: (tier) => {
          if (!options?.allowWhenIdle && !isSessionValid(sid)) {
            stopSpeaking();
            finish();
            return;
          }
          setActiveTtsTier(tier);
          setOrbMode('speaking');
        },
        onAmplitude: (lvl) => {
          if (options?.allowWhenIdle || isSessionValid(sid)) {
            setAmplitude(lvl);
          }
        },
        onEnd: finish,
      });
    });
  };

  const handleDispatchNow = async (
    extractionToSend: ExtractionResult,
    fromMic = false,
    expectedSessionId?: number,
  ): Promise<void> => {
    if (submitting) return;
    const sid = expectedSessionId ?? ensureActiveSession();
    if (!isSessionValid(sid)) return;

    clearTimers();
    recognitionRef.current?.abort();
    recognitionRef.current = null;
    abortInFlightFetch();

    const controller = new AbortController();
    fetchAbortRef.current = controller;

    setSubmitting(true);
    setOrbMode('processing');
    setCallActive(true);

    try {
      const res = await api.submitGrievance(
        {
          extraction: extractionToSend,
          voiceTierUsed,
          permissionConfirmed: true,
        },
        controller.signal,
      );

      if (controller.signal.aborted || !isSessionValid(sid)) {
        return;
      }

      const saved = res.grievance;
      lastDispatchedRef.current = saved;
      setDispatchedRecord(saved);
      setDraft(null);
      setPdfDownloadedToast(false);

      // Keep the live call open in post_dispatch_offer_pdf stage so citizen can ask for PDF aloud!
      setDraftState({
        issueTranscript: '',
        stage: 'post_dispatch_offer_pdf',
        expects: 'post_dispatch',
        extraction: null,
      });
      setLiveTaskSnapshot({
        citizen_name: saved.citizenName,
        category: saved.category,
        department: saved.department,
        location: saved.location,
        ward: saved.ward,
        landmark: saved.landmark,
        duration: saved.duration,
        urgency: saved.urgency,
        gps_coordinates: saved.gpsCoordinates,
      });
      setTaskPulseKey((k) => k + 1);
      setQuickReplies([
        {
          labelHi: 'हाँ, PDF रसीद डाउनलोड कर दो',
          labelEn: 'Yes, download PDF receipt',
          text: 'हाँ रसीद डाउनलोड कर दो',
          action: 'speak_reply',
        },
        {
          labelHi: 'मेरी शिकायतें दिखाओ',
          labelEn: 'Show my complaints',
          text: 'मेरी शिकायतें दिखाओ',
          action: 'speak_reply',
        },
        {
          labelHi: 'शुक्रिया, बस इतना ही',
          labelEn: "Thanks, that's all",
          text: 'शुक्रिया, बस इतना ही',
          action: 'end',
        },
      ]);

      onGrievanceCreated(saved);

      const spokenTrackingId = formatTrackingIdForSpeech(saved.trackingId, languageRef.current);
      const displayConfirm =
        languageRef.current === 'hi'
          ? `हो गया! आपकी शिकायत दर्ज हो गई है। आपका ट्रैकिंग नंबर ${saved.trackingId} है, और 7 दिन का ऑटोमैटिक रिमाइंडर भी लगा दिया है। क्या मैं इसकी PDF रसीद डाउनलोड कर दूँ?`
          : `All done! Your complaint is officially filed under tracking ID ${saved.trackingId}, with a 7-day automatic follow-up set. Would you like me to download your PDF receipt?`;
      const spokenConfirm =
        languageRef.current === 'hi'
          ? `हो गया! आपकी शिकायत दर्ज हो गई है। आपका ट्रैकिंग नंबर है ${spokenTrackingId}, और सात दिन का ऑटोमैटिक रिमाइंडर भी लगा दिया है। क्या मैं इसकी पी डी एफ़ रसीद डाउनलोड कर दूँ?`
          : `All done! Your complaint is filed under tracking ID ${spokenTrackingId}, with a seven day reminder set. Would you like me to download the PDF receipt now?`;

      pushMessage('assistant', displayConfirm, spokenConfirm);
      await speakAssistantReply(spokenConfirm, {
        reopenMicAfter: fromMic || micSessionActiveRef.current,
        sessionId: sid,
      });
    } catch (err) {
      if (controller.signal.aborted || !isSessionValid(sid)) {
        return;
      }
      setStatusNotice(err instanceof Error ? err.message : 'Could not dispatch complaint.');
      setOrbMode('idle');
    } finally {
      if (fetchAbortRef.current === controller) {
        fetchAbortRef.current = null;
      }
      setSubmitting(false);
    }
  };

  /**
   * Resolves browser GPS (with graceful Jodhpur fallback) and sends `gpsJustResolved: true`
   * back to Saathi so Saathi confirms the exact place aloud ("मिल गई — सरदारपुरा, जोधपुर दिख रहा है...").
   */
  const resolveAndConfirmGps = (fromVoiceAction = false, expectedSessionId?: number) => {
    const sid = expectedSessionId ?? ensureActiveSession();
    if (!isSessionValid(sid)) return;

    setLocatingGps(true);
    setStatusNotice(null);

    const applyCoords = async (lat: number, lng: number, fallbackNote?: string) => {
      if (!isSessionValid(sid)) {
        setLocatingGps(false);
        return;
      }
      abortInFlightFetch();
      const controller = new AbortController();
      fetchAbortRef.current = controller;

      try {
        const res = await api.reverseGeocode(lat, lng, controller.signal);
        if (controller.signal.aborted || !isSessionValid(sid)) {
          setLocatingGps(false);
          return;
        }
        const loc = res.location;
        setLocatingGps(false);
        if (fallbackNote) setStatusNotice(fallbackNote);
        await sendConversationTurn({
          userMessage: fromVoiceAction ? '' : loc.formattedAddress,
          displayUserText: `📍 ${loc.formattedAddress}`,
          overrideLocation: {
            formattedAddress: loc.formattedAddress,
            ward: loc.ward,
            landmark: loc.locality,
            coordinates: { lat, lng },
          },
          gpsJustResolved: true,
          fromMic: micSessionActiveRef.current,
          sessionId: sid,
        });
      } catch {
        if (controller.signal.aborted || !isSessionValid(sid)) {
          setLocatingGps(false);
          return;
        }
        setLocatingGps(false);
        setStatusNotice(
          isHi
            ? 'GPS पता नहीं मिल सका — कृपया मैप पर चुनें या बोलें।'
            : 'Could not resolve GPS address — please pick on the map or speak your locality.',
        );
      } finally {
        if (fetchAbortRef.current === controller) {
          fetchAbortRef.current = null;
        }
      }
    };

    if (typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => void applyCoords(pos.coords.latitude, pos.coords.longitude),
        () =>
          void applyCoords(
            26.2797,
            73.0124,
            isHi
              ? 'ब्राउज़र GPS अनुमति नहीं मिली — जोधपुर सरदारपुरा पिन लागू किया गया (आप बदल सकते हैं)।'
              : 'Browser GPS unavailable — using Sardarpura, Jodhpur pin (editable anytime).',
          ),
        { timeout: 4000 },
      );
    } else {
      void applyCoords(26.2797, 73.0124);
    }
  };

  /**
   * Executes live UI actions returned by the Human Dialogue Engine (`ui_action`).
   * Strictly checks isCallActiveRef + sessionIdRef before running any action so
   * stale responses from ended/superseded calls never repeat old tasks.
   */
  const executeUiAction = async (
    action: UiActionCommand | undefined,
    spokenReply: string,
    reopenMicAfter: boolean,
    sid: number,
    extractionForDispatch?: ExtractionResult | null,
  ): Promise<boolean> => {
    if (!isSessionValid(sid)) return true;
    if (!action || action.type === 'NONE') return false;

    if (action.type === 'END_CALL') {
      endCall({ showEndedNotice: true });
      return true;
    }

    if (action.type === 'CHANGE_THEME') {
      const nextTheme = action.payload?.theme === 'light' ? 'light' : 'dark';
      onSetTheme?.(nextTheme);
      setStatusNotice(
        languageRef.current === 'hi'
          ? nextTheme === 'dark'
            ? 'डार्क मोड चालू कर दिया गया।'
            : 'लाइट मोड चालू कर दिया गया।'
          : nextTheme === 'dark'
            ? 'Switched to Warm Dark Mode.'
            : 'Switched to Terracotta Light Mode.',
      );
      await speakAssistantReply(spokenReply, { reopenMicAfter, sessionId: sid });
      return true;
    }

    if (action.type === 'SHOW_HISTORY') {
      await speakAssistantReply(spokenReply, { reopenMicAfter: false, sessionId: sid });
      if (!isSessionValid(sid)) return true;
      onOpenHistory();
      return true;
    }

    if (action.type === 'DOWNLOAD_PDF') {
      const targetRecord = lastDispatchedRef.current ?? dispatchedRecord;
      if (targetRecord && isSessionValid(sid)) {
        downloadOfficialReceiptPdf(targetRecord);
        setPdfDownloadedToast(true);
        setStatusNotice(
          languageRef.current === 'hi'
            ? `आधिकारिक PDF रसीद (${targetRecord.trackingId}) डाउनलोड हो गई!`
            : `Official PDF receipt (${targetRecord.trackingId}) downloaded!`,
        );
      }
      await speakAssistantReply(spokenReply, { reopenMicAfter, sessionId: sid });
      return true;
    }

    if (action.type === 'REQUEST_GPS') {
      await speakAssistantReply(spokenReply, { reopenMicAfter: false, sessionId: sid });
      if (!isSessionValid(sid)) return true;
      resolveAndConfirmGps(true, sid);
      return true;
    }

    if (action.type === 'DISPATCH_COMPLAINT' && extractionForDispatch) {
      if (!isSessionValid(sid)) return true;
      await handleDispatchNow(extractionForDispatch, reopenMicAfter, sid);
      return true;
    }

    // SEARCH_MAP & OPEN_REVIEW_CARD are reflected in liveTaskSnapshot & ComplaintReviewCard automatically
    return false;
  };

  /**
   * Sends a user turn (from live mic, Wispr dictation, quick reply, sample call, or GPS/Map)
   * to `POST /api/conversation/turn`, updates the Live Task Card, runs any `ui_action`,
   * and speaks Saathi's warm human response aloud.
   */
  const sendConversationTurn = async (params: {
    userMessage: string;
    displayUserText?: string;
    tierLabel?: string;
    overrideLocation?: {
      formattedAddress?: string;
      ward?: string;
      landmark?: string;
      coordinates?: { lat: number; lng: number } | null;
    } | null;
    gpsJustResolved?: boolean;
    categoryHint?: GrievanceCategory;
    fromMic?: boolean;
    sessionId?: number;
  }): Promise<void> => {
    // Highest-priority check: immediately end the call on hang-up phrases WITHOUT calling the backend
    if (isEndCall(params.userMessage)) {
      endCall({ showEndedNotice: true });
      return;
    }

    const sid = params.sessionId ?? ensureActiveSession();
    if (params.sessionId !== undefined && !isSessionValid(sid)) {
      return;
    }

    clearTimers();
    stopSpeaking();
    abortInFlightFetch();
    silenceStreakRef.current = 0;
    isCallActiveRef.current = true;
    setCallActive(true);
    setStatusNotice(null);

    // Clear previous dispatched card only when starting a brand new issue (not on post-dispatch PDF/history/theme turns)
    const isPostDispatchStage = draftStateRef.current?.stage === 'post_dispatch_offer_pdf';
    if (!isPostDispatchStage && !params.gpsJustResolved && dispatchedRecord) {
      setDispatchedRecord(null);
    }

    setOrbMode('processing');
    setAmplitude(0.35);

    if (params.tierLabel) {
      setVoiceTierUsed(params.tierLabel);
    }

    const userBubbleText = (params.displayUserText ?? params.userMessage).trim();
    if (userBubbleText) {
      pushMessage('user', userBubbleText);
    }

    const currentDraftState: ConversationDraftState | null = params.categoryHint
      ? {
          ...(draftStateRef.current ?? { issueTranscript: '', expects: 'issue' }),
          categoryHint: params.categoryHint,
        }
      : draftStateRef.current;

    const historyForApi = messagesRef.current.slice(-10).map((m) => ({
      role: m.role,
      text: m.displayText,
    }));

    const lastDispatchedPayload = lastDispatchedRef.current
      ? {
          trackingId: lastDispatchedRef.current.trackingId,
          department: lastDispatchedRef.current.department,
          location: lastDispatchedRef.current.location,
        }
      : null;

    const controller = new AbortController();
    fetchAbortRef.current = controller;

    try {
      const response = await api.conversationTurn(
        {
          userMessage: params.userMessage,
          language: languageRef.current,
          draftComplaint: currentDraftState,
          conversationHistory: historyForApi,
          overrideLocation: params.overrideLocation ?? null,
          gpsJustResolved: Boolean(params.gpsJustResolved),
          lastDispatchedGrievance: lastDispatchedPayload,
        },
        controller.signal,
      );

      // Guard: if endCall() or a newer session occurred while fetch was in flight, drop response completely
      if (controller.signal.aborted || !isSessionValid(sid)) {
        return;
      }

      if (response.ui_action?.type === 'END_CALL') {
        endCall({ showEndedNotice: true });
        return;
      }

      setDraftState(response.draftComplaint);
      setQuickReplies(response.quickReplies || []);

      // Update Floating Live Task Card smoothly when any draft detail is captured
      if (
        response.draft_updates &&
        (response.draft_updates.category ||
          response.draft_updates.location ||
          response.draft_updates.department ||
          response.draft_updates.citizen_name)
      ) {
        setLiveTaskSnapshot(response.draft_updates);
        setTaskPulseKey((k) => k + 1);
      }

      if (response.extraction) {
        setDraft(response.extraction);
      } else if (
        response.intent === 'ask_location' ||
        response.intent === 'ask_name' ||
        response.stage === 'gathering_location' ||
        response.stage === 'gathering_name'
      ) {
        setDraft(null);
      }

      const lang = languageRef.current;
      const displayReply =
        response.display_reply ||
        (lang === 'hi' ? response.reply_display_hi : response.reply_display_en);
      const spokenReply =
        response.spoken_reply ||
        (lang === 'hi' ? response.reply_spoken_hi : response.reply_spoken_en);

      const reopenMic =
        isSessionValid(sid) &&
        response.shouldReopenMic &&
        Boolean(params.fromMic || micSessionActiveRef.current);

      // Dispatch command handles its own confirmation bubble + spoken tracking ID + PDF offer
      if (
        (response.shouldDispatch || response.ui_action?.type === 'DISPATCH_COMPLAINT') &&
        response.extraction
      ) {
        if (!isSessionValid(sid)) return;
        await handleDispatchNow(response.extraction, reopenMic, sid);
        return;
      }

      pushMessage('assistant', displayReply, spokenReply);

      const actionHandledSpeech = await executeUiAction(
        response.ui_action,
        spokenReply,
        reopenMic,
        sid,
        response.extraction,
      );

      if (!actionHandledSpeech && isSessionValid(sid)) {
        await speakAssistantReply(spokenReply, { reopenMicAfter: reopenMic, sessionId: sid });
      }
    } catch (err) {
      if (controller.signal.aborted || !isSessionValid(sid)) {
        return;
      }
      setStatusNotice(
        err instanceof Error
          ? err.message
          : 'Could not reach Voice2Ward Saathi. Please try again.',
      );
      setOrbMode('idle');
      setAmplitude(0);
    } finally {
      if (fetchAbortRef.current === controller) {
        fetchAbortRef.current = null;
      }
    }
  };

  /**
   * Starts a live browser microphone listening turn (fresh single-turn SpeechRecognition with
   * continuous = false, plus optional Tier 1 Wispr WAV).
   * Auto-commits after 2.0s pause once speech starts and intercepts hang-up commands immediately.
   * Implements 2-stage gentle 6s silence handling guarded by isCallActiveRef + sessionIdRef.
   */
  const startListeningTurn = async (isAutoRelisten = false, expectedSessionId?: number) => {
    if (isAutoRelisten) {
      if (!isCallActiveRef.current) return;
      if (expectedSessionId !== undefined && sessionIdRef.current !== expectedSessionId) return;
    }

    const sid = isAutoRelisten
      ? (expectedSessionId ?? sessionIdRef.current)
      : ensureActiveSession();

    if (!isSessionValid(sid)) return;

    clearTimers();
    stopSpeaking();
    recognitionRef.current?.abort();
    recognitionRef.current = null;

    setStatusNotice(null);
    setLiveTranscript('');
    setCallActive(true);
    setOrbMode('listening');
    micSessionActiveRef.current = true;

    let committed = false;
    const commitSpokenResult = async (res: { transcript: string; audioBase64?: string }) => {
      if (committed || !isSessionValid(sid)) return;
      committed = true;
      recognitionRef.current = null;
      setAmplitude(0);

      // Immediate hang-up check BEFORE calling Wispr or conversation backend
      if (isEndCall(res.transcript)) {
        endCall({ showEndedNotice: true });
        return;
      }

      let finalTranscript = res.transcript;
      let tier = 'Tier 2: Browser Voice (hi-IN) · Live Call';

      if (wisprConfigured && res.audioBase64) {
        setOrbMode('processing');
        abortInFlightFetch();
        const controller = new AbortController();
        fetchAbortRef.current = controller;
        try {
          const wRes = await api.wisprTranscribe(
            res.audioBase64,
            languageRef.current,
            controller.signal,
          );
          if (controller.signal.aborted || !isSessionValid(sid)) return;
          if (wRes.ok && wRes.transcript) {
            finalTranscript = wRes.transcript;
            tier = 'Tier 1: Wispr Flow API (16kHz PCM)';
          }
        } catch {
          if (controller.signal.aborted || !isSessionValid(sid)) return;
          // Keep browser transcript seamlessly
        } finally {
          if (fetchAbortRef.current === controller) {
            fetchAbortRef.current = null;
          }
        }
      }

      if (!isSessionValid(sid)) return;

      // Check again on refined transcript before calling backend
      if (isEndCall(finalTranscript)) {
        endCall({ showEndedNotice: true });
        return;
      }

      if (!finalTranscript.trim()) {
        handleGentleSilence();
        return;
      }

      silenceStreakRef.current = 0;
      setLiveTranscript('');
      await sendConversationTurn({
        userMessage: finalTranscript,
        tierLabel: tier,
        fromMic: true,
        sessionId: sid,
      });
    };

    const handleGentleSilence = () => {
      if (!isSessionValid(sid)) return;
      setOrbMode('idle');
      setAmplitude(0);
      if (silenceStreakRef.current === 0) {
        silenceStreakRef.current = 1;
        const gentlePromptHi = 'क्या आप सुन पा रहे हैं? आराम से बताइए, मैं यहीं हूँ।';
        const gentlePromptEn = "Still there? Take your time, I'm listening.";
        const prompt = languageRef.current === 'hi' ? gentlePromptHi : gentlePromptEn;
        setStatusNotice(prompt);
        if (isAutoRelisten || messagesRef.current.length > 0) {
          pushMessage('assistant', prompt, prompt);
        }
        void speakAssistantReply(prompt, { reopenMicAfter: true, sessionId: sid });
      } else {
        // 2nd consecutive 6s silence -> pause mic gently without clearing draft or call!
        silenceStreakRef.current = 0;
        micSessionActiveRef.current = false;
        const pausedMsg =
          languageRef.current === 'hi'
            ? 'माइक अभी रुका है — जब चाहें ऑर्ब पर टैप करके बात जारी रखें।'
            : 'Mic paused gently — tap the orb whenever you are ready to continue.';
        setStatusNotice(pausedMsg);
      }
    };

    try {
      const handle = await startBrowserVoiceCapture({
        language: languageRef.current,
        silenceTimeoutMs: 6000,
        autoCommitSilenceMs: handsFreeRef.current ? 2000 : 0,
        recordWavForWispr: wisprConfigured,
        onAmplitude: (lvl) => {
          if (isSessionValid(sid)) setAmplitude(lvl);
        },
        onInterimTranscript: (txt) => {
          if (!isSessionValid(sid)) return;
          setLiveTranscript(txt);
        },
        onEndCallDetected: () => {
          if (committed) return;
          committed = true;
          endCall({ showEndedNotice: true });
        },
        onAutoCommit: (res) => {
          void commitSpokenResult(res);
        },
        onSilenceTimeout: () => {
          if (committed || !isSessionValid(sid)) return;
          committed = true;
          recognitionRef.current = null;
          handleGentleSilence();
        },
        onError: (reason) => {
          if (committed || !isSessionValid(sid)) return;
          committed = true;
          recognitionRef.current = null;
          setOrbMode('idle');
          setAmplitude(0);
          micSessionActiveRef.current = false;
          setStatusNotice(reason);
          setNativeDictationOpen(true);
        },
      });

      if (!isSessionValid(sid)) {
        handle.abort();
        return;
      }
      recognitionRef.current = handle;
    } catch {
      if (!isSessionValid(sid)) return;
      setOrbMode('idle');
      micSessionActiveRef.current = false;
      setNativeDictationOpen(true);
    }
  };

  /**
   * Real Human Barge-In: immediately stops Saathi speaking, cancels any stale turn, and starts listening.
   */
  const handleInterruptAndSpeak = async () => {
    sampleCallAbortRef.current = true;
    sampleCallRunningRef.current = false;
    setSampleCallRunning(false);
    abortInFlightFetch();
    clearTimers();
    stopSpeaking();
    setAmplitude(0);
    // Bump sessionId while staying active so any previous turn's pending promise becomes a no-op
    ensureActiveSession(true);
    playSoftListenChime();
    await startListeningTurn(false);
  };

  /**
   * Orb Tap State Machine:
   * - SPEAKING -> Immediate Human Barge-In (interrupt Saathi and listen right away!)
   * - LISTENING -> Commit current spoken turn immediately
   * - IDLE -> Start active live Saathi call listening turn
   */
  const handleOrbPress = async () => {
    if (orbMode === 'processing') return;

    if (orbMode === 'speaking') {
      await handleInterruptAndSpeak();
      return;
    }

    if (orbMode === 'listening' && recognitionRef.current) {
      const sid = sessionIdRef.current;
      const handle = recognitionRef.current;
      recognitionRef.current = null;
      setOrbMode('processing');
      const result = await handle.stop();

      if (!isSessionValid(sid)) return;

      // Immediate hang-up check before any backend call
      if (isEndCall(result.transcript)) {
        endCall({ showEndedNotice: true });
        return;
      }

      let finalTranscript = result.transcript;
      let tier = 'Tier 2: Browser Voice (hi-IN) · Live Call';

      if (wisprConfigured && result.audioBase64) {
        abortInFlightFetch();
        const controller = new AbortController();
        fetchAbortRef.current = controller;
        try {
          const wRes = await api.wisprTranscribe(
            result.audioBase64,
            languageRef.current,
            controller.signal,
          );
          if (controller.signal.aborted || !isSessionValid(sid)) return;
          if (wRes.ok && wRes.transcript) {
            finalTranscript = wRes.transcript;
            tier = 'Tier 1: Wispr Flow API (16kHz PCM)';
          }
        } catch {
          if (controller.signal.aborted || !isSessionValid(sid)) return;
          // fallback seamlessly
        } finally {
          if (fetchAbortRef.current === controller) {
            fetchAbortRef.current = null;
          }
        }
      }

      if (!isSessionValid(sid)) return;

      if (isEndCall(finalTranscript)) {
        endCall({ showEndedNotice: true });
        return;
      }

      if (!finalTranscript.trim()) {
        setOrbMode('idle');
        micSessionActiveRef.current = false;
        const msg = COPY[languageRef.current].silenceSpoken;
        setStatusNotice(msg);
        void speakAssistantReply(msg, { reopenMicAfter: false, sessionId: sid });
        return;
      }

      setLiveTranscript('');
      await sendConversationTurn({
        userMessage: finalTranscript,
        tierLabel: tier,
        fromMic: true,
        sessionId: sid,
      });
      return;
    }

    // IDLE -> Start active live call listening turn
    sampleCallAbortRef.current = true;
    sampleCallRunningRef.current = false;
    setSampleCallRunning(false);
    await startListeningTurn(false);
  };

  /**
   * Interactive 4-turn Sample Human Call for mic-less judges:
   * Plays a realistic live spoken Hindi/English phone call end-to-end against real `/api/conversation/turn`
   * + real Neural TTS playback, showing empathetic response, live Jodhpur geocoding, mid-call
   * Shastri Nagar correction, 3D dispatch seal, and spoken PDF offer!
   */
  const runSampleHumanCall = async () => {
    if (sampleCallRunning) {
      endCall();
      return;
    }

    endCall();
    const sid = ensureActiveSession(true);
    sampleCallAbortRef.current = false;
    sampleCallRunningRef.current = true;
    setSampleCallRunning(true);
    setCallActive(true);

    const waitMs = (ms: number) =>
      new Promise<void>((resolve) => {
        const id = window.setTimeout(resolve, ms);
        simTimersRef.current.push(id);
      });

    for (let i = 0; i < SAMPLE_HUMAN_CALL_TURNS.length; i++) {
      if (sampleCallAbortRef.current || !isSessionValid(sid)) break;
      setSampleCallStep(i + 1);
      const turnText =
        languageRef.current === 'hi'
          ? SAMPLE_HUMAN_CALL_TURNS[i].hi
          : SAMPLE_HUMAN_CALL_TURNS[i].en;

      // Brief live caption simulation so judges see real-time speaking waveform
      setOrbMode('listening');
      const words = turnText.split(' ');
      for (let w = 1; w <= Math.min(words.length, 6); w++) {
        if (sampleCallAbortRef.current || !isSessionValid(sid)) break;
        const sliceCount = Math.ceil((w / Math.min(words.length, 6)) * words.length);
        setLiveTranscript(words.slice(0, sliceCount).join(' '));
        setAmplitude(0.38 + ((w * 17) % 45) / 100);
        await waitMs(110);
      }
      if (sampleCallAbortRef.current || !isSessionValid(sid)) break;
      setLiveTranscript('');
      setAmplitude(0);

      await sendConversationTurn({
        userMessage: turnText,
        tierLabel: 'Sample Human Call · Live 2-Way Demo',
        fromMic: false,
        sessionId: sid,
      });

      if (sampleCallAbortRef.current || !isSessionValid(sid)) break;
      await waitMs(750);
    }

    if (isSessionValid(sid)) {
      sampleCallRunningRef.current = false;
      setSampleCallRunning(false);
      setSampleCallStep(0);
    }
  };

  // Tier 3 Demo Voice Simulator (animated waveform + 2-way conversational brain)
  const runDemoScenario = (scenario: (typeof DEMO_VOICE_SCENARIOS)[number]) => {
    endCall();
    const sid = ensureActiveSession(true);
    setCallActive(true);
    setOrbMode('listening');
    setLiveTranscript('');

    const words = scenario.transcript.split(' ');
    const totalSteps = Math.min(words.length, 14);
    const stepMs = 85;

    for (let i = 1; i <= totalSteps; i++) {
      const id = window.setTimeout(() => {
        if (!isSessionValid(sid)) return;
        const sliceCount = Math.ceil((i / totalSteps) * words.length);
        setLiveTranscript(words.slice(0, sliceCount).join(' '));
        setAmplitude(0.35 + ((i * 19) % 55) / 100);
      }, i * stepMs);
      simTimersRef.current.push(id);
    }

    const doneId = window.setTimeout(() => {
      if (!isSessionValid(sid)) return;
      setAmplitude(0);
      setLiveTranscript('');
      void sendConversationTurn({
        userMessage: scenario.transcript,
        tierLabel: 'Tier 3: Demo Voice Simulator (2-Way)',
        fromMic: false,
        sessionId: sid,
      });
    }, (totalSteps + 2) * stepMs);
    simTimersRef.current.push(doneId);
  };

  const handleNativeDictationSubmit = async () => {
    const text = nativeInput.trim();
    if (!text) return;
    setNativeInput('');
    setNativeDictationOpen(false);
    if (isEndCall(text)) {
      endCall({ showEndedNotice: true });
      return;
    }
    await sendConversationTurn({
      userMessage: text,
      tierLabel: 'Tier 2: Wispr Flow Native Dictation',
      fromMic: false,
    });
  };

  const handleMapLocationSelected = async (loc: CitizenLocation) => {
    setMapModalOpen(false);
    await sendConversationTurn({
      userMessage: loc.formattedAddress,
      displayUserText: `🗺️ ${loc.formattedAddress}`,
      overrideLocation: {
        formattedAddress: loc.formattedAddress,
        ward: loc.ward,
        landmark: loc.locality,
        coordinates: loc.coordinates ?? null,
      },
      fromMic: micSessionActiveRef.current,
    });
  };

  const handleQuickReplyClick = async (qr: ConversationQuickReply) => {
    sampleCallAbortRef.current = true;
    sampleCallRunningRef.current = false;
    setSampleCallRunning(false);

    if (qr.action === 'end' || isEndCall(qr.text)) {
      endCall({ showEndedNotice: true });
      return;
    }
    if (qr.action === 'gps') {
      await sendConversationTurn({
        userMessage: isHi ? 'मेरी अभी की लोकेशन ले लो' : 'Use my current GPS location',
        displayUserText: isHi ? qr.labelHi : qr.labelEn,
        fromMic: false,
      });
      return;
    }
    if (qr.action === 'map') {
      setMapModalOpen(true);
      return;
    }
    if (qr.action === 'send' && draftRef.current) {
      pushMessage('user', isHi ? qr.labelHi : qr.labelEn);
      await handleDispatchNow(draftRef.current, false);
      return;
    }
    await sendConversationTurn({
      userMessage: qr.text,
      displayUserText: isHi ? qr.labelHi : qr.labelEn,
      fromMic: false,
    });
  };

  const handleQuickCategoryTap = (cat: GrievanceCategory) => {
    const sampleByCat: Partial<Record<GrievanceCategory, string>> = {
      'Water Supply': 'भाई तीन दिन से हमारी गली में गंदा पानी आ रहा है',
      Electricity: 'सुबह से बिजली का ट्रांसफार्मर खराब हो गया है',
      'Sanitation & Waste': 'पाँच दिन से गली में कचरा नहीं उठा है और बहुत बदबू आ रही है',
      Streetlights: 'मेन रोड की स्ट्रीटलाइट एक हफ्ते से बंद है, रात में अंधेरा रहता है',
      'Roads & Potholes': 'सड़क पर बड़ा गड्ढा हो गया है जिससे रोज़ हादसे हो रहे हैं',
      'Drainage & Sewer': 'गली की नाली जाम है और गंदा पानी सड़क पर भर रहा है',
      'Roads & Drainage': 'सड़क पर बड़ा गड्ढा और बंद नाली के कारण पानी भर गया है',
      'General Civic Issue': 'हमारे मोहल्ले में नगर निगम की समस्या है',
    };
    void sendConversationTurn({
      userMessage: sampleByCat[cat] || 'हमारे मोहल्ले में नगर निगम की समस्या है',
      categoryHint: cat,
      tierLabel: 'Quick Civic Topic · Live Call',
      fromMic: false,
    });
  };

  const handleRememberDetails = async () => {
    if (!draft) return;
    try {
      const res = await api.updateProfile({
        fullName:
          draft.extracted_from_speech.name ||
          (draft.citizen_name !== 'Concerned Citizen' ? draft.citizen_name : user.profile.fullName),
        phone: draft.extracted_from_speech.phone || draft.citizen_phone || user.profile.phone,
        location: draft.location
          ? {
              formattedAddress: draft.location,
              ward: draft.ward || 'Ward 12',
              locality: draft.landmark || draft.location,
              city: user.profile.location?.city || 'Jodhpur',
              pincode: user.profile.location?.pincode || '342003',
              coordinates: draft.gps_coordinates ?? undefined,
              source: 'voice',
            }
          : user.profile.location,
        profileCompleted: true,
        profileSkipped: false,
      });
      onUserUpdated(res.user);
    } catch {
      // silent
    }
  };

  const canRememberDetails = Boolean(
    draft &&
      (user.profile.profileSkipped || !user.profile.location?.formattedAddress) &&
      (draft.extracted_from_speech.name || draft.location),
  );

  const orbLabel =
    orbMode === 'speaking'
      ? COPY[language].orbCtaSpeaking
      : orbMode === 'listening'
        ? COPY[language].orbCtaListening
        : orbMode === 'processing'
          ? COPY[language].orbCtaProcessing
          : COPY[language].orbCtaIdle;

  const hasLiveTaskDetails = Boolean(
    liveTaskSnapshot &&
      (liveTaskSnapshot.category ||
        liveTaskSnapshot.location ||
        liveTaskSnapshot.department ||
        liveTaskSnapshot.citizen_name),
  );

  const starterChips: ConversationQuickReply[] = [
    {
      labelHi: 'गली में 3 दिन से गंदा पानी आ रहा है',
      labelEn: 'Dirty water in my lane for 3 days',
      text: 'भाई तीन दिन से हमारी गली में गंदा पानी आ रहा है',
      action: 'speak_reply',
    },
    {
      labelHi: 'मेरी पिछली शिकायत का क्या हुआ?',
      labelEn: 'Check my last complaint status',
      text: 'मेरी पिछली शिकायत का क्या हुआ?',
      action: 'speak_reply',
    },
    {
      labelHi: theme === 'dark' ? 'लाइट मोड लगा दो' : 'डार्क मोड लगा दो',
      labelEn: theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode',
      text: theme === 'dark' ? 'लाइट मोड लगा दो' : 'डार्क मोड लगा दो',
      action: 'speak_reply',
    },
  ];

  return (
    <div className="space-y-4 pb-6">
      {/* Greeting & Compact Voice Settings Header */}
      <div className="space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h1 className="font-display text-xl font-bold leading-snug text-[var(--v2w-text)] sm:text-2xl">
              {COPY[language].greetingHeading}
            </h1>
            <p className="mt-0.5 text-xs text-[var(--v2w-muted)]">
              {COPY[language].greetingSub}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              const next = !muted;
              setMuted(next);
              if (next) {
                stopSpeaking();
                if (orbMode === 'speaking') setOrbMode('idle');
              }
            }}
            aria-label={muted ? 'Unmute Voice2Ward voice' : 'Mute Voice2Ward voice'}
            data-testid="voice-mute-toggle"
            className="flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-xl border border-[var(--v2w-border)] bg-[var(--v2w-card)] text-[var(--v2w-text)] hover:border-[var(--v2w-accent)]/50"
          >
            {muted ? (
              <VolumeX className="h-4 w-4 text-[var(--v2w-muted)]" />
            ) : (
              <Volume2 className="h-4 w-4 text-[var(--v2w-accent)]" />
            )}
          </button>
        </div>

        {/* Compact Voice Settings Bar: Swara / Madhur + 2-Way Hands-Free Toggle */}
        <div
          data-testid="voice-settings-bar"
          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--v2w-border)] bg-[var(--v2w-card)] px-3 py-2"
        >
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-semibold text-[var(--v2w-muted)]">
              {isHi ? 'आवाज़:' : 'Voice:'}
            </span>
            <div className="inline-flex rounded-lg border border-[var(--v2w-border)] bg-[var(--v2w-surface)] p-0.5">
              <button
                type="button"
                onClick={() => handleToggleVoiceGender('female')}
                data-testid="voice-gender-female"
                className={`min-h-[28px] rounded-md px-2 text-[11px] font-semibold transition-colors ${
                  voiceGender === 'female'
                    ? 'bg-[var(--v2w-accent)] text-white'
                    : 'text-[var(--v2w-muted)] hover:text-[var(--v2w-text)]'
                }`}
              >
                {isHi ? 'स्वरा (महिला)' : 'Swara (F)'}
              </button>
              <button
                type="button"
                onClick={() => handleToggleVoiceGender('male')}
                data-testid="voice-gender-male"
                className={`min-h-[28px] rounded-md px-2 text-[11px] font-semibold transition-colors ${
                  voiceGender === 'male'
                    ? 'bg-[var(--v2w-accent)] text-white'
                    : 'text-[var(--v2w-muted)] hover:text-[var(--v2w-text)]'
                }`}
              >
                {isHi ? 'मधुर (पुरुष)' : 'Madhur (M)'}
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setHandsFree((v) => !v)}
            data-testid="hands-free-toggle"
            aria-pressed={handsFree}
            className={`inline-flex min-h-[30px] items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors ${
              handsFree
                ? 'border-[var(--v2w-success)]/45 bg-[var(--v2w-success)]/12 text-[var(--v2w-success)]'
                : 'border-[var(--v2w-border)] bg-[var(--v2w-surface)] text-[var(--v2w-muted)]'
            }`}
          >
            <Headphones className="h-3.5 w-3.5" />
            <span>
              {isHi
                ? `2-Way हैंड्स-फ़्री: ${handsFree ? 'चालू' : 'बंद'}`
                : `2-Way Hands-Free: ${handsFree ? 'ON' : 'OFF'}`}
            </span>
          </button>
        </div>

        {/* Active Live Phone Call Indicator Bar */}
        <AnimatePresence>
          {(callActive || sampleCallRunning) && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              data-testid="live-call-bar"
              className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--v2w-success)]/35 bg-[var(--v2w-card)] px-3.5 py-2 shadow-xs"
            >
              <div className="flex items-center gap-2">
                <span className="relative flex h-2.5 w-2.5">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-75" />
                  <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
                </span>
                <PhoneCall className="h-3.5 w-3.5 text-[var(--v2w-success)]" />
                <span className="text-xs font-bold text-[var(--v2w-text)]">
                  {isHi
                    ? `लाइव साथी कॉल • ${formatCallDuration(callSeconds)}`
                    : `Live Saathi Call • ${formatCallDuration(callSeconds)}`}
                </span>
                {sampleCallRunning && (
                  <span className="rounded-md bg-[var(--v2w-highlight)]/20 px-1.5 py-0.5 text-[10px] font-bold text-[var(--v2w-text)]">
                    {isHi ? `डेमो ${sampleCallStep}/4` : `Demo ${sampleCallStep}/4`}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                {orbMode === 'speaking' && (
                  <button
                    type="button"
                    onClick={() => void handleInterruptAndSpeak()}
                    data-testid="barge-in-btn"
                    className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-[var(--v2w-highlight)]/60 bg-[var(--v2w-highlight)]/18 px-2.5 text-[11px] font-bold text-[var(--v2w-text)] hover:bg-[var(--v2w-highlight)]/30"
                  >
                    <MicOff className="h-3 w-3 text-[var(--v2w-accent)]" />
                    {isHi ? 'बोलने के लिए टोकें' : 'Interrupt / Speak'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => endCall()}
                  data-testid="end-call-btn"
                  className="inline-flex min-h-[30px] items-center gap-1 rounded-lg bg-[var(--v2w-accent)] px-2.5 text-[11px] font-bold text-white hover:bg-[var(--v2w-accent-hover)]"
                >
                  <PhoneOff className="h-3 w-3" />
                  {isHi ? 'कॉल बंद करें' : 'End Call'}
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Main 3D Voice Orb + Live Human Call Hub (stays accessible even post-dispatch for PDF voice offer!) */}
      <div className="space-y-4">
        {/* Three.js Sculptural 3D Voice Orb */}
        {!dispatchedRecord && (
          <div className="flex flex-col items-center pt-1">
            <VoiceOrb3D
              mode={orbMode}
              amplitude={amplitude}
              theme={theme}
              label={orbLabel}
              onPress={handleOrbPress}
            />

            {/* Subtle Voice Engine Status Caption */}
            <p className="mt-1 text-[11px] text-[var(--v2w-muted)]">
              {orbMode === 'speaking'
                ? isHi
                  ? activeTtsTier === 'neural'
                    ? `साथी बोल रहा है (${voiceGender === 'female' ? 'Swara Neural' : 'Madhur Neural'}) · टोकने के लिए टैप करें`
                    : 'साथी बोल रहा है · टोकने के लिए टैप करें'
                  : activeTtsTier === 'neural'
                    ? `Saathi speaking (${voiceGender === 'female' ? 'Neerja' : 'Prabhat'}) · tap to interrupt`
                    : 'Saathi speaking · tap orb to interrupt'
                : isHi
                  ? 'वॉइस टू वार्ड साथी — लाइव ह्यूमन कॉल के लिए टैप करें'
                  : 'Voice2Ward Saathi — tap orb to start a live human call'}
            </p>

            {/* Primary Mic-less Interactive Demo Button */}
            <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => void runSampleHumanCall()}
                data-testid="try-sample-human-call-btn"
                className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl px-4 text-xs font-bold shadow-xs transition-all active:scale-[0.98] ${
                  sampleCallRunning
                    ? 'bg-[var(--v2w-accent)] text-white hover:bg-[var(--v2w-accent-hover)]'
                    : 'border border-[var(--v2w-accent)]/45 bg-[var(--v2w-accent)]/12 text-[var(--v2w-accent)] hover:bg-[var(--v2w-accent)]/20'
                }`}
              >
                {sampleCallRunning ? (
                  <>
                    <Square className="h-3.5 w-3.5 fill-current" />
                    <span>{isHi ? 'सैंपल कॉल रोकें' : 'Stop Sample Call'}</span>
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5 fill-current" />
                    <span>
                      {isHi ? 'सैंपल ह्यूमन कॉल चलाएँ' : 'Try Sample Human Call'}
                    </span>
                  </>
                )}
              </button>
            </div>

            {/* Live Streaming Interim Captions */}
            {liveTranscript && (
              <div
                data-testid="live-transcript-box"
                className="mt-2.5 w-full rounded-2xl border border-[var(--v2w-accent)]/35 bg-[var(--v2w-card)] px-4 py-2.5 text-sm leading-relaxed text-[var(--v2w-text)] shadow-xs"
              >
                <span className="mr-2 inline-block h-2 w-2 rounded-full bg-[var(--v2w-accent)] animate-pulse" />
                “{liveTranscript}”
              </div>
            )}

            {/* Gentle Notice Banner */}
            {statusNotice && (
              <div
                data-testid="status-notice-banner"
                className="mt-2.5 w-full rounded-xl border border-[var(--v2w-highlight)]/45 bg-[var(--v2w-surface)] px-3.5 py-2 text-xs font-medium text-[var(--v2w-text)]"
              >
                {statusNotice}
              </div>
            )}
          </div>
        )}

        {/* Dispatched Official Seal Card (shown right above the live post-dispatch PDF dialogue) */}
        <AnimatePresence mode="wait">
          {dispatchedRecord && (
            <div className="space-y-2.5">
              {pdfDownloadedToast && (
                <div
                  data-testid="pdf-downloaded-banner"
                  className="flex items-center gap-2 rounded-xl border border-[var(--v2w-success)]/45 bg-[var(--v2w-success)]/12 px-3.5 py-2.5 text-xs font-bold text-[var(--v2w-success)]"
                >
                  <Download className="h-4 w-4 shrink-0" />
                  <span>
                    {isHi
                      ? `PDF रसीद (${dispatchedRecord.trackingId}) सफलतापूर्वक डाउनलोड हो गई!`
                      : `PDF receipt (${dispatchedRecord.trackingId}) downloaded successfully!`}
                  </span>
                </div>
              )}
              <DispatchSealOverlay
                key={dispatchedRecord.id}
                grievance={dispatchedRecord}
                language={language}
                onViewHistory={onOpenHistory}
                onFileAnother={() => endCall()}
              />
            </div>
          )}
        </AnimatePresence>

        {/* Floating Live Task Card: updates live in-place with subtle highlight as Saathi captures details while talking */}
        <AnimatePresence>
          {hasLiveTaskDetails && !dispatchedRecord && liveTaskSnapshot && (
            <motion.section
              key="live-task-card"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2 }}
              aria-label="Live Complaint Task Card"
              data-testid="live-task-card"
              data-pulse-version={taskPulseKey}
              className="rounded-2xl border border-[var(--v2w-highlight)]/55 bg-[var(--v2w-card)] p-3.5 shadow-sm transition-all duration-300"
            >
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--v2w-border)]">
                <div className="flex items-center gap-1.5">
                  <FileText className="h-3.5 w-3.5 text-[var(--v2w-accent)]" />
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--v2w-muted)]">
                    {isHi ? 'लाइव शिकायत कार्ड' : 'Live Task Card'}
                  </span>
                </div>
                <span
                  className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                    draft
                      ? 'bg-[var(--v2w-success)]/15 text-[var(--v2w-success)]'
                      : 'bg-[var(--v2w-highlight)]/20 text-[var(--v2w-text)]'
                  }`}
                >
                  {draft
                    ? isHi
                      ? 'तैयार · अनुमति प्रतीक्षित'
                      : 'Ready · Awaiting OK'
                    : isHi
                      ? 'लाइव अपडेट हो रहा है...'
                      : 'Updating live...'}
                </span>
              </div>

              <div className="mt-2.5 grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-xl bg-[var(--v2w-surface)]/80 px-2.5 py-2">
                  <p className="text-[10px] font-semibold uppercase text-[var(--v2w-muted)]">
                    {isHi ? 'समस्या / श्रेणी' : 'Issue'}
                  </p>
                  <p
                    data-testid="live-task-category"
                    className="mt-0.5 font-bold text-[var(--v2w-text)] truncate"
                  >
                    {liveTaskSnapshot.category || (isHi ? 'सुन रहे हैं...' : 'Listening...')}
                  </p>
                  {liveTaskSnapshot.urgency && (
                    <span
                      className={`mt-1 inline-block rounded px-1.5 py-0.5 text-[10px] font-bold ${
                        liveTaskSnapshot.urgency === 'High'
                          ? 'bg-[var(--v2w-accent)]/15 text-[var(--v2w-accent)]'
                          : 'bg-[var(--v2w-highlight)]/20 text-[var(--v2w-text)]'
                      }`}
                    >
                      {liveTaskSnapshot.urgency} Priority
                    </span>
                  )}
                </div>

                <div className="rounded-xl bg-[var(--v2w-surface)]/80 px-2.5 py-2">
                  <p className="text-[10px] font-semibold uppercase text-[var(--v2w-muted)]">
                    {isHi ? 'संबंधित विभाग' : 'Department'}
                  </p>
                  <p
                    data-testid="live-task-department"
                    className="mt-0.5 font-bold text-[var(--v2w-text)] leading-snug"
                  >
                    {liveTaskSnapshot.department || (isHi ? 'स्वतः चयनित होगा' : 'Auto-routing...')}
                  </p>
                </div>

                <div className="col-span-2 rounded-xl bg-[var(--v2w-surface)]/80 px-2.5 py-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[10px] font-semibold uppercase text-[var(--v2w-muted)]">
                      {isHi ? 'स्थान व वार्ड' : 'Location & Ward'}
                    </p>
                    {liveTaskSnapshot.gps_coordinates && (
                      <span
                        data-testid="live-task-gps"
                        className="inline-flex items-center gap-1 rounded-md bg-[var(--v2w-success)]/12 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--v2w-success)]"
                      >
                        <MapPin className="h-2.5 w-2.5" />
                        {liveTaskSnapshot.gps_coordinates.lat.toFixed(3)},{' '}
                        {liveTaskSnapshot.gps_coordinates.lng.toFixed(3)}
                      </span>
                    )}
                  </div>
                  <p
                    data-testid="live-task-location"
                    className="mt-0.5 font-bold text-[var(--v2w-text)]"
                  >
                    {liveTaskSnapshot.location
                      ? `${liveTaskSnapshot.location}${liveTaskSnapshot.ward ? ` (${liveTaskSnapshot.ward})` : ''}`
                      : isHi
                        ? 'मोहल्ला / गली पूछी जा रही है...'
                        : 'Asking for lane / locality...'}
                  </p>
                </div>

                {liveTaskSnapshot.citizen_name && (
                  <div className="col-span-2 flex items-center justify-between rounded-xl bg-[var(--v2w-surface)]/60 px-2.5 py-1.5">
                    <span className="text-[10px] font-semibold uppercase text-[var(--v2w-muted)]">
                      {isHi ? 'नागरिक' : 'Citizen'}
                    </span>
                    <span
                      data-testid="live-task-citizen"
                      className="text-xs font-bold text-[var(--v2w-text)]"
                    >
                      {liveTaskSnapshot.citizen_name}
                    </span>
                  </div>
                )}
              </div>
            </motion.section>
          )}
        </AnimatePresence>

        {/* Sleek Warm Live 2-Way Dialogue Stream (always visible during active call including post-dispatch PDF offer!) */}
        {messages.length > 0 && (
          <section
            aria-label="Live Voice Conversation"
            data-testid="live-dialogue-stream"
            className="rounded-2xl border border-[var(--v2w-border)] bg-[var(--v2w-card)] p-3.5 shadow-sm space-y-3"
          >
            <div className="flex items-center justify-between gap-2 border-b border-[var(--v2w-border)] pb-2">
              <div className="flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-[var(--v2w-accent)]" />
                <span className="text-xs font-bold text-[var(--v2w-text)]">
                  {isHi ? 'वॉइस टू वार्ड साथी — लाइव बातचीत' : 'Voice2Ward Saathi — Live Dialogue'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => endCall()}
                data-testid="end-conversation-btn"
                className="inline-flex min-h-[28px] items-center gap-1 rounded-lg border border-[var(--v2w-border)] bg-[var(--v2w-surface)] px-2 text-[11px] font-semibold text-[var(--v2w-muted)] hover:text-[var(--v2w-text)]"
              >
                <Square className="h-2.5 w-2.5 fill-current" />
                {isHi ? 'नई कॉल' : 'Reset'}
              </button>
            </div>

            <div
              ref={chatScrollRef}
              className="max-h-60 space-y-2.5 overflow-y-auto pr-0.5 scroll-smooth"
            >
              {messages.map((msg) => {
                const isUser = msg.role === 'user';
                return (
                  <div
                    key={msg.id}
                    data-testid={isUser ? 'dialogue-bubble-user' : 'dialogue-bubble-assistant'}
                    className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                        isUser
                          ? 'rounded-br-sm border border-[var(--v2w-accent)]/30 bg-[var(--v2w-accent)]/12 text-[var(--v2w-text)]'
                          : 'rounded-bl-sm border border-[var(--v2w-border)] bg-[var(--v2w-surface)] text-[var(--v2w-text)]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="whitespace-pre-wrap">{msg.displayText}</p>
                        {!isUser && (
                          <button
                            type="button"
                            onClick={() =>
                              void speakAssistantReply(msg.spokenText || msg.displayText, {
                                reopenMicAfter: false,
                                overrideLang: msg.lang,
                                allowWhenIdle: true,
                              })
                            }
                            aria-label={isHi ? 'फिर से सुनें' : 'Replay voice reply'}
                            className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-[var(--v2w-accent)] hover:bg-[var(--v2w-card)]"
                          >
                            <Volume2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Dynamic Context-Aware Human Reply Chips */}
            {quickReplies.length > 0 && (
              <div className="space-y-1.5 border-t border-[var(--v2w-border)] pt-2.5">
                <p className="text-[11px] font-semibold text-[var(--v2w-muted)]">
                  {isHi
                    ? 'बोलकर जवाब दें या नीचे टैप करें:'
                    : 'Speak aloud or tap a natural reply:'}
                </p>
                <div className="flex flex-wrap gap-1.5" data-testid="dialogue-quick-replies">
                  {quickReplies.map((qr, idx) => (
                    <button
                      key={`${qr.labelEn}_${idx}`}
                      type="button"
                      disabled={submitting || locatingGps}
                      onClick={() => void handleQuickReplyClick(qr)}
                      data-testid={`quick-reply-${idx}`}
                      className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition-colors ${
                        qr.action === 'send'
                          ? 'bg-[var(--v2w-accent)] text-white hover:bg-[var(--v2w-accent-hover)]'
                          : qr.action === 'gps'
                            ? 'border border-[var(--v2w-accent)]/40 bg-[var(--v2w-accent)]/10 text-[var(--v2w-accent)] hover:bg-[var(--v2w-accent)]/18'
                            : 'border border-[var(--v2w-border)] bg-[var(--v2w-bg)] text-[var(--v2w-text)] hover:border-[var(--v2w-accent)]/50'
                      }`}
                    >
                      {qr.action === 'gps' &&
                        (locatingGps ? (
                          <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Navigation className="h-3.5 w-3.5" />
                        ))}
                      {qr.action === 'map' && <MapPin className="h-3.5 w-3.5" />}
                      {qr.action === 'send' && <CheckCircle2 className="h-3.5 w-3.5" />}
                      {qr.action === 'speak_reply' && (
                        <Mic className="h-3 w-3 text-[var(--v2w-accent)]" />
                      )}
                      <span>{isHi ? qr.labelHi : qr.labelEn}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        {/* Starter Human Conversational Chips (before Turn 1, for instant mic-less testing) */}
        {messages.length === 0 && !dispatchedRecord && (
          <section
            aria-label="Quick Human Prompts"
            data-testid="starter-human-chips"
            className="rounded-2xl border border-[var(--v2w-border)] bg-[var(--v2w-card)] p-3.5 space-y-2"
          >
            <p className="text-[11px] font-bold text-[var(--v2w-muted)]">
              {isHi
                ? 'सीधे बात शुरू करें (माइक से बोलें या नीचे टैप करें):'
                : 'Start talking naturally (speak into mic or tap a line):'}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {starterChips.map((chip, idx) => (
                <button
                  key={chip.labelEn}
                  type="button"
                  disabled={orbMode === 'processing' || sampleCallRunning}
                  onClick={() => void handleQuickReplyClick(chip)}
                  data-testid={`starter-chip-${idx}`}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-[var(--v2w-border)] bg-[var(--v2w-surface)]/80 px-3 text-xs font-semibold text-[var(--v2w-text)] hover:border-[var(--v2w-accent)]/55 transition-colors"
                >
                  <Mic className="h-3 w-3 text-[var(--v2w-accent)]" />
                  <span>{isHi ? chip.labelHi : chip.labelEn}</span>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Review & Mandatory Permission Gate Card (when all slots are ready) */}
        <AnimatePresence mode="wait">
          {draft && !dispatchedRecord && (
            <ComplaintReviewCard
              key={draft.cleaned_transcript + draft.location + draft.citizen_name + draft.urgency}
              draft={draft}
              language={language}
              muted={muted}
              voiceTierUsed={voiceTierUsed}
              canRememberDetails={canRememberDetails}
              submitting={submitting}
              onUpdateDraft={(updated) => {
                setDraft(updated);
                setDraftState((prev) => (prev ? { ...prev, extraction: updated } : prev));
                setLiveTaskSnapshot({
                  citizen_name: updated.citizen_name,
                  category: updated.category,
                  department: updated.department,
                  location: updated.location,
                  ward: updated.ward,
                  landmark: updated.landmark,
                  duration: updated.duration,
                  urgency: updated.urgency,
                  gps_coordinates: updated.gps_coordinates,
                });
              }}
              onRememberDetails={handleRememberDetails}
              onApproveAndDispatch={() => void handleDispatchNow(draft, false)}
              onStartOver={() => endCall()}
            />
          )}
        </AnimatePresence>

        {/* Compact Utility Row: Type / Wispr Dictate + Quick Status Check */}
        {!dispatchedRecord && (
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => setNativeDictationOpen((v) => !v)}
              data-testid="toggle-wispr-dictation"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--v2w-border)] bg-[var(--v2w-card)] px-3 text-xs font-semibold text-[var(--v2w-text)] hover:border-[var(--v2w-accent)]/50"
            >
              <Keyboard className="h-3.5 w-3.5 text-[var(--v2w-accent)]" />
              {nativeDictationOpen
                ? isHi
                  ? 'टाइप बॉक्स बंद करें'
                  : 'Hide Type / Wispr Box'
                : isHi
                  ? 'टाइप / Wispr Flow डिक्टेट'
                  : 'Type / Wispr Dictate'}
            </button>

            <button
              type="button"
              onClick={() =>
                void sendConversationTurn({
                  userMessage: isHi
                    ? 'मेरी शिकायत का स्टेटस क्या है?'
                    : 'Check my last complaint status',
                  tierLabel: 'Live Call Status Query',
                  fromMic: false,
                })
              }
              data-testid="voice-status-check-chip"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--v2w-border)] bg-[var(--v2w-surface)] px-3 text-xs font-semibold text-[var(--v2w-text)] hover:border-[var(--v2w-accent)]/50"
            >
              <Volume2 className="h-3.5 w-3.5 text-[var(--v2w-accent)]" />
              {isHi ? 'मेरी शिकायत का स्टेटस पूछें' : 'Ask My Complaint Status'}
            </button>
          </div>
        )}

        {/* Tier 2 Wispr Flow Native Dictation / Type Reply Box */}
        {nativeDictationOpen && (
          <div className="rounded-2xl border border-[var(--v2w-border)] bg-[var(--v2w-card)] p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-[var(--v2w-text)]">
                {isHi
                  ? 'Wispr Flow नेटिव डिक्टेशन या टाइप उत्तर'
                  : 'Wispr Flow Native Dictation / Reply Box'}
              </p>
              <span className="text-[11px] font-medium text-[var(--v2w-muted)]">
                {isHi ? 'हिंदी / हिंग्लिश / English' : 'Hindi / Hinglish / English'}
              </span>
            </div>
            <textarea
              rows={3}
              value={nativeInput}
              onChange={(e) => setNativeInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleNativeDictationSubmit();
                }
              }}
              data-testid="wispr-native-textarea"
              placeholder={
                isHi
                  ? 'यहाँ बोलकर या टाइप करके लिखें (उदा. "भाई तीन दिन से हमारी गली में गंदा पानी आ रहा है" या "डार्क मोड लगा दो")...'
                  : 'Dictate with Wispr Flow or type naturally (e.g. "Dirty water in our lane for 3 days" or "Switch to dark mode")...'
              }
              className="w-full rounded-xl border border-[var(--v2w-border)] bg-[var(--v2w-bg)] p-3 text-sm text-[var(--v2w-text)] placeholder:text-[var(--v2w-muted)]/70 focus:border-[var(--v2w-accent)] focus:outline-none"
            />
            <div className="flex justify-end">
              <button
                type="button"
                disabled={!nativeInput.trim() || orbMode === 'processing'}
                onClick={() => void handleNativeDictationSubmit()}
                data-testid="wispr-native-submit"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[var(--v2w-accent)] px-4 text-xs font-semibold text-white hover:bg-[var(--v2w-accent-hover)] disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                {isHi ? 'साथी को भेजें' : 'Send to Saathi'}
              </button>
            </div>
          </div>
        )}

        {/* Tier 3: Demo Voice Simulator (2-Way Ready for Judges without a Microphone) */}
        {!draft && !dispatchedRecord && (
          <section
            aria-label="Demo Voice Scenarios"
            className="rounded-2xl border border-[var(--v2w-border)] bg-[var(--v2w-card)] p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Sparkles className="h-4 w-4 text-[var(--v2w-highlight)]" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--v2w-muted)]">
                  {isHi ? 'डेमो 2-Way वॉइस सिम्युलेटर' : 'Demo 2-Way Voice Simulator'}
                </h2>
              </div>
              <span className="text-[11px] font-medium text-[var(--v2w-muted)]">
                {isHi ? 'बिना माइक टेस्ट करें' : 'No mic needed'}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {DEMO_VOICE_SCENARIOS.map((sc) => (
                <button
                  key={sc.id}
                  type="button"
                  disabled={orbMode === 'listening' || orbMode === 'processing' || sampleCallRunning}
                  onClick={() => runDemoScenario(sc)}
                  data-testid={`demo-scenario-${sc.id}`}
                  className="flex min-h-[54px] flex-col justify-center rounded-xl border border-[var(--v2w-border)] bg-[var(--v2w-surface)]/70 px-3.5 py-2 text-left transition-all hover:border-[var(--v2w-accent)]/60 hover:bg-[var(--v2w-surface)] active:scale-[0.98] disabled:opacity-50"
                >
                  <span className="text-xs font-semibold text-[var(--v2w-text)]">
                    {isHi ? sc.labelHi : sc.labelEn}
                  </span>
                  <span className="mt-0.5 text-[11px] text-[var(--v2w-muted)]">{sc.tag}</span>
                </button>
              ))}
            </div>

            {/* Quick Topic Starters */}
            <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--v2w-border)] pt-2.5">
              <span className="text-[11px] font-medium text-[var(--v2w-muted)] mr-1">
                {isHi ? 'विषय चुनें:' : 'Quick Topics:'}
              </span>
              {CATEGORIES.map((cat) => (
                <button
                  key={cat.key}
                  type="button"
                  onClick={() => handleQuickCategoryTap(cat.key)}
                  className="min-h-[30px] rounded-lg border border-[var(--v2w-border)] bg-[var(--v2w-bg)] px-2.5 text-[11px] font-semibold text-[var(--v2w-text)] hover:border-[var(--v2w-accent)]/50"
                >
                  {isHi ? cat.labelHi : cat.labelEn}
                </button>
              ))}
            </div>
          </section>
        )}
      </div>

      <LocationPickerModal
        open={mapModalOpen}
        language={language}
        initialLocation={user.profile.location}
        onClose={() => setMapModalOpen(false)}
        onConfirm={(loc) => void handleMapLocationSelected(loc)}
      />
    </div>
  );
}
