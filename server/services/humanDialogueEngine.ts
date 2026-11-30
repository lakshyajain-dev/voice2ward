import crypto from 'node:crypto';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { isEndCallCommand } from '../../shared/endCallDetector';
import type {
  CitizenProfile,
  ExtractionResult,
  GpsCoordinates,
  GrievanceCategory,
  GrievanceRecord,
  UrgencyLevel,
} from '../types';
import { extractCivicGrievance, isGeminiConfigured } from './geminiCivicAi';
import {
  buildFormalLetters,
  classifyCivicCategory,
  cleanIndianCivicTranscript,
  DEPARTMENT_MAP,
  extractLocationFromSpeech,
  extractNameFromSpeech,
  patchExtractedGrievance,
} from './localCivicNlp';
import { searchPlaces } from './mapsService';
import { formatTrackingIdForSpeech } from './ttsService';

export type DialogueEmotion =
  | 'empathetic'
  | 'helpful'
  | 'confirming'
  | 'celebrating'
  | 'clarifying';

export type UiActionType =
  | 'NONE'
  | 'END_CALL'
  | 'REQUEST_GPS'
  | 'SEARCH_MAP'
  | 'OPEN_REVIEW_CARD'
  | 'DISPATCH_COMPLAINT'
  | 'SHOW_HISTORY'
  | 'DOWNLOAD_PDF'
  | 'CHANGE_THEME';

export type ConversationStage =
  | 'greeting'
  | 'gathering_issue'
  | 'gathering_location'
  | 'confirming_gps_location'
  | 'gathering_name'
  | 'confirming_dispatch'
  | 'post_dispatch_offer_pdf'
  | 'editing'
  | 'status_lookup';

export type DialogueExpectation =
  | 'issue'
  | 'location'
  | 'gps_confirm'
  | 'name'
  | 'confirmation'
  | 'post_dispatch'
  | 'edit_field'
  | 'idle';

export interface ConversationQuickReply {
  labelHi: string;
  labelEn: string;
  text: string;
  action?: 'gps' | 'map' | 'send' | 'end' | 'speak_reply' | 'download_pdf';
}

export interface DraftUpdatesSnapshot {
  citizen_name?: string;
  category?: GrievanceCategory | null;
  department?: string | null;
  issue_description?: string | null;
  location?: string;
  ward?: string;
  landmark?: string;
  duration?: string;
  urgency?: UrgencyLevel;
  gps_coordinates?: GpsCoordinates | null;
}

export interface UiActionCommand {
  type: UiActionType;
  payload?: Record<string, unknown>;
}

export interface ConversationDraftState {
  stage?: ConversationStage;
  category?: GrievanceCategory | null;
  department?: string | null;
  issue_description?: string | null;
  issueTranscript: string;
  locationText?: string;
  ward?: string;
  landmark?: string;
  coordinates?: GpsCoordinates | null;
  pendingGpsLocation?: {
    formattedAddress: string;
    ward?: string;
    landmark?: string;
    coordinates?: GpsCoordinates | null;
  } | null;
  citizenName?: string;
  nameSkipped?: boolean;
  urgencyOverride?: UrgencyLevel | null;
  categoryHint?: GrievanceCategory;
  expects: DialogueExpectation;
  pendingEditField?: 'location' | 'name' | 'problem' | null;
  extraction?: ExtractionResult | null;
  lastDispatchedTrackingId?: string | null;
  completedActions?: string[];
}

export function createEmptyDraft(
  stage: ConversationStage = 'greeting',
  expects: DialogueExpectation = 'issue',
): ConversationDraftState {
  return {
    stage,
    category: null,
    department: null,
    issue_description: null,
    issueTranscript: '',
    expects,
    categoryHint: undefined,
    extraction: null,
    completedActions: [],
  };
}

export interface ConversationHistoryItem {
  role: 'user' | 'assistant';
  text: string;
}

export interface HumanConversationInput {
  userMessage: string;
  language: 'hi' | 'en';
  draftComplaint?: ConversationDraftState | null;
  conversationHistory?: ConversationHistoryItem[];
  userProfile?: CitizenProfile | null;
  recentGrievances?: GrievanceRecord[];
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
}

export interface HumanConversationResponse {
  // Primary Human-to-Human Conversational Contract
  turn_id: string;
  spoken_reply: string;
  display_reply: string;
  emotion: DialogueEmotion;
  stage: ConversationStage;
  draft_updates: DraftUpdatesSnapshot;
  ui_action: UiActionCommand;
  is_ready_to_confirm: boolean;
  suggested_human_replies: string[];

  // Structured state + backward compatibility
  intent: string;
  expects: DialogueExpectation;
  reply_display_hi: string;
  reply_spoken_hi: string;
  reply_display_en: string;
  reply_spoken_en: string;
  draftComplaint: ConversationDraftState;
  extraction?: ExtractionResult | null;
  shouldDispatch?: boolean;
  shouldReopenMic: boolean;
  quickReplies: ConversationQuickReply[];
  engine_used: 'gemini-api' | 'local-civic-nlp';
}

const DEPT_HI_SHORT: Record<GrievanceCategory, string> = {
  'Water Supply': 'जल बोर्ड',
  Electricity: 'बिजली विभाग',
  'Sanitation & Waste': 'नगर निगम सफ़ाई विभाग',
  Streetlights: 'स्ट्रीटलाइट विभाग',
  'Roads & Potholes': 'पी डब्ल्यू डी सड़क विभाग',
  'Drainage & Sewer': 'नगर जल निकासी एवं सीवरेज बोर्ड',
  'General Civic Issue': 'नगर निगम जन शिकायत प्रकोष्ठ',
  'Roads & Drainage': 'पी डब्ल्यू डी विभाग',
};

const ISSUE_HI_SHORT: Record<GrievanceCategory, string> = {
  'Water Supply': 'गंदे पानी',
  Electricity: 'बिजली जाने',
  'Sanitation & Waste': 'कचरे',
  Streetlights: 'बंद स्ट्रीटलाइट',
  'Roads & Potholes': 'टूटी सड़क और गड्ढों',
  'Drainage & Sewer': 'बंद नाली और सीवर',
  'General Civic Issue': 'नागरिक समस्या',
  'Roads & Drainage': 'टूटी सड़क और नाली',
};

const STATUS_HI_HUMAN: Record<string, string> = {
  Submitted: 'अभी दर्ज हो चुकी है',
  Acknowledged: 'विभाग ने देख ली है',
  'Officer Assigned': 'अधिकारी को सौंप दी गई है',
  'In Progress': 'उस पर काम चल रहा है',
  Resolved: 'पूरी तरह हल हो चुकी है',
};

// Rotated natural human connectors so Saathi never sounds repetitive
const HI_ACK_CONNECTORS = [
  'जी बिल्कुल',
  'ठीक है, नोट कर लिया',
  'समझ गया',
  'बढ़िया',
  'अच्छा अच्छा',
];

const EN_ACK_CONNECTORS = [
  'Got it',
  'Alright, noted',
  'Sure thing',
  'Sounds good',
  'Understood',
];

function pickConnector(lang: 'hi' | 'en', turnSeed: number): string {
  const list = lang === 'hi' ? HI_ACK_CONNECTORS : EN_ACK_CONNECTORS;
  return list[Math.abs(turnSeed) % list.length];
}

/**
 * Detects whether the user's current utterance is predominantly English or Hindi/Hinglish
 * so Saathi adapts respectfully to the caller's language.
 */
export function detectPreferredReplyLang(text: string, fallbackLang: 'hi' | 'en'): 'hi' | 'en' {
  if (!text.trim()) return fallbackLang;
  // Any Devanagari script -> Hindi
  if (/[\u0900-\u097F]/.test(text)) return 'hi';
  // Strong Hinglish words -> Hindi (spoken in pure Devanagari!)
  if (
    /\b(bhai|bhaiya|arre|paani|pani|bijli|gali|mohalla|shikayat|jagah|naam|haan|nahi|karo|bhej|bhejo|kya|mera|meri|humari|hamari|din|subah|raat|shukriya|dhanyawad|badal|likho|chhod|pata|stithi)\b/i.test(
      text,
    )
  ) {
    return 'hi';
  }
  // Clear English sentences -> English
  if (
    /\b(please|what|where|which|change|update|switch|dark|light|mode|status|download|receipt|yes|no|send|water|dirty|electricity|power|garbage|road|location|current|name|thank|thanks|hello|hi)\b/i.test(
      text,
    )
  ) {
    return 'en';
  }
  return fallbackLang;
}

function isGreeting(text: string): boolean {
  const t = text.trim().toLowerCase();
  if (t.length > 65) return false;
  return /^(?:namaste|namaskar|hello|hi|hey|good\s+morning|good\s+evening|kya\s+tum\s+meri\s+madad|help\s+me|how\s+are\s+you|kaise\s+ho|नमस्ते|नमस्कार|प्रणाम|हेलो|हाय|क्या\s+तुम\s+मेरी\s+मदद\s+कर\s+सकते\s+हो|मेरी\s+मदद\s+करो|मदद\s+चाहिए|कैसे\s+हो)[!?.।\s]*$/i.test(
    t,
  );
}

function isThanksOrGoodbye(text: string): boolean {
  const t = text.trim().toLowerCase();
  return /^(?:bye|goodbye|band\s+karo|stop|exit|bas|bas\s+itna\s+hi|thank\s+you|thanks|dhanyawad|shukriya|no\s+thanks|nothing\s+else|शुक्रिया|धन्यवाद|शुक्रिया,?\s*बस\s+इतना\s+ही|बस\s+इतना\s+ही|बंद\s+करो|अलविदा|नहीं\s+धन्यवाद|नहीं\s+शुक्रिया)[!?.।\s]*$/i.test(
    t,
  );
}

function isStatusQuery(text: string): boolean {
  const lower = text.toLowerCase();
  return (
    /\b(status|track|last\s+complaint|previous\s+complaint|my\s+complaint|kya\s+hua|shikayat\s+ka\s+status|purani\s+shikayat|pichhli\s+shikayat)\b/i.test(
      lower,
    ) ||
    /(स्टेटस|स्थिति|पिछली\s+शिकायत|पुरानी\s+शिकायत|मेरी\s+शिकायत\s+का|आखिरी\s+शिकायत|शिकायत\s+का\s+क्या\s+हुआ|ट्रैक)/.test(
      text,
    )
  );
}

function isShowHistoryCommand(text: string): boolean {
  const lower = text.toLowerCase();
  return (
    /\b(show\s+history|open\s+history|show\s+my\s+complaints|all\s+complaints)\b/i.test(lower) ||
    /(मेरी\s+सारी\s+शिकायतें\s+दिखाओ|शिकायतें\s+दिखाओ|हिस्ट्री\s+खोलो|इतिहास\s+दिखाओ)/.test(text)
  );
}

function detectThemeCommand(text: string): 'dark' | 'light' | null {
  const lower = text.toLowerCase();
  if (
    /\b(dark\s+mode|dark\s+theme|night\s+mode)\b/i.test(lower) ||
    /(डार्क\s*मोड|डार्क\s*थीम|काला\s*मोड|नाइट\s*मोड)/.test(text)
  ) {
    return 'dark';
  }
  if (
    /\b(light\s+mode|light\s+theme|day\s+mode|bright\s+mode)\b/i.test(lower) ||
    /(लाइट\s*मोड|लाइट\s*थीम|सफ़ेद\s*मोड|दिन\s*वाला\s*मोड)/.test(text)
  ) {
    return 'light';
  }
  return null;
}

function isGpsRequest(text: string): boolean {
  const lower = text.toLowerCase();
  return (
    /\b(current\s+location|my\s+location|use\s+gps|take\s+gps|gps\s+location|detect\s+location|abhi\s+ki\s+location|meri\s+location\s+le\s+lo)\b/i.test(
      lower,
    ) ||
    /(अभी\s+की\s+लोकेशन|मेरी\s+लोकेशन|मेरी\s+जगह\s+ले\s+लो|जीपीएस|जी\s*पी\s*एस|GPS\s*लोकेशन|लोकेशन\s+ले\s+लो|लोकेशन\s+पकड़ो)/.test(
      text,
    )
  );
}

function isPdfDownloadRequest(text: string, inPostDispatchOffer: boolean): boolean {
  const lower = text.toLowerCase();
  if (
    /\b(pdf|receipt|download|raseed)\b/i.test(lower) ||
    /(पीडीएफ|पी\s*डी\s*एफ़|रसीद|डाउनलोड)/.test(text)
  ) {
    return !/\b(no|nahi|mat|don't)\b|(नहीं|मत)/.test(lower);
  }
  if (inPostDispatchOffer) {
    return parseYesNo(text) === 'yes';
  }
  return false;
}

function parseYesNo(text: string): 'yes' | 'no' | 'unknown' {
  const t = text.trim().toLowerCase();
  const yes =
    /\b(yes|yeah|yep|yup|sure|go\s+ahead|send|send\s+it|submit|approve|confirm|ok|okay|haan|han|ha|ji|bhej\s+do|bhej\s+dijiye|kar\s+do|kar\s+dijiye|darj\s+karo|theek\s+hai|thik\s+hai|bilkul|yahi|sahi\s+hai)\b/i.test(
      t,
    ) ||
    /(हाँ|हां|जी\s*हाँ|जी\s*हां|जी\s*कर|जी\s*बिल्कुल|बिल्कुल|भेज\s*दो|भेज\s*दीजिए|दर्ज\s*करो|कर\s*दो|कर\s*दीजिए|ठीक\s*है|यही\s*है|सही\s*है|हाँ\s*जी)/.test(
      text,
    );
  const no =
    /\b(no|nope|nahi|nahin|na|mat|edit|change|badlo|badalna|wait|ruko|cancel|wrong|galat)\b/i.test(
      t,
    ) ||
    /(नहीं|ना|मत\s*भेजो|बदलो|बदलना|बदल\s*दो|रुको|गलत|संपादित)/.test(text);

  if (yes && !no) return 'yes';
  if (no && !yes) return 'no';
  return 'unknown';
}

function isSkipName(text: string): boolean {
  const t = text.trim().toLowerCase();
  return (
    /\b(skip|chhod\s+do|chhodo|mat\s+likho|anonymous|no\s+name|rahne\s+do|rehne\s+do)\b/i.test(t) ||
    /(छोड़\s*दो|छोड़\s*दो|छोड़ो|मत\s*लिखो|रहने\s*दो|नाम\s*नहीं|नाम\s*छोड़|स्किप)/.test(text)
  );
}

function detectUrgencyEscalation(text: string): UrgencyLevel | null {
  const lower = text.toLowerCase();
  if (
    /\b(high\s+priority|urgent|emergency|very\s+urgent|jaroori|zaroori|jaldi|bujurg|elderly|senior|hospital)\b/i.test(
      lower,
    ) ||
    /(हाई\s*प्रायोरिटी|ज़रूरी|जरूरी|अत्यावश्यक|इमरजेंसी|बुजुर्ग|अस्पताल)/.test(text)
  ) {
    if (
      /\b(priority|urgent|emergency|high|kar\s+do|mark|set|make)\b|(प्रायोरिटी|ज़रूरी|जरूरी|कर\s+दो|डाल\s+दो)/.test(
        lower,
      )
    ) {
      return 'High';
    }
  }
  return null;
}

/**
 * Detects natural human mid-conversation corrections like:
 * - "अरे नहीं, सरदारपुरा नहीं शास्त्री नगर लिखो"
 * - "अरे नहीं, सेक्टर 4 नहीं सेक्टर 5 लिखो"
 * - "जगह बदलकर शास्त्री नगर कर दो"
 * - "Change location to Shastri Nagar Jodhpur"
 * - "मेरा नाम अमित शर्मा है"
 */
function detectHumanCorrection(text: string): {
  location?: string;
  name?: string;
  problem?: string;
  urgency?: UrgencyLevel;
  askedFieldWithoutValue?: 'location' | 'name' | 'problem';
} | null {
  const result: {
    location?: string;
    name?: string;
    problem?: string;
    urgency?: UrgencyLevel;
    askedFieldWithoutValue?: 'location' | 'name' | 'problem';
  } = {};

  const urgency = detectUrgencyEscalation(text);
  if (urgency) result.urgency = urgency;

  // Pattern 1: Hindi "X नहीं, Y लिखो / कर दो" (e.g. "अरे नहीं, सरदारपुरा नहीं शास्त्री नगर लिखो")
  const hiContrastMatch = text.match(
    /(?:नहीं|ना)[,\s]+(?:[\u0900-\u097F0-9a-zA-Z\s]{2,26}?)\s+नहीं[,\s]+([\u0900-\u097F0-9a-zA-Z\s-]{2,40}?)(?:\s+(?:लिखो|लिख\s+दो|कर\s+दो|करो|है|रखो|डाल\s+दो)|[।,.!?]|$)/,
  );
  if (hiContrastMatch && hiContrastMatch[1]) {
    const candidate = hiContrastMatch[1].trim();
    if (candidate.length >= 2) {
      result.location = candidate;
    }
  }

  // Pattern 2: English "not X, make it Y" / "change location to Y"
  if (!result.location) {
    const enContrast =
      text.match(/\bnot\s+[A-Za-z0-9\s]{2,24}[,\s]+(?:make\s+it|write|use|change\s+to|it'?s)?\s*([A-Za-z0-9\s,-]{2,40})/i) ||
      text.match(/\b(?:change|update|edit)\s+(?:the\s+)?(?:location|address|area|ward)\s+to\s+([A-Za-z0-9\s,-]{2,45})/i);
    if (enContrast && enContrast[1]) {
      result.location = enContrast[1].replace(/\s+(?:please|now)$/i, '').trim();
    }
  }

  // Pattern 3: Hindi explicit location change ("जगह बदलकर शास्त्री नगर कर दो", "जगह बदल दो")
  if (
    !result.location &&
    (/(जगह\s+बदल|पता\s+बदल|लोकेशन\s+बदल|स्थान\s+बदल)/.test(text) ||
      /\b(change\s+location|edit\s+location|jagah\s+badal|pata\s+badal|location\s+badal)\b/i.test(
        text,
      ))
  ) {
    const inlineLoc =
      text.match(/(?:बदलकर|करके)\s+([\u0900-\u097F0-9a-zA-Z\s,-]{2,45}?)(?:\s+(?:कर\s+दो|लिख\s+दो|करो|रखो)|[।,.!?]|$)/) ||
      text.match(/(?:to)\s+([A-Za-z0-9\s,-]{2,45})$/i);
    const extracted = extractLocationFromSpeech(text);
    if (inlineLoc?.[1]) {
      result.location = inlineLoc[1].trim();
    } else if (extracted.foundInSpeech) {
      result.location = extracted.location;
    } else {
      result.askedFieldWithoutValue = 'location';
    }
  }

  // Pattern 4: Name change ("नाम बदलकर राजेश कर दो" or "नाम बदल दो" or "मेरा नाम ... है")
  if (
    /(नाम\s+बदल|मेरा\s+नाम)/.test(text) ||
    /\b(change\s+name|edit\s+name|naam\s+badal|my\s+name\s+is|mera\s+naam)\b/i.test(text)
  ) {
    const parsedName =
      extractNameFromSpeech(text) ||
      text
        .match(/(?:नाम\s+बदलकर|name\s+to)\s+([\u0900-\u097FA-Za-z\s]{2,36}?)(?:\s+(?:कर\s+दो|लिख\s+दो|please)|[।,.!?]|$)/i)?.[1]
        ?.trim();
    if (parsedName) {
      result.name = parsedName;
    } else if (!result.location) {
      result.askedFieldWithoutValue = 'name';
    }
  }

  // Pattern 5: Problem change
  if (
    /(समस्या\s+बदल|शिकायत\s+बदल)/.test(text) ||
    /\b(change\s+problem|edit\s+problem|change\s+issue|samasya\s+badal)\b/i.test(text)
  ) {
    const inlineProb = text
      .match(/(?:बदलकर|to)\s+(.+)$/i)?.[1]
      ?.replace(/\s+(?:कर\s+दो|लिख\s+दो)$/i, '')
      .trim();
    if (inlineProb) {
      result.problem = inlineProb;
    } else if (!result.location && !result.name) {
      result.askedFieldWithoutValue = 'problem';
    }
  }

  if (
    result.location ||
    result.name ||
    result.problem ||
    result.urgency ||
    result.askedFieldWithoutValue
  ) {
    return result;
  }
  return null;
}

function hasGeneralCivicIssueKeywords(text: string): boolean {
  const lower = text.toLowerCase();
  return (
    /\b(complaint|shikayat|problem|issue|broken|damaged|stray|dogs?|noise|loudspeaker|park|bench|tree|fallen|encroachment|mosquito|fogging|parking|traffic|blocked|dirty|stinking|unsafe|hazard)\b/i.test(
      lower,
    ) ||
    /(शिकायत|समस्या|परेशानी|दिक्कत|टूटा|टूटी|खराब|ख़राब|आवारा|कुत्ते|कुत्तों|शोर|लाउडस्पीकर|पार्क|पेड़|पेड़|अतिक्रमण|मच्छर|गंदगी|बंद|जाम)/.test(
      text,
    )
  );
}

function hasCivicIssueContent(text: string): boolean {
  if (classifyCivicCategory(text).score > 0) return true;
  return hasGeneralCivicIssueKeywords(text);
}

/**
 * Translates common Devanagari Rajasthan / Indian locality names to Latin query strings
 * so `searchPlaces()` resolves exact coordinates and wards smoothly in zero-key mode!
 */
function toGeocodeSearchQuery(rawLoc: string, fallbackCity?: string): string {
  const map: Array<[RegExp, string]> = [
    [/सरदारपुरा/g, 'Sardarpura'],
    [/शास्त्री\s*नगर/g, 'Shastri Nagar'],
    [/रातानाडा/g, 'Ratanada'],
    [/पावटा/g, 'Paota'],
    [/जालोरी\s*गेट/g, 'Jalori Gate'],
    [/सोजती\s*गेट/g, 'Sojati Gate'],
    [/चौपासनी/g, 'Chopasni'],
    [/बासनी/g, 'Basni'],
    [/जोधपुर/g, 'Jodhpur'],
    [/जयपुर/g, 'Jaipur'],
    [/उदयपुर/g, 'Udaipur'],
    [/कोटा/g, 'Kota'],
    [/इंदिरानगर/g, 'Indiranagar'],
    [/कोरमंगला/g, 'Koramangala'],
    [/लाजपत\s*नगर/g, 'Lajpat Nagar'],
    [/द्वारका/g, 'Dwarka'],
    [/रोहिणी/g, 'Rohini'],
    [/गोमती\s*नगर/g, 'Gomti Nagar'],
    [/मालवीय\s*नगर/g, 'Malviya Nagar'],
    [/बेंगलुरु/g, 'Bengaluru'],
    [/दिल्ली/g, 'New Delhi'],
    [/मुंबई/g, 'Mumbai'],
    [/पुणे/g, 'Pune'],
    [/लखनऊ/g, 'Lucknow'],
    [/सेक्टर\s*/g, 'Sector '],
    [/वार्ड\s*/g, 'Ward '],
  ];

  let q = rawLoc;
  for (const [rx, rep] of map) {
    q = q.replace(rx, rep);
  }
  q = q
    .replace(/\b(mein|me|ke|ka|ki|hai|par)\b/gi, ' ')
    .replace(/(में|के|का|की|है|पर)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (fallbackCity && !q.toLowerCase().includes(fallbackCity.toLowerCase()) && q.length < 28) {
    return `${q}, ${fallbackCity}`;
  }
  return q;
}

async function resolveLocationGeocode(
  rawLocation: string,
  existingLocationHint?: string,
): Promise<{
  formattedAddress: string;
  ward: string;
  landmark: string;
  coordinates: GpsCoordinates | null;
  geocoded: boolean;
}> {
  const hintCity =
    existingLocationHint && /jodhpur|जोधपुर/i.test(existingLocationHint)
      ? 'Jodhpur'
      : existingLocationHint && /jaipur|जयपुर/i.test(existingLocationHint)
        ? 'Jaipur'
        : existingLocationHint && /bengaluru|bangalore/i.test(existingLocationHint)
          ? 'Bengaluru'
          : undefined;

  const query = toGeocodeSearchQuery(rawLocation, hintCity);
  if (query.length >= 3) {
    try {
      const res = await searchPlaces(query);
      if (res.results && res.results.length > 0) {
        const best = res.results[0];
        const bestAddr = best.formattedAddress || `${best.title}, ${best.city}`;
        // If user spoke a specific Sector/Block/Lane (e.g. "Sector 5, Mandir wali gali")
        // that isn't present in the geocoded place label, preserve the spoken street details!
        const specificStreetMatch = rawLocation.match(
          /\b(?:Sector|Block|Phase|Ward)\s*[A-Z0-9-]+\b|(?:सेक्टर|ब्लॉक|वार्ड)\s*[0-9०-९A-Za-z-]+/i,
        );
        const preservesSpecificStreet =
          !specificStreetMatch ||
          bestAddr.toLowerCase().includes(specificStreetMatch[0].toLowerCase());

        return {
          formattedAddress: preservesSpecificStreet ? bestAddr : rawLocation,
          ward: best.ward || 'Ward 12',
          landmark: best.locality || best.title,
          coordinates: { lat: best.lat, lng: best.lon },
          geocoded: true,
        };
      }
    } catch {
      // ignore geocode failures gracefully
    }
  }
  return {
    formattedAddress: rawLocation,
    ward: '',
    landmark: '',
    coordinates: null,
    geocoded: false,
  };
}

function buildDraftSnapshot(
  draft: ConversationDraftState,
  extraction?: ExtractionResult | null,
): DraftUpdatesSnapshot {
  if (extraction) {
    return {
      citizen_name: extraction.citizen_name,
      category: extraction.category,
      department: extraction.department,
      issue_description: draft.issue_description || extraction.cleaned_transcript || null,
      location: extraction.location || undefined,
      ward: extraction.ward || undefined,
      landmark: extraction.landmark || undefined,
      duration: extraction.duration,
      urgency: extraction.urgency,
      gps_coordinates: extraction.gps_coordinates,
    };
  }
  const activeCat = draft.category ?? draft.categoryHint ?? null;
  const activeDept =
    draft.department ?? (activeCat ? DEPARTMENT_MAP[activeCat].department : null);
  return {
    citizen_name: draft.citizenName,
    category: activeCat,
    department: activeDept,
    issue_description: draft.issue_description ?? (draft.issueTranscript || null),
    location: draft.locationText,
    ward: draft.ward,
    landmark: draft.landmark,
    urgency: draft.urgencyOverride ?? undefined,
    gps_coordinates: draft.coordinates ?? null,
  };
}

function applyUrgencyToExtraction(
  extraction: ExtractionResult,
  urgency: UrgencyLevel,
): ExtractionResult {
  if (extraction.urgency === urgency) return extraction;
  const letters = buildFormalLetters({
    citizenName: extraction.citizen_name,
    citizenPhone: extraction.citizen_phone,
    category: extraction.category,
    department: extraction.department,
    issueDescription: extraction.cleaned_transcript,
    location: extraction.location,
    ward: extraction.ward,
    landmark: extraction.landmark,
    duration: extraction.duration,
    urgency,
    summaryEn: extraction.cleaned_summary_en,
    summaryHi: extraction.cleaned_summary_hi,
    gpsCoordinates: extraction.gps_coordinates,
  });
  return {
    ...extraction,
    urgency,
    formal_letter_en: letters.formalLetterEn,
    formal_letter_hi: letters.formalLetterHi,
  };
}

function buildEmpatheticLocationQuestion(
  extraction: ExtractionResult,
  lang: 'hi' | 'en',
  turnSeed: number,
): { hi: string; en: string } {
  const durHi =
    extraction.duration && extraction.duration !== 'Ongoing'
      ? extraction.duration
          .replace(/^3 days$/i, 'तीन दिन से')
          .replace(/^2 days$/i, 'दो दिन से')
          .replace(/^5 days$/i, 'पाँच दिन से')
          .replace(/^Since this morning$/i, 'सुबह से')
          .replace(/^Since yesterday$/i, 'कल से')
          .replace(/(\d+)\s*days?/i, '$1 दिन से')
          .replace(/(\d+)\s*weeks?/i, '$1 हफ्ते से')
      : '';

  if (extraction.category === 'Water Supply') {
    return {
      hi: durHi
        ? `अरे, ${durHi} गंदा पानी आ रहा है? ये तो वाकई बड़ी दिक्कत है। आप ये बताइए, ये किस मोहल्ले या गली की बात है?`
        : 'अरे, पीने के पानी की दिक्कत तो बहुत परेशान करती है। आप बताइए, ये किस मोहल्ले या गली की बात है?',
      en:
        extraction.duration !== 'Ongoing'
          ? `Oh no, dirty water for ${extraction.duration} is really tough. Which lane or locality is this happening in?`
          : 'Oh no, water supply trouble is really stressful. Which street or area is this in?',
    };
  }

  if (extraction.category === 'Electricity') {
    return {
      hi: 'अरे, बिजली गुल होना तो बहुत परेशान करता है, ख़ासकर बच्चों और बुजुर्गों के लिए। ये किस मोहल्ले या इलाके की बात है?',
      en: 'A power outage is really tough, especially for families and seniors. Which neighborhood or street is this in?',
    };
  }

  if (extraction.category === 'Sanitation & Waste') {
    return {
      hi: 'ओह, कचरा जमा होना तो सेहत के लिए बहुत ख़राब है। ये किस गली या वार्ड की बात है?',
      en: 'Oh, piling garbage is a real health hazard. Which lane or ward should I put down?',
    };
  }

  if (extraction.category === 'Streetlights') {
    return {
      hi: 'हाँ, रात में सड़क पर अँधेरा होना बिल्कुल सुरक्षित नहीं है। ये किस रोड या चौराहे के पास है?',
      en: 'Dark streets at night are really unsafe. Which road or junction is this near?',
    };
  }

  if (extraction.category === 'Drainage & Sewer') {
    return {
      hi: 'अरे, बंद नाली और सीवर ओवरफ़्लो से तो बहुत गंदगी और दिक्कत होती है। ये किस मोहल्ले या गली की बात है?',
      en: 'Blocked drains and sewer overflow are a major health hazard. Which lane or area is this happening in?',
    };
  }

  if (extraction.category === 'Roads & Potholes' || extraction.category === 'Roads & Drainage') {
    const connHi = pickConnector('hi', turnSeed);
    const connEn = pickConnector('en', turnSeed);
    return {
      hi: `${connHi}, टूटी सड़क और गड्ढों से निकलना बहुत ख़तरनाक हो जाता है। आप किस रोड या मोहल्ले का नाम लिखवाएँगे?`,
      en: `${connEn}, broken roads and potholes are a real safety hazard. Which road or locality is this in?`,
    };
  }

  const connHi = pickConnector('hi', turnSeed);
  const connEn = pickConnector('en', turnSeed);
  return {
    hi: `${connHi}, मैंने आपकी समस्या ध्यान से नोट कर ली है। आप ये बताइए, ये किस मोहल्ले, गली या वार्ड की बात है?`,
    en: `${connEn}, I've noted your concern carefully. Which locality, street, or ward is this happening in?`,
  };
}

function makeResponse(params: {
  replyLang: 'hi' | 'en';
  hiDisplay: string;
  hiSpoken: string;
  enDisplay: string;
  enSpoken: string;
  emotion: DialogueEmotion;
  stage: ConversationStage;
  intent: string;
  expects: DialogueExpectation;
  draftComplaint: ConversationDraftState;
  extraction?: ExtractionResult | null;
  uiAction: UiActionCommand;
  isReadyToConfirm: boolean;
  shouldDispatch?: boolean;
  shouldReopenMic: boolean;
  quickReplies: ConversationQuickReply[];
  engineUsed?: 'gemini-api' | 'local-civic-nlp';
}): HumanConversationResponse {
  const isHi = params.replyLang === 'hi';
  const suggested = params.quickReplies
    .map((q) => (isHi ? q.labelHi : q.labelEn))
    .filter(Boolean);

  return {
    turn_id: `turn_${crypto.randomBytes(6).toString('hex')}`,
    spoken_reply: isHi ? params.hiSpoken : params.enSpoken,
    display_reply: isHi ? params.hiDisplay : params.enDisplay,
    emotion: params.emotion,
    stage: params.stage,
    draft_updates: buildDraftSnapshot(params.draftComplaint, params.extraction),
    ui_action: params.uiAction,
    is_ready_to_confirm: params.isReadyToConfirm,
    suggested_human_replies: suggested,
    intent: params.intent,
    expects: params.expects,
    reply_display_hi: params.hiDisplay,
    reply_spoken_hi: params.hiSpoken,
    reply_display_en: params.enDisplay,
    reply_spoken_en: params.enSpoken,
    draftComplaint: { ...params.draftComplaint, stage: params.stage },
    extraction: params.extraction ?? null,
    shouldDispatch: Boolean(params.shouldDispatch),
    shouldReopenMic: params.shouldReopenMic,
    quickReplies: params.quickReplies,
    engine_used: params.engineUsed ?? 'local-civic-nlp',
  };
}

/**
 * Optional Gemini Live Persona Refinement:
 * When GEMINI_API_KEY is valid & active, polishes the spoken_reply/display_reply so it
 * sounds even more fluid and contextually aware while preserving exact ui_action & draft state.
 */
async function polishReplyWithGeminiIfActive(
  baseline: HumanConversationResponse,
  input: HumanConversationInput,
  replyLang: 'hi' | 'en',
): Promise<HumanConversationResponse> {
  if (!isGeminiConfigured()) return baseline;
  // Don't add extra latency on immediate dispatch/GPS/theme/PDF/end-call triggers
  if (
    baseline.ui_action.type === 'END_CALL' ||
    baseline.ui_action.type === 'DISPATCH_COMPLAINT' ||
    baseline.ui_action.type === 'REQUEST_GPS' ||
    baseline.ui_action.type === 'DOWNLOAD_PDF' ||
    baseline.ui_action.type === 'CHANGE_THEME'
  ) {
    return baseline;
  }

  try {
    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const historyText = (input.conversationHistory || [])
      .slice(-6)
      .map((m) => `${m.role === 'user' ? 'Citizen' : 'Saathi'}: ${m.text}`)
      .join('\n');

    const prompt = `Recent conversation:
${historyText || '(Start of call)'}
Citizen just said: "${input.userMessage}"
Target language: ${replyLang === 'hi' ? 'Pure Devanagari Hindi (NO Romanized Hinglish)' : 'Warm Indian English'}
Current stage: ${baseline.stage}
Draft state: ${JSON.stringify(baseline.draft_updates)}
Baseline reply to humanize: "${baseline.spoken_reply}"

Rewrite the baseline reply into 1–2 short, empathetic, natural human phone-call sentences (under 28 words) keeping the EXACT same factual details, question, and intent.`;

    const genPromise = ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        systemInstruction:
          'You are Voice2Ward Saathi, a warm, calm, empathetic Indian civic helper on a live phone call. Never sound robotic or form-like. Speak in pure Devanagari Hindi (with । pauses) when Target language is Hindi, or warm Indian English. Return strict JSON.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            spoken_reply: { type: Type.STRING },
            display_reply: { type: Type.STRING },
          },
          required: ['spoken_reply', 'display_reply'],
        },
      },
    });

    const timeout = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('Gemini persona timeout')), 3500),
    );
    const res = await Promise.race([genPromise, timeout]);
    const parsed = JSON.parse((res.text || '').trim()) as {
      spoken_reply?: string;
      display_reply?: string;
    };

    if (parsed.spoken_reply && parsed.display_reply) {
      return {
        ...baseline,
        spoken_reply: parsed.spoken_reply,
        display_reply: parsed.display_reply,
        reply_spoken_hi: replyLang === 'hi' ? parsed.spoken_reply : baseline.reply_spoken_hi,
        reply_display_hi: replyLang === 'hi' ? parsed.display_reply : baseline.reply_display_hi,
        reply_spoken_en: replyLang === 'en' ? parsed.spoken_reply : baseline.reply_spoken_en,
        reply_display_en: replyLang === 'en' ? parsed.display_reply : baseline.reply_display_en,
        engine_used: 'gemini-api',
      };
    }
  } catch {
    // Seamless zero-latency fallback to baseline human reply
  }
  return baseline;
}

/**
 * Stateful Human-to-Human Conversational Civic Dialogue Engine ("Voice2Ward Saathi").
 * Runs 100% locally in Zero-Key mode with natural empathetic Hindi/English phrasing,
 * background map geocoding, mid-call corrections, live UI actions, and optional Gemini polish.
 */
export async function runHumanDialogueTurn(
  input: HumanConversationInput,
): Promise<HumanConversationResponse> {
  const rawMessage = input.userMessage.trim();
  const turnSeed = (input.conversationHistory?.length ?? 0) + 1;
  const replyLang = detectPreferredReplyLang(rawMessage, input.language);
  const profile = input.userProfile ?? null;
  const recentGrievances = input.recentGrievances ?? [];

  const prevDraft: ConversationDraftState = input.draftComplaint
    ? {
        ...createEmptyDraft(input.draftComplaint.stage || 'greeting', input.draftComplaint.expects || 'issue'),
        ...input.draftComplaint,
        category: input.draftComplaint.category ?? input.draftComplaint.categoryHint ?? null,
        department:
          input.draftComplaint.department ??
          (input.draftComplaint.categoryHint
            ? DEPARTMENT_MAP[input.draftComplaint.categoryHint]?.department ?? null
            : null),
        issue_description:
          input.draftComplaint.issue_description ??
          (input.draftComplaint.issueTranscript ? input.draftComplaint.issueTranscript : null),
      }
    : createEmptyDraft('greeting', 'issue');

  // #1 HIGHEST PRIORITY: Dedicated END_CALL Intent (English + Hinglish + Devanagari)
  // NEVER executes previous tasks, NEVER re-asks previous questions, NEVER reopens mic.
  if (rawMessage && isEndCallCommand(rawMessage)) {
    const hi = 'ठीक है, कॉल बंद कर दिया है। ज़रूरत हो तो फिर बोलिएगा।';
    const en = 'Alright, ending the call now. Tap anytime if you need help.';
    return makeResponse({
      replyLang,
      hiDisplay: hi,
      hiSpoken: hi,
      enDisplay: en,
      enSpoken: en,
      emotion: 'helpful',
      stage: 'greeting',
      intent: 'end_call',
      expects: 'idle',
      draftComplaint: createEmptyDraft('greeting', 'idle'),
      extraction: null,
      uiAction: { type: 'END_CALL' },
      isReadyToConfirm: false,
      shouldDispatch: false,
      shouldReopenMic: false,
      quickReplies: [],
    });
  }

  // 0. Live App Command: Theme Toggle ("डार्क मोड लगा दो" / "Switch to dark mode")
  const themeCmd = rawMessage ? detectThemeCommand(rawMessage) : null;
  if (themeCmd) {
    const hi =
      themeCmd === 'dark'
        ? 'लीजिए, डार्क थीम लगा दी है। बताइए, आगे क्या मदद करूँ?'
        : 'लीजिए, लाइट थीम लगा दी है। बताइए, आगे क्या मदद करूँ?';
    const en =
      themeCmd === 'dark'
        ? 'Done! Switched to dark mode for you. How else can I help?'
        : 'Done! Switched to light mode for you. How else can I help?';
    return makeResponse({
      replyLang,
      hiDisplay: hi,
      hiSpoken: hi,
      enDisplay: en,
      enSpoken: en,
      emotion: 'helpful',
      stage: prevDraft.stage || 'greeting',
      intent: 'change_theme',
      expects: prevDraft.expects,
      draftComplaint: prevDraft,
      extraction: prevDraft.extraction ?? null,
      uiAction: { type: 'CHANGE_THEME', payload: { theme: themeCmd } },
      isReadyToConfirm: prevDraft.expects === 'confirmation',
      shouldReopenMic: true,
      quickReplies: [
        {
          labelHi: 'गली में 3 दिन से गंदा पानी आ रहा है',
          labelEn: 'Dirty water in my lane for 3 days',
          text: 'गली में 3 दिन से गंदा पानी आ रहा है',
          action: 'speak_reply',
        },
        {
          labelHi: 'मेरी पुरानी शिकायत का स्टेटस बताओ',
          labelEn: 'Check my last complaint status',
          text: 'मेरी पुरानी शिकायत का स्टेटस बताओ',
          action: 'speak_reply',
        },
      ],
    });
  }

  // 1. Live App Command: Open History ("मेरी शिकायतें दिखाओ")
  if (rawMessage && isShowHistoryCommand(rawMessage)) {
    const hi = 'जी बिल्कुल, आपकी शिकायतों का इतिहास खोल रहा हूँ।';
    const en = 'Sure thing, opening your complaint history right now.';
    return makeResponse({
      replyLang,
      hiDisplay: hi,
      hiSpoken: hi,
      enDisplay: en,
      enSpoken: en,
      emotion: 'helpful',
      stage: 'status_lookup',
      intent: 'show_history',
      expects: 'idle',
      draftComplaint: prevDraft,
      extraction: prevDraft.extraction ?? null,
      uiAction: { type: 'SHOW_HISTORY' },
      isReadyToConfirm: false,
      shouldReopenMic: false,
      quickReplies: [],
    });
  }

  // 2. Post-Dispatch PDF Offer Handling ("हाँ रसीद डाउनलोड कर दो")
  const inPostDispatch =
    prevDraft.stage === 'post_dispatch_offer_pdf' || prevDraft.expects === 'post_dispatch';
  if (rawMessage && isPdfDownloadRequest(rawMessage, inPostDispatch)) {
    const trackingId =
      input.lastDispatchedGrievance?.trackingId ||
      prevDraft.lastDispatchedTrackingId ||
      recentGrievances[0]?.trackingId ||
      '';
    const hi = 'रसीद डाउनलोड हो गई है। कुछ और मदद चाहिए, या बस इतना ही?';
    const en = 'Your PDF receipt is downloaded! Is there anything else I can help you with?';
    return makeResponse({
      replyLang,
      hiDisplay: hi,
      hiSpoken: hi,
      enDisplay: en,
      enSpoken: en,
      emotion: 'celebrating',
      stage: 'greeting',
      intent: 'download_pdf',
      expects: 'issue',
      draftComplaint: {
        ...createEmptyDraft('greeting', 'issue'),
        lastDispatchedTrackingId: trackingId,
      },
      extraction: null,
      uiAction: { type: 'DOWNLOAD_PDF', payload: { trackingId } },
      isReadyToConfirm: false,
      shouldReopenMic: true,
      quickReplies: [
        {
          labelHi: 'शुक्रिया, बस इतना ही',
          labelEn: 'Thanks, that is all',
          text: 'शुक्रिया, बस इतना ही',
          action: 'end',
        },
        {
          labelHi: 'एक और शिकायत दर्ज करनी है',
          labelEn: 'File another complaint',
          text: 'एक और शिकायत दर्ज करनी है',
          action: 'speak_reply',
        },
      ],
    });
  }

  // 3. Conversational GPS Request ("मेरी अभी की लोकेशन ले लो" / "Use my current location")
  if (rawMessage && !input.gpsJustResolved && isGpsRequest(rawMessage)) {
    const hi = 'ठीक है, मैं अभी आपकी जी पी एस लोकेशन ले रहा हूँ, बस एक सेकंड...';
    const en = 'Sure thing, grabbing your live GPS location right now, one second...';
    return makeResponse({
      replyLang,
      hiDisplay: hi,
      hiSpoken: hi,
      enDisplay: en,
      enSpoken: en,
      emotion: 'helpful',
      stage: 'gathering_location',
      intent: 'request_gps',
      expects: 'location',
      draftComplaint: {
        ...prevDraft,
        stage: 'gathering_location',
        expects: 'location',
      },
      extraction: prevDraft.extraction ?? null,
      uiAction: { type: 'REQUEST_GPS' },
      isReadyToConfirm: false,
      shouldReopenMic: false, // Client immediately resolves GPS and calls back
      quickReplies: [],
    });
  }

  // 4. GPS Just Resolved Callback -> Ask warmly: "मिल गई—सरदारपुरा, जोधपुर दिख रहा है। क्या यही जगह लिख दूँ?"
  if (input.gpsJustResolved && input.overrideLocation?.formattedAddress) {
    const locAddr = input.overrideLocation.formattedAddress;
    const shortLoc = locAddr.split(',').slice(0, 2).join(', ');
    const nextDraft: ConversationDraftState = {
      ...prevDraft,
      pendingGpsLocation: {
        formattedAddress: locAddr,
        ward: input.overrideLocation.ward,
        landmark: input.overrideLocation.landmark,
        coordinates: input.overrideLocation.coordinates ?? null,
      },
      locationText: locAddr,
      ward: input.overrideLocation.ward || prevDraft.ward,
      landmark: input.overrideLocation.landmark || prevDraft.landmark,
      coordinates: input.overrideLocation.coordinates ?? null,
      stage: 'confirming_gps_location',
      expects: 'gps_confirm',
    };
    const hi = `मिल गई — ${shortLoc} दिख रहा है। क्या यही जगह लिख दूँ?`;
    const en = `Got it — I see ${shortLoc}. Should I use this address for your complaint?`;
    return makeResponse({
      replyLang,
      hiDisplay: hi,
      hiSpoken: hi,
      enDisplay: en,
      enSpoken: en,
      emotion: 'confirming',
      stage: 'confirming_gps_location',
      intent: 'confirm_gps_location',
      expects: 'gps_confirm',
      draftComplaint: nextDraft,
      extraction: prevDraft.extraction ?? null,
      uiAction: {
        type: 'SEARCH_MAP',
        payload: {
          formattedAddress: locAddr,
          lat: input.overrideLocation.coordinates?.lat,
          lng: input.overrideLocation.coordinates?.lng,
        },
      },
      isReadyToConfirm: false,
      shouldReopenMic: true,
      quickReplies: [
        { labelHi: 'हाँ, यही जगह लिख दो', labelEn: 'Yes, use this location', text: 'हाँ, यही जगह लिख दो', action: 'speak_reply' },
        { labelHi: 'नहीं, शास्त्री नगर लिखो', labelEn: 'No, use Shastri Nagar', text: 'अरे नहीं, शास्त्री नगर, जोधपुर लिखो', action: 'speak_reply' },
      ],
    });
  }

  // 5. Voice-Driven Status Check ("मेरी पिछली शिकायत का क्या हुआ?")
  if (rawMessage && isStatusQuery(rawMessage)) {
    if (recentGrievances.length === 0) {
      const hi = 'अभी आपकी कोई पुरानी शिकायत दर्ज नहीं है। क्या आप अभी कोई नई समस्या बताना चाहेंगे?';
      const en = "You don't have any past complaints on file yet. Would you like to report a new issue now?";
      return makeResponse({
        replyLang,
        hiDisplay: hi,
        hiSpoken: hi,
        enDisplay: en,
        enSpoken: en,
        emotion: 'helpful',
        stage: 'gathering_issue',
        intent: 'status_check',
        expects: 'issue',
        draftComplaint: { ...prevDraft, stage: 'gathering_issue', expects: 'issue' },
        uiAction: { type: 'NONE' },
        isReadyToConfirm: false,
        shouldReopenMic: true,
        quickReplies: [
          {
            labelHi: 'गली में 3 दिन से गंदा पानी आ रहा है',
            labelEn: 'Dirty water in my lane for 3 days',
            text: 'भाई तीन दिन से हमारी गली में गंदा पानी आ रहा है',
            action: 'speak_reply',
          },
        ],
      });
    }

    const latest = recentGrievances[0];
    const spokenIdHi = formatTrackingIdForSpeech(latest.trackingId, 'hi');
    const spokenIdEn = formatTrackingIdForSpeech(latest.trackingId, 'en');
    const statusHi = STATUS_HI_HUMAN[latest.status] || latest.status;
    const deptHi = DEPT_HI_SHORT[latest.category] || latest.department;

    const hiDisplay = `एक सेकंड, चेक कर लिया — आपकी शिकायत ${latest.trackingId} (${deptHi}) ${statusHi} और ${latest.assignedOfficer} इसे देख रहे हैं। क्या कोई नई शिकायत दर्ज करनी है?`;
    const hiSpoken = `चेक कर लिया — आपकी शिकायत नंबर ${spokenIdHi}, ${deptHi} में ${statusHi}, और ${latest.assignedOfficer} इसे देख रहे हैं। क्या कोई नई समस्या बतानी है?`;
    const enDisplay = `Checked! Your complaint ${latest.trackingId} with ${latest.department} is currently "${latest.status}" under ${latest.assignedOfficer}. Need help with anything else?`;
    const enSpoken = `Checked! Your complaint ${spokenIdEn} with ${latest.department} is currently ${latest.status} under ${latest.assignedOfficer}. Need help with anything else?`;

    return makeResponse({
      replyLang,
      hiDisplay,
      hiSpoken,
      enDisplay,
      enSpoken,
      emotion: 'helpful',
      stage: 'status_lookup',
      intent: 'status_check',
      expects: 'issue',
      draftComplaint: { ...prevDraft, stage: 'status_lookup', expects: 'issue' },
      extraction: prevDraft.extraction ?? null,
      uiAction: { type: 'NONE' },
      isReadyToConfirm: false,
      shouldReopenMic: true,
      quickReplies: [
        {
          labelHi: 'नई शिकायत दर्ज करनी है',
          labelEn: 'File a new complaint',
          text: 'भाई तीन दिन से हमारी गली में गंदा पानी आ रहा है',
          action: 'speak_reply',
        },
        {
          labelHi: 'शुक्रिया, बस इतना ही',
          labelEn: 'Thanks, that is all',
          text: 'शुक्रिया, बस इतना ही',
          action: 'end',
        },
      ],
    });
  }

  // 6. Warm Goodbye / Thanks ("शुक्रिया, बस इतना ही")
  if (rawMessage && isThanksOrGoodbye(rawMessage) && prevDraft.expects !== 'confirmation') {
    const hi = 'आपका बहुत धन्यवाद! जब भी कोई काम हो, बस गोले पर टैप करके बात कर लीजिए। नमस्ते!';
    const en = 'You are very welcome! Just tap the orb anytime you need help. Take care!';
    return makeResponse({
      replyLang,
      hiDisplay: hi,
      hiSpoken: hi,
      enDisplay: en,
      enSpoken: en,
      emotion: 'celebrating',
      stage: 'greeting',
      intent: 'goodbye',
      expects: 'idle',
      draftComplaint: createEmptyDraft('greeting', 'idle'),
      extraction: null,
      uiAction: { type: 'NONE' },
      isReadyToConfirm: false,
      shouldReopenMic: false,
      quickReplies: [],
    });
  }

  // 7. Warm Human Greeting (when starting a fresh call)
  if (rawMessage && isGreeting(rawMessage) && !prevDraft.issueTranscript) {
    const hi = 'नमस्ते जी! मैं वॉइस टू वार्ड साथी हूँ। बताइए, आपके मोहल्ले या घर के आसपास क्या परेशानी चल रही है?';
    const en = "Namaste! I'm Voice2Ward Saathi. Tell me what's going on in your neighborhood and I'll help get it sorted.";
    return makeResponse({
      replyLang,
      hiDisplay: hi,
      hiSpoken: hi,
      enDisplay: en,
      enSpoken: en,
      emotion: 'helpful',
      stage: 'gathering_issue',
      intent: 'greeting',
      expects: 'issue',
      draftComplaint: { ...prevDraft, stage: 'gathering_issue', expects: 'issue' },
      uiAction: { type: 'NONE' },
      isReadyToConfirm: false,
      shouldReopenMic: true,
      quickReplies: [
        {
          labelHi: 'गली में 3 दिन से गंदा पानी आ रहा है',
          labelEn: 'Dirty water in my lane for 3 days',
          text: 'भाई तीन दिन से हमारी गली में गंदा पानी आ रहा है',
          action: 'speak_reply',
        },
        {
          labelHi: 'मेरी पुरानी शिकायत का स्टेटस बताओ',
          labelEn: 'Check my last complaint status',
          text: 'मेरी पुरानी शिकायत का स्टेटस बताओ',
          action: 'speak_reply',
        },
      ],
    });
  }

  // 8. Natural Mid-Conversation Corrections (Works at ANY point once an issue or draft exists!)
  if (rawMessage && (prevDraft.extraction || prevDraft.issueTranscript)) {
    const correction = detectHumanCorrection(rawMessage);
    if (correction && (prevDraft.extraction || prevDraft.locationText || correction.urgency)) {
      // Handle explicit question when user said "जगह बदल दो" without giving new location yet
      if (correction.askedFieldWithoutValue && !correction.location && !correction.name && !correction.problem && !correction.urgency) {
        const f = correction.askedFieldWithoutValue;
        const hi =
          f === 'location'
            ? 'कोई बात नहीं, सही मोहल्ला या गली का नाम बता दीजिए।'
            : f === 'name'
              ? 'ज़रूर, शिकायत पर आपका क्या नाम लिख दूँ?'
              : 'ठीक है, समस्या का सही विवरण बता दीजिए।';
        const en =
          f === 'location'
            ? 'No problem at all, which locality or street should I write instead?'
            : f === 'name'
              ? 'Sure, what name should I put on the complaint?'
              : 'Got it, tell me the updated issue details.';
        return makeResponse({
          replyLang,
          hiDisplay: hi,
          hiSpoken: hi,
          enDisplay: en,
          enSpoken: en,
          emotion: 'helpful',
          stage: 'editing',
          intent: 'ask_edit_field',
          expects: 'edit_field',
          draftComplaint: {
            ...prevDraft,
            stage: 'editing',
            expects: 'edit_field',
            pendingEditField: f,
          },
          extraction: prevDraft.extraction ?? null,
          uiAction: { type: 'NONE' },
          isReadyToConfirm: false,
          shouldReopenMic: true,
          quickReplies:
            f === 'location'
              ? [
                  {
                    labelHi: 'शास्त्री नगर, जोधपुर लिखो',
                    labelEn: 'Shastri Nagar, Jodhpur',
                    text: 'शास्त्री नगर, जोधपुर',
                    action: 'speak_reply',
                  },
                  {
                    labelHi: 'मेरी अभी की GPS लोकेशन ले लो',
                    labelEn: 'Use my current GPS location',
                    text: 'मेरी अभी की GPS लोकेशन ले लो',
                    action: 'gps',
                  },
                ]
              : [],
        });
      }

      // Apply location / name / problem / urgency patches cleanly without wiping other fields!
      let workingDraft = { ...prevDraft };
      let workingExtraction = prevDraft.extraction ? { ...prevDraft.extraction } : null;
      let uiAction: UiActionCommand = { type: 'NONE' };
      const changedNotesHi: string[] = [];
      const changedNotesEn: string[] = [];

      if (correction.location) {
        const geo = await resolveLocationGeocode(
          correction.location,
          workingDraft.locationText || workingExtraction?.location,
        );
        const finalLoc = geo.geocoded ? geo.formattedAddress : correction.location;
        workingDraft.locationText = finalLoc;
        workingDraft.ward = geo.ward || workingDraft.ward;
        workingDraft.landmark = geo.landmark || workingDraft.landmark;
        workingDraft.coordinates = geo.coordinates ?? workingDraft.coordinates ?? null;
        if (workingExtraction) {
          workingExtraction = patchExtractedGrievance(
            workingExtraction,
            'location',
            finalLoc,
            geo.coordinates ?? workingExtraction.gps_coordinates ?? null,
          );
          if (geo.ward) workingExtraction.ward = geo.ward;
        }
        if (geo.geocoded && geo.coordinates) {
          uiAction = {
            type: 'SEARCH_MAP',
            payload: {
              query: correction.location,
              formattedAddress: finalLoc,
              lat: geo.coordinates.lat,
              lng: geo.coordinates.lng,
            },
          };
        }
        const shortLoc = finalLoc.split(',').slice(0, 2).join(', ');
        changedNotesHi.push(`जगह ${shortLoc} कर दी है`);
        changedNotesEn.push(`updated the location to ${shortLoc}`);
      }

      if (correction.name) {
        workingDraft.citizenName = correction.name;
        if (workingExtraction) {
          workingExtraction = patchExtractedGrievance(workingExtraction, 'name', correction.name);
        }
        changedNotesHi.push(`नाम ${correction.name} कर दिया है`);
        changedNotesEn.push(`updated your name to ${correction.name}`);
      }

      if (correction.problem) {
        const reclassified = classifyCivicCategory(correction.problem);
        const nextCat: GrievanceCategory =
          reclassified.category && reclassified.score > 0
            ? reclassified.category
            : 'General Civic Issue';
        workingDraft.category = nextCat;
        workingDraft.department = DEPARTMENT_MAP[nextCat].department;
        workingDraft.categoryHint = nextCat;
        workingDraft.issue_description = correction.problem;
        workingDraft.issueTranscript = correction.problem;
        if (workingExtraction) {
          workingExtraction = patchExtractedGrievance(
            workingExtraction,
            'problem',
            correction.problem,
          );
        }
        changedNotesHi.push('समस्या का विवरण बदल दिया है');
        changedNotesEn.push('updated the issue description');
      }

      if (correction.urgency) {
        workingDraft.urgencyOverride = correction.urgency;
        if (workingExtraction) {
          workingExtraction = applyUrgencyToExtraction(workingExtraction, correction.urgency);
        }
        changedNotesHi.push('इसे ज़रूरी (हाई प्रायोरिटी) में डाल दिया है');
        changedNotesEn.push('marked it as High Priority');
      }

      if (workingExtraction) {
        const hi = `कोई बात नहीं, ${changedNotesHi.join(' और ')}। क्या अब इसे सर्वर पर भेज दूँ?`;
        const en = `No problem, I've ${changedNotesEn.join(' and ')}. Ready for me to dispatch it now?`;
        const resp = makeResponse({
          replyLang,
          hiDisplay: hi,
          hiSpoken: hi,
          enDisplay: en,
          enSpoken: en,
          emotion: 'confirming',
          stage: 'confirming_dispatch',
          intent: 'field_patched',
          expects: 'confirmation',
          draftComplaint: {
            ...workingDraft,
            extraction: workingExtraction,
            pendingEditField: null,
            expects: 'confirmation',
          },
          extraction: workingExtraction,
          uiAction: uiAction.type !== 'NONE' ? uiAction : { type: 'OPEN_REVIEW_CARD' },
          isReadyToConfirm: true,
          shouldReopenMic: true,
          quickReplies: [
            { labelHi: 'हाँ भेज दो', labelEn: 'Yes, send it', text: 'हाँ भेज दो', action: 'send' },
            {
              labelHi: 'इसे हाई प्रायोरिटी कर दो',
              labelEn: 'Make it high priority',
              text: 'उसे हाई प्रायोरिटी कर दो, बुजुर्ग लोग परेशान हैं',
              action: 'speak_reply',
            },
          ],
          engineUsed: workingExtraction.engine_used,
        });
        return polishReplyWithGeminiIfActive(resp, input, replyLang);
      }

      // If we patched location before extraction existed, fall through to finish slot check!
      Object.assign(prevDraft, workingDraft);
    }
  }

  // 9. Answering an explicit edit_field prompt ("शास्त्री नगर, जोधपुर")
  if (prevDraft.expects === 'edit_field' && prevDraft.pendingEditField && prevDraft.extraction && rawMessage) {
    const field = prevDraft.pendingEditField;
    let valueToApply = rawMessage;
    let coords = prevDraft.coordinates ?? null;
    let uiAction: UiActionCommand = { type: 'OPEN_REVIEW_CARD' };

    if (field === 'location') {
      const geo = await resolveLocationGeocode(rawMessage, prevDraft.locationText);
      if (geo.geocoded) {
        valueToApply = geo.formattedAddress;
        coords = geo.coordinates;
        uiAction = {
          type: 'SEARCH_MAP',
          payload: {
            query: rawMessage,
            formattedAddress: geo.formattedAddress,
            lat: geo.coordinates?.lat,
            lng: geo.coordinates?.lng,
          },
        };
      }
    }

    const patched = patchExtractedGrievance(prevDraft.extraction, field, valueToApply, coords);
    const shortVal = valueToApply.split(',').slice(0, 2).join(', ');
    const hi =
      field === 'location'
        ? `कोई बात नहीं, ${shortVal} कर दिया है। क्या अब शिकायत भेज दूँ?`
        : field === 'name'
          ? `ठीक है, नाम ${patched.citizen_name} लिख दिया है। अब भेज दूँ?`
          : 'ठीक है, समस्या अपडेट कर दी है। अब भेज दूँ?';
    const en = `All set, updated to ${shortVal}. Should I go ahead and send it now?`;

    return makeResponse({
      replyLang,
      hiDisplay: hi,
      hiSpoken: hi,
      enDisplay: en,
      enSpoken: en,
      emotion: 'confirming',
      stage: 'confirming_dispatch',
      intent: 'field_patched',
      expects: 'confirmation',
      draftComplaint: {
        ...prevDraft,
        category: patched.category,
        department: patched.department,
        categoryHint: patched.category,
        issue_description:
          field === 'problem'
            ? valueToApply
            : prevDraft.issue_description ?? patched.cleaned_transcript,
        issueTranscript: field === 'problem' ? valueToApply : prevDraft.issueTranscript,
        locationText: patched.location,
        citizenName: patched.citizen_name,
        coordinates: patched.gps_coordinates,
        pendingEditField: null,
        expects: 'confirmation',
        extraction: patched,
      },
      extraction: patched,
      uiAction,
      isReadyToConfirm: true,
      shouldReopenMic: true,
      quickReplies: [
        { labelHi: 'हाँ भेज दो', labelEn: 'Yes, send it', text: 'हाँ भेज दो', action: 'send' },
      ],
      engineUsed: patched.engine_used,
    });
  }

  // 10. Confirming Dispatch ("हाँ भेज दो" vs "नहीं बदलो")
  // If the citizen introduces NEW civic problem keywords (e.g. "नहीं, बिजली नहीं आ रही"),
  // do NOT trap them in ask_edit_field — fall through so Section 11 re-classifies immediately!
  const confirmTurnHasNewProblem = rawMessage ? classifyCivicCategory(rawMessage).score > 0 : false;
  if (prevDraft.expects === 'confirmation' && prevDraft.extraction && rawMessage && !confirmTurnHasNewProblem) {
    const yn = parseYesNo(rawMessage);
    if (yn === 'yes') {
      const hi = 'बढ़िया! अभी आपकी शिकायत विभाग के सर्वर पर भेज रहा हूँ...';
      const en = 'On it! Dispatching your complaint to the municipal server now...';
      return makeResponse({
        replyLang,
        hiDisplay: hi,
        hiSpoken: hi,
        enDisplay: en,
        enSpoken: en,
        emotion: 'celebrating',
        stage: 'post_dispatch_offer_pdf',
        intent: 'dispatch_confirmed',
        expects: 'post_dispatch',
        draftComplaint: {
          ...prevDraft,
          stage: 'post_dispatch_offer_pdf',
          expects: 'post_dispatch',
        },
        extraction: prevDraft.extraction,
        uiAction: { type: 'DISPATCH_COMPLAINT' },
        isReadyToConfirm: false,
        shouldDispatch: true,
        shouldReopenMic: false, // Client dispatches & then speaks Tracking ID + PDF offer
        quickReplies: [],
        engineUsed: prevDraft.extraction.engine_used,
      });
    }
    if (yn === 'no') {
      const hi = 'कोई बात नहीं, रुक गया हूँ। बताइए क्या बदलना है — जगह, नाम, या समस्या?';
      const en = 'No worries, holding off. What would you like to change — location, name, or problem?';
      return makeResponse({
        replyLang,
        hiDisplay: hi,
        hiSpoken: hi,
        enDisplay: en,
        enSpoken: en,
        emotion: 'helpful',
        stage: 'editing',
        intent: 'ask_edit_field',
        expects: 'edit_field',
        draftComplaint: {
          ...prevDraft,
          stage: 'editing',
          expects: 'edit_field',
          pendingEditField: null,
        },
        extraction: prevDraft.extraction,
        uiAction: { type: 'NONE' },
        isReadyToConfirm: false,
        shouldReopenMic: true,
        quickReplies: [
          {
            labelHi: 'जगह बदलकर शास्त्री नगर कर दो',
            labelEn: 'Change location to Shastri Nagar',
            text: 'अरे नहीं, शास्त्री नगर, जोधपुर लिखो',
            action: 'speak_reply',
          },
          {
            labelHi: 'नाम बदल दो',
            labelEn: 'Change name',
            text: 'नाम बदल दो',
            action: 'speak_reply',
          },
        ],
        engineUsed: prevDraft.extraction.engine_used,
      });
    }
  }

  // 11. Progressive Slot Filling + Always-On Dynamic Re-Classification
  // If we were in post_dispatch (previous complaint already sent) and user speaks a new issue,
  // start a completely clean draft with category: null, department: null, issue_description: null.
  const startingFreshAfterDispatch = inPostDispatch && Boolean(rawMessage);
  const workingDraft: ConversationDraftState = startingFreshAfterDispatch
    ? createEmptyDraft('gathering_issue', 'issue')
    : { ...prevDraft, completedActions: [...(prevDraft.completedActions ?? [])] };

  let searchMapAction: UiActionCommand = { type: 'NONE' };
  let switchedToCategory: GrievanceCategory | null = null;

  // Apply explicit overrideLocation (e.g. picked from Map modal)
  if (input.overrideLocation?.formattedAddress && !input.gpsJustResolved) {
    workingDraft.locationText = input.overrideLocation.formattedAddress;
    workingDraft.ward = input.overrideLocation.ward || workingDraft.ward;
    workingDraft.landmark = input.overrideLocation.landmark || workingDraft.landmark;
    workingDraft.coordinates = input.overrideLocation.coordinates ?? workingDraft.coordinates ?? null;
  }

  // ALWAYS re-classify on EVERY user turn whenever new problem keywords appear
  // (NEVER skip classification just because workingDraft.category is already set!).
  const freshCategoryCheck =
    rawMessage && !input.gpsJustResolved
      ? classifyCivicCategory(rawMessage)
      : { category: null, score: 0 };

  const previousCategory: GrievanceCategory | null =
    workingDraft.category ?? workingDraft.categoryHint ?? workingDraft.extraction?.category ?? null;

  const hasExplicitNewDomainProblem = Boolean(
    freshCategoryCheck.category && freshCategoryCheck.score > 0,
  );

  // Also detect when user switches from an existing category (e.g. Water Supply)
  // to a non-water General Civic Issue (e.g. stray dogs, fallen tree, loud noise, park issue)
  const isSwitchToGeneralCivicIssue = Boolean(
    !hasExplicitNewDomainProblem &&
      rawMessage &&
      !input.gpsJustResolved &&
      previousCategory &&
      previousCategory !== 'General Civic Issue' &&
      prevDraft.expects !== 'location' &&
      prevDraft.expects !== 'name' &&
      prevDraft.expects !== 'gps_confirm' &&
      hasGeneralCivicIssueKeywords(rawMessage),
  );

  if (hasExplicitNewDomainProblem && freshCategoryCheck.category) {
    const newCat = freshCategoryCheck.category;
    if (previousCategory && newCat !== previousCategory) {
      switchedToCategory = newCat;
    }
    workingDraft.category = newCat;
    workingDraft.department = DEPARTMENT_MAP[newCat].department;
    workingDraft.categoryHint = newCat;
    workingDraft.issue_description = rawMessage;
    workingDraft.issueTranscript = rawMessage;
    workingDraft.extraction = null;
    workingDraft.urgencyOverride = null;

    const { cleaned } = cleanIndianCivicTranscript(rawMessage);
    const speechName = extractNameFromSpeech(cleaned);
    if (speechName) workingDraft.citizenName = speechName;
    const speechLoc = extractLocationFromSpeech(cleaned);
    if (speechLoc.foundInSpeech) {
      const geo = await resolveLocationGeocode(speechLoc.location);
      workingDraft.locationText = geo.geocoded ? geo.formattedAddress : speechLoc.location;
      workingDraft.ward = geo.ward || speechLoc.ward || workingDraft.ward;
      workingDraft.landmark = geo.landmark || speechLoc.landmark || workingDraft.landmark;
      workingDraft.coordinates = geo.coordinates ?? workingDraft.coordinates ?? null;
      if (geo.geocoded && geo.coordinates) {
        searchMapAction = {
          type: 'SEARCH_MAP',
          payload: {
            query: speechLoc.location,
            formattedAddress: geo.formattedAddress,
            lat: geo.coordinates.lat,
            lng: geo.coordinates.lng,
          },
        };
      }
    }
  } else if (isSwitchToGeneralCivicIssue) {
    const generalCat: GrievanceCategory = 'General Civic Issue';
    switchedToCategory = generalCat;
    workingDraft.category = generalCat;
    workingDraft.department = DEPARTMENT_MAP[generalCat].department;
    workingDraft.categoryHint = generalCat;
    workingDraft.issue_description = rawMessage;
    workingDraft.issueTranscript = rawMessage;
    workingDraft.extraction = null;
    workingDraft.urgencyOverride = null;

    const { cleaned } = cleanIndianCivicTranscript(rawMessage);
    const speechName = extractNameFromSpeech(cleaned);
    if (speechName) workingDraft.citizenName = speechName;
    const speechLoc = extractLocationFromSpeech(cleaned);
    if (speechLoc.foundInSpeech) {
      const geo = await resolveLocationGeocode(speechLoc.location);
      workingDraft.locationText = geo.geocoded ? geo.formattedAddress : speechLoc.location;
      workingDraft.ward = geo.ward || speechLoc.ward || workingDraft.ward;
      workingDraft.landmark = geo.landmark || speechLoc.landmark || workingDraft.landmark;
      workingDraft.coordinates = geo.coordinates ?? workingDraft.coordinates ?? null;
    }
  } else if (prevDraft.expects === 'gps_confirm') {
    const yn = parseYesNo(rawMessage);
    if (yn === 'no') {
      workingDraft.locationText = undefined;
      workingDraft.pendingGpsLocation = null;
      const hi = 'ठीक है, वो जगह हटा दी। आप खुद मोहल्ले या शहर का नाम बता दीजिए।';
      const en = 'No problem, cleared that. Please tell me the locality or city name instead.';
      return makeResponse({
        replyLang,
        hiDisplay: hi,
        hiSpoken: hi,
        enDisplay: en,
        enSpoken: en,
        emotion: 'helpful',
        stage: 'gathering_location',
        intent: 'ask_location',
        expects: 'location',
        draftComplaint: { ...workingDraft, stage: 'gathering_location', expects: 'location' },
        uiAction: { type: 'NONE' },
        isReadyToConfirm: false,
        shouldReopenMic: true,
        quickReplies: [
          {
            labelHi: 'जोधपुर के सरदारपुरा में है',
            labelEn: "It's in Sardarpura, Jodhpur",
            text: 'जोधपुर के सरदारपुरा में है',
            action: 'speak_reply',
          },
        ],
      });
    }
    // If yes -> keep pendingGpsLocation and proceed smoothly to name/confirmation!
    workingDraft.pendingGpsLocation = null;
  } else if (prevDraft.expects === 'location' && prevDraft.issueTranscript && !startingFreshAfterDispatch) {
    if (!input.overrideLocation?.formattedAddress && rawMessage) {
      const { cleaned } = cleanIndianCivicTranscript(rawMessage);
      const parsedLoc = extractLocationFromSpeech(cleaned);
      const rawCandidate = parsedLoc.foundInSpeech
        ? parsedLoc.location
        : cleaned
            .replace(/^(?:यह|ये|समस्या|मेरा\s+पता|जगह)\s+/g, '')
            .replace(/\s+(?:में\s+है|है|पर\s+है|में)$/g, '')
            .trim();

      const geo = await resolveLocationGeocode(rawCandidate);
      workingDraft.locationText = geo.geocoded ? geo.formattedAddress : rawCandidate;
      workingDraft.ward = geo.ward || parsedLoc.ward || workingDraft.ward;
      workingDraft.landmark = geo.landmark || parsedLoc.landmark || workingDraft.landmark;
      workingDraft.coordinates = geo.coordinates ?? workingDraft.coordinates ?? null;

      if (geo.geocoded && geo.coordinates) {
        searchMapAction = {
          type: 'SEARCH_MAP',
          payload: {
            query: rawCandidate,
            formattedAddress: geo.formattedAddress,
            lat: geo.coordinates.lat,
            lng: geo.coordinates.lng,
          },
        };
      }
    }
  } else if (prevDraft.expects === 'name' && prevDraft.issueTranscript && !startingFreshAfterDispatch) {
    if (isSkipName(rawMessage)) {
      workingDraft.nameSkipped = true;
      workingDraft.citizenName = 'Concerned Citizen';
    } else {
      const parsedName = extractNameFromSpeech(rawMessage);
      const fallbackName = rawMessage
        .replace(/^(?:मेरा\s+नाम|नाम|मैं|my\s+name\s+is|i\s+am)\s+/i, '')
        .replace(/\s+(?:है|हूँ|हूं|बोल\s+रहा\s+हूँ|बोल\s+रही\s+हूँ|जी)$/i, '')
        .trim()
        .slice(0, 48);
      workingDraft.citizenName = parsedName || fallbackName || 'Concerned Citizen';
    }
  } else {
    // New civic issue turn (non-keyword General Civic Issue or adding detail)
    if (rawMessage) {
      workingDraft.issueTranscript = workingDraft.issueTranscript
        ? `${workingDraft.issueTranscript}. ${rawMessage}`
        : rawMessage;
      workingDraft.issue_description = workingDraft.issueTranscript;
    }
    const { cleaned } = cleanIndianCivicTranscript(rawMessage);
    const speechName = extractNameFromSpeech(cleaned);
    if (speechName) {
      workingDraft.citizenName = speechName;
    }
    const speechLoc = extractLocationFromSpeech(cleaned);
    if (speechLoc.foundInSpeech && !workingDraft.locationText) {
      const geo = await resolveLocationGeocode(speechLoc.location);
      workingDraft.locationText = geo.geocoded ? geo.formattedAddress : speechLoc.location;
      workingDraft.ward = geo.ward || speechLoc.ward || workingDraft.ward;
      workingDraft.landmark = geo.landmark || speechLoc.landmark || workingDraft.landmark;
      workingDraft.coordinates = geo.coordinates ?? workingDraft.coordinates ?? null;
      if (geo.geocoded && geo.coordinates) {
        searchMapAction = {
          type: 'SEARCH_MAP',
          payload: {
            query: speechLoc.location,
            formattedAddress: geo.formattedAddress,
            lat: geo.coordinates.lat,
            lng: geo.coordinates.lng,
          },
        };
      }
    }
  }

  // If no civic issue detected yet, gently clarify like a real human (keeping category/department/issue_description null!)
  if (
    !workingDraft.issueTranscript ||
    (!hasCivicIssueContent(workingDraft.issueTranscript) &&
      workingDraft.issueTranscript.length < 12)
  ) {
    const hi =
      'माफ़ कीजिए, मैं ठीक से समझ नहीं पाया। आप बिजली, कचरा, सड़क, नाली, स्ट्रीटलाइट, पानी या किसी भी नागरिक समस्या के बारे में आराम से बताइए।';
    const en =
      "Sorry, I didn't quite catch that. Tell me about any civic issue — electricity, garbage, roads, drains, streetlights, water, or anything else in your area.";
    return makeResponse({
      replyLang,
      hiDisplay: hi,
      hiSpoken: hi,
      enDisplay: en,
      enSpoken: en,
      emotion: 'clarifying',
      stage: 'gathering_issue',
      intent: 'clarify',
      expects: 'issue',
      draftComplaint: {
        ...workingDraft,
        category: null,
        department: null,
        issue_description: null,
        categoryHint: undefined,
        issueTranscript: '',
        stage: 'gathering_issue',
        expects: 'issue',
      },
      uiAction: { type: 'NONE' },
      isReadyToConfirm: false,
      shouldReopenMic: true,
      quickReplies: [
        {
          labelHi: 'सुबह से बिजली का ट्रांसफार्मर खराब है',
          labelEn: 'Transformer tripped since morning',
          text: 'सुबह से बिजली का ट्रांसफार्मर खराब हो गया है',
          action: 'speak_reply',
        },
        {
          labelHi: 'गली में 5 दिन से कचरा पड़ा है',
          labelEn: 'Garbage uncollected for 5 days',
          text: 'गली में पाँच दिन से कचरा नहीं उठा है और बदबू आ रही है',
          action: 'speak_reply',
        },
      ],
    });
  }

  // Build effective profile:
  // If the citizen has not spoken or chosen a location yet in this call, keep location null
  // so Saathi naturally asks which lane/area this issue is happening in (and offers their
  // saved profile address as a one-tap quick reply if one exists).
  const hasExplicitCallLocation = Boolean(
    workingDraft.locationText || input.overrideLocation?.formattedAddress,
  );
  const effectiveProfile: CitizenProfile | null = profile
    ? {
        ...profile,
        fullName: workingDraft.citizenName || profile.fullName,
        location: hasExplicitCallLocation ? profile.location : null,
      }
    : workingDraft.citizenName
      ? {
          fullName: workingDraft.citizenName,
          phone: '',
          profileCompleted: false,
          profileSkipped: true,
          location: null,
        }
      : null;

  let extraction = await extractCivicGrievance({
    transcript: workingDraft.issueTranscript,
    profile: effectiveProfile,
    overrideLocation: workingDraft.locationText
      ? {
          formattedAddress: workingDraft.locationText,
          ward: workingDraft.ward,
          landmark: workingDraft.landmark,
          coordinates: workingDraft.coordinates ?? null,
        }
      : null,
    categoryHint: workingDraft.category ?? workingDraft.categoryHint,
  });

  if (workingDraft.urgencyOverride) {
    extraction = applyUrgencyToExtraction(extraction, workingDraft.urgencyOverride);
  }

  workingDraft.category = extraction.category;
  workingDraft.department = extraction.department;
  workingDraft.categoryHint = extraction.category;
  workingDraft.issue_description = workingDraft.issue_description || extraction.cleaned_transcript;

  // Always guarantee formal_letter_en & formal_letter_hi are dynamically synced to active draft.department & draft.issue_description
  const syncedLetters = buildFormalLetters({
    citizenName: extraction.citizen_name,
    citizenPhone: extraction.citizen_phone,
    category: extraction.category,
    department: workingDraft.department,
    issueDescription: workingDraft.issue_description,
    location: extraction.location,
    ward: extraction.ward,
    landmark: extraction.landmark,
    duration: extraction.duration,
    urgency: extraction.urgency,
    summaryEn: extraction.cleaned_summary_en,
    summaryHi: extraction.cleaned_summary_hi,
    gpsCoordinates: extraction.gps_coordinates,
  });
  extraction = {
    ...extraction,
    department: workingDraft.department,
    formal_letter_en: syncedLetters.formalLetterEn,
    formal_letter_hi: syncedLetters.formalLetterHi,
  };

  const switchPrefixHi = switchedToCategory
    ? `ठीक है, इसे ${DEPT_HI_SHORT[switchedToCategory]} (${DEPARTMENT_MAP[switchedToCategory].department}) की शिकायत के तौर पर नोट कर लिया है। `
    : '';
  const switchPrefixEn = switchedToCategory
    ? `Got it, switched this to ${DEPARTMENT_MAP[switchedToCategory].department}. `
    : '';

  // Slot 1: Missing Location -> Ask empathetically like a real human!
  if (extraction.location_missing) {
    const q = buildEmpatheticLocationQuestion(extraction, replyLang, turnSeed);
    const locationReplies: ConversationQuickReply[] = [
      {
        labelHi: 'जोधपुर के सरदारपुरा में है',
        labelEn: "It's in Sardarpura, Jodhpur",
        text: 'जोधपुर के सरदारपुरा में है',
        action: 'speak_reply',
      },
      {
        labelHi: 'मेरी अभी की GPS लोकेशन ले लो',
        labelEn: 'Use my current GPS location',
        text: 'मेरी अभी की GPS लोकेशन ले लो',
        action: 'gps',
      },
    ];
    if (profile?.location?.formattedAddress) {
      const savedShort = profile.location.formattedAddress.split(',').slice(0, 2).join(', ');
      locationReplies.push({
        labelHi: `मेरा सेव पता (${savedShort})`,
        labelEn: `Use saved address (${savedShort})`,
        text: profile.location.formattedAddress,
        action: 'speak_reply',
      });
    } else {
      locationReplies.push({
        labelHi: 'मैप पर चुनें',
        labelEn: 'Pick on Map',
        text: '',
        action: 'map',
      });
    }

    const resp = makeResponse({
      replyLang,
      hiDisplay: `${switchPrefixHi}${q.hi}`,
      hiSpoken: `${switchPrefixHi}${q.hi}`,
      enDisplay: `${switchPrefixEn}${q.en}`,
      enSpoken: `${switchPrefixEn}${q.en}`,
      emotion: 'empathetic',
      stage: 'gathering_location',
      intent: 'ask_location',
      expects: 'location',
      draftComplaint: {
        ...workingDraft,
        stage: 'gathering_location',
        expects: 'location',
        extraction: null,
      },
      extraction: null,
      uiAction: { type: 'NONE' },
      isReadyToConfirm: false,
      shouldReopenMic: true,
      quickReplies: locationReplies,
      engineUsed: extraction.engine_used,
    });
    return polishReplyWithGeminiIfActive(resp, input, replyLang);
  }

  // Slot 2: Missing Name (when profile was skipped and user hasn't spoken/skipped name yet)
  const hasRealName =
    extraction.citizen_name &&
    extraction.citizen_name.trim().length > 0 &&
    extraction.citizen_name !== 'Concerned Citizen';

  if (!hasRealName && !workingDraft.nameSkipped && profile?.profileSkipped) {
    const connHi = pickConnector('hi', turnSeed);
    const connEn = pickConnector('en', turnSeed);
    const shortLoc = extraction.location.split(',').slice(0, 2).join(', ');
    const hi = `${switchPrefixHi}${connHi}, ${shortLoc} नोट कर लिया। शिकायत पर आपका नाम क्या लिख दूँ? चाहें तो 'नाम छोड़ दो' बोल दीजिए।`;
    const en = `${switchPrefixEn}${connEn}, noted ${shortLoc}. What name should I put on the letter? Or just say "skip name".`;
    const resp = makeResponse({
      replyLang,
      hiDisplay: hi,
      hiSpoken: hi,
      enDisplay: en,
      enSpoken: en,
      emotion: 'helpful',
      stage: 'gathering_name',
      intent: 'ask_name',
      expects: 'name',
      draftComplaint: {
        ...workingDraft,
        locationText: extraction.location,
        ward: extraction.ward,
        landmark: extraction.landmark,
        coordinates: extraction.gps_coordinates,
        stage: 'gathering_name',
        expects: 'name',
        extraction: null,
      },
      extraction: null,
      uiAction: searchMapAction,
      isReadyToConfirm: false,
      shouldReopenMic: true,
      quickReplies: [
        {
          labelHi: 'मेरा नाम राजेश शर्मा है',
          labelEn: 'My name is Rajesh Sharma',
          text: 'मेरा नाम राजेश शर्मा है',
          action: 'speak_reply',
        },
        {
          labelHi: 'नाम छोड़ दो',
          labelEn: 'Skip name',
          text: 'नाम छोड़ दो',
          action: 'speak_reply',
        },
      ],
      engineUsed: extraction.engine_used,
    });
    return polishReplyWithGeminiIfActive(resp, input, replyLang);
  }

  // Slot 3: All details ready -> Reveal 3D Official Complaint Card & ask warm 2-sentence spoken confirmation!
  const deptHi = DEPT_HI_SHORT[extraction.category] || extraction.department;
  const issueHi = ISSUE_HI_SHORT[extraction.category] || 'नागरिक समस्या';
  const shortLoc = extraction.location.split(',').slice(0, 2).join(', ');
  const durPhraseHi =
    extraction.duration && extraction.duration !== 'Ongoing'
      ? ` ${extraction.duration
          .replace(/^3 days$/i, 'तीन दिन से')
          .replace(/^2 days$/i, 'दो दिन से')
          .replace(/^5 days$/i, 'पाँच दिन से')
          .replace(/^Since this morning$/i, 'सुबह से')
          .replace(/^Since yesterday$/i, 'कल से')
          .replace(/(\d+)\s*days?/i, '$1 दिन से')}`
      : '';

  const hi = `${switchPrefixHi}मैंने ${deptHi} के लिए आपकी औपचारिक शिकायत तैयार कर दी है — ${shortLoc} में${durPhraseHi} ${issueHi} के लिए। क्या मैं इसे अभी सर्वर पर भेज दूँ?`;
  const en = `${switchPrefixEn}I've drafted your official complaint for ${extraction.department} regarding ${extraction.category} at ${shortLoc}. Should I go ahead and dispatch it now?`;

  const resp = makeResponse({
    replyLang,
    hiDisplay: hi,
    hiSpoken: hi,
    enDisplay: en,
    enSpoken: en,
    emotion: 'confirming',
    stage: 'confirming_dispatch',
    intent: 'ready_for_confirmation',
    expects: 'confirmation',
    draftComplaint: {
      ...workingDraft,
      locationText: extraction.location,
      ward: extraction.ward,
      landmark: extraction.landmark,
      coordinates: extraction.gps_coordinates,
      citizenName: extraction.citizen_name,
      stage: 'confirming_dispatch',
      expects: 'confirmation',
      extraction,
    },
    extraction,
    uiAction:
      searchMapAction.type !== 'NONE'
        ? {
            type: 'OPEN_REVIEW_CARD',
            payload: searchMapAction.payload,
          }
        : { type: 'OPEN_REVIEW_CARD' },
    isReadyToConfirm: true,
    shouldReopenMic: true,
    quickReplies: [
      { labelHi: 'हाँ भेज दो', labelEn: 'Yes, send it', text: 'हाँ भेज दो', action: 'send' },
      {
        labelHi: 'जगह बदलकर शास्त्री नगर कर दो',
        labelEn: 'Change location to Shastri Nagar',
        text: 'अरे नहीं, सरदारपुरा नहीं शास्त्री नगर लिखो',
        action: 'speak_reply',
      },
      {
        labelHi: 'इसे हाई प्रायोरिटी कर दो',
        labelEn: 'Mark High Priority',
        text: 'उसे हाई प्रायोरिटी कर दो, बुजुर्ग लोग परेशान हैं',
        action: 'speak_reply',
      },
    ],
    engineUsed: extraction.engine_used,
  });

  return polishReplyWithGeminiIfActive(resp, input, replyLang);
}
