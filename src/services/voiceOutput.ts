import type { AppLanguage, VoiceGender } from '../types';
import { api } from './api';

export interface SpeakOptions {
  text: string;
  lang: AppLanguage;
  muted?: boolean;
  voiceGender?: VoiceGender;
  rate?: number;
  onStart?: (tier: 'neural' | 'browser') => void;
  onAmplitude?: (level: number) => void;
  onEnd?: () => void;
}

const HINDI_DIGIT_WORDS: Record<string, string> = {
  '0': 'शून्य',
  '1': 'एक',
  '2': 'दो',
  '3': 'तीन',
  '4': 'चार',
  '5': 'पाँच',
  '6': 'छह',
  '7': 'सात',
  '8': 'आठ',
  '9': 'नौ',
};

const HINDI_YEAR_SPOKEN: Record<string, string> = {
  '2025': 'दो हज़ार पच्चीस',
  '2026': 'दो हज़ार छब्बीस',
  '2027': 'दो हज़ार सत्ताईस',
  '2028': 'दो हज़ार अट्ठाईस',
};

let preferredGender: VoiceGender = 'female';
let activePlaybackId = 0;
let activeAbortController: AbortController | null = null;
let activeAudioEl: HTMLAudioElement | null = null;
let activeAudioUrl: string | null = null;
let activeAmpTimer: number | null = null;
let activeAudioCtx: AudioContext | null = null;
let voicesCache: SpeechSynthesisVoice[] = [];
let voicesLoadedPromise: Promise<SpeechSynthesisVoice[]> | null = null;

export function setPreferredVoiceGender(gender: VoiceGender): void {
  preferredGender = gender;
}

export function getPreferredVoiceGender(): VoiceGender {
  return preferredGender;
}

/**
 * Formats tracking IDs like V2W-2026-4821 into clear spoken Hindi or Indian English
 * with natural pauses so TTS engines never slur digits together.
 */
export function formatTrackingIdForSpeech(trackingId: string, lang: AppLanguage): string {
  const cleaned = trackingId.trim().toUpperCase();
  const match = cleaned.match(/^V2W-(\d{4})-(\d+)$/);
  if (match) {
    const [, year, serial] = match;
    if (lang === 'hi') {
      const yearSpoken =
        HINDI_YEAR_SPOKEN[year] ||
        year
          .split('')
          .map((d) => HINDI_DIGIT_WORDS[d] ?? d)
          .join(' ');
      const serialSpoken = serial
        .split('')
        .map((d) => HINDI_DIGIT_WORDS[d] ?? d)
        .join(' ');
      return `वी टू डब्ल्यू, ${yearSpoken}, ${serialSpoken}`;
    }
    return `V 2 W, ${year}, ${serial.split('').join(' ')}`;
  }

  if (lang === 'hi') {
    return cleaned
      .replace(/V2W/g, 'वी टू डब्ल्यू')
      .replace(/-/g, ', ')
      .replace(/\d/g, (d) => `${HINDI_DIGIT_WORDS[d] ?? d} `)
      .replace(/\s+/g, ' ')
      .trim();
  }
  return cleaned
    .replace(/V2W/g, 'V 2 W')
    .replace(/-/g, ', ')
    .replace(/(\d)/g, '$1 ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Splits long text into natural sentence chunks (<= ~170 chars) at Hindi `।` and standard
 * punctuation boundaries so Chrome/Safari browser speechSynthesis never cuts off after 15s.
 */
export function chunkTextForSpeech(text: string, maxChunkLen = 170): string[] {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];
  if (cleaned.length <= maxChunkLen) return [cleaned];

  const rawSentences = cleaned
    .split(/(?<=[।.?!])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let current = '';

  for (const sentence of rawSentences) {
    if ((current ? `${current} ${sentence}` : sentence).length <= maxChunkLen) {
      current = current ? `${current} ${sentence}` : sentence;
    } else {
      if (current) chunks.push(current);
      if (sentence.length <= maxChunkLen) {
        current = sentence;
      } else {
        // Fallback split on commas/spaces for very long clauses
        const words = sentence.split(' ');
        let piece = '';
        for (const w of words) {
          if ((piece ? `${piece} ${w}` : w).length <= maxChunkLen) {
            piece = piece ? `${piece} ${w}` : w;
          } else {
            if (piece) chunks.push(piece);
            piece = w;
          }
        }
        current = piece;
      }
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

/**
 * Plays a gentle, subtle 90ms two-note acoustic cue right before auto-reopening the mic
 * in 2-Way Hands-Free mode. Silently no-ops if Web Audio is unavailable or blocked.
 */
export function playSoftListenChime(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(690, now + 0.085);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.045, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.12);
    osc.onended = () => {
      try {
        void ctx.close();
      } catch {
        // ignore
      }
    };
  } catch {
    // ignore autoplay restriction
  }
}

/**
 * Properly awaits window.speechSynthesis.onvoiceschanged (with a 450ms safety deadline)
 * so Chromium/Safari never speak before Hindi voices finish loading.
 */
function ensureBrowserVoices(): Promise<SpeechSynthesisVoice[]> {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return Promise.resolve([]);
  }

  const immediate = window.speechSynthesis.getVoices();
  if (immediate.length > 0) {
    voicesCache = immediate;
    return Promise.resolve(immediate);
  }
  if (voicesCache.length > 0) {
    return Promise.resolve(voicesCache);
  }
  if (voicesLoadedPromise) {
    return voicesLoadedPromise;
  }

  voicesLoadedPromise = new Promise<SpeechSynthesisVoice[]>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      const list = window.speechSynthesis.getVoices();
      voicesCache = list;
      resolve(list);
    };
    const timer = window.setTimeout(finish, 450);
    window.speechSynthesis.onvoiceschanged = () => {
      window.clearTimeout(timer);
      finish();
    };
  });

  return voicesLoadedPromise;
}

/**
 * Ranks installed browser voices for best natural Hindi or Indian English pronunciation:
 * Google हिन्दी -> Microsoft Swara -> Microsoft Madhur -> Lekha -> any hi-* -> en-IN
 */
function pickBestBrowserVoice(
  voices: SpeechSynthesisVoice[],
  lang: AppLanguage,
  gender: VoiceGender,
): SpeechSynthesisVoice | null {
  if (voices.length === 0) return null;

  const scoreVoice = (v: SpeechSynthesisVoice): number => {
    const name = v.name.toLowerCase();
    const vLang = v.lang.toLowerCase();

    if (lang === 'hi') {
      if (name.includes('google') && (name.includes('हिन्दी') || name.includes('hindi') || vLang.startsWith('hi'))) {
        return 100;
      }
      if (gender === 'male' && name.includes('madhur')) return 96;
      if (name.includes('swara')) return gender === 'female' ? 95 : 88;
      if (name.includes('madhur')) return 90;
      if (name.includes('lekha')) return 85;
      if (name.includes('hemant') || name.includes('kalpana') || name.includes('heera')) return 80;
      if (vLang === 'hi-in') return 75;
      if (vLang.startsWith('hi')) return 70;
      if (vLang === 'en-in') return 30;
      return 0;
    }

    // Indian English preference
    if (gender === 'male' && name.includes('prabhat')) return 98;
    if (name.includes('neerja')) return gender === 'female' ? 98 : 88;
    if (name.includes('rishi') || name.includes('veena') || name.includes('heera') || name.includes('ravi')) {
      return 92;
    }
    if (vLang === 'en-in') return 85;
    if (vLang.startsWith('en')) return 50;
    return 0;
  };

  let best: SpeechSynthesisVoice | null = null;
  let bestScore = 0;
  for (const v of voices) {
    const sc = scoreVoice(v);
    if (sc > bestScore) {
      bestScore = sc;
      best = v;
    }
  }
  return best;
}

function clearAmpPulse(): void {
  if (activeAmpTimer !== null) {
    window.clearInterval(activeAmpTimer);
    activeAmpTimer = null;
  }
}

/**
 * Immediately stops any active Neural Audio or Browser SpeechSynthesis playback.
 * Used for Tap-to-Interrupt (Barge-In) when tapping the 3D Voice Orb while speaking.
 */
export function stopSpeaking(): void {
  activePlaybackId += 1;
  clearAmpPulse();

  if (activeAbortController) {
    try {
      activeAbortController.abort();
    } catch {
      // ignore
    }
    activeAbortController = null;
  }

  if (activeAudioEl) {
    try {
      activeAudioEl.pause();
      activeAudioEl.currentTime = 0;
      activeAudioEl.src = '';
    } catch {
      // ignore
    }
    activeAudioEl = null;
  }

  if (activeAudioUrl) {
    try {
      URL.revokeObjectURL(activeAudioUrl);
    } catch {
      // ignore
    }
    activeAudioUrl = null;
  }

  if (activeAudioCtx) {
    try {
      void activeAudioCtx.close();
    } catch {
      // ignore
    }
    activeAudioCtx = null;
  }

  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}

function startSimulatedSpeechAmplitude(
  playbackId: number,
  onAmplitude?: (level: number) => void,
): void {
  if (!onAmplitude) return;
  let step = 0;
  clearAmpPulse();
  activeAmpTimer = window.setInterval(() => {
    if (playbackId !== activePlaybackId) {
      clearAmpPulse();
      return;
    }
    step += 0.35;
    // Natural speech cadence envelope between 0.25 and 0.85
    const level = 0.42 + Math.sin(step) * 0.22 + Math.sin(step * 2.3) * 0.14;
    onAmplitude(Math.max(0.18, Math.min(0.92, level)));
  }, 65);
}

async function playNeuralBlob(
  blob: Blob,
  playbackId: number,
  onStart?: (tier: 'neural' | 'browser') => void,
  onAmplitude?: (level: number) => void,
  onEnd?: () => void,
): Promise<boolean> {
  if (playbackId !== activePlaybackId) return false;

  const url = URL.createObjectURL(blob);
  const audio = new Audio(url);
  audio.preload = 'auto';
  activeAudioUrl = url;
  activeAudioEl = audio;

  // Attempt Web Audio AnalyserNode for real-time audio-reactive 3D orb ripples
  let analyser: AnalyserNode | null = null;
  let dataArray: Uint8Array<ArrayBuffer> | null = null;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (AudioCtx && onAmplitude) {
      const ctx = new AudioCtx();
      const source = ctx.createMediaElementSource(audio);
      analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      source.connect(analyser);
      analyser.connect(ctx.destination);
      dataArray = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
      activeAudioCtx = ctx;
    }
  } catch {
    analyser = null;
  }

  return await new Promise<boolean>((resolve) => {
    let finished = false;
    const cleanupAndResolve = (completedNormally: boolean) => {
      if (finished) return;
      finished = true;
      clearAmpPulse();
      onAmplitude?.(0);
      if (activeAudioUrl === url) {
        try {
          URL.revokeObjectURL(url);
        } catch {
          // ignore
        }
        activeAudioUrl = null;
      }
      if (activeAudioEl === audio) {
        activeAudioEl = null;
      }
      if (activeAudioCtx) {
        try {
          void activeAudioCtx.close();
        } catch {
          // ignore
        }
        activeAudioCtx = null;
      }
      if (completedNormally && playbackId === activePlaybackId) {
        onEnd?.();
      }
      resolve(completedNormally);
    };

    audio.onended = () => cleanupAndResolve(true);
    audio.onerror = () => cleanupAndResolve(false);

    audio
      .play()
      .then(() => {
        if (playbackId !== activePlaybackId) {
          audio.pause();
          cleanupAndResolve(false);
          return;
        }
        onStart?.('neural');
        if (onAmplitude) {
          if (analyser && dataArray) {
            clearAmpPulse();
            activeAmpTimer = window.setInterval(() => {
              if (playbackId !== activePlaybackId || !analyser || !dataArray) {
                clearAmpPulse();
                return;
              }
              analyser.getByteTimeDomainData(dataArray);
              let sumSq = 0;
              for (let i = 0; i < dataArray.length; i++) {
                const n = (dataArray[i] - 128) / 128;
                sumSq += n * n;
              }
              const rms = Math.sqrt(sumSq / dataArray.length);
              onAmplitude(Math.max(0.18, Math.min(0.95, rms * 4.5 + 0.15)));
            }, 60);
          } else {
            startSimulatedSpeechAmplitude(playbackId, onAmplitude);
          }
        }
      })
      .catch(() => {
        // Autoplay policy blocked HTMLAudioElement -> fall back cleanly
        cleanupAndResolve(false);
      });
  });
}

async function speakWithBrowserChunks(
  text: string,
  lang: AppLanguage,
  gender: VoiceGender,
  rate: number,
  playbackId: number,
  onStart?: (tier: 'neural' | 'browser') => void,
  onAmplitude?: (level: number) => void,
  onEnd?: () => void,
): Promise<void> {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    if (playbackId === activePlaybackId) onEnd?.();
    return;
  }

  const voices = await ensureBrowserVoices();
  if (playbackId !== activePlaybackId) return;

  const chosenVoice = pickBestBrowserVoice(voices, lang, gender);
  const chunks = chunkTextForSpeech(text, 170);
  if (chunks.length === 0) {
    if (playbackId === activePlaybackId) onEnd?.();
    return;
  }

  try {
    window.speechSynthesis.cancel();
  } catch {
    // ignore
  }

  onStart?.('browser');
  startSimulatedSpeechAmplitude(playbackId, onAmplitude);

  let idx = 0;
  const speakNext = () => {
    if (playbackId !== activePlaybackId) {
      clearAmpPulse();
      onAmplitude?.(0);
      return;
    }
    if (idx >= chunks.length) {
      clearAmpPulse();
      onAmplitude?.(0);
      onEnd?.();
      return;
    }

    const chunk = chunks[idx++];
    const utterance = new SpeechSynthesisUtterance(chunk);
    utterance.lang = lang === 'hi' ? 'hi-IN' : 'en-IN';
    utterance.rate = rate;
    utterance.pitch = 1.0;
    if (chosenVoice) {
      utterance.voice = chosenVoice;
    }

    utterance.onend = () => {
      speakNext();
    };
    utterance.onerror = () => {
      // Advance gracefully even if headless Chrome has no OS TTS daemon
      clearAmpPulse();
      onAmplitude?.(0);
      if (playbackId === activePlaybackId) onEnd?.();
    };

    try {
      window.speechSynthesis.speak(utterance);
    } catch {
      clearAmpPulse();
      onAmplitude?.(0);
      if (playbackId === activePlaybackId) onEnd?.();
    }
  };

  speakNext();
}

/**
 * 3-Tier Natural Hindi / Indian-English Voice Output Pipeline:
 * 1. Tier 1: Zero-Key Backend Neural Hindi TTS (`POST /api/tts/speak` -> SwaraNeural / MadhurNeural)
 * 2. Tier 3: Upgraded Browser `speechSynthesis` with `onvoiceschanged` wait, Hindi voice ranking,
 *            and sentence chunking across `। . ? !` so long text never cuts off after 15s.
 */
export async function speakWithNaturalVoice(options: SpeakOptions): Promise<void> {
  const { text, lang, muted = false, onStart, onAmplitude, onEnd } = options;
  const gender = options.voiceGender ?? preferredGender;
  const rate = options.rate ?? 0.94;

  stopSpeaking();

  if (muted || !text.trim() || typeof window === 'undefined') {
    onEnd?.();
    return;
  }

  const playbackId = activePlaybackId;
  const controller = new AbortController();
  activeAbortController = controller;

  // Attempt Tier 1 Neural Backend Audio (msedge-tts hi-IN-SwaraNeural / hi-IN-MadhurNeural)
  const neuralAudio = await api.fetchTtsAudio(
    { text, lang, voiceGender: gender, rate },
    controller.signal,
  );

  if (playbackId !== activePlaybackId) return;

  if (neuralAudio) {
    const played = await playNeuralBlob(
      neuralAudio.blob,
      playbackId,
      onStart,
      onAmplitude,
      onEnd,
    );
    if (played || playbackId !== activePlaybackId) {
      return;
    }
  }

  // Silent automatic fallback to Tier 3 Upgraded Browser Devanagari speechSynthesis
  if (playbackId !== activePlaybackId) return;
  await speakWithBrowserChunks(text, lang, gender, rate, playbackId, onStart, onAmplitude, onEnd);
}

/**
 * Compatibility helper matching the earlier `speakAloud(text, lang, muted, onEnd)` signature.
 */
export function speakAloud(
  text: string,
  lang: AppLanguage,
  muted: boolean,
  onEnd?: () => void,
  voiceGender?: VoiceGender,
): void {
  void speakWithNaturalVoice({
    text,
    lang,
    muted,
    voiceGender,
    onEnd,
  });
}
