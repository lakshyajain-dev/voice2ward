import crypto from 'node:crypto';
import type {
  AuthProvider,
  CitizenLocation,
  GrievanceCategory,
  GrievanceRecord,
  GrievanceStatus,
  PublicUser,
  StatusTimelineEvent,
  UrgencyLevel,
  UserRecord,
} from '../types';
import { getDb } from './index';

interface UserRow extends Record<string, unknown> {
  id: string;
  email: string | null;
  phone: string | null;
  password_hash: string | null;
  google_id: string | null;
  auth_provider: string;
  avatar_url: string | null;
  full_name: string;
  age: number | null;
  address: string | null;
  ward: string | null;
  city: string | null;
  pincode: string | null;
  latitude: number | null;
  longitude: number | null;
  profile_skipped: number | boolean;
  profile_completed: number | boolean;
  created_at: string;
  updated_at: string;
}

interface GrievanceRow extends Record<string, unknown> {
  id: string;
  tracking_id: string;
  user_id: string;
  citizen_name: string;
  citizen_phone: string;
  raw_transcript: string;
  cleaned_transcript: string;
  cleanup_notes_json: string;
  category: string;
  department: string;
  authority_endpoint: string;
  location_text: string;
  ward: string;
  landmark: string;
  latitude: number | null;
  longitude: number | null;
  duration: string;
  urgency: string;
  summary_en: string;
  summary_hi: string;
  formal_letter_en: string;
  formal_letter_hi: string;
  status: string;
  assigned_officer: string;
  engine_used: string;
  voice_tier_used: string;
  escalation_date: string;
  created_at: string;
  updated_at: string;
}

interface StatusEventRow extends Record<string, unknown> {
  id: string;
  grievance_id: string;
  status: string;
  note_en: string;
  note_hi: string;
  actor: string;
  created_at: string;
}

interface DispatchLogRow extends Record<string, unknown> {
  id: string;
  grievance_id: string;
  endpoint_url: string;
  authority_ref_code: string;
  expected_sla_hours: number;
  request_payload_json: string;
  response_payload_json: string;
  http_status: number;
  dispatched_at: string;
}

function mapUserRow(row: UserRow): UserRecord {
  const hasLocation = Boolean(row.address && row.address.trim());
  const location: CitizenLocation | null = hasLocation
    ? {
        formattedAddress: row.address || '',
        ward: row.ward || '',
        locality: row.ward || row.city || '',
        city: row.city || '',
        pincode: row.pincode || '',
        coordinates:
          typeof row.latitude === 'number' && typeof row.longitude === 'number'
            ? { lat: row.latitude, lng: row.longitude }
            : undefined,
        source: 'map',
      }
    : null;

  const authProvider = (
    row.auth_provider === 'google' || row.auth_provider === 'demo' ? row.auth_provider : 'local'
  ) as AuthProvider;

  return {
    id: row.id,
    identifier: row.email || row.phone || row.id,
    email: row.email,
    phone: row.phone,
    passwordHash: row.password_hash,
    googleId: row.google_id,
    authProvider,
    avatarUrl: row.avatar_url,
    isDemo: authProvider === 'demo',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    profile: {
      fullName: row.full_name || '',
      age: row.age ?? null,
      phone: row.phone || '',
      avatarUrl: row.avatar_url,
      location,
      profileSkipped: Boolean(row.profile_skipped),
      profileCompleted: Boolean(row.profile_completed),
    },
  };
}

export function toPublicUser(user: UserRecord): PublicUser {
  return {
    id: user.id,
    identifier: user.identifier,
    email: user.email,
    phone: user.phone,
    authProvider: user.authProvider,
    avatarUrl: user.avatarUrl,
    isDemo: user.isDemo,
    createdAt: user.createdAt,
    profile: user.profile,
  };
}

export async function findUserById(id: string): Promise<UserRecord | null> {
  const db = await getDb();
  const rows = await db.query<UserRow>('SELECT * FROM users WHERE id = ?', [id]);
  return rows[0] ? mapUserRow(rows[0]) : null;
}

export async function findUserByIdentifier(rawIdentifier: string): Promise<UserRecord | null> {
  const db = await getDb();
  const normalized = rawIdentifier.trim().toLowerCase();
  const byEmail = await db.query<UserRow>('SELECT * FROM users WHERE LOWER(email) = ?', [
    normalized,
  ]);
  if (byEmail[0]) return mapUserRow(byEmail[0]);

  const byPhoneExact = await db.query<UserRow>('SELECT * FROM users WHERE phone = ?', [
    rawIdentifier.trim(),
  ]);
  if (byPhoneExact[0]) return mapUserRow(byPhoneExact[0]);

  const digits = rawIdentifier.replace(/\D/g, '');
  if (digits.length >= 10) {
    const tail = digits.slice(-10);
    const allPhoneUsers = await db.query<UserRow>('SELECT * FROM users WHERE phone IS NOT NULL');
    const matched = allPhoneUsers.find((u) =>
      String(u.phone || '')
        .replace(/\D/g, '')
        .endsWith(tail),
    );
    if (matched) return mapUserRow(matched);
  }

  return null;
}

export async function findUserByGoogleId(googleId: string): Promise<UserRecord | null> {
  const db = await getDb();
  const rows = await db.query<UserRow>('SELECT * FROM users WHERE google_id = ?', [googleId]);
  return rows[0] ? mapUserRow(rows[0]) : null;
}

export async function createLocalUser(params: {
  email?: string | null;
  phone?: string | null;
  passwordHash: string;
}): Promise<UserRecord> {
  const db = await getDb();
  const id = `usr_${crypto.randomBytes(6).toString('hex')}`;
  const now = new Date().toISOString();

  await db.execute(
    `INSERT INTO users (
      id, email, phone, password_hash, google_id, auth_provider, avatar_url,
      full_name, age, address, ward, city, pincode, latitude, longitude,
      profile_skipped, profile_completed, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      params.email ? params.email.trim().toLowerCase() : null,
      params.phone ? params.phone.trim() : null,
      params.passwordHash,
      null,
      'local',
      null,
      '',
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      0,
      0,
      now,
      now,
    ],
  );

  const created = await findUserById(id);
  if (!created) throw new Error('Failed to retrieve newly created user.');
  return created;
}

export async function upsertGoogleUser(params: {
  googleId: string;
  email: string;
  fullName: string;
  avatarUrl?: string | null;
}): Promise<{ user: UserRecord; isNewUser: boolean }> {
  const db = await getDb();
  const normalizedEmail = params.email.trim().toLowerCase();
  const now = new Date().toISOString();

  let existing = await findUserByGoogleId(params.googleId);
  if (!existing) {
    existing = await findUserByIdentifier(normalizedEmail);
  }

  if (existing) {
    await db.execute(
      `UPDATE users
       SET google_id = ?, auth_provider = 'google', avatar_url = ?, full_name = ?, updated_at = ?
       WHERE id = ?`,
      [
        params.googleId,
        params.avatarUrl || existing.avatarUrl || null,
        existing.profile.fullName || params.fullName.trim(),
        now,
        existing.id,
      ],
    );
    const updated = await findUserById(existing.id);
    if (!updated) throw new Error('Failed to load updated Google user.');
    return { user: updated, isNewUser: false };
  }

  const id = `usr_${crypto.randomBytes(6).toString('hex')}`;
  await db.execute(
    `INSERT INTO users (
      id, email, phone, password_hash, google_id, auth_provider, avatar_url,
      full_name, age, address, ward, city, pincode, latitude, longitude,
      profile_skipped, profile_completed, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      normalizedEmail,
      null,
      null,
      params.googleId,
      'google',
      params.avatarUrl || null,
      params.fullName.trim().slice(0, 80),
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      0,
      0,
      now,
      now,
    ],
  );

  const created = await findUserById(id);
  if (!created) throw new Error('Failed to create Google user.');
  return { user: created, isNewUser: true };
}

export async function updateUserProfile(
  userId: string,
  patch: {
    fullName?: string;
    age?: number | null;
    phone?: string;
    location?: CitizenLocation | null;
    profileSkipped?: boolean;
    profileCompleted?: boolean;
  },
): Promise<UserRecord | null> {
  const existing = await findUserById(userId);
  if (!existing) return null;

  const db = await getDb();
  const now = new Date().toISOString();

  const fullName = patch.fullName !== undefined ? patch.fullName : existing.profile.fullName;
  const age = patch.age !== undefined ? patch.age : existing.profile.age ?? null;
  const phone = patch.phone !== undefined ? patch.phone : existing.profile.phone;
  const loc = patch.location !== undefined ? patch.location : existing.profile.location ?? null;
  const profileSkipped =
    patch.profileSkipped !== undefined ? patch.profileSkipped : existing.profile.profileSkipped;
  const profileCompleted =
    patch.profileCompleted !== undefined
      ? patch.profileCompleted
      : Boolean(fullName || loc?.formattedAddress) || existing.profile.profileCompleted;

  await db.execute(
    `UPDATE users
     SET full_name = ?, age = ?, phone = ?, address = ?, ward = ?, city = ?, pincode = ?,
         latitude = ?, longitude = ?, profile_skipped = ?, profile_completed = ?, updated_at = ?
     WHERE id = ?`,
    [
      fullName,
      age,
      phone || null,
      loc?.formattedAddress || null,
      loc?.ward || null,
      loc?.city || null,
      loc?.pincode || null,
      loc?.coordinates?.lat ?? null,
      loc?.coordinates?.lng ?? null,
      profileSkipped ? 1 : 0,
      profileCompleted ? 1 : 0,
      now,
      userId,
    ],
  );

  return findUserById(userId);
}

function safeJsonParse<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

async function hydrateGrievances(rows: GrievanceRow[]): Promise<GrievanceRecord[]> {
  if (rows.length === 0) return [];
  const db = await getDb();
  const result: GrievanceRecord[] = [];

  for (const row of rows) {
    const eventRows = await db.query<StatusEventRow>(
      'SELECT * FROM grievance_status_events WHERE grievance_id = ? ORDER BY created_at ASC',
      [row.id],
    );
    const logRows = await db.query<DispatchLogRow>(
      'SELECT * FROM dispatch_logs WHERE grievance_id = ? ORDER BY dispatched_at DESC LIMIT 1',
      [row.id],
    );

    const log = logRows[0];
    const timeline: StatusTimelineEvent[] = eventRows.map((e) => ({
      id: e.id,
      status: e.status as GrievanceStatus,
      timestamp: e.created_at,
      note_en: e.note_en,
      note_hi: e.note_hi,
      actor: e.actor,
    }));

    result.push({
      id: row.id,
      trackingId: row.tracking_id,
      userId: row.user_id,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      escalationDate: row.escalation_date,
      status: row.status as GrievanceStatus,
      rawTranscript: row.raw_transcript,
      cleanedTranscript: row.cleaned_transcript,
      cleanupNotes: safeJsonParse<string[]>(row.cleanup_notes_json, []),
      citizenName: row.citizen_name,
      citizenPhone: row.citizen_phone,
      category: row.category as GrievanceCategory,
      department: row.department,
      authorityEndpoint: row.authority_endpoint,
      location: row.location_text,
      ward: row.ward,
      landmark: row.landmark,
      gpsCoordinates:
        typeof row.latitude === 'number' && typeof row.longitude === 'number'
          ? { lat: row.latitude, lng: row.longitude }
          : null,
      duration: row.duration,
      urgency: row.urgency as UrgencyLevel,
      cleanedSummaryEn: row.summary_en,
      cleanedSummaryHi: row.summary_hi,
      formalLetterEn: row.formal_letter_en,
      formalLetterHi: row.formal_letter_hi,
      assignedOfficer: row.assigned_officer,
      engineUsed:
        row.engine_used === 'gemini-api' ? 'gemini-api' : 'local-civic-nlp',
      voiceTierUsed: row.voice_tier_used,
      timeline,
      dispatchLog: {
        id: log?.id,
        endpoint: log?.endpoint_url || row.authority_endpoint,
        method: 'POST',
        dispatchedAt: log?.dispatched_at || row.created_at,
        httpStatus: log?.http_status ?? 201,
        authorityRefCode: log?.authority_ref_code || row.tracking_id,
        assignedOfficer: row.assigned_officer,
        expectedSlaHours: log?.expected_sla_hours ?? 48,
        requestPayload: safeJsonParse<Record<string, unknown>>(log?.request_payload_json || '{}', {}),
        responseBody: safeJsonParse<Record<string, unknown>>(log?.response_payload_json || '{}', {}),
      },
    });
  }

  return result;
}

export async function listGrievancesByUser(userId: string): Promise<GrievanceRecord[]> {
  const db = await getDb();
  const rows = await db.query<GrievanceRow>(
    'SELECT * FROM grievances WHERE user_id = ? ORDER BY created_at DESC',
    [userId],
  );
  return hydrateGrievances(rows);
}

export async function findGrievanceByIdForUser(
  id: string,
  userId: string,
): Promise<GrievanceRecord | null> {
  const db = await getDb();
  const rows = await db.query<GrievanceRow>(
    'SELECT * FROM grievances WHERE id = ? AND user_id = ?',
    [id, userId],
  );
  const hydrated = await hydrateGrievances(rows);
  return hydrated[0] || null;
}

export async function insertGrievanceWithLogs(record: GrievanceRecord): Promise<GrievanceRecord> {
  const db = await getDb();

  await db.execute(
    `INSERT INTO grievances (
      id, tracking_id, user_id, citizen_name, citizen_phone, raw_transcript, cleaned_transcript,
      cleanup_notes_json, category, department, authority_endpoint, location_text, ward, landmark,
      latitude, longitude, duration, urgency, summary_en, summary_hi, formal_letter_en, formal_letter_hi,
      status, assigned_officer, engine_used, voice_tier_used, escalation_date, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      record.id,
      record.trackingId,
      record.userId,
      record.citizenName,
      record.citizenPhone,
      record.rawTranscript,
      record.cleanedTranscript,
      JSON.stringify(record.cleanupNotes),
      record.category,
      record.department,
      record.authorityEndpoint,
      record.location,
      record.ward,
      record.landmark,
      record.gpsCoordinates?.lat ?? null,
      record.gpsCoordinates?.lng ?? null,
      record.duration,
      record.urgency,
      record.cleanedSummaryEn,
      record.cleanedSummaryHi,
      record.formalLetterEn,
      record.formalLetterHi,
      record.status,
      record.assignedOfficer,
      record.engineUsed,
      record.voiceTierUsed,
      record.escalationDate,
      record.createdAt,
      record.updatedAt,
    ],
  );

  for (const evt of record.timeline) {
    const evtId = evt.id || `evt_${crypto.randomBytes(6).toString('hex')}`;
    await db.execute(
      `INSERT INTO grievance_status_events (id, grievance_id, status, note_en, note_hi, actor, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [evtId, record.id, evt.status, evt.note_en, evt.note_hi, evt.actor, evt.timestamp],
    );
  }

  const dlogId = record.dispatchLog.id || `dlog_${crypto.randomBytes(6).toString('hex')}`;
  await db.execute(
    `INSERT INTO dispatch_logs (
      id, grievance_id, endpoint_url, authority_ref_code, expected_sla_hours,
      request_payload_json, response_payload_json, http_status, dispatched_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      dlogId,
      record.id,
      record.dispatchLog.endpoint,
      record.dispatchLog.authorityRefCode,
      record.dispatchLog.expectedSlaHours,
      JSON.stringify(record.dispatchLog.requestPayload),
      JSON.stringify(record.dispatchLog.responseBody),
      record.dispatchLog.httpStatus,
      record.dispatchLog.dispatchedAt,
    ],
  );

  const stored = await findGrievanceByIdForUser(record.id, record.userId);
  if (!stored) throw new Error('Failed to load newly inserted grievance.');
  return stored;
}

export async function appendGrievanceStatusEvent(
  grievanceId: string,
  userId: string,
  event: StatusTimelineEvent,
): Promise<GrievanceRecord | null> {
  const db = await getDb();
  const evtId = event.id || `evt_${crypto.randomBytes(6).toString('hex')}`;

  await db.execute(
    `INSERT INTO grievance_status_events (id, grievance_id, status, note_en, note_hi, actor, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [evtId, grievanceId, event.status, event.note_en, event.note_hi, event.actor, event.timestamp],
  );

  await db.execute(
    `UPDATE grievances SET status = ?, updated_at = ? WHERE id = ? AND user_id = ?`,
    [event.status, event.timestamp, grievanceId, userId],
  );

  return findGrievanceByIdForUser(grievanceId, userId);
}
