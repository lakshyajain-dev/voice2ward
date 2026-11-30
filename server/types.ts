export type UrgencyLevel = 'Low' | 'Medium' | 'High';

export type AuthProvider = 'local' | 'google' | 'demo';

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

export interface CitizenProfile {
  fullName: string;
  age?: number | null;
  phone: string;
  avatarUrl?: string | null;
  location?: CitizenLocation | null;
  profileCompleted: boolean;
  profileSkipped: boolean;
}

export interface UserRecord {
  id: string;
  identifier: string; // email or phone used to sign in
  email?: string | null;
  phone?: string | null;
  passwordHash?: string | null;
  googleId?: string | null;
  authProvider: AuthProvider;
  avatarUrl?: string | null;
  isDemo?: boolean;
  createdAt: string;
  updatedAt: string;
  profile: CitizenProfile;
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
