/**
 * Voice2Ward 3-Tier Modular VoiceAdapter Engine
 *
 * Tier 1: Wispr Flow Voice Interface API (16kHz 16-bit mono PCM WAV -> REST / WebSocket)
 * Tier 2: Wispr Flow Native Dictation Box + Browser Web Speech API (hi-IN / en-IN)
 * Tier 3: One-Tap Demo Voice Simulator with realistic waveform amplitude modulation
 */

export const WISPR_WS_URL = 'wss://platform-api.wisprflow.ai/api/v1/dash/ws';

/**
 * Downsamples Float32 PCM audio from sourceSampleRate to targetSampleRate (16kHz).
 */
export function downsampleFloat32(
  buffer: Float32Array,
  sourceSampleRate: number,
  targetSampleRate = 16000,
): Float32Array {
  if (sourceSampleRate === targetSampleRate) return buffer;
  const ratio = sourceSampleRate / targetSampleRate;
  const newLength = Math.max(1, Math.round(buffer.length / ratio));
  const result = new Float32Array(newLength);
  let offsetResult = 0;
  let offsetBuffer = 0;

  while (offsetResult < result.length) {
    const nextOffsetBuffer = Math.min(buffer.length, Math.round((offsetResult + 1) * ratio));
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer; i++) {
      accum += buffer[i];
      count++;
    }
    result[offsetResult] = count > 0 ? accum / count : 0;
    offsetResult++;
    offsetBuffer = nextOffsetBuffer;
  }
  return result;
}

/**
 * Encodes Float32 mono audio samples into a standard RIFF WAVE single-channel,
 * 16-bit (int16) PCM .wav ArrayBuffer at 16kHz (exact Wispr Flow API specification).
 */
export function encodePcm16Wav(samples: Float32Array, sampleRate = 16000): ArrayBuffer {
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataByteLength = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataByteLength);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataByteLength, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM fmt chunk length
  view.setUint16(20, 1, true); // PCM format = 1
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeStr(36, 'data');
  view.setUint32(40, dataByteLength, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    const int16 = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    view.setInt16(offset, Math.round(int16), true);
    offset += 2;
  }

  return buffer;
}

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export type ConfirmationIntent = 'approve' | 'reject' | 'unknown';

/**
 * Recognizes spoken Hindi, Hinglish, and English confirmation/rejection phrases
 * for the Mandatory Explicit Permission Gate.
 */
export function parseSpokenConfirmation(transcript: string): ConfirmationIntent {
  const normalized = transcript.toLowerCase().trim();
  if (!normalized) return 'unknown';

  const rejectLatin =
    /\b(nahi|nahin|na|no|nope|ruko|wait|stop|edit|badlo|badalna|cancel|mat\s+bhejo|change)\b/i;
  const rejectDevanagari = /(नहीं|नही|रुको|बदलो|बदलना|बदल\s*दो|मत\s*भेजो)/;
  if (rejectLatin.test(normalized) || rejectDevanagari.test(normalized)) {
    return 'reject';
  }

  const approveLatin =
    /\b(haan|ha|han|ji|yes|yeah|yep|bhej\s*do|bhejo|send|confirm|submit|approve|theek\s*hai|thik\s*hai|ok|okay|kar\s*do|bilkul)\b/i;
  const approveDevanagari = /(हाँ|हां|जी\s*हाँ|जी\s*हां|जी|भेज\s*दो|भेज\s*दीजिए|भेजो|ठीक\s*है|बिल्कुल|दर्ज\s*करो)/;
  if (approveLatin.test(normalized) || approveDevanagari.test(normalized)) {
    return 'approve';
  }

  return 'unknown';
}

/**
 * Modular WebSocket streaming helper for Wispr Flow Live API
 * (`wss://platform-api.wisprflow.ai/api/v1/dash/ws`).
 * Uses ephemeral token or backend-minted WS URL when Wispr streaming is active.
 */
export class WisprWebSocketClient {
  private ws: WebSocket | null = null;
  private onTranscript: (text: string, isFinal: boolean) => void;
  private onError: (msg: string) => void;

  constructor(
    onTranscript: (text: string, isFinal: boolean) => void,
    onError: (msg: string) => void,
  ) {
    this.onTranscript = onTranscript;
    this.onError = onError;
  }

  connect(token: string, language: 'hi' | 'en', dictionaryContext: string[]): void {
    try {
      const url = `${WISPR_WS_URL}?token=${encodeURIComponent(token)}`;
      this.ws = new WebSocket(url);
      this.ws.onopen = () => {
        this.ws?.send(
          JSON.stringify({
            type: 'auth',
            language: [language],
            context: {
              app: { name: 'Voice2Ward', type: 'email' },
              dictionary_context: dictionaryContext,
            },
          }),
        );
      };
      this.ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as {
            text?: string;
            final?: boolean;
          };
          if (msg.text) {
            this.onTranscript(msg.text, Boolean(msg.final));
          }
        } catch {
          // Ignore non-JSON keepalive frames
        }
      };
      this.ws.onerror = () => {
        this.onError('Wispr Flow WebSocket unavailable — switched to fallback.');
      };
    } catch {
      this.onError('Could not open Wispr Flow WebSocket.');
    }
  }

  sendPcmChunk(pcm16Base64: string): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'append', audio: pcm16Base64 }));
    }
  }

  commitAndClose(): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'commit' }));
      this.ws.close();
    }
    this.ws = null;
  }
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}
interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}
interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}
interface SpeechRecognitionInstanceLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

export function isWebSpeechSupported(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionInstanceLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionInstanceLike;
  };
  return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
}

export interface BrowserCaptureHandle {
  stop: () => Promise<{ transcript: string; audioBase64?: string }>;
  abort: () => void;
}

export interface CaptureOptions {
  language: 'hi' | 'en';
  silenceTimeoutMs?: number;
  /** Once speech is heard, automatically commit the spoken turn after this many ms of silence (default 2200ms). Set 0 to disable. */
  autoCommitSilenceMs?: number;
  recordWavForWispr?: boolean;
  onAmplitude?: (level: number) => void;
  onInterimTranscript?: (text: string) => void;
  onAutoCommit?: (result: { transcript: string; audioBase64?: string }) => void;
  onSilenceTimeout?: () => void;
  onError?: (reason: string) => void;
}

/**
 * Starts browser microphone capture with Web Audio AnalyserNode for real-time 3D orb
 * deformation, optional 16kHz PCM WAV recording for Wispr Flow Tier 1, and live
 * Web Speech API recognition for Tier 2 with 6s no-speech timeout and 2.2s post-speech auto-commit.
 */
export async function startBrowserVoiceCapture(
  options: CaptureOptions,
): Promise<BrowserCaptureHandle> {
  const silenceMs = options.silenceTimeoutMs ?? 6000;
  const autoCommitMs = options.autoCommitSilenceMs ?? 0;
  let finalTranscript = '';
  let interimTranscript = '';
  let heardSpeech = false;
  let stopped = false;

  let mediaStream: MediaStream | null = null;
  let audioCtx: AudioContext | null = null;
  let analyser: AnalyserNode | null = null;
  let processor: ScriptProcessorNode | null = null;
  let ampTimer: number | null = null;
  const recordedChunks: Float32Array[] = [];
  let sourceSampleRate = 48000;

  // Attempt microphone Web Audio analyser for real-time 3D orb reactivity
  try {
    if (navigator.mediaDevices?.getUserMedia) {
      mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const AudioContextCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      audioCtx = new AudioContextCtor();
      sourceSampleRate = audioCtx.sampleRate;
      const source = audioCtx.createMediaStreamSource(mediaStream);
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);

      if (options.recordWavForWispr) {
        processor = audioCtx.createScriptProcessor(4096, 1, 1);
        processor.onaudioprocess = (ev) => {
          if (stopped) return;
          const channel = ev.inputBuffer.getChannelData(0);
          recordedChunks.push(new Float32Array(channel));
        };
        source.connect(processor);
        processor.connect(audioCtx.destination);
      }

      const dataArray = new Uint8Array(analyser.frequencyBinCount);
      ampTimer = window.setInterval(() => {
        if (!analyser || stopped) return;
        analyser.getByteTimeDomainData(dataArray);
        let sumSq = 0;
        for (let i = 0; i < dataArray.length; i++) {
          const norm = (dataArray[i] - 128) / 128;
          sumSq += norm * norm;
        }
        const rms = Math.sqrt(sumSq / dataArray.length);
        const scaled = Math.min(1, rms * 4.2);
        if (scaled > 0.08) heardSpeech = true;
        options.onAmplitude?.(scaled);
      }, 60);
    }
  } catch {
    // Mic permission denied or headless environment — continue gracefully
  }

  let recognition: SpeechRecognitionInstanceLike | null = null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionInstanceLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionInstanceLike;
  };
  const SpeechCtor = w.SpeechRecognition || w.webkitSpeechRecognition;

  let silenceTimer: number | null = window.setTimeout(() => {
    if (!stopped && !heardSpeech && !finalTranscript && !interimTranscript) {
      cleanup();
      options.onSilenceTimeout?.();
    }
  }, silenceMs);

  let autoCommitTimer: number | null = null;

  const buildAudioBase64 = (): string | undefined => {
    if (!options.recordWavForWispr || recordedChunks.length === 0) return undefined;
    const totalLength = recordedChunks.reduce((acc, c) => acc + c.length, 0);
    const merged = new Float32Array(totalLength);
    let offset = 0;
    for (const chunk of recordedChunks) {
      merged.set(chunk, offset);
      offset += chunk.length;
    }
    const downsampled = downsampleFloat32(merged, sourceSampleRate, 16000);
    const wavBuffer = encodePcm16Wav(downsampled, 16000);
    return arrayBufferToBase64(wavBuffer);
  };

  const resetAutoCommitTimer = () => {
    if (autoCommitMs <= 0 || !options.onAutoCommit) return;
    if (autoCommitTimer !== null) {
      window.clearTimeout(autoCommitTimer);
    }
    autoCommitTimer = window.setTimeout(() => {
      if (stopped) return;
      const combined = `${finalTranscript} ${interimTranscript}`.trim();
      if (combined) {
        cleanup();
        options.onAutoCommit?.({
          transcript: combined,
          audioBase64: buildAudioBase64(),
        });
      }
    }, autoCommitMs);
  };

  const resetSilenceWatchdog = () => {
    if (silenceTimer !== null) {
      window.clearTimeout(silenceTimer);
    }
    silenceTimer = window.setTimeout(() => {
      if (!stopped && !finalTranscript && !interimTranscript) {
        cleanup();
        options.onSilenceTimeout?.();
      }
    }, silenceMs);
  };

  if (SpeechCtor) {
    try {
      recognition = new SpeechCtor();
      recognition.lang = options.language === 'en' ? 'en-IN' : 'hi-IN';
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.onresult = (event) => {
        heardSpeech = true;
        let nextInterim = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const res = event.results[i];
          const seg = res[0]?.transcript || '';
          if (res.isFinal) {
            finalTranscript += `${seg} `;
          } else {
            nextInterim += seg;
          }
        }
        interimTranscript = nextInterim;
        const combined = `${finalTranscript}${interimTranscript}`.trim();
        if (combined) {
          resetSilenceWatchdog();
          resetAutoCommitTimer();
          options.onInterimTranscript?.(combined);
        }
      };
      recognition.onerror = (event) => {
        if (event.error === 'no-speech') {
          if (!finalTranscript && !interimTranscript) {
            cleanup();
            options.onSilenceTimeout?.();
          }
        } else if (event.error !== 'aborted') {
          options.onError?.(`Microphone speech error: ${event.error}`);
        }
      };
      recognition.onend = () => {
        // If browser recognition ends naturally after capturing speech in hands-free mode, commit cleanly
        if (!stopped && autoCommitMs > 0 && options.onAutoCommit) {
          const combined = `${finalTranscript} ${interimTranscript}`.trim();
          if (combined) {
            cleanup();
            options.onAutoCommit({
              transcript: combined,
              audioBase64: buildAudioBase64(),
            });
          }
        }
      };
      recognition.start();
    } catch {
      // Recognition failed to start; user can still use Native Dictation or Demo chips
    }
  } else if (!mediaStream) {
    options.onError?.(
      'Browser microphone recognition unavailable here — use the Wispr Native Dictation Box or Demo Voice Simulator.',
    );
  }

  function cleanup() {
    if (stopped) return;
    stopped = true;
    if (silenceTimer !== null) window.clearTimeout(silenceTimer);
    if (autoCommitTimer !== null) window.clearTimeout(autoCommitTimer);
    if (ampTimer !== null) window.clearInterval(ampTimer);
    options.onAmplitude?.(0);
    try {
      recognition?.stop();
    } catch {
      // ignore
    }
    try {
      processor?.disconnect();
      audioCtx?.close();
    } catch {
      // ignore
    }
    mediaStream?.getTracks().forEach((t) => t.stop());
  }

  return {
    stop: async () => {
      cleanup();
      return {
        transcript: `${finalTranscript} ${interimTranscript}`.trim(),
        audioBase64: buildAudioBase64(),
      };
    },
    abort: () => {
      try {
        recognition?.abort();
      } catch {
        // ignore
      }
      cleanup();
    },
  };
}
