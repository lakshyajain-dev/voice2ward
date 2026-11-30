import crypto from 'node:crypto';
import { Router, type Response } from 'express';
import { OAuth2Client } from 'google-auth-library';
import { isEndCallCommand } from '../../shared/endCallDetector';
import { DEMO_USER_ID, getDatabaseEngineInfo } from '../db/index';
import {
  appendGrievanceStatusEvent,
  createLocalUser,
  findGrievanceByIdForUser,
  findUserById,
  findUserByIdentifier,
  insertGrievanceWithLogs,
  listGrievancesByUser,
  toPublicUser,
  updateUserProfile,
  upsertGoogleUser,
} from '../db/repository';
import {
  hashPassword,
  isJwtSecretConfigured,
  requireAuth,
  signAuthToken,
  verifyPassword,
  type AuthenticatedRequest,
} from '../middleware/auth';
import { buildDispatchedGrievance, buildNextStatusEvent } from '../services/authorityGateway';
import {
  handleConversationTurn,
  type ConversationDraftState,
  type ConversationHistoryItem,
} from '../services/conversationService';
import { extractCivicGrievance, isGeminiConfigured } from '../services/geminiCivicAi';
import {
  DEPARTMENT_MAP,
  patchExtractedGrievance,
  type PatchField,
} from '../services/localCivicNlp';
import {
  isGoogleMapsConfigured,
  reverseGeocodeCoords,
  searchPlaces,
} from '../services/mapsService';
import {
  getTtsEngineStatus,
  synthesizeSpeech,
  TtsUnavailableError,
  type TtsLanguage,
  type VoiceGender,
} from '../services/ttsService';
import {
  INDIAN_CIVIC_DICTIONARY,
  isWisprConfigured,
  transcribeWithWisprFlow,
  WISPR_REST_ENDPOINT,
  WISPR_WS_ENDPOINT,
} from '../services/wisprProxy';
import type { CitizenLocation, ExtractionResult, GrievanceCategory } from '../types';

export const apiRouter = Router();

function getGoogleClientId(): string | null {
  const key = process.env.GOOGLE_CLIENT_ID?.trim();
  if (!key || key === 'your_google_oauth_web_client_id_here') {
    return null;
  }
  return key;
}

function looksLikeEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function looksLikePhone(value: string): boolean {
  const digits = value.replace(/\D/g, '');
  return digits.length >= 10 && digits.length <= 13;
}

// 1. Health Check
apiRouter.get('/health', (_req, res: Response) => {
  const dbInfo = getDatabaseEngineInfo();
  res.json({
    status: 'ok',
    service: 'Voice2Ward',
    database: dbInfo.label,
    timestamp: new Date().toISOString(),
  });
});

// 2. System Engine Status (Zero-Key Transparency)
apiRouter.get('/system/status', (_req, res: Response) => {
  const geminiReady = isGeminiConfigured();
  const wisprReady = isWisprConfigured();
  const mapsReady = isGoogleMapsConfigured();
  const jwtReady = isJwtSecretConfigured();
  const googleClientId = getGoogleClientId();
  const googleAuthReady = Boolean(googleClientId);
  const dbInfo = getDatabaseEngineInfo();

  res.json({
    zeroKeyReady: true,
    googleClientId,
    engines: {
      database: {
        configured: dbInfo.configured,
        activeEngine: dbInfo.label,
        badge: dbInfo.badge,
        mode: dbInfo.engine === 'postgresql' ? 'postgres' : 'sqlite',
      },
      ai: {
        configured: geminiReady,
        activeEngine: geminiReady ? 'Gemini API (gemini-4-hydrogen)' : 'Local Civic AI Engine',
        badge: geminiReady
          ? 'Gemini Civic AI Active'
          : 'Gemini API key not set — using Local Civic AI Engine',
      },
      voice: {
        configured: wisprReady,
        activeEngine: wisprReady
          ? 'Wispr Flow REST / WS API'
          : 'Native Flow / Browser Voice + Simulator',
        badge: wisprReady
          ? 'Wispr Flow API Active'
          : 'Wispr API key not set — using Native Flow / Browser Voice + Simulator',
        restEndpoint: WISPR_REST_ENDPOINT,
        wsEndpoint: WISPR_WS_ENDPOINT,
        dictionarySize: INDIAN_CIVIC_DICTIONARY.length,
      },
      tts: getTtsEngineStatus(),
      maps: {
        configured: mapsReady,
        activeEngine: mapsReady ? 'Google Maps + Geocoding' : 'OpenStreetMap + Leaflet + India Index',
        badge: mapsReady
          ? 'Google Maps Active'
          : 'Google Maps key not set — using OpenStreetMap',
      },
      googleAuth: {
        configured: googleAuthReady,
        activeEngine: googleAuthReady
          ? 'Google Identity Services OAuth'
          : 'Simulated Google OAuth (Keyless Demo)',
        badge: googleAuthReady
          ? 'Google OAuth Client Configured'
          : 'GOOGLE_CLIENT_ID not set — using simulated Google OAuth',
      },
      auth: {
        configured: jwtReady,
        activeEngine: jwtReady ? 'JWT (Configured Secret)' : 'JWT (Auto-Generated Runtime Secret)',
        badge: jwtReady
          ? 'JWT Secret Configured'
          : 'JWT secret auto-generated in memory',
      },
    },
  });
});

// 3. Auth — Register (Local SQL Account)
apiRouter.post('/auth/register', async (req, res: Response) => {
  try {
    const body = req.body as {
      identifier?: unknown;
      password?: unknown;
      confirmPassword?: unknown;
    };
    const rawIdentifier = typeof body.identifier === 'string' ? body.identifier.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const confirmPassword =
      typeof body.confirmPassword === 'string' ? body.confirmPassword : password;

    if (!rawIdentifier || (!looksLikeEmail(rawIdentifier) && !looksLikePhone(rawIdentifier))) {
      res
        .status(400)
        .json({ error: 'Please enter a valid 10-digit phone number or email address.' });
      return;
    }
    if (password.length < 6) {
      res.status(400).json({ error: 'Password must be at least 6 characters long.' });
      return;
    }
    if (password !== confirmPassword) {
      res.status(400).json({ error: 'Passwords do not match.' });
      return;
    }

    const existing = await findUserByIdentifier(rawIdentifier);
    if (existing) {
      res
        .status(409)
        .json({ error: 'An account with this phone number or email already exists.' });
      return;
    }

    const passwordHash = await hashPassword(password);
    const isEmail = looksLikeEmail(rawIdentifier);
    const newUser = await createLocalUser({
      email: isEmail ? rawIdentifier : null,
      phone: isEmail ? null : rawIdentifier,
      passwordHash,
    });

    const token = signAuthToken(newUser);
    res.status(201).json({
      token,
      user: toPublicUser(newUser),
      requiresOnboarding: true,
    });
  } catch (err) {
    console.error('[Voice2Ward] Register error:', err);
    res.status(500).json({ error: 'Could not create account right now. Please try again.' });
  }
});

// 4. Auth — Sign In (Local SQL Account)
apiRouter.post('/auth/login', async (req, res: Response) => {
  try {
    const body = req.body as { identifier?: unknown; password?: unknown };
    const rawIdentifier = typeof body.identifier === 'string' ? body.identifier.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!rawIdentifier || !password) {
      res.status(400).json({ error: 'Please enter both phone/email and password.' });
      return;
    }

    const user = await findUserByIdentifier(rawIdentifier);
    if (!user) {
      res
        .status(401)
        .json({ error: 'Invalid credentials. Please check your phone/email and password.' });
      return;
    }

    if (!user.passwordHash) {
      res.status(401).json({
        error: 'This account uses Sign in with Google. Please tap "Continue with Google".',
      });
      return;
    }

    const valid = await verifyPassword(password, user.passwordHash);
    if (!valid) {
      res
        .status(401)
        .json({ error: 'Invalid credentials. Please check your phone/email and password.' });
      return;
    }

    const token = signAuthToken(user);
    const requiresOnboarding = !user.profile.profileCompleted && !user.profile.profileSkipped;
    res.json({
      token,
      user: toPublicUser(user),
      requiresOnboarding,
    });
  } catch (err) {
    console.error('[Voice2Ward] Login error:', err);
    res.status(500).json({ error: 'Sign in failed. Please try again.' });
  }
});

// 5. Auth — Real Google Identity Services OAuth Token Verification
apiRouter.post('/auth/google', async (req, res: Response) => {
  try {
    const clientId = getGoogleClientId();
    if (!clientId) {
      res.status(400).json({
        error: 'GOOGLE_CLIENT_ID is not configured on the server. Use Keyless Google Demo Mode.',
      });
      return;
    }

    const body = req.body as { credential?: unknown };
    const credential = typeof body.credential === 'string' ? body.credential.trim() : '';
    if (!credential) {
      res.status(400).json({ error: 'Google ID token credential is required.' });
      return;
    }

    const client = new OAuth2Client(clientId);
    const ticket = await client.verifyIdToken({
      idToken: credential,
      audience: clientId,
    });
    const payload = ticket.getPayload();
    if (!payload || !payload.sub || !payload.email) {
      res.status(401).json({ error: 'Invalid Google identity token.' });
      return;
    }

    const { user } = await upsertGoogleUser({
      googleId: payload.sub,
      email: payload.email,
      fullName: payload.name || payload.email.split('@')[0],
      avatarUrl: payload.picture || null,
    });

    const token = signAuthToken(user);
    const requiresOnboarding = !user.profile.profileCompleted && !user.profile.profileSkipped;
    res.json({
      token,
      user: toPublicUser(user),
      requiresOnboarding,
    });
  } catch (err) {
    console.error('[Voice2Ward] Google OAuth verification error:', err);
    res.status(401).json({ error: 'Could not verify Google account token. Please try again.' });
  }
});

// 6. Auth — Keyless Google Demo OAuth (ONLY enabled when GOOGLE_CLIENT_ID is unset)
apiRouter.post('/auth/google-demo', async (req, res: Response) => {
  try {
    if (getGoogleClientId()) {
      res.status(403).json({
        error: 'Simulated Google OAuth is disabled when GOOGLE_CLIENT_ID is configured.',
      });
      return;
    }

    const body = req.body as { name?: unknown; email?: unknown; avatarUrl?: unknown };
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const avatarUrl =
      typeof body.avatarUrl === 'string' && body.avatarUrl.startsWith('https://')
        ? body.avatarUrl.slice(0, 300)
        : null;

    if (!email || !looksLikeEmail(email)) {
      res.status(400).json({ error: 'Please enter a valid Google email address.' });
      return;
    }
    if (!name || name.length < 2) {
      res.status(400).json({ error: 'Please enter your name for the Google account.' });
      return;
    }

    const deterministicGoogleId = `demo_google_${crypto
      .createHash('sha256')
      .update(email)
      .digest('hex')
      .slice(0, 20)}`;

    const { user } = await upsertGoogleUser({
      googleId: deterministicGoogleId,
      email,
      fullName: name.slice(0, 80),
      avatarUrl,
    });

    const token = signAuthToken(user);
    const requiresOnboarding = !user.profile.profileCompleted && !user.profile.profileSkipped;
    res.json({
      token,
      user: toPublicUser(user),
      requiresOnboarding,
    });
  } catch (err) {
    console.error('[Voice2Ward] Keyless Google demo login error:', err);
    res.status(500).json({ error: 'Could not complete Google Demo sign-in.' });
  }
});

// 7. Auth — One-Tap Demo Citizen Login
apiRouter.post('/auth/demo', async (_req, res: Response) => {
  try {
    const demoUser = await findUserById(DEMO_USER_ID);
    if (!demoUser) {
      res.status(500).json({ error: 'Demo Citizen account unavailable.' });
      return;
    }
    const token = signAuthToken(demoUser);
    res.json({
      token,
      user: toPublicUser(demoUser),
      requiresOnboarding: false,
    });
  } catch (err) {
    console.error('[Voice2Ward] Demo login error:', err);
    res.status(500).json({ error: 'Demo login failed.' });
  }
});

// 8. Profile — Get & Update / Skip
apiRouter.get('/profile', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  res.json({ user: toPublicUser(req.authUser!) });
});

apiRouter.put('/profile', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const body = req.body as {
      fullName?: unknown;
      age?: unknown;
      phone?: unknown;
      location?: CitizenLocation | null;
      profileSkipped?: unknown;
      profileCompleted?: unknown;
    };

    const patch: {
      fullName?: string;
      age?: number | null;
      phone?: string;
      location?: CitizenLocation | null;
      profileSkipped?: boolean;
      profileCompleted?: boolean;
    } = {};

    if (typeof body.fullName === 'string') {
      patch.fullName = body.fullName.trim().slice(0, 80);
    }
    if (body.age === null || body.age === '') {
      patch.age = null;
    } else if (
      typeof body.age === 'number' &&
      Number.isFinite(body.age) &&
      body.age >= 1 &&
      body.age <= 120
    ) {
      patch.age = Math.round(body.age);
    } else if (typeof body.age === 'string' && /^\d{1,3}$/.test(body.age.trim())) {
      const parsedAge = Number(body.age.trim());
      if (parsedAge >= 1 && parsedAge <= 120) patch.age = parsedAge;
    }
    if (typeof body.phone === 'string') {
      patch.phone = body.phone.trim().slice(0, 24);
    }
    if (body.location === null) {
      patch.location = null;
    } else if (body.location && typeof body.location === 'object') {
      const loc = body.location;
      const coords =
        loc.coordinates &&
        typeof loc.coordinates.lat === 'number' &&
        typeof loc.coordinates.lng === 'number' &&
        loc.coordinates.lat >= -90 &&
        loc.coordinates.lat <= 90 &&
        loc.coordinates.lng >= -180 &&
        loc.coordinates.lng <= 180
          ? {
              lat: Number(loc.coordinates.lat.toFixed(6)),
              lng: Number(loc.coordinates.lng.toFixed(6)),
            }
          : undefined;
      patch.location = {
        formattedAddress: String(loc.formattedAddress || '').trim().slice(0, 220),
        ward: String(loc.ward || '').trim().slice(0, 80),
        locality: String(loc.locality || '').trim().slice(0, 120),
        city: String(loc.city || '').trim().slice(0, 80),
        state: loc.state ? String(loc.state).trim().slice(0, 80) : undefined,
        pincode: String(loc.pincode || '').trim().slice(0, 12),
        coordinates: coords,
        source: loc.source || 'map',
      };
    }
    if (typeof body.profileSkipped === 'boolean') {
      patch.profileSkipped = body.profileSkipped;
    }
    if (typeof body.profileCompleted === 'boolean') {
      patch.profileCompleted = body.profileCompleted;
    }

    const updatedUser = await updateUserProfile(req.authUser!.id, patch);
    if (!updatedUser) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    res.json({ user: toPublicUser(updatedUser) });
  } catch (err) {
    console.error('[Voice2Ward] Profile update error:', err);
    res.status(500).json({ error: 'Could not save citizen profile.' });
  }
});

// 9. Maps — Place / City Search Proxy (Google Maps if configured, else OSM Nominatim / Photon + 40+ Indian Cities Index)
apiRouter.get('/maps/search', async (req, res: Response) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const data = await searchPlaces(q);
    res.json(data);
  } catch (err) {
    console.error('[Voice2Ward] Maps search error:', err);
    res.status(500).json({ error: 'Could not search places right now.' });
  }
});

// 10. Maps — Reverse Geocode Proxy (/api/maps/reverse & legacy /api/geocode/reverse)
async function handleReverseGeocode(req: { query: Record<string, unknown> }, res: Response) {
  const lat = Number(req.query.lat);
  const lon = Number(req.query.lon ?? req.query.lng);

  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    lat < -90 ||
    lat > 90 ||
    lon < -180 ||
    lon > 180
  ) {
    res.status(400).json({ error: 'Valid numeric lat and lon query parameters are required.' });
    return;
  }

  try {
    const result = await reverseGeocodeCoords(lat, lon);
    res.json(result);
  } catch (err) {
    console.error('[Voice2Ward] Reverse geocode error:', err);
    res.status(500).json({ error: 'Could not resolve coordinates right now.' });
  }
}

apiRouter.get('/maps/reverse', (req, res) => void handleReverseGeocode(req, res));
apiRouter.get('/geocode/reverse', (req, res) => void handleReverseGeocode(req, res));

// 11. Voice — Wispr Flow REST Proxy
apiRouter.post(
  '/voice/wispr-transcribe',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    const body = req.body as { audioBase64?: unknown; language?: unknown };
    const audioBase64 = typeof body.audioBase64 === 'string' ? body.audioBase64 : '';
    const language: 'hi' | 'en' = body.language === 'en' ? 'en' : 'hi';

    if (!audioBase64) {
      res
        .status(400)
        .json({ error: 'Base64-encoded 16kHz 16-bit PCM WAV audio is required.' });
      return;
    }

    const result = await transcribeWithWisprFlow({ audioBase64, language });
    res.json(result);
  },
);

// 12. AI Extraction (Gemini API with automatic Local Civic NLP fallback)
apiRouter.post('/ai/extract', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const body = req.body as {
      transcript?: unknown;
      overrideLocation?: {
        formattedAddress?: string;
        ward?: string;
        landmark?: string;
        coordinates?: { lat: number; lng: number } | null;
      } | null;
      categoryHint?: unknown;
    };

    const transcript = typeof body.transcript === 'string' ? body.transcript.trim() : '';
    if (!transcript) {
      res.status(400).json({ error: 'Spoken transcript text is required.' });
      return;
    }

    const validCategories = Object.keys(DEPARTMENT_MAP) as GrievanceCategory[];
    const categoryHint =
      typeof body.categoryHint === 'string' &&
      validCategories.includes(body.categoryHint as GrievanceCategory)
        ? (body.categoryHint as GrievanceCategory)
        : undefined;

    const extracted = await extractCivicGrievance({
      transcript,
      profile: req.authUser!.profile,
      overrideLocation: body.overrideLocation ?? null,
      categoryHint,
    });

    res.json(extracted);
  } catch (err) {
    console.error('[Voice2Ward] Extraction error:', err);
    res.status(500).json({ error: 'Could not extract structured complaint.' });
  }
});

// 13. Partial Field Voice/Text Patch (Without Wiping Existing Fields)
apiRouter.post('/ai/patch', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const body = req.body as {
    current?: ExtractionResult;
    field?: unknown;
    value?: unknown;
    coordinates?: { lat: number; lng: number } | null;
  };

  const validFields: PatchField[] = ['location', 'problem', 'name'];
  if (
    !body.current ||
    typeof body.field !== 'string' ||
    !validFields.includes(body.field as PatchField)
  ) {
    res.status(400).json({
      error: 'Current draft and valid patch field (location, problem, or name) are required.',
    });
    return;
  }

  const value = typeof body.value === 'string' ? body.value.trim() : '';
  if (!value) {
    res.status(400).json({ error: 'Updated value is required.' });
    return;
  }

  const patched = patchExtractedGrievance(
    body.current,
    body.field as PatchField,
    value,
    body.coordinates ?? null,
  );
  res.json(patched);
});

// 13b. Natural Neural Hindi / Indian-English TTS (Tier 1 msedge-tts with clean 503 fallback)
apiRouter.post('/tts/speak', async (req, res: Response) => {
  try {
    const body = req.body as {
      text?: unknown;
      lang?: unknown;
      voiceGender?: unknown;
      rate?: unknown;
    };

    const text = typeof body.text === 'string' ? body.text.trim() : '';
    if (!text) {
      res.status(400).json({ error: 'Text is required for speech synthesis.' });
      return;
    }
    if (text.length > 1200) {
      res.status(400).json({ error: 'Text exceeds maximum length for speech synthesis.' });
      return;
    }

    const lang: TtsLanguage = body.lang === 'en' ? 'en' : 'hi';
    const voiceGender: VoiceGender = body.voiceGender === 'male' ? 'male' : 'female';
    const rate = typeof body.rate === 'number' ? body.rate : undefined;

    const result = await synthesizeSpeech({ text, lang, voiceGender, rate });
    res.setHeader('Content-Type', result.contentType);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Voice2Ward-Voice', result.voice);
    res.setHeader('X-Voice2Ward-TTS-Tier', result.tier);
    res.setHeader('X-Voice2Ward-TTS-Cached', result.cached ? '1' : '0');
    res.send(result.audioBuffer);
  } catch (err) {
    if (err instanceof TtsUnavailableError) {
      res.status(503).json({
        fallback: true,
        error: 'Neural Hindi TTS temporarily unreachable; switching to browser Devanagari voice.',
      });
      return;
    }
    res.status(503).json({
      fallback: true,
      error: 'Speech synthesis unavailable; using browser fallback.',
    });
  }
});

// 13c. Stateful Human-to-Human Action-Executing Conversation Turn ("Voice2Ward Saathi")
apiRouter.post(
  '/conversation/turn',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const body = req.body as {
        userMessage?: unknown;
        language?: unknown;
        draftComplaint?: ConversationDraftState | null;
        conversationHistory?: ConversationHistoryItem[];
        overrideLocation?: {
          formattedAddress?: string;
          ward?: string;
          landmark?: string;
          coordinates?: { lat: number; lng: number } | null;
        } | null;
        gpsJustResolved?: unknown;
        lastDispatchedGrievance?: {
          trackingId: string;
          department: string;
          location: string;
        } | null;
      };

      const userMessage = typeof body.userMessage === 'string' ? body.userMessage.trim() : '';
      const language: 'hi' | 'en' = body.language === 'en' ? 'en' : 'hi';
      const gpsJustResolved = body.gpsJustResolved === true;

      if (!userMessage && !body.overrideLocation?.formattedAddress) {
        res.status(400).json({ error: 'Spoken message or location update is required.' });
        return;
      }

      // Highest-priority hang-up check before any DB lookup or task execution
      if (userMessage && isEndCallCommand(userMessage)) {
        const endResponse = await handleConversationTurn({
          userMessage,
          language,
          draftComplaint: null,
          conversationHistory: [],
          userProfile: req.authUser!.profile,
          recentGrievances: [],
          overrideLocation: null,
          gpsJustResolved: false,
          lastDispatchedGrievance: null,
        });
        res.json(endResponse);
        return;
      }

      const recentGrievances = await listGrievancesByUser(req.authUser!.id);

      const response = await handleConversationTurn({
        userMessage,
        language,
        draftComplaint: body.draftComplaint ?? null,
        conversationHistory: Array.isArray(body.conversationHistory)
          ? body.conversationHistory.slice(-12)
          : [],
        userProfile: req.authUser!.profile,
        recentGrievances,
        overrideLocation: body.overrideLocation ?? null,
        gpsJustResolved,
        lastDispatchedGrievance: body.lastDispatchedGrievance ?? null,
      });

      res.json(response);
    } catch (err) {
      console.error('[Voice2Ward] Conversation turn error:', err);
      res.status(500).json({ error: 'Could not process conversation turn right now.' });
    }
  },
);

// 14. Grievance Direct Dispatch & SQL Persistence
apiRouter.post(
  '/grievance/submit',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const body = req.body as {
        extraction?: ExtractionResult;
        voiceTierUsed?: unknown;
        permissionConfirmed?: unknown;
      };

      if (body.permissionConfirmed !== true) {
        res.status(400).json({
          error:
            'Explicit citizen confirmation is required before dispatching to the municipal authority.',
        });
        return;
      }

      if (!body.extraction || !body.extraction.cleaned_summary_en || !body.extraction.location) {
        res.status(400).json({
          error: 'Complete complaint details including location are required before dispatch.',
        });
        return;
      }

      const voiceTierUsed =
        typeof body.voiceTierUsed === 'string' && body.voiceTierUsed.trim()
          ? body.voiceTierUsed.trim()
          : 'Voice2Ward Voice Engine';

      const record = buildDispatchedGrievance({
        userId: req.authUser!.id,
        extraction: body.extraction,
        voiceTierUsed,
      });

      const saved = await insertGrievanceWithLogs(record);

      res.status(201).json({
        grievance: saved,
        message: `Dispatched to ${saved.department} with Tracking ID ${saved.trackingId}.`,
      });
    } catch (err) {
      console.error('[Voice2Ward] Submit error:', err);
      res.status(500).json({ error: 'Could not dispatch complaint to authority gateway.' });
    }
  },
);

// 15. List User's Grievances (from SQL)
apiRouter.get('/grievances', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userGrievances = await listGrievancesByUser(req.authUser!.id);
    res.json({ grievances: userGrievances });
  } catch (err) {
    console.error('[Voice2Ward] List grievances error:', err);
    res.status(500).json({ error: 'Could not load complaint history.' });
  }
});

// 16. Advance Grievance Status (Persisted to SQL grievance_status_events)
apiRouter.post(
  '/grievances/:id/advance-status',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const id = String(req.params.id || '');
      const userId = req.authUser!.id;

      const existing = await findGrievanceByIdForUser(id, userId);
      if (!existing) {
        res.status(404).json({ error: 'Complaint not found for this account.' });
        return;
      }

      const nextEvent = buildNextStatusEvent(existing);
      if (!nextEvent) {
        res.json({ grievance: existing, advanced: false });
        return;
      }

      const updated = await appendGrievanceStatusEvent(id, userId, nextEvent);
      res.json({
        grievance: updated ?? existing,
        advanced: true,
      });
    } catch (err) {
      console.error('[Voice2Ward] Advance status error:', err);
      res.status(500).json({ error: 'Could not advance complaint status.' });
    }
  },
);
