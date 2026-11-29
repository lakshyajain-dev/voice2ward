export const WISPR_REST_ENDPOINT = 'https://platform-api.wisprflow.ai/api/v1/dash/api';
export const WISPR_WS_ENDPOINT = 'wss://platform-api.wisprflow.ai/api/v1/dash/ws';

export const INDIAN_CIVIC_DICTIONARY = [
  'Jal Board',
  'DISCOM',
  'Municipal Corporation',
  'PWD',
  'Sector 5',
  'Mandir wali gali',
  'Ward 12',
  'nali',
  'khamba',
  'kachra',
  'transformer',
  'paani',
  'bijli',
  'sadak',
  'gaddha',
];

export function isWisprConfigured(): boolean {
  const key = process.env.WISPR_API_KEY?.trim();
  return Boolean(key && key !== 'your_wispr_flow_api_key_here');
}

export interface WisprTranscribeInput {
  audioBase64: string;
  language: 'hi' | 'en';
}

export interface WisprTranscribeResponse {
  ok: boolean;
  fallback: boolean;
  transcript?: string;
  engine: 'wispr-flow-api' | 'browser-native-fallback';
  notice: string;
  requestMeta: {
    endpoint: string;
    language: [string];
    contextAppType: 'email';
    dictionaryTermsCount: number;
  };
}

export async function transcribeWithWisprFlow(
  input: WisprTranscribeInput,
): Promise<WisprTranscribeResponse> {
  const langCode = input.language === 'en' ? 'en' : 'hi';
  const requestMeta = {
    endpoint: WISPR_REST_ENDPOINT,
    language: [langCode] as [string],
    contextAppType: 'email' as const,
    dictionaryTermsCount: INDIAN_CIVIC_DICTIONARY.length,
  };

  if (!isWisprConfigured()) {
    return {
      ok: false,
      fallback: true,
      engine: 'browser-native-fallback',
      notice: 'Wispr API key not set — using Native Flow / Browser Voice + Simulator',
      requestMeta,
    };
  }

  const payload = {
    audio: input.audioBase64,
    language: [langCode],
    context: {
      app: {
        name: 'Voice2Ward',
        type: 'email',
      },
      dictionary_context: INDIAN_CIVIC_DICTIONARY,
      textbox_contents: {
        before_text: 'Citizen Municipal Grievance: ',
        selected_text: '',
        after_text: '',
      },
    },
  };

  try {
    const response = await fetch(WISPR_REST_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.WISPR_API_KEY!.trim()}`,
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      return {
        ok: false,
        fallback: true,
        engine: 'browser-native-fallback',
        notice: `Wispr Flow API returned HTTP ${response.status} — switched to Native Flow / Browser Voice`,
        requestMeta,
      };
    }

    const data = (await response.json()) as { text?: string; transcript?: string };
    const transcript = (data.text || data.transcript || '').trim();
    if (!transcript) {
      return {
        ok: false,
        fallback: true,
        engine: 'browser-native-fallback',
        notice: 'No speech detected by Wispr Flow API — please speak again or use Native Dictation',
        requestMeta,
      };
    }

    return {
      ok: true,
      fallback: false,
      transcript,
      engine: 'wispr-flow-api',
      notice: 'Transcribed via Wispr Flow REST API (16kHz 16-bit PCM WAV)',
      requestMeta,
    };
  } catch {
    return {
      ok: false,
      fallback: true,
      engine: 'browser-native-fallback',
      notice: 'Wispr Flow API unreachable — switched to Native Flow / Browser Voice',
      requestMeta,
    };
  }
}
