import type {
  AppLanguage,
  CitizenLocation,
  ConversationDraftState,
  ConversationTurnResponse,
  ExtractionResult,
  GpsCoordinates,
  GrievanceCategory,
  GrievanceRecord,
  PlaceSearchResult,
  PublicUser,
  SystemEngineStatus,
  VoiceGender,
} from '../types';

// Auth token is held strictly in JS memory (never written to localStorage/sessionStorage)
let authToken: string | null = null;

export function setAuthToken(token: string | null): void {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }

  const res = await fetch(url, { ...options, headers });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export interface AuthResponse {
  token: string;
  user: PublicUser;
  requiresOnboarding: boolean;
}

export const api = {
  getSystemStatus: () => apiFetch<SystemEngineStatus>('/api/system/status'),

  register: (payload: { identifier: string; password: string; confirmPassword: string }) =>
    apiFetch<AuthResponse>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  login: (payload: { identifier: string; password: string }) =>
    apiFetch<AuthResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  googleLogin: (credential: string) =>
    apiFetch<AuthResponse>('/api/auth/google', {
      method: 'POST',
      body: JSON.stringify({ credential }),
    }),

  googleDemoLogin: (payload: { name: string; email: string; avatarUrl?: string | null }) =>
    apiFetch<AuthResponse>('/api/auth/google-demo', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  demoLogin: () =>
    apiFetch<AuthResponse>('/api/auth/demo', {
      method: 'POST',
    }),

  getProfile: () => apiFetch<{ user: PublicUser }>('/api/profile'),

  updateProfile: (payload: {
    fullName?: string;
    age?: number | string | null;
    phone?: string;
    location?: CitizenLocation | null;
    profileSkipped?: boolean;
    profileCompleted?: boolean;
  }) =>
    apiFetch<{ user: PublicUser }>('/api/profile', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  searchMaps: (query: string) =>
    apiFetch<{ provider: string; notice: string; results: PlaceSearchResult[] }>(
      `/api/maps/search?q=${encodeURIComponent(query)}`,
    ),

  reverseGeocode: (lat: number, lon: number, signal?: AbortSignal) =>
    apiFetch<{ provider: string; notice: string; location: CitizenLocation }>(
      `/api/maps/reverse?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}`,
      { signal },
    ),

  wisprTranscribe: (audioBase64: string, language: 'hi' | 'en', signal?: AbortSignal) =>
    apiFetch<{
      ok: boolean;
      fallback: boolean;
      transcript?: string;
      engine: 'wispr-flow-api' | 'browser-native-fallback';
      notice: string;
    }>('/api/voice/wispr-transcribe', {
      method: 'POST',
      body: JSON.stringify({ audioBase64, language }),
      signal,
    }),

  extractGrievance: (payload: {
    transcript: string;
    overrideLocation?: {
      formattedAddress?: string;
      ward?: string;
      landmark?: string;
      coordinates?: GpsCoordinates | null;
    } | null;
    categoryHint?: GrievanceCategory;
  }) =>
    apiFetch<ExtractionResult>('/api/ai/extract', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  patchGrievance: (payload: {
    current: ExtractionResult;
    field: 'location' | 'problem' | 'name';
    value: string;
    coordinates?: GpsCoordinates | null;
  }) =>
    apiFetch<ExtractionResult>('/api/ai/patch', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  submitGrievance: (
    payload: {
      extraction: ExtractionResult;
      voiceTierUsed: string;
      permissionConfirmed: boolean;
    },
    signal?: AbortSignal,
  ) =>
    apiFetch<{ grievance: GrievanceRecord; message: string }>('/api/grievance/submit', {
      method: 'POST',
      body: JSON.stringify(payload),
      signal,
    }),

  getGrievances: () => apiFetch<{ grievances: GrievanceRecord[] }>('/api/grievances'),

  advanceGrievanceStatus: (id: string) =>
    apiFetch<{ grievance: GrievanceRecord; advanced: boolean }>(
      `/api/grievances/${encodeURIComponent(id)}/advance-status`,
      { method: 'POST' },
    ),

  conversationTurn: (
    payload: {
      userMessage: string;
      language: AppLanguage;
      draftComplaint?: ConversationDraftState | null;
      conversationHistory?: Array<{ role: 'user' | 'assistant'; text: string }>;
      overrideLocation?: {
        formattedAddress?: string;
        ward?: string;
        landmark?: string;
        coordinates?: GpsCoordinates | null;
      } | null;
      gpsJustResolved?: boolean;
      lastDispatchedGrievance?: {
        trackingId: string;
        department: string;
        location: string;
      } | null;
    },
    signal?: AbortSignal,
  ) =>
    apiFetch<ConversationTurnResponse>('/api/conversation/turn', {
      method: 'POST',
      body: JSON.stringify(payload),
      signal,
    }),

  /**
   * Requests Tier 1 Neural Hindi/Indian-English MP3 audio from /api/tts/speak.
   * Silently returns null on 503/timeout/network failure so the client seamlessly
   * falls back to Tier 3 Browser Devanagari speechSynthesis without showing errors.
   */
  fetchTtsAudio: async (
    payload: {
      text: string;
      lang: AppLanguage;
      voiceGender?: VoiceGender;
      rate?: number;
    },
    signal?: AbortSignal,
  ): Promise<{ blob: Blob; voice: string; tier: string } | null> => {
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (authToken) {
        headers.Authorization = `Bearer ${authToken}`;
      }
      const res = await fetch('/api/tts/speak', {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        signal,
      });
      if (!res.ok) return null;
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('audio')) return null;
      const blob = await res.blob();
      if (blob.size < 128) return null;
      return {
        blob,
        voice: res.headers.get('x-voice2ward-voice') || 'hi-IN-SwaraNeural',
        tier: res.headers.get('x-voice2ward-tts-tier') || 'msedge-neural',
      };
    } catch {
      return null;
    }
  },
};
