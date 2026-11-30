import crypto from 'node:crypto';
import type {
  DispatchLog,
  ExtractionResult,
  GrievanceCategory,
  GrievanceRecord,
  GrievanceStatus,
  StatusTimelineEvent,
} from '../types';

export const STATUS_PROGRESSION: GrievanceStatus[] = [
  'Submitted',
  'Acknowledged',
  'Officer Assigned',
  'In Progress',
  'Resolved',
];

const OFFICER_ROSTER: Record<GrievanceCategory, { prefix: string; officer: string; slaHours: number }> = {
  'Water Supply': { prefix: 'JB', officer: 'JE Rajeev Nair (Jal Board)', slaHours: 48 },
  Electricity: { prefix: 'DC', officer: 'AE Vikram Singh (DISCOM)', slaHours: 12 },
  'Sanitation & Waste': { prefix: 'SW', officer: 'SI Mahesh Gowda (Sanitation)', slaHours: 24 },
  Streetlights: { prefix: 'SL', officer: 'Supervisor Kavita Deshmukh', slaHours: 72 },
  'Roads & Potholes': { prefix: 'PW', officer: 'AE Pradeep Kulkarni (PWD)', slaHours: 96 },
  'Drainage & Sewer': { prefix: 'DR', officer: 'JE Suresh Rathore (Drainage Board)', slaHours: 36 },
  'General Civic Issue': { prefix: 'MC', officer: 'Ward Grievance Officer Sunita Verma', slaHours: 72 },
  'Roads & Drainage': { prefix: 'PW', officer: 'AE Pradeep Kulkarni (PWD)', slaHours: 96 },
};

export function generateTrackingId(): string {
  const year = new Date().getFullYear();
  const num = crypto.randomInt(1000, 9999);
  return `V2W-${year}-${num}`;
}

export function buildDispatchedGrievance(params: {
  userId: string;
  extraction: ExtractionResult;
  voiceTierUsed: string;
}): GrievanceRecord {
  const now = new Date();
  const createdAt = now.toISOString();
  const escalationDate = new Date(now.getTime() + 7 * 86400000).toISOString();
  const trackingId = generateTrackingId();
  const id = `grv_${crypto.randomBytes(6).toString('hex')}`;

  const roster =
    OFFICER_ROSTER[params.extraction.category] ?? OFFICER_ROSTER['General Civic Issue'];
  const wardNum = (params.extraction.ward || 'W12').replace(/[^A-Z0-9]/gi, '').slice(0, 5).toUpperCase() || 'W12';
  const authorityRefCode = `${roster.prefix}-${wardNum}-${crypto.randomInt(1000, 9999)}`;

  const requestPayload: Record<string, unknown> = {
    trackingId,
    submittedAt: createdAt,
    department: params.extraction.department,
    category: params.extraction.category,
    urgency: params.extraction.urgency,
    citizen: {
      name: params.extraction.citizen_name,
      phone: params.extraction.citizen_phone || 'Not provided',
    },
    location: {
      address: params.extraction.location,
      ward: params.extraction.ward || 'Ward 12',
      landmark: params.extraction.landmark || '',
      gps: params.extraction.gps_coordinates,
    },
    summary: {
      en: params.extraction.cleaned_summary_en,
      hi: params.extraction.cleaned_summary_hi,
    },
    formalLetterEn: params.extraction.formal_letter_en,
    formalLetterHi: params.extraction.formal_letter_hi,
  };

  const responseBody: Record<string, unknown> = {
    status: 'accepted',
    httpCode: 201,
    authorityRefCode,
    assignedOfficer: roster.officer,
    expectedSlaHours: roster.slaHours,
    escalationScheduledFor: escalationDate,
    acknowledgedAt: createdAt,
    message: `Grievance ${trackingId} queued on ${params.extraction.department} portal.`,
  };

  const dispatchLog: DispatchLog = {
    id: `dlog_${crypto.randomBytes(6).toString('hex')}`,
    endpoint: params.extraction.authority_endpoint,
    method: 'POST',
    dispatchedAt: createdAt,
    httpStatus: 201,
    authorityRefCode,
    assignedOfficer: roster.officer,
    expectedSlaHours: roster.slaHours,
    requestPayload,
    responseBody,
  };

  const initialEvent: StatusTimelineEvent = {
    id: `evt_${crypto.randomBytes(6).toString('hex')}`,
    status: 'Submitted',
    timestamp: createdAt,
    note_en: `Dispatched directly to ${params.extraction.department} gateway (Ref: ${authorityRefCode}).`,
    note_hi: `शिकायत सीधे ${params.extraction.department} सर्वर पर भेज दी गई है (संदर्भ: ${authorityRefCode})।`,
    actor: 'Voice2Ward Gateway',
  };

  return {
    id,
    trackingId,
    userId: params.userId,
    createdAt,
    updatedAt: createdAt,
    escalationDate,
    status: 'Submitted',
    rawTranscript: params.extraction.raw_transcript,
    cleanedTranscript: params.extraction.cleaned_transcript,
    cleanupNotes: params.extraction.cleanup_notes,
    citizenName: params.extraction.citizen_name,
    citizenPhone: params.extraction.citizen_phone,
    category: params.extraction.category,
    department: params.extraction.department,
    authorityEndpoint: params.extraction.authority_endpoint,
    location: params.extraction.location,
    ward: params.extraction.ward || 'Ward 12',
    landmark: params.extraction.landmark || '',
    gpsCoordinates: params.extraction.gps_coordinates,
    duration: params.extraction.duration,
    urgency: params.extraction.urgency,
    cleanedSummaryEn: params.extraction.cleaned_summary_en,
    cleanedSummaryHi: params.extraction.cleaned_summary_hi,
    formalLetterEn: params.extraction.formal_letter_en,
    formalLetterHi: params.extraction.formal_letter_hi,
    assignedOfficer: roster.officer,
    engineUsed: params.extraction.engine_used,
    voiceTierUsed: params.voiceTierUsed || 'Voice2Ward Voice Engine',
    timeline: [initialEvent],
    dispatchLog,
  };
}

export function buildNextStatusEvent(grievance: GrievanceRecord): StatusTimelineEvent | null {
  const currentIdx = STATUS_PROGRESSION.indexOf(grievance.status);
  if (currentIdx < 0 || currentIdx >= STATUS_PROGRESSION.length - 1) {
    return null;
  }

  const nextStatus = STATUS_PROGRESSION[currentIdx + 1];
  const nowIso = new Date().toISOString();
  const officer = grievance.assignedOfficer || grievance.dispatchLog.assignedOfficer;

  const eventMap: Record<GrievanceStatus, { en: string; hi: string; actor: string }> = {
    Submitted: {
      en: 'Complaint logged.',
      hi: 'शिकायत दर्ज हुई।',
      actor: 'Voice2Ward Gateway',
    },
    Acknowledged: {
      en: `Acknowledged by ${grievance.department} Control Desk (Ref: ${grievance.dispatchLog.authorityRefCode}).`,
      hi: `${grievance.department} नियंत्रण कक्ष द्वारा शिकायत स्वीकार की गई (संदर्भ: ${grievance.dispatchLog.authorityRefCode})।`,
      actor: grievance.department,
    },
    'Officer Assigned': {
      en: `Assigned to ${officer} for on-site verification in ${grievance.ward}.`,
      hi: `${grievance.ward} में स्थलीय जांच हेतु ${officer} को नियुक्त किया गया है।`,
      actor: `${grievance.ward} Desk`,
    },
    'In Progress': {
      en: `Field maintenance crew dispatched to ${grievance.location}; active repair work underway.`,
      hi: `${grievance.location} पर तकनीकी टीम पहुंच चुकी है और सुधार कार्य जारी है।`,
      actor: officer,
    },
    Resolved: {
      en: `Issue verified as resolved at ${grievance.location}. Citizen satisfaction ticket closed.`,
      hi: `${grievance.location} में समस्या का समाधान पूरा हो गया है। शिकायत सफलतापूर्वक निस्तारित।`,
      actor: officer,
    },
  };

  const meta = eventMap[nextStatus];
  return {
    id: `evt_${crypto.randomBytes(6).toString('hex')}`,
    status: nextStatus,
    timestamp: nowIso,
    note_en: meta.en,
    note_hi: meta.hi,
    actor: meta.actor,
  };
}

export function advanceGrievanceStatus(grievance: GrievanceRecord): {
  updated: GrievanceRecord;
  advanced: boolean;
} {
  const newEvent = buildNextStatusEvent(grievance);
  if (!newEvent) {
    return { updated: grievance, advanced: false };
  }

  grievance.status = newEvent.status;
  grievance.updatedAt = newEvent.timestamp;
  grievance.timeline.push(newEvent);

  return { updated: grievance, advanced: true };
}
