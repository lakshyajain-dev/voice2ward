import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type { CitizenProfile, ExtractionResult, GpsCoordinates, GrievanceCategory } from '../types';
import {
  buildFormalLetters,
  classifyCivicCategory,
  DEPARTMENT_MAP,
  extractGrievanceLocally,
} from './localCivicNlp';

// Circuit breaker: if the configured key is rejected as invalid by Gemini, stop retrying it
// and seamlessly stay on the Local Civic AI Engine (zero-key mode) for instant responses.
let geminiKeyRejected = false;
let rejectedKeyValue: string | null = null;
let cachedClient: GoogleGenAI | null = null;
let cachedKeyValue: string | null = null;

function getRawGeminiKey(): string {
  return (process.env.GEMINI_API_KEY || '').trim();
}

function looksLikePlaceholderKey(key: string): boolean {
  if (!key || key.length < 20) return true;
  const lower = key.toLowerCase();
  return (
    lower.includes('your_') ||
    lower.includes('my_gemini') ||
    lower.includes('placeholder') ||
    lower === 'undefined' ||
    lower === 'null' ||
    lower === 'none'
  );
}

export function isGeminiConfigured(): boolean {
  const key = getRawGeminiKey();
  if (looksLikePlaceholderKey(key)) return false;
  if (geminiKeyRejected && rejectedKeyValue === key) return false;
  return true;
}

function getGeminiClient(): GoogleGenAI | null {
  if (!isGeminiConfigured()) return null;
  const key = getRawGeminiKey();
  if (!cachedClient || cachedKeyValue !== key) {
    cachedClient = new GoogleGenAI({
      apiKey: key,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    cachedKeyValue = key;
  }
  return cachedClient;
}

function isInvalidApiKeyError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return (
    msg.includes('API_KEY_INVALID') ||
    msg.includes('API key not valid') ||
    msg.includes('INVALID_ARGUMENT') ||
    msg.includes('API key expired') ||
    msg.includes('PERMISSION_DENIED')
  );
}

export interface AiExtractionParams {
  transcript: string;
  profile?: CitizenProfile | null;
  overrideLocation?: {
    formattedAddress?: string;
    ward?: string;
    landmark?: string;
    coordinates?: GpsCoordinates | null;
  } | null;
  categoryHint?: GrievanceCategory;
}

export async function extractCivicGrievance(params: AiExtractionParams): Promise<ExtractionResult> {
  // Always compute baseline local extraction first for reliable fallback & metadata
  const localBaseline = extractGrievanceLocally(params);
  if (localBaseline.needs_clarification) {
    return localBaseline;
  }

  const ai = getGeminiClient();
  if (!ai) {
    return localBaseline;
  }

  try {
    const profileContext = params.profile
      ? `Saved citizen profile: name="${params.profile.fullName || ''}", phone="${params.profile.phone || ''}", address="${params.profile.location?.formattedAddress || ''}", ward="${params.profile.location?.ward || ''}".`
      : 'No saved citizen profile (user skipped onboarding).';

    const overrideLocContext = params.overrideLocation?.formattedAddress
      ? `Explicit GPS/Map Location selected by user: "${params.overrideLocation.formattedAddress}", ward="${params.overrideLocation.ward || ''}".`
      : 'No explicit GPS override provided.';

    const generatePromise = ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Citizen spoken transcript: "${params.transcript}"
${profileContext}
${overrideLocContext}
${params.categoryHint ? `Category hint selected by user: ${params.categoryHint}` : ''}

Task:
1. Clean Indian conversational fillers (arre, bhaiya, uhh, matlab) and resolve mid-sentence self-corrections (e.g. "Sector 4... nahi nahi, Sector 5" -> keep ONLY "Sector 5").
2. Extract structured civic complaint fields. If NO location is present in speech AND no saved profile address AND no GPS override exists, set location_missing to true and location to "".
3. Scrub angry/frustrated language into polite, formal Indian municipal letters in BOTH English and Devanagari Hindi.
4. Classify accurately into one of: "Water Supply", "Electricity", "Sanitation & Waste", "Streetlights", "Roads & Potholes", "Drainage & Sewer", or "General Civic Issue". NEVER default non-water complaints to "Water Supply"; use "General Civic Issue" for stray animals, noise, parks, fallen trees, encroachment, or other civic issues while preserving the citizen's exact description.`,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        systemInstruction:
          'You are Voice2Ward Civic AI for Indian municipal grievances. Return strictly valid JSON matching the schema.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            cleaned_transcript: { type: Type.STRING },
            cleanup_notes: { type: Type.ARRAY, items: { type: Type.STRING } },
            citizen_name: { type: Type.STRING },
            citizen_phone: { type: Type.STRING },
            category: { type: Type.STRING },
            location: { type: Type.STRING },
            ward: { type: Type.STRING },
            landmark: { type: Type.STRING },
            location_missing: { type: Type.BOOLEAN },
            duration: { type: Type.STRING },
            urgency: { type: Type.STRING },
            cleaned_summary_en: { type: Type.STRING },
            cleaned_summary_hi: { type: Type.STRING },
            formal_letter_en: { type: Type.STRING },
            formal_letter_hi: { type: Type.STRING },
          },
          required: [
            'cleaned_transcript',
            'citizen_name',
            'category',
            'location',
            'location_missing',
            'urgency',
            'cleaned_summary_en',
            'cleaned_summary_hi',
            'formal_letter_en',
            'formal_letter_hi',
          ],
        },
      },
    });

    const timeoutPromise = new Promise<never>((_, reject) => {
      setTimeout(() => reject(new Error('Gemini extraction timeout')), 8500);
    });

    const response = await Promise.race([generatePromise, timeoutPromise]);

    const rawText = (response.text ?? '').trim();
    if (!rawText) return localBaseline;
    const parsed = JSON.parse(rawText) as Partial<ExtractionResult>;

    const validCategories = Object.keys(DEPARTMENT_MAP) as GrievanceCategory[];
    const keywordMatch = classifyCivicCategory(params.transcript);
    let category: GrievanceCategory =
      parsed.category && validCategories.includes(parsed.category as GrievanceCategory)
        ? (parsed.category as GrievanceCategory)
        : localBaseline.category;

    // Never allow Water Supply unless explicit water keywords actually appear in the transcript
    if (category === 'Water Supply' && keywordMatch.category !== 'Water Supply') {
      category = localBaseline.category;
    }
    // If explicit non-water civic keywords were detected locally, trust them over a conflicting guess
    if (keywordMatch.category && keywordMatch.score > 0 && category !== keywordMatch.category) {
      category = keywordMatch.category;
    }

    const routing = DEPARTMENT_MAP[category] ?? DEPARTMENT_MAP['General Civic Issue'];
    const urgency =
      parsed.urgency === 'Low' || parsed.urgency === 'Medium' || parsed.urgency === 'High'
        ? parsed.urgency
        : localBaseline.urgency;

    const finalLocation = (parsed.location ?? localBaseline.location).trim();
    const locationMissing =
      typeof parsed.location_missing === 'boolean'
        ? parsed.location_missing && finalLocation.length === 0
        : finalLocation.length === 0;

    const cleanedTranscript = parsed.cleaned_transcript || localBaseline.cleaned_transcript;
    const summaryEn = parsed.cleaned_summary_en || localBaseline.cleaned_summary_en;
    const summaryHi = parsed.cleaned_summary_hi || localBaseline.cleaned_summary_hi;
    const citizenName = parsed.citizen_name?.trim() || localBaseline.citizen_name;
    const citizenPhone = parsed.citizen_phone?.trim() || localBaseline.citizen_phone;
    const ward = parsed.ward?.trim() || localBaseline.ward;
    const landmark = parsed.landmark?.trim() || localBaseline.landmark;
    const duration = parsed.duration?.trim() || localBaseline.duration;

    // Ensure formal letters always reflect the active department & issue_description
    const categoryOverridden = parsed.category !== category;
    const dynamicLetters = buildFormalLetters({
      citizenName,
      citizenPhone,
      category,
      department: routing.department,
      issueDescription: cleanedTranscript,
      location: finalLocation,
      ward,
      landmark,
      duration,
      urgency,
      summaryEn,
      summaryHi,
      gpsCoordinates: localBaseline.gps_coordinates,
    });

    const formalLetterEn =
      !categoryOverridden &&
      parsed.formal_letter_en &&
      parsed.formal_letter_en.includes(routing.department)
        ? parsed.formal_letter_en
        : dynamicLetters.formalLetterEn;
    const formalLetterHi =
      !categoryOverridden && parsed.formal_letter_hi
        ? parsed.formal_letter_hi
        : dynamicLetters.formalLetterHi;

    return {
      ...localBaseline,
      cleaned_transcript: cleanedTranscript,
      cleanup_notes:
        Array.isArray(parsed.cleanup_notes) && parsed.cleanup_notes.length > 0
          ? parsed.cleanup_notes
          : localBaseline.cleanup_notes,
      citizen_name: citizenName,
      citizen_phone: citizenPhone,
      category,
      department: routing.department,
      authority_endpoint: routing.authorityEndpoint,
      location: finalLocation,
      ward,
      landmark,
      location_missing: locationMissing,
      duration,
      urgency,
      cleaned_summary_en: summaryEn,
      cleaned_summary_hi: summaryHi,
      formal_letter_en: formalLetterEn,
      formal_letter_hi: formalLetterHi,
      engine_used: 'gemini-api',
      engine_notice: 'Powered by Gemini Civic AI (gemini-4-hydrogen)',
    };
  } catch (err) {
    if (isInvalidApiKeyError(err)) {
      const currentKey = getRawGeminiKey();
      if (!geminiKeyRejected || rejectedKeyValue !== currentKey) {
        geminiKeyRejected = true;
        rejectedKeyValue = currentKey;
        cachedClient = null;
        cachedKeyValue = null;
        console.info(
          '[Voice2Ward] Gemini API key is not active — switched automatically to Local Civic AI Engine.',
        );
      }
    } else {
      console.info(
        '[Voice2Ward] Gemini API temporarily unreachable — using Local Civic AI Engine.',
      );
    }

    return {
      ...localBaseline,
      engine_used: 'local-civic-nlp',
      engine_notice: 'Gemini API key not set — using Local Civic AI Engine',
    };
  }
}
