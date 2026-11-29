import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import { isGeminiConfigured } from './geminiCivicAi';

export type VoiceGender = 'female' | 'male';
export type TtsLanguage = 'hi' | 'en';

export interface TtsSynthesisRequest {
  text: string;
  lang: TtsLanguage;
  voiceGender?: VoiceGender;
  rate?: number;
}

export interface TtsSynthesisResult {
  audioBuffer: Buffer;
  contentType: string;
  voice: string;
  tier: 'msedge-neural' | 'gemini-tts';
  cached: boolean;
}

export class TtsUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TtsUnavailableError';
  }
}

export const NEURAL_VOICE_MAP: Record<TtsLanguage, Record<VoiceGender, string>> = {
  hi: {
    female: 'hi-IN-SwaraNeural',
    male: 'hi-IN-MadhurNeural',
  },
  en: {
    female: 'en-IN-NeerjaNeural',
    male: 'en-IN-PrabhatNeural',
  },
};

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

/**
 * Formats a Voice2Ward tracking ID (e.g. V2W-2026-4821) so Hindi or Indian English
 * neural and browser TTS engines pronounce it clearly with natural pauses instead of slurring.
 */
export function formatTrackingIdForSpeech(trackingId: string, lang: TtsLanguage): string {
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
 * Normalizes text for natural Devanagari Hindi TTS pronunciation:
 * - Expands tracking IDs (V2W-2026-XXXX) with pauses
 * - Converts common Latin abbreviations (GPS, PWD, DISCOM, Ward, Sector) cleanly
 * - Strips markdown/URLs and enforces crisp Hindi `।` sentence breaks
 */
export function normalizeTextForHindiSpeech(raw: string): string {
  let text = raw
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[*_`#]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  // Format Voice2Ward Tracking IDs cleanly
  text = text.replace(/\bV2W-\d{4}-\d+\b/gi, (m) => formatTrackingIdForSpeech(m, 'hi'));

  // Normalize common civic tokens that Hindi TTS otherwise reads awkwardly
  const replacements: Array<[RegExp, string]> = [
    [/\bVoice2Ward\b/gi, 'वॉइस टू वार्ड'],
    [/\bMunicipal Jal Board\b/gi, 'नगर जल बोर्ड'],
    [/\bElectricity DISCOM\b/gi, 'बिजली विभाग'],
    [/\bMunicipal Corporation\s*\(Sanitation Wing\)/gi, 'नगर निगम स्वच्छता विभाग'],
    [/\bMunicipal Streetlight Division\b/gi, 'नगर स्ट्रीटलाइट विभाग'],
    [/\bPublic Works Department\s*\(PWD\)/gi, 'लोक निर्माण विभाग'],
    [/\bPWD\b/g, 'पी डब्ल्यू डी'],
    [/\bDISCOM\b/gi, 'डिस्कॉम'],
    [/\bGPS\b/gi, 'जी पी एस'],
    [/\bWard\s*(?:No\.?\s*)?(\d+[A-Z]?)\b/gi, 'वार्ड $1'],
    [/\bSector\s*([A-Z0-9-]+)\b/gi, 'सेक्टर $1'],
    [/\bSubmitted\b/gi, 'दर्ज हो चुकी है'],
    [/\bAcknowledged\b/gi, 'स्वीकार कर ली गई है'],
    [/\bOfficer Assigned\b/gi, 'अधिकारी नियुक्त हो चुके हैं'],
    [/\bIn Progress\b/gi, 'प्रगति पर है'],
    [/\bResolved\b/gi, 'हल हो चुकी है'],
  ];

  for (const [pattern, repl] of replacements) {
    text = text.replace(pattern, repl);
  }

  // Replace standalone pipe/slashes with gentle comma pauses
  text = text.replace(/\s*[|/]\s*/g, ', ').replace(/\s+([।,.!?])/g, '$1').trim();
  return text;
}

export function normalizeTextForSpeech(raw: string, lang: TtsLanguage): string {
  if (lang === 'hi') {
    return normalizeTextForHindiSpeech(raw);
  }
  return raw
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[*_`#]/g, '')
    .replace(/\bV2W-\d{4}-\d+\b/gi, (m) => formatTrackingIdForSpeech(m, 'en'))
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

// Simple bounded in-memory LRU cache for common greetings, confirmations, and prompts
const MAX_CACHE_ENTRIES = 48;
const audioCache = new Map<string, Buffer>();

function getCachedAudio(key: string): Buffer | null {
  const existing = audioCache.get(key);
  if (!existing) return null;
  // Refresh LRU recency
  audioCache.delete(key);
  audioCache.set(key, existing);
  return existing;
}

function setCachedAudio(key: string, buf: Buffer): void {
  if (buf.length === 0 || buf.length > 512 * 1024) return;
  if (audioCache.has(key)) {
    audioCache.delete(key);
  } else if (audioCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = audioCache.keys().next().value;
    if (oldestKey) audioCache.delete(oldestKey);
  }
  audioCache.set(key, buf);
}

function clampRateToEdgeProsody(rate?: number): string {
  if (typeof rate !== 'number' || !Number.isFinite(rate)) {
    return '-4%'; // Slightly calm, clear conversational cadence for Hindi & Indian English
  }
  const clamped = Math.max(0.75, Math.min(1.25, rate));
  const pct = Math.round((clamped - 1) * 100);
  return pct >= 0 ? `+${pct}%` : `${pct}%`;
}

export function isGeminiTtsHookAvailable(): boolean {
  return isGeminiConfigured();
}

export function getTtsEngineStatus() {
  const geminiHook = isGeminiTtsHookAvailable();
  return {
    configured: true,
    activeEngine: geminiHook
      ? 'Microsoft Neural Hindi (Swara/Madhur) + Gemini Hook + Browser Devanagari'
      : 'Microsoft Neural Hindi (Swara/Madhur) + Browser Devanagari Fallback',
    badge: 'Zero-Key Neural Hindi TTS Active (Swara & Madhur)',
    voices: NEURAL_VOICE_MAP,
  };
}

/**
 * Tier 1: Zero-Key Backend Neural Hindi/Indian-English TTS via `msedge-tts`
 * Strict 4-second deadline; throws TtsUnavailableError cleanly on offline/timeout
 * so the HTTP route returns 503 and the client silently switches to Tier 3 Browser TTS.
 */
export async function synthesizeSpeech(req: TtsSynthesisRequest): Promise<TtsSynthesisResult> {
  const lang: TtsLanguage = req.lang === 'en' ? 'en' : 'hi';
  const gender: VoiceGender = req.voiceGender === 'male' ? 'male' : 'female';
  const voice = NEURAL_VOICE_MAP[lang][gender];
  const normalized = normalizeTextForSpeech(req.text, lang).slice(0, 900);

  if (!normalized) {
    throw new TtsUnavailableError('Empty text for speech synthesis.');
  }

  const prosodyRate = clampRateToEdgeProsody(req.rate);
  const cacheKey = `${voice}|${prosodyRate}|${normalized}`;
  const cached = getCachedAudio(cacheKey);
  if (cached) {
    return {
      audioBuffer: cached,
      contentType: 'audio/mpeg',
      voice,
      tier: 'msedge-neural',
      cached: true,
    };
  }

  const TOTAL_TIMEOUT_MS = 4000;
  const tts = new MsEdgeTTS({
    connectionTimeoutMs: 3200,
    synthesisTimeoutMs: 3600,
    enableLogger: false,
  });

  let timeoutHandle: ReturnType<typeof setTimeout> | null = null;

  try {
    const synthesisPromise = (async (): Promise<Buffer> => {
      await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
      const { audioStream } = tts.toStream(escapeXml(normalized), {
        rate: prosodyRate,
      });

      const chunks: Buffer[] = [];
      return await new Promise<Buffer>((resolve, reject) => {
        audioStream.on('data', (chunk: Buffer | Uint8Array) => {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        });
        audioStream.on('end', () => {
          const merged = Buffer.concat(chunks);
          if (merged.length < 128) {
            reject(new TtsUnavailableError('Neural TTS returned empty audio stream.'));
          } else {
            resolve(merged);
          }
        });
        audioStream.on('error', (err: Error) => {
          reject(new TtsUnavailableError(err.message || 'Neural TTS stream error'));
        });
      });
    })();

    const deadlinePromise = new Promise<never>((_resolve, reject) => {
      timeoutHandle = setTimeout(() => {
        reject(new TtsUnavailableError('Neural TTS synthesis timed out after 4s.'));
      }, TOTAL_TIMEOUT_MS);
    });

    const audioBuffer = await Promise.race([synthesisPromise, deadlinePromise]);
    setCachedAudio(cacheKey, audioBuffer);

    return {
      audioBuffer,
      contentType: 'audio/mpeg',
      voice,
      tier: 'msedge-neural',
      cached: false,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Neural TTS unavailable';
    throw new TtsUnavailableError(msg);
  } finally {
    if (timeoutHandle) clearTimeout(timeoutHandle);
    try {
      tts.close();
    } catch {
      // ignore close errors
    }
  }
}
