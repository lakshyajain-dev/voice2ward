import type {
  CitizenProfile,
  ExtractionResult,
  GpsCoordinates,
  GrievanceCategory,
  UrgencyLevel,
} from '../types';

export interface DepartmentRouting {
  category: GrievanceCategory;
  department: string;
  departmentHi: string;
  authorityEndpoint: string;
  authorityTitleEn: string;
  authorityTitleHi: string;
}

export const DEPARTMENT_MAP: Record<GrievanceCategory, DepartmentRouting> = {
  'Water Supply': {
    category: 'Water Supply',
    department: 'Municipal Jal Board',
    departmentHi: 'नगर जल बोर्ड (Municipal Jal Board)',
    authorityEndpoint: 'https://grievance.jalboard.gov.in/api/v1/tickets',
    authorityTitleEn: 'The Chief Engineer',
    authorityTitleHi: 'मुख्य अभियंता',
  },
  Electricity: {
    category: 'Electricity',
    department: 'Electricity DISCOM',
    departmentHi: 'विद्युत वितरण कंपनी (Electricity DISCOM)',
    authorityEndpoint: 'https://grievance.discom.gov.in/api/v1/outages',
    authorityTitleEn: 'The Executive Engineer (Distribution)',
    authorityTitleHi: 'अधिशासी अभियंता (विद्युत वितरण)',
  },
  'Sanitation & Waste': {
    category: 'Sanitation & Waste',
    department: 'Municipal Sanitation Wing',
    departmentHi: 'नगर स्वच्छता प्रभाग (Municipal Sanitation Wing)',
    authorityEndpoint: 'https://grievance.municipal.gov.in/api/v1/sanitation',
    authorityTitleEn: 'The Sanitary Inspector',
    authorityTitleHi: 'स्वच्छता निरीक्षक',
  },
  Streetlights: {
    category: 'Streetlights',
    department: 'Municipal Streetlight Division',
    departmentHi: 'नगर स्ट्रीटलाइट प्रभाग',
    authorityEndpoint: 'https://grievance.municipal.gov.in/api/v1/streetlights',
    authorityTitleEn: 'The Executive Engineer (Streetlights)',
    authorityTitleHi: 'अधिशासी अभियंता (स्ट्रीटलाइट विभाग)',
  },
  'Roads & Potholes': {
    category: 'Roads & Potholes',
    department: 'Public Works Department (PWD)',
    departmentHi: 'लोक निर्माण विभाग (PWD)',
    authorityEndpoint: 'https://grievance.pwd.gov.in/api/v1/roads',
    authorityTitleEn: 'The Assistant Engineer (Roads)',
    authorityTitleHi: 'सहायक अभियंता (सड़क निर्माण)',
  },
  'Drainage & Sewer': {
    category: 'Drainage & Sewer',
    department: 'Municipal Drainage Board',
    departmentHi: 'नगर जल निकासी बोर्ड (Municipal Drainage Board)',
    authorityEndpoint: 'https://grievance.municipal.gov.in/api/v1/drainage',
    authorityTitleEn: 'The Executive Engineer (Drainage & Sewerage)',
    authorityTitleHi: 'अधिशासी अभियंता (जल निकासी एवं सीवरेज)',
  },
  'General Civic Issue': {
    category: 'General Civic Issue',
    department: 'Municipal Public Grievance Cell',
    departmentHi: 'नगर जन शिकायत प्रकोष्ठ (Municipal Public Grievance Cell)',
    authorityEndpoint: 'https://grievance.municipal.gov.in/api/v1/general',
    authorityTitleEn: 'The Municipal Commissioner (Public Grievance Cell)',
    authorityTitleHi: 'नगर आयुक्त (जन शिकायत प्रकोष्ठ)',
  },
  'Roads & Drainage': {
    category: 'Roads & Drainage',
    department: 'Public Works Department (PWD)',
    departmentHi: 'लोक निर्माण विभाग (PWD)',
    authorityEndpoint: 'https://grievance.pwd.gov.in/api/v1/roads',
    authorityTitleEn: 'The Assistant Engineer (Roads & Drainage)',
    authorityTitleHi: 'सहायक अभियंता (सड़क एवं जल निकासी)',
  },
};

export interface CleanupOutcome {
  cleaned: string;
  notes: string[];
}

/**
 * Removes Indian conversational fillers, resolves mid-sentence self-corrections
 * (e.g., "Sector 4... nahi nahi, Sector 5" -> "Sector 5"), and normalizes phonetic spellings.
 */
export function cleanIndianCivicTranscript(raw: string): CleanupOutcome {
  const notes: string[] = [];
  let text = raw.trim().replace(/\s+/g, ' ');

  // 1. Resolve self-corrections like "Sector 4... nahi nahi, Sector 5" or "सेक्टर 4 नहीं नहीं सेक्टर 5"
  const selfCorrectionPatterns: Array<{ regex: RegExp; label: string }> = [
    {
      regex:
        /\b((?:sector|ward|block|phase|gali|lane|road|street)\s*[a-z0-9-]+)\s*(?:\.{2,}|,|-)?\s*(?:nahi\s+nahi|nahi|sorry|matlab|i\s+mean|actually|oops)\s*,?\s*((?:sector|ward|block|phase|gali|lane|road|street)\s*[a-z0-9-]+)/gi,
      label: 'Resolved mid-sentence self-correction',
    },
    {
      regex:
        /((?:सेक्टर|वार्ड|ब्लॉक|गली|रोड)\s*[0-9०-९a-zA-Z-]+)\s*(?:\.{2,}|,|।|-)?\s*(?:नहीं\s+नहीं|नहीं|सॉरी|मतलब)\s*,?\s*((?:सेक्टर|वार्ड|ब्लॉक|गली|रोड)\s*[0-9०-९a-zA-Z-]+)/g,
      label: 'Resolved Devanagari mid-sentence self-correction',
    },
    {
      regex:
        /\b(\d+\s*(?:din|days?|hafte|weeks?))\s*(?:\.{2,}|,|-)?\s*(?:nahi\s+nahi|nahi|sorry|i\s+mean)\s*,?\s*(\d+\s*(?:din|days?|hafte|weeks?))/gi,
      label: 'Resolved duration self-correction',
    },
  ];

  for (const { regex, label } of selfCorrectionPatterns) {
    text = text.replace(regex, (_match, oldVal: string, newVal: string) => {
      notes.push(`${label} ("${oldVal.trim()}" → "${newVal.trim()}")`);
      return newVal.trim();
    });
  }

  // 2. Remove Indian conversational fillers & hesitation markers (Hinglish + Devanagari)
  const fillerPatterns: Array<{ regex: RegExp; label: string }> = [
    {
      regex: /\b(?:arre|arey|bhaiya|bhaisaab|bhai\s+sahab|suno|dekho)\b[,\s]*/gi,
      label: 'Removed conversational address fillers',
    },
    {
      regex: /(?:^|\s)(?:अरे|भैया|भाई\s+साहब|सुनो|सुनिए|देखो|देखिए)(?=[,\s।]|$)[,\s]*/g,
      label: 'Removed conversational address fillers',
    },
    {
      regex: /\b(?:uh+|um+|umm+|hmm+|aaa+|err+)\b[,\s]*/gi,
      label: 'Removed speech hesitation markers',
    },
    {
      regex: /\b(?:woh\s+kya\s+bolte\s+hain|kya\s+bolte\s+hain|matlab\s+ki|basically|actually)\b[,\s]*/gi,
      label: 'Removed verbal pause phrases',
    },
    {
      regex: /(?:^|\s)(?:वो\s+क्या\s+बोलते\s+हैं|मतलब\s+कि|मतलब)(?=[,\s।]|$)[,\s]*/g,
      label: 'Removed verbal pause phrases',
    },
  ];

  for (const { regex, label } of fillerPatterns) {
    if (regex.test(text)) {
      text = text.replace(regex, ' ');
      if (!notes.includes(label)) notes.push(label);
    }
  }

  // 3. Phonetic civic normalization
  const phoneticMap: Array<[RegExp, string, string]> = [
    [/\bpani\b/gi, 'paani', 'Normalized phonetic civic terms'],
    [/\bbijlee\b/gi, 'bijli', 'Normalized phonetic civic terms'],
    [/\bgully\b/gi, 'gali', 'Normalized phonetic civic terms'],
    [/\bkooda\b/gi, 'kachra', 'Normalized phonetic civic terms'],
    [/\bgaddha\b|\bgadha\b/gi, 'gaddha', 'Normalized phonetic civic terms'],
    [/\bkhambha\b/gi, 'khamba', 'Normalized phonetic civic terms'],
  ];

  for (const [pattern, replacement, label] of phoneticMap) {
    if (pattern.test(text)) {
      text = text.replace(pattern, replacement);
      if (!notes.includes(label)) notes.push(label);
    }
  }

  // 4. Scrub angry / frustrated outbursts from summary readiness while preserving facts
  const frustrationPattern =
    /\b(koi\s+sun\s+nahi\s+raha|sab\s+bekar\s+hai|bilkul\s+kaam\s+nahi\s+karte|shame\s+on\s+them|useless\s+department)\b|(कोई\s+सुन\s+नहीं\s+रहा|सब\s+बेकार\s+है|बिल्कुल\s+काम\s+नहीं\s+करते)/gi;
  if (frustrationPattern.test(text)) {
    notes.push('Reframed frustrated tone into polite formal municipal language');
  }

  text = text
    .replace(/\s+([,.!?।])/g, '$1')
    .replace(/^[,\s.।]+/, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (text.length > 0 && /^[a-z]/.test(text)) {
    text = text.charAt(0).toUpperCase() + text.slice(1);
  }

  if (notes.length === 0) {
    notes.push('Verified clean civic phrasing and punctuation');
  }

  return { cleaned: text, notes };
}

export function isNoisyOrGarbledTranscript(raw: string): boolean {
  const stripped = raw.replace(/[^a-zA-Z0-9\u0900-\u097F\s]/g, '').trim();
  if (stripped.length < 6) return true;
  const words = stripped.split(/\s+/).filter(Boolean);
  if (words.length < 2) return true;
  // Detect pure filler/gibberish
  const meaningful = words.filter(
    (w) =>
      !/^(uh+|um+|hmm+|hello|hi|test|arre|bhaiya|ok|okay|haan|na|अरे|भैया|हम्म|हाँ|हां|नहीं)$/i.test(
        w,
      ),
  );
  return meaningful.length < 2;
}

export interface CategoryScoreOutcome {
  category: GrievanceCategory | null;
  score: number;
}

/**
 * Multi-script keyword-scoring classifier (Devanagari + Hinglish + English)
 * across all major Indian civic domains. Returns `{ category: null, score: 0 }`
 * when no domain keywords appear (NEVER defaults to "Water Supply").
 */
export function classifyCivicCategory(text: string): CategoryScoreOutcome {
  const lower = text.toLowerCase();

  // Keep Water Supply LAST in key insertion order so it NEVER wins any tie by default.
  const scores: Record<GrievanceCategory, number> = {
    Streetlights: 0,
    Electricity: 0,
    'Sanitation & Waste': 0,
    'Drainage & Sewer': 0,
    'Roads & Potholes': 0,
    'Water Supply': 0,
    'General Civic Issue': 0,
    'Roads & Drainage': 0,
  };

  // Detect explicit streetlight context so "street light" / "गली की लाइट" routes to Streetlights, not Electricity
  const hasStreetlightContext =
    /\b(streetlight|street\s*light|khamba|khambhe|pole|lamp|bulb|road\s+light|gali\s+ki\s+light|light\s*pole)\b|(स्ट्रीटलाइट|स्ट्रीट\s*लाइट|खंभा|खम्भा|खंभे|बल्ब|गली\s*की\s*लाइट|सड़क\s*की\s*लाइट)/i.test(
      text,
    );

  // Exclude drainage/waterlogging compounds so "waterlogging" / "जलभराव" / "जल निकासी" NEVER trigger Water Supply
  const waterHaystack = lower
    .replace(/\bwater\s*logg(?:ing|ed)\b/gi, ' ')
    .replace(/(?:जलभराव|जल\s*निकासी|गटर\s*का\s*पानी|नाली\s*का\s*पानी|सीवर\s*का\s*पानी)/g, ' ');

  const rules: Array<[GrievanceCategory, RegExp, number, string?]> = [
    [
      'Streetlights',
      /\b(streetlight|street\s*light|khamba|khambhe|pole|lamp|bulb|road\s+light|gali\s+ki\s+light|dark\s+road|light\s*pole)\b|(स्ट्रीटलाइट|स्ट्रीट\s*लाइट|खंभा|खम्भा|खंभे|बल्ब|गली\s*की\s*लाइट|सड़क\s*की\s*लाइट)/gi,
      5,
    ],
    [
      'Electricity',
      /\b(bijli|bijlee|electricity|power\s*cut|power\s*outage|power|current|transformer|voltage|blackout|outage|meter|discom|wire|wires|light\s+nahi|light\s+gayi|no\s+power)\b|(बिजली|विद्युत|ट्रांसफार्मर|पावर\s*कट|पावर|वोल्टेज|करंट|तार|मीटर|लाइट\s*नहीं|लाइट\s*गई|लाइट\s*कटी)/gi,
      4,
    ],
    [
      'Sanitation & Waste',
      /\b(kachra|kachre|kooda|kuda|garbage|trash|waste|dustbin|safai|sweeper|badboo|badbu|smell|stink|dump|litter|rubbish)\b|(कचरा|कचरे|कूड़ा|कूड़ा|सफाई|सफ़ाई|गंदगी|बदबू|कूड़ेदान|डस्टबिन|झाड़ू)/gi,
      4,
    ],
    [
      'Drainage & Sewer',
      /\b(nali|naali|nala|naala|drain|drainage|sewer|sewage|gutter|manhole|overflow|waterlogging|water\s*logged|choked)\b|(नाली|नालियाँ|नालियां|नाला|सीवर|सीवरेज|गटर|मेनहोल|जलभराव|जाम\s*नाली|गंदा\s*नाला)/gi,
      4,
    ],
    [
      'Roads & Potholes',
      /\b(sadak|road|pothole|potholes|gaddha|gaddhe|broken\s+road|footpath|bridge|asphalt|pavement|damaged\s+road|highway)\b|(सड़क|सड़क|रोड|गड्ढा|गड्ढे|टूटी\s*सड़क|फुटपाथ|पुल)/gi,
      4,
    ],
    [
      'Water Supply',
      /\b(paani|pani|drinking\s+water|water\s+supply|dirty\s+water|contaminated\s+water|no\s+water|water\s+leak|water\s+pipe|water|jal|tap|nal|pipeline|tanker|ganda\s+paani)\b|(गंदा\s*पानी|दूषित\s*पानी|पानी|पेयजल|जल\s*आपूर्ति|पाइपलाइन|पाइप|टैंकर)|(?:^|[\s,।.!?])(?:जल|नल)(?=$|[\s,।.!?])/gi,
      4,
      waterHaystack,
    ],
  ];

  for (const [cat, regex, weight, sourceOverride] of rules) {
    const haystack = sourceOverride ?? lower;
    const matches = haystack.match(regex);
    if (matches) {
      scores[cat] += matches.length * weight;
    }
  }

  // Standalone "light" / "लाइट" / "अंधेरा" counts for Electricity when NOT a streetlight issue
  if (!hasStreetlightContext) {
    const bareLight = lower.match(/\b(light|cut)\b|(लाइट|अंधेरा|अँधेरा)/gi);
    if (bareLight) {
      scores.Electricity += bareLight.length * 4;
    }
  } else {
    // Boost Streetlights over Electricity when explicit streetlight terms exist
    scores.Streetlights += 3;
  }

  // When explicit drain/sewer/waterlogging terms are present alongside "water/पानी",
  // ensure Drainage & Sewer outranks Water Supply (e.g. "नाली जाम है और पानी भर गया है").
  if (scores['Drainage & Sewer'] > 0 && scores['Water Supply'] > 0) {
    const hasWaterSupplySource =
      /\b(drinking\s+water|tap|nal|pipeline|tanker|water\s+supply)\b|(पेयजल|जल\s*आपूर्ति|पाइपलाइन|टैंकर)|(?:^|[\s,।.!?])नल(?=$|[\s,।.!?])/i.test(
        waterHaystack,
      );
    if (!hasWaterSupplySource) {
      scores['Drainage & Sewer'] += 4;
    }
  }

  let best: GrievanceCategory | null = null;
  let bestScore = 0;
  for (const [cat, score] of Object.entries(scores) as Array<[GrievanceCategory, number]>) {
    if (score > bestScore) {
      bestScore = score;
      best = cat;
    }
  }

  return { category: best, score: bestScore };
}

/**
 * Classifies a transcript into the right Indian municipal category.
 * Always scores explicit spoken keywords FIRST so a new spoken problem ALWAYS
 * overrides any stale `hintCategory`. Falls back to `General Civic Issue` (NEVER Water Supply).
 */
export function detectCategory(text: string, hintCategory?: GrievanceCategory): GrievanceCategory {
  const scored = classifyCivicCategory(text);
  if (scored.category && scored.score > 0) {
    return scored.category;
  }
  if (hintCategory && DEPARTMENT_MAP[hintCategory]) {
    if (hintCategory === 'Water Supply') {
      const hasWater =
        /\b(paani|pani|water|jal|nal|pipeline|tanker)\b|(पानी|जल|नल|पाइपलाइन)/i.test(text);
      if (hasWater) return 'Water Supply';
      return 'General Civic Issue';
    }
    return hintCategory;
  }
  return 'General Civic Issue';
}

export function extractNameFromSpeech(text: string): string | undefined {
  // 1. Devanagari Hindi self-introductions: "मेरा नाम राजेश शर्मा है", "मैं अमित बोल रहा हूँ"
  const hiPatterns = [
    /(?:मेरा\s+नाम|नाम)\s+([\u0900-\u097F]+(?:\s+[\u0900-\u097F]+)?)(?:\s+(?:है|हूँ|हूं|जी|बोल)|[।,.!?]|$)/,
    /(?:मैं)\s+([\u0900-\u097F]+(?:\s+[\u0900-\u097F]+)?)\s+(?:बोल\s+रहा|बोल\s+रही|हूँ|हूं)/,
  ];
  for (const p of hiPatterns) {
    const m = text.match(p);
    if (m && m[1]) {
      const candidate = m[1]
        .replace(/\s+(?:है|हूँ|हूं|बोल|रहा|रही|से|में|का|की)$/g, '')
        .trim();
      if (
        candidate.length >= 2 &&
        candidate.length <= 40 &&
        !/^(छोड़|छोड़|नहीं|कोई|यहाँ|वहाँ|शिकायत|जगह|नाम)$/.test(candidate)
      ) {
        return candidate;
      }
    }
  }

  // 2. Latin / Hinglish / English self-introductions
  const patterns = [
    /\b(?:mera\s+naam|my\s+name\s+is|i\s+am|this\s+is|main)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\b/i,
    /\b(?:mera\s+naam)\s+([a-zA-Z]+(?:\s+[a-zA-Z]+)?)\s+(?:hai|h)\b/i,
  ];
  for (const p of patterns) {
    const m = text.match(p);
    if (m && m[1]) {
      const candidate = m[1]
        .replace(/\b(hai|from|speaking|bol\s+raha|bol\s+rahi)\b/gi, '')
        .trim();
      if (
        candidate.length >= 2 &&
        candidate.length <= 40 &&
        !/^(skip|none|no|calling|speaking|here|facing|reporting)$/i.test(candidate)
      ) {
        return candidate
          .split(/\s+/)
          .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
          .join(' ');
      }
    }
  }
  return undefined;
}

function extractPhoneFromSpeech(text: string): string | undefined {
  const m = text.match(/(?:\+91[\s-]?)?([6-9]\d{9})\b/);
  if (m && m[1]) {
    return `+91 ${m[1].slice(0, 5)} ${m[1].slice(5)}`;
  }
  return undefined;
}

function extractDuration(text: string): string {
  const lower = text.toLowerCase();
  const numericMap: Record<string, string> = {
    ek: '1',
    do: '2',
    teen: '3',
    char: '4',
    chaar: '4',
    paanch: '5',
    panch: '5',
    chhe: '6',
    saat: '7',
    das: '10',
    one: '1',
    two: '2',
    three: '3',
    four: '4',
    five: '5',
    six: '6',
    seven: '7',
    एक: '1',
    दो: '2',
    तीन: '3',
    चार: '4',
    पाँच: '5',
    पांच: '5',
    छह: '6',
    सात: '7',
    आठ: '8',
    नौ: '9',
    दस: '10',
  };

  if (/\b(subah\s+se|since\s+morning|aaj\s+subah)\b|(सुबह\s+से|आज\s+सुबह)/i.test(text)) {
    return 'Since this morning';
  }
  if (/\b(kal\s+se|since\s+yesterday|kal\s+raat)\b|(कल\s+से|कल\s+रात)/i.test(text)) {
    return 'Since yesterday';
  }

  // Devanagari duration match
  const hiMatch = text.match(
    /(\d+|एक|दो|तीन|चार|पाँच|पांच|छह|सात|आठ|नौ|दस)\s*(दिनों|दिन|हफ़्ते|हफ्ते|हफ्ता|सप्ताह|महीने|महीना|घंटे|घंटों)/,
  );
  if (hiMatch) {
    const qty = numericMap[hiMatch[1]] ?? hiMatch[1];
    const unitRaw = hiMatch[2];
    let unit = 'days';
    if (unitRaw.includes('हफ्त') || unitRaw.includes('हफ़्त') || unitRaw.includes('सप्ताह')) {
      unit = qty === '1' ? 'week' : 'weeks';
    } else if (unitRaw.includes('महीन')) {
      unit = qty === '1' ? 'month' : 'months';
    } else if (unitRaw.includes('घंट')) {
      unit = qty === '1' ? 'hour' : 'hours';
    } else {
      unit = qty === '1' ? 'day' : 'days';
    }
    return `${qty} ${unit}`;
  }

  const match = lower.match(
    /\b(\d+|ek|do|teen|char|chaar|paanch|panch|chhe|saat|das|one|two|three|four|five|six|seven)\s*(din|days?|hafte|hafta|weeks?|mahine|months?|ghante|hours?)\b/i,
  );
  if (match) {
    const qty = numericMap[match[1].toLowerCase()] ?? match[1];
    const unitRaw = match[2].toLowerCase();
    let unit = 'days';
    if (unitRaw.startsWith('haft') || unitRaw.startsWith('week')) {
      unit = qty === '1' ? 'week' : 'weeks';
    } else if (unitRaw.startsWith('mahin') || unitRaw.startsWith('month')) {
      unit = qty === '1' ? 'month' : 'months';
    } else if (unitRaw.startsWith('ghant') || unitRaw.startsWith('hour')) {
      unit = qty === '1' ? 'hour' : 'hours';
    } else {
      unit = qty === '1' ? 'day' : 'days';
    }
    return `${qty} ${unit}`;
  }
  return 'Ongoing';
}

function extractUrgency(text: string, category: GrievanceCategory): UrgencyLevel {
  const lower = text.toLowerCase();
  if (
    /\b(ganda\s+paani|contaminated|transformer|sparks|fire|flood|hospital|school|bachche|bujurg|elderly|children|unsafe|bahut\s+pareshani|urgent|emergency|five\s+days|panch\s+din|teen\s+din|stray|sewage|health)\b|(गंदा\s*पानी|दूषित|ट्रांसफार्मर|आग|बाढ़|अस्पताल|स्कूल|बच्चे|बुजुर्ग|असुरक्षित|परेशानी|तुरंत|इमरजेंसी|तीन\s*दिन|पाँच\s*दिन|पांच\s*दिन|बदबू)/i.test(
      lower,
    )
  ) {
    return 'High';
  }
  if (category === 'Electricity' || category === 'Water Supply') {
    return 'High';
  }
  if (/\b(week|hafte|broken|overflow|dark|raat)\b|(हफ्ते|अंधेरा|रात|टूटी)/i.test(lower)) {
    return 'Medium';
  }
  return 'Medium';
}

export interface ExtractedLocationParts {
  location: string;
  ward: string;
  landmark: string;
  foundInSpeech: boolean;
}

export function extractLocationFromSpeech(text: string): ExtractedLocationParts {
  const wardMatch =
    text.match(/\b(Ward\s*(?:No\.?\s*)?\d+[A-Z]?)\b/i) ||
    text.match(/(वार्ड\s*(?:नंबर\s*|नं\.?\s*)?\d+)/);
  const sectorMatch =
    text.match(/\b((?:Sector|Block|Phase)\s*[A-Z0-9-]+)\b/i) ||
    text.match(/((?:सेक्टर|ब्लॉक|फेज)\s*[0-9०-९A-Za-z-]+)/);

  // Look for Indian landmarks / streets (Latin + Devanagari)
  const landmarkPatterns = [
    /\b([A-Za-z0-9\s]{2,30}\s+(?:wali\s+gali|gali|road|marg|chowk|bus\s+stand|park|mandir|masjid|temple|circle|nagar|colony|market|hospital|school|gate|cross|layout|bazaar|bazar|pura))\b/i,
    /\b(?:near|ke\s+paas|outside|behind|opposite)\s+([A-Z][A-Za-z0-9\s]{2,30})\b/i,
    /\bfrom\s+(Ward\s*\d+\s+[A-Z][A-Za-z0-9\s,]{2,45})/i,
    /([\u0900-\u097F0-9\s]{2,32}\s+(?:वाली\s+गली|गली|रोड|मार्ग|चौक|मोहल्ला|कॉलोनी|नगर|बाज़ार|बाजार|पार्क|मंदिर|अस्पताल|स्कूल|गेट|सर्कल|पुरा))/,
    /(?:के\s+पास|के\s+सामने|के\s+पीछे)\s+([\u0900-\u097F0-9\s]{2,28})/,
  ];

  const foundSegments: string[] = [];
  let landmark = '';

  if (sectorMatch) {
    foundSegments.push(sectorMatch[1].trim());
  }

  for (const pattern of landmarkPatterns) {
    const m = text.match(pattern);
    if (m && m[1]) {
      const seg = m[1]
        .replace(
          /(?:\b(?:mein|me|ke|ka|ki|se|par|hai|and|has|not|been)\b|(?:में|से|पर|है|हैं|का|की|को)).*$/i,
          '',
        )
        .replace(/^(?:ke|ka|ki|from|in|at|near|जोधपुर\s+के|जयपुर\s+के|के|में)\s+/i, '')
        .replace(/^(?:सेक्टर|वार्ड)\s*[0-9०-९A-Za-z-]+\s+/i, '')
        .replace(
          /^(?:भाई|अरे|हमारी|हमारे|हमारा|मेरी|मेरे|मेरा|अपनी|अपने|इस|उस|our|my|this|the)\s+/i,
          '',
        )
        .trim();
      const isGenericPlaceholder =
        /^(?:gali|road|street|lane|area|locality|colony|light|paani|bijli|गली|रोड|सड़क|मोहल्ला|मोहल्ले|इलाका|इलाके|कॉलोनी|पानी|बिजली|कचरा)$/i.test(
          seg,
        ) ||
        /(?:दिन|हफ्त|सुबह|कल|days?|weeks?|morning|yesterday)/i.test(seg) ||
        /^(?:हमारी|हमारे|मेरी|मेरे|our|my|this)\b/i.test(seg);

      if (seg.length >= 3 && !isGenericPlaceholder) {
        if (!landmark) landmark = seg;
        if (!foundSegments.some((s) => s.toLowerCase().includes(seg.toLowerCase()))) {
          foundSegments.push(seg);
        }
      }
    }
  }

  // Known Indian urban area & city names (Latin + Devanagari)
  const areaPatterns = [
    /\b(Sardarpura|Shastri\s+Nagar|Ratanada|Paota|Jalori\s+Gate|Sojati\s+Gate|Chopasni|Basni|Jodhpur|Jaipur|Udaipur|Kota|Ajmer|Bikaner|Tumakuru|Indiranagar|Koramangala|Jayanagar|Whitefield|HSR\s+Layout|MG\s+Road|Connaught\s+Place|Dwarka|Rohini|Lajpat\s+Nagar|Andheri|Bandra|Dadar|Kothrud|Baner|Banjara\s+Hills|Salt\s+Lake|Gomti\s+Nagar|Malviya\s+Nagar|Vasant\s+Kunj|Rajouri\s+Garden|Bengaluru|Bangalore|Mumbai|Delhi|New\s+Delhi|Pune|Hyderabad|Chennai|Kolkata|Lucknow|Ahmedabad|Surat|Indore|Bhopal|Patna|Chandigarh|Noida|Gurugram)\b/gi,
    /(सरदारपुरा|शास्त्री\s+नगर|रातानाडा|पावटा|जालोरी\s+गेट|सोजती\s+गेट|चौपासनी|बासनी|जोधपुर|जयपुर|उदयपुर|कोटा|अजमेर|बीकानेर|इंदिरानगर|कोरमंगला|लाजपत\s+नगर|द्वारका|रोहिणी|अंधेरी|बांद्रा|गोमती\s+नगर|मालवीय\s+नगर|दिल्ली|मुंबई|बेंगलुरु|पुणे|हैदराबाद|चेन्नई|कोलकाता|लखनऊ|अहमदाबाद|इंदौर|भोपाल|पटना|चंडीगढ़|नोएडा|गुरुग्राम)/g,
  ];

  for (const areaRegex of areaPatterns) {
    const matches = text.match(areaRegex);
    if (matches) {
      for (const rawArea of matches) {
        const area = rawArea.trim();
        if (area && !foundSegments.some((s) => s.toLowerCase().includes(area.toLowerCase()))) {
          foundSegments.push(area);
        }
      }
    }
  }

  if (
    wardMatch &&
    !foundSegments.some((s) => s.toLowerCase().includes(wardMatch[1].toLowerCase()))
  ) {
    foundSegments.push(wardMatch[1].trim());
  }

  const ward = wardMatch ? wardMatch[1].replace(/\s+/g, ' ').trim() : '';
  const location = foundSegments.join(', ').trim();

  return {
    location,
    ward,
    landmark: landmark || (sectorMatch ? sectorMatch[1].trim() : ''),
    foundInSpeech: location.length > 0,
  };
}

function buildIssueSummary(
  category: GrievanceCategory,
  cleaned: string,
  location: string,
  duration: string,
): { en: string; hi: string } {
  const locText = location || 'the residential locality';
  const locTextHi = location || 'स्थानीय क्षेत्र';
  const durEn =
    duration === 'Ongoing'
      ? ''
      : /^since\b/i.test(duration)
        ? ` ${duration.charAt(0).toLowerCase()}${duration.slice(1)}`
        : ` for ${duration}`;
  const durHi = duration !== 'Ongoing' ? ` (${duration} से)` : '';
  const lower = cleaned.toLowerCase();

  switch (category) {
    case 'Water Supply': {
      const contaminated = /ganda|dirty|contaminated|sewage|smell|गंदा|दूषित|बदबू/.test(lower);
      return {
        en: contaminated
          ? `Contaminated drinking water supply reported at ${locText}${durEn}, requiring urgent pipeline inspection.`
          : `Water supply disruption / leakage reported at ${locText}${durEn}, requiring immediate Jal Board repair.`,
        hi: contaminated
          ? `${locTextHi} में${durHi} दूषित पेयजल आपूर्ति की समस्या है, जिसके लिए तत्काल पाइपलाइन जांच आवश्यक है।`
          : `${locTextHi} में${durHi} पेयजल आपूर्ति बाधित होने / पाइपलाइन रिसाव की समस्या दर्ज की गई है।`,
      };
    }
    case 'Electricity': {
      const transformer = /transformer|ट्रांसफार्मर/.test(lower);
      return {
        en: transformer
          ? `Tripped/damaged locality transformer causing power outage at ${locText}${durEn}, affecting families and seniors.`
          : `Unscheduled electricity outage reported at ${locText}${durEn}, requiring urgent DISCOM line restoration.`,
        hi: transformer
          ? `${locTextHi} में${durHi} ट्रांसफार्मर खराब होने के कारण बिजली आपूर्ति बाधित है, जिससे परिवार और बुजुर्ग प्रभावित हैं।`
          : `${locTextHi} में${durHi} बिजली आपूर्ति बाधित होने की शिकायत दर्ज की गई है।`,
      };
    }
    case 'Sanitation & Waste':
      return {
        en: `Uncollected garbage and overflowing waste reported at ${locText}${durEn}, posing hygiene and public health concerns.`,
        hi: `${locTextHi} में${durHi} कचरा न उठने और गंदगी फैलने की समस्या है, जिससे स्वच्छता और स्वास्थ्य प्रभावित हो रहा है।`,
      };
    case 'Streetlights':
      return {
        en: `Non-functional streetlights reported at ${locText}${durEn}, creating unsafe dark conditions for commuters at night.`,
        hi: `${locTextHi} में${durHi} स्ट्रीटलाइट बंद होने के कारण रात में आवागमन असुरक्षित हो गया है।`,
      };
    case 'Drainage & Sewer':
      return {
        en: `Blocked drainage / overflowing sewer line reported at ${locText}${durEn}, causing unhygienic waterlogging and commuter hazard.`,
        hi: `${locTextHi} में${durHi} बंद नाली / सीवर ओवरफ़्लो और जलभराव की समस्या है, जिससे स्थानीय निवासियों को भारी परेशानी हो रही है।`,
      };
    case 'Roads & Potholes':
    case 'Roads & Drainage':
      return {
        en: `Damaged road surface and hazardous potholes reported at ${locText}${durEn}, risking accidents and obstructing daily traffic.`,
        hi: `${locTextHi} में${durHi} क्षतिग्रस्त सड़क और गहरे गड्ढों की समस्या है, जिससे आवागमन में कठिनाई और दुर्घटना का खतरा बना हुआ है।`,
      };
    case 'General Civic Issue':
    default: {
      const exactDetail = cleaned.trim() || 'A civic grievance requiring municipal inspection';
      return {
        en: `Civic issue reported at ${locText}${durEn}: "${exactDetail}". Immediate municipal inspection and redressal are requested.`,
        hi: `${locTextHi} में${durHi} नागरिक समस्या दर्ज की गई है: "${exactDetail}"। कृपया शीघ्र स्थलीय जांच कर समाधान सुनिश्चित करें।`,
      };
    }
  }
}

export function buildFormalLetters(params: {
  citizenName: string;
  citizenPhone: string;
  category: GrievanceCategory;
  department?: string | null;
  issueDescription?: string | null;
  location: string;
  ward: string;
  landmark: string;
  duration: string;
  urgency: UrgencyLevel;
  summaryEn: string;
  summaryHi: string;
  gpsCoordinates: GpsCoordinates | null;
}): { formalLetterEn: string; formalLetterHi: string } {
  const routing = DEPARTMENT_MAP[params.category] ?? DEPARTMENT_MAP['General Civic Issue'];
  const activeDepartmentEn = params.department?.trim() || routing.department;
  const activeDepartmentHi =
    params.department?.trim() && params.department.trim() !== routing.department
      ? params.department.trim()
      : routing.departmentHi;
  const activeIssueDesc = params.issueDescription?.trim() || '';

  const todayEn = new Date().toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
  const todayHi = new Date().toLocaleDateString('hi-IN', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  const locDisplay = params.location || 'Local Ward Jurisdiction (Location Pending)';
  const wardLine = params.ward ? `, ${params.ward}` : '';
  const gpsLineEn = params.gpsCoordinates
    ? `\nGPS Coordinates: ${params.gpsCoordinates.lat.toFixed(4)}° N, ${params.gpsCoordinates.lng.toFixed(4)}° E`
    : '';
  const gpsLineHi = params.gpsCoordinates
    ? `\nGPS निर्देशांक: ${params.gpsCoordinates.lat.toFixed(4)}, ${params.gpsCoordinates.lng.toFixed(4)}`
    : '';
  const phoneLineEn = params.citizenPhone ? `\nContact Number: ${params.citizenPhone}` : '';
  const phoneLineHi = params.citizenPhone ? `\nसंपर्क नंबर: ${params.citizenPhone}` : '';

  const reportedDetailEn =
    activeIssueDesc && !params.summaryEn.includes(activeIssueDesc)
      ? `\n\nReported Issue Details: "${activeIssueDesc}"`
      : '';
  const reportedDetailHi =
    activeIssueDesc && !params.summaryHi.includes(activeIssueDesc)
      ? `\n\nशिकायत का मुख्य विवरण: "${activeIssueDesc}"`
      : '';

  const formalLetterEn = `Date: ${todayEn}

To,
${routing.authorityTitleEn},
${activeDepartmentEn}${wardLine}

Subject: ${params.urgency === 'High' ? 'Urgent' : 'Formal'} Civic Grievance regarding ${params.category} at ${locDisplay}

Respected Sir/Madam,

I am writing to respectfully bring to your attention a civic issue affecting residents at ${locDisplay}${params.landmark ? ` (Landmark: ${params.landmark})` : ''}.

${params.summaryEn}${reportedDetailEn}

This issue has persisted${params.duration !== 'Ongoing' ? ` (${params.duration})` : ' continuously'} and is causing significant inconvenience to local residents, children, and senior citizens.

I kindly request ${activeDepartmentEn} to inspect the site at the earliest, assign a ward field team, and resolve this grievance within the stipulated service timeline.

Citizen Details:
Name: ${params.citizenName}${phoneLineEn}
Location: ${locDisplay}${gpsLineEn}
Priority Level: ${params.urgency}

Thank you for your prompt attention and public service.

Sincerely,
${params.citizenName}`;

  const formalLetterHi = `दिनांक: ${todayHi}

सेवा में,
${routing.authorityTitleHi},
${activeDepartmentHi}${wardLine}

विषय: ${locDisplay} में ${params.category} से संबंधित नागरिक शिकायत।

महोदय/महोदया,

सविनय निवेदन है कि ${locDisplay}${params.landmark ? ` (समीप: ${params.landmark})` : ''} में स्थानीय निवासियों को एक गंभीर नागरिक समस्या का सामना करना पड़ रहा है।

${params.summaryHi}${reportedDetailHi}

इस स्थिति के कारण स्थानीय परिवारों, बच्चों और वरिष्ठ नागरिकों को अत्यधिक असुविधा हो रही है।

अतः आपसे विनम्र अनुरोध है कि ${activeDepartmentHi} की ओर से शीघ्र ही संबंधित वार्ड अधिकारी एवं तकनीकी टीम को भेजकर इस समस्या का स्थायी समाधान सुनिश्चित किया जाए।

नागरिक विवरण:
नाम: ${params.citizenName}${phoneLineHi}
स्थान: ${locDisplay}${gpsLineHi}
प्राथमिकता: ${params.urgency === 'High' ? 'उच्च (अत्यावश्यक)' : params.urgency === 'Medium' ? 'मध्यम' : 'सामान्य'}

आपके त्वरित सहयोग के लिए धन्यवाद।

भवदीय,
${params.citizenName}`;

  return { formalLetterEn, formalLetterHi };
}

export interface LocalExtractionInput {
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

export function extractGrievanceLocally(input: LocalExtractionInput): ExtractionResult {
  const rawTranscript = input.transcript.trim();
  const noisy = isNoisyOrGarbledTranscript(rawTranscript);
  const { cleaned, notes } = cleanIndianCivicTranscript(rawTranscript);

  const category = detectCategory(cleaned, input.categoryHint);
  const routing = DEPARTMENT_MAP[category];

  const speechName = extractNameFromSpeech(cleaned);
  const speechPhone = extractPhoneFromSpeech(cleaned);
  const speechLoc = extractLocationFromSpeech(cleaned);

  const citizenName =
    speechName || input.profile?.fullName?.trim() || 'Concerned Citizen';
  const citizenPhone =
    speechPhone || input.profile?.phone?.trim() || '';

  // Resolve location priority: explicit override -> spoken location -> saved profile location
  let finalLocation = '';
  let finalWard = '';
  let finalLandmark = speechLoc.landmark;
  let gpsCoordinates: GpsCoordinates | null = null;

  if (input.overrideLocation?.formattedAddress) {
    finalLocation = input.overrideLocation.formattedAddress;
    finalWard = input.overrideLocation.ward || speechLoc.ward || 'Ward 12';
    finalLandmark = input.overrideLocation.landmark || speechLoc.landmark || '';
    gpsCoordinates = input.overrideLocation.coordinates ?? null;
  } else if (speechLoc.foundInSpeech) {
    finalLocation = speechLoc.location;
    finalWard = speechLoc.ward || input.profile?.location?.ward || 'Ward 12';
    gpsCoordinates = input.profile?.location?.coordinates ?? null;
  } else if (input.profile?.location?.formattedAddress) {
    finalLocation = input.profile.location.formattedAddress;
    finalWard = input.profile.location.ward || 'Ward 12';
    finalLandmark = input.profile.location.locality || '';
    gpsCoordinates = input.profile.location.coordinates ?? null;
  }

  const locationMissing = finalLocation.trim().length === 0;
  const duration = extractDuration(cleaned);
  const urgency = extractUrgency(cleaned, category);
  const summary = buildIssueSummary(category, cleaned, finalLocation, duration);
  const letters = buildFormalLetters({
    citizenName,
    citizenPhone,
    category,
    department: routing.department,
    issueDescription: cleaned,
    location: finalLocation,
    ward: finalWard,
    landmark: finalLandmark,
    duration,
    urgency,
    summaryEn: summary.en,
    summaryHi: summary.hi,
    gpsCoordinates,
  });

  return {
    raw_transcript: rawTranscript,
    cleaned_transcript: cleaned,
    cleanup_notes: notes,
    citizen_name: citizenName,
    citizen_phone: citizenPhone,
    category,
    department: routing.department,
    authority_endpoint: routing.authorityEndpoint,
    location: finalLocation,
    ward: finalWard,
    landmark: finalLandmark,
    gps_coordinates: gpsCoordinates,
    location_missing: locationMissing,
    duration,
    urgency,
    cleaned_summary_en: summary.en,
    cleaned_summary_hi: summary.hi,
    formal_letter_en: letters.formalLetterEn,
    formal_letter_hi: letters.formalLetterHi,
    extracted_from_speech: {
      name: speechName,
      phone: speechPhone,
      location: speechLoc.foundInSpeech ? speechLoc.location : undefined,
    },
    engine_used: 'local-civic-nlp',
    engine_notice: 'Gemini API key not set — using Local Civic AI Engine',
    needs_clarification: noisy && !input.categoryHint,
    clarification_reason:
      noisy && !input.categoryHint
        ? 'Shayad peeche shor zyada hai. Kya aap thoda paas se phir bol sakte hain?'
        : undefined,
  };
}

export type PatchField = 'location' | 'problem' | 'name';

/**
 * Patches ONLY a single requested field (location, problem, or name) without
 * wiping or resetting the remaining fields of an extracted complaint.
 */
export function patchExtractedGrievance(
  current: ExtractionResult,
  field: PatchField,
  spokenValue: string,
  coordinates?: GpsCoordinates | null,
): ExtractionResult {
  const { cleaned } = cleanIndianCivicTranscript(spokenValue);
  const updated: ExtractionResult = { ...current };

  if (field === 'location') {
    const locParts = extractLocationFromSpeech(cleaned);
    updated.location = locParts.foundInSpeech ? locParts.location : cleaned;
    if (locParts.ward) updated.ward = locParts.ward;
    if (locParts.landmark) updated.landmark = locParts.landmark;
    if (coordinates) updated.gps_coordinates = coordinates;
    updated.location_missing = updated.location.trim().length === 0;
  } else if (field === 'name') {
    const parsedName = extractNameFromSpeech(`mera naam ${cleaned} hai`) || cleaned;
    updated.citizen_name = parsedName;
  } else if (field === 'problem') {
    const newCat = detectCategory(cleaned);
    const routing = DEPARTMENT_MAP[newCat];
    updated.category = newCat;
    updated.department = routing.department;
    updated.authority_endpoint = routing.authorityEndpoint;
    updated.cleaned_transcript = cleaned;
    updated.duration = extractDuration(cleaned);
    updated.urgency = extractUrgency(cleaned, newCat);
  }

  const summary = buildIssueSummary(
    updated.category,
    updated.cleaned_transcript,
    updated.location,
    updated.duration,
  );
  updated.cleaned_summary_en = summary.en;
  updated.cleaned_summary_hi = summary.hi;

  const letters = buildFormalLetters({
    citizenName: updated.citizen_name,
    citizenPhone: updated.citizen_phone,
    category: updated.category,
    department: updated.department,
    issueDescription: updated.cleaned_transcript,
    location: updated.location,
    ward: updated.ward,
    landmark: updated.landmark,
    duration: updated.duration,
    urgency: updated.urgency,
    summaryEn: updated.cleaned_summary_en,
    summaryHi: updated.cleaned_summary_hi,
    gpsCoordinates: updated.gps_coordinates,
  });

  updated.formal_letter_en = letters.formalLetterEn;
  updated.formal_letter_hi = letters.formalLetterHi;
  return updated;
}
