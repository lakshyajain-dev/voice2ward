export type AppLanguage = 'hi' | 'en';
export type AppTheme = 'light' | 'dark';
export type AppTab = 'speak' | 'history' | 'map' | 'profile';
export type ViewportMode = 'mobile' | 'expanded';

export type AuthProvider = 'local' | 'google' | 'demo';
export type UrgencyLevel = 'Low' | 'Medium' | 'High';

export type GrievanceCategory =
  | 'Water Supply'
  | 'Electricity'
  | 'Sanitation & Waste'
  | 'Streetlights'
  | 'Roads & Potholes'
  | 'Drainage & Sewer'
  | 'General Civic Issue'
  | 'Roads & Drainage';

export type GrievanceStatus =
  | 'Submitted'
  | 'Acknowledged'
  | 'Officer Assigned'
  | 'In Progress'
  | 'Resolved';

export interface GpsCoordinates {
  lat: number;
  lng: number;
}

export interface CitizenLocation {
  formattedAddress: string;
  ward: string;
  locality: string;
  city: string;
  state?: string;
  pincode: string;
  coordinates?: GpsCoordinates;
  source?: 'gps' | 'map' | 'voice' | 'manual';
}

export interface PlaceSearchResult {
  id: string;
  title: string;
  subtitle: string;
  formattedAddress: string;
  locality: string;
  ward: string;
  city: string;
  state: string;
  pincode: string;
  lat: number;
  lon: number;
  source: 'google-maps' | 'nominatim' | 'photon' | 'indian-index';
}

export interface CitizenProfile {
  fullName: string;
  age?: number | null;
  phone: string;
  avatarUrl?: string | null;
  location?: CitizenLocation | null;
  profileCompleted: boolean;
  profileSkipped: boolean;
}

export interface PublicUser {
  id: string;
  identifier: string;
  email?: string | null;
  phone?: string | null;
  authProvider: AuthProvider;
  avatarUrl?: string | null;
  isDemo?: boolean;
  createdAt: string;
  profile: CitizenProfile;
}

export type VoiceGender = 'female' | 'male';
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
  category?: GrievanceCategory;
  department?: string;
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

export interface ConversationMessage {
  id: string;
  role: 'user' | 'assistant';
  displayText: string;
  spokenText?: string;
  emotion?: DialogueEmotion;
  lang: AppLanguage;
  timestamp: number;
}

export interface ConversationTurnResponse {
  turn_id: string;
  spoken_reply: string;
  display_reply: string;
  emotion: DialogueEmotion;
  stage: ConversationStage;
  draft_updates: DraftUpdatesSnapshot;
  ui_action: UiActionCommand;
  is_ready_to_confirm: boolean;
  suggested_human_replies: string[];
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

export interface SystemEngineStatus {
  zeroKeyReady: boolean;
  googleClientId: string | null;
  engines: {
    database: {
      configured: boolean;
      activeEngine: string;
      badge: string;
      mode: 'postgres' | 'sqlite';
    };
    ai: { configured: boolean; activeEngine: string; badge: string };
    voice: {
      configured: boolean;
      activeEngine: string;
      badge: string;
      restEndpoint: string;
      wsEndpoint: string;
      dictionarySize: number;
    };
    tts?: {
      configured: boolean;
      activeEngine: string;
      badge: string;
      voices?: Record<string, Record<string, string>>;
    };
    maps: { configured: boolean; activeEngine: string; badge: string };
    googleAuth: { configured: boolean; activeEngine: string; badge: string };
    auth: { configured: boolean; activeEngine: string; badge: string };
  };
}

export interface ExtractionResult {
  raw_transcript: string;
  cleaned_transcript: string;
  cleanup_notes: string[];
  citizen_name: string;
  citizen_phone: string;
  category: GrievanceCategory;
  department: string;
  authority_endpoint: string;
  location: string;
  ward: string;
  landmark: string;
  gps_coordinates: GpsCoordinates | null;
  location_missing: boolean;
  duration: string;
  urgency: UrgencyLevel;
  cleaned_summary_en: string;
  cleaned_summary_hi: string;
  formal_letter_en: string;
  formal_letter_hi: string;
  extracted_from_speech: {
    name?: string;
    phone?: string;
    location?: string;
  };
  engine_used: 'gemini-api' | 'local-civic-nlp';
  engine_notice: string;
  needs_clarification?: boolean;
  clarification_reason?: string;
}

export interface StatusTimelineEvent {
  id?: string;
  status: GrievanceStatus;
  timestamp: string;
  note_en: string;
  note_hi: string;
  actor: string;
}

export interface DispatchLog {
  id?: string;
  endpoint: string;
  method: 'POST';
  dispatchedAt: string;
  httpStatus: number;
  authorityRefCode: string;
  assignedOfficer: string;
  expectedSlaHours: number;
  requestPayload: Record<string, unknown>;
  responseBody: Record<string, unknown>;
}

export interface GrievanceRecord {
  id: string;
  trackingId: string;
  userId: string;
  createdAt: string;
  updatedAt: string;
  escalationDate: string;
  status: GrievanceStatus;
  rawTranscript: string;
  cleanedTranscript: string;
  cleanupNotes: string[];
  citizenName: string;
  citizenPhone: string;
  category: GrievanceCategory;
  department: string;
  authorityEndpoint: string;
  location: string;
  ward: string;
  landmark: string;
  gpsCoordinates: GpsCoordinates | null;
  duration: string;
  urgency: UrgencyLevel;
  cleanedSummaryEn: string;
  cleanedSummaryHi: string;
  formalLetterEn: string;
  formalLetterHi: string;
  assignedOfficer: string;
  engineUsed: 'gemini-api' | 'local-civic-nlp';
  voiceTierUsed: string;
  timeline: StatusTimelineEvent[];
  dispatchLog: DispatchLog;
}
