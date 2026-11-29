import type { AppLanguage, CitizenLocation, GrievanceCategory } from '../types';

export interface DemoVoiceScenario {
  id: string;
  labelHi: string;
  labelEn: string;
  tag: string;
  category: GrievanceCategory;
  transcript: string;
  language: AppLanguage;
}

export const DEMO_VOICE_SCENARIOS: DemoVoiceScenario[] = [
  {
    id: 'dirty-water',
    labelHi: 'गंदा पानी (Hinglish + सुधार)',
    labelEn: 'Dirty Water (Self-Correction)',
    tag: 'Jal Board',
    category: 'Water Supply',
    language: 'hi',
    transcript:
      'Arre mera naam Rajesh Sharma hai, Sector 4... nahi nahi, Sector 5 ke Mandir wali gali mein teen din se ganda paani aa raha hai, koi sun nahi raha, bahut pareshani hai!',
  },
  {
    id: 'tripped-transformer',
    labelHi: 'ट्रांसफार्मर खराब (बिना पता)',
    labelEn: 'Tripped Transformer (No Location)',
    tag: 'Tests GPS Prompt',
    category: 'Electricity',
    language: 'hi',
    transcript:
      'Bhaiya subah se light nahi aa rahi, gali ka transformer udd gaya hai, bachche aur bujurg pareshan hain.',
  },
  {
    id: 'garbage-overflow',
    labelHi: 'कचरा समस्या (English)',
    labelEn: 'Garbage Overflow (English)',
    tag: 'Sanitation',
    category: 'Sanitation & Waste',
    language: 'en',
    transcript:
      'Hello, I am Anita Verma from Ward 14 Indiranagar near City Park. Garbage has not been collected for five days and stray animals are spreading waste everywhere.',
  },
  {
    id: 'broken-streetlight',
    labelHi: 'स्ट्रीटलाइट बंद (Hinglish)',
    labelEn: 'Broken Streetlight (Hinglish)',
    tag: 'Streetlights',
    category: 'Streetlights',
    language: 'hi',
    transcript:
      'Mera naam Suresh hai, MG Road Bus Stand ke paas teen khambe ki streetlight ek hafte se band hai, raat mein chalna unsafe hai.',
  },
];

export const PRESET_INDIAN_LOCALITIES: Array<CitizenLocation & { label: string }> = [
  {
    label: 'Indiranagar Sector 5, Bengaluru',
    formattedAddress: 'Sector 5, Near Hanuman Mandir, Indiranagar, Bengaluru 560038',
    ward: 'Ward 12 — Indiranagar',
    locality: 'Sector 5, Mandir Wali Gali',
    city: 'Bengaluru',
    pincode: '560038',
    coordinates: { lat: 12.9784, lng: 77.6408 },
    source: 'map',
  },
  {
    label: 'Lajpat Nagar II, New Delhi',
    formattedAddress: 'Central Market Road, Lajpat Nagar II, South Delhi, New Delhi 110024',
    ward: 'Ward 144 — Lajpat Nagar',
    locality: 'Lajpat Nagar II',
    city: 'New Delhi',
    pincode: '110024',
    coordinates: { lat: 28.5677, lng: 77.2433 },
    source: 'map',
  },
  {
    label: 'Andheri West, Mumbai',
    formattedAddress: 'JP Road, Near Azad Nagar Metro, Andheri West, Mumbai 400058',
    ward: 'K-West Ward',
    locality: 'Andheri West',
    city: 'Mumbai',
    pincode: '400058',
    coordinates: { lat: 19.1285, lng: 72.8364 },
    source: 'map',
  },
  {
    label: 'Kothrud, Pune',
    formattedAddress: 'Paud Road, Near Karve Statue, Kothrud, Pune 411038',
    ward: 'Ward 31 — Kothrud',
    locality: 'Kothrud',
    city: 'Pune',
    pincode: '411038',
    coordinates: { lat: 18.5074, lng: 73.8077 },
    source: 'map',
  },
  {
    label: 'Gomti Nagar, Lucknow',
    formattedAddress: 'Vibhuti Khand, Near High Court Crossing, Gomti Nagar, Lucknow 226010',
    ward: 'Ward 56 — Gomti Nagar',
    locality: 'Vibhuti Khand',
    city: 'Lucknow',
    pincode: '226010',
    coordinates: { lat: 26.8548, lng: 81.0052 },
    source: 'map',
  },
];

export const COPY = {
  hi: {
    greetingSpoken: 'नमस्ते! मैं वॉइस टू वार्ड सहायक हूँ। अपनी समस्या आराम से बताइए।',
    greetingHeading: 'नमस्ते! अपनी समस्या आराम से बोलिए।',
    greetingSub: 'हिंदी, हिंग्लिश या अंग्रेज़ी में बोलें — हम औपचारिक शिकायत तैयार करेंगे।',
    orbCtaIdle: 'बोलकर बातचीत शुरू करें',
    orbCtaListening: 'सुन रहे हैं... बोलना खत्म होने पर रुकें',
    orbCtaProcessing: 'आपकी बात समझी जा रही है...',
    orbCtaSpeaking: 'वॉइस टू वार्ड बोल रहा है · टोकने के लिए टैप करें',
    tabs: {
      speak: 'बोलें',
      history: 'शिकायतें',
      map: 'वार्ड मैप',
      profile: 'प्रोफ़ाइल',
    },
    locationPromptSpoken:
      'आपकी जगह का पता नहीं मिला। क्या मैं आपकी वर्तमान जी पी एस लोकेशन ले लूँ, या आप मोहल्ले का नाम बोलेंगे?',
    locationPromptTitle: 'आपकी जगह का पता नहीं मिला',
    locationPromptDesc:
      'सही वार्ड और विभाग तक शिकायत भेजने के लिए अपनी वर्तमान GPS लोकेशन चुनें या जगह का नाम बोलें।',
    silenceSpoken: 'मुझे आपकी आवाज़ नहीं आई। दोबारा गोले पर टैप करके बोलिए।',
    autoRelistenPausedSpoken: 'मैं यहीं हूँ। जब बोलना हो, गोले पर टैप करें।',
    noiseSpoken: 'शायद पीछे शोर ज़्यादा है। क्या आप थोड़ा पास से फिर बोल सकते हैं?',
    permissionPrompt: (loc: string, issue: string, dept: string) =>
      `${loc} में ${issue} की शिकायत ${dept} को भेजने के लिए तैयार है। क्या मैं इसे अभी सर्वर पर भेज दूँ? हाँ या नहीं बोलिए।`,
  },
  en: {
    greetingSpoken: 'Namaste! I am Voice2Ward Saathi. Please tell me your civic issue comfortably.',
    greetingHeading: 'Speak your civic issue comfortably.',
    greetingSub: 'Speak in Hindi, Hinglish, or English — Voice2Ward drafts your official complaint.',
    orbCtaIdle: 'Tap to Talk Hands-Free',
    orbCtaListening: 'Listening... Pause when finished',
    orbCtaProcessing: 'Thinking & drafting...',
    orbCtaSpeaking: 'Voice2Ward speaking · Tap orb to interrupt',
    tabs: {
      speak: 'Speak',
      history: 'History',
      map: 'Ward Map',
      profile: 'Profile',
    },
    locationPromptSpoken:
      'I could not find your address. May I use your current GPS location for this complaint?',
    locationPromptTitle: 'Location Needed for Municipal Routing',
    locationPromptDesc:
      'Share your current GPS location, pick a pin on the map, or speak your ward and landmark.',
    silenceSpoken: 'I did not hear any voice input. Tap the orb again whenever you are ready.',
    autoRelistenPausedSpoken: 'I am right here. Tap the orb whenever you are ready to speak.',
    noiseSpoken: 'There seems to be background noise. Could you speak a little closer or pick a category below?',
    permissionPrompt: (loc: string, issue: string, dept: string) =>
      `Ready to send your ${issue} complaint at ${loc} to ${dept}. May I submit this complaint to the authority server now? Say Yes or No.`,
  },
} as const;
