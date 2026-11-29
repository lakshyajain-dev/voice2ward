/**
 * Normalized Relational SQL Schema for Voice2Ward.
 * Compatible with both PostgreSQL 16 and Embedded SQLite (sql.js).
 */
export const SCHEMA_STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE,
    phone TEXT,
    password_hash TEXT,
    google_id TEXT UNIQUE,
    auth_provider TEXT NOT NULL DEFAULT 'local',
    avatar_url TEXT,
    full_name TEXT NOT NULL DEFAULT '',
    age INTEGER,
    address TEXT,
    ward TEXT,
    city TEXT,
    pincode TEXT,
    latitude DOUBLE PRECISION,
    longitude DOUBLE PRECISION,
    profile_skipped INTEGER NOT NULL DEFAULT 0,
    profile_completed INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,

  `CREATE TABLE IF NOT EXISTS grievances (
    id TEXT PRIMARY KEY,
    tracking_id TEXT NOT NULL UNIQUE,
    user_id TEXT NOT NULL,
    citizen_name TEXT NOT NULL,
    citizen_phone TEXT NOT NULL DEFAULT '',
    raw_transcript TEXT NOT NULL,
    cleaned_transcript TEXT NOT NULL,
    cleanup_notes_json TEXT NOT NULL DEFAULT '[]',
    category TEXT NOT NULL,
    department TEXT NOT NULL,
    authority_endpoint TEXT NOT NULL,
    location_text TEXT NOT NULL,
    ward TEXT NOT NULL DEFAULT '',
    landmark TEXT NOT NULL DEFAULT '',
    latitude DOUBLE PRECISION,
    longitude DOUBLE PRECISION,
    duration TEXT NOT NULL DEFAULT 'Ongoing',
    urgency TEXT NOT NULL DEFAULT 'Medium',
    summary_en TEXT NOT NULL,
    summary_hi TEXT NOT NULL,
    formal_letter_en TEXT NOT NULL,
    formal_letter_hi TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'Submitted',
    assigned_officer TEXT NOT NULL DEFAULT '',
    engine_used TEXT NOT NULL DEFAULT 'local-civic-nlp',
    voice_tier_used TEXT NOT NULL DEFAULT 'Voice2Ward Voice Engine',
    escalation_date TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,

  `CREATE TABLE IF NOT EXISTS grievance_status_events (
    id TEXT PRIMARY KEY,
    grievance_id TEXT NOT NULL,
    status TEXT NOT NULL,
    note_en TEXT NOT NULL,
    note_hi TEXT NOT NULL,
    actor TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (grievance_id) REFERENCES grievances(id) ON DELETE CASCADE
  )`,

  `CREATE TABLE IF NOT EXISTS dispatch_logs (
    id TEXT PRIMARY KEY,
    grievance_id TEXT NOT NULL,
    endpoint_url TEXT NOT NULL,
    authority_ref_code TEXT NOT NULL DEFAULT '',
    expected_sla_hours INTEGER NOT NULL DEFAULT 48,
    request_payload_json TEXT NOT NULL,
    response_payload_json TEXT NOT NULL,
    http_status INTEGER NOT NULL,
    dispatched_at TEXT NOT NULL,
    FOREIGN KEY (grievance_id) REFERENCES grievances(id) ON DELETE CASCADE
  )`,

  `CREATE INDEX IF NOT EXISTS idx_users_email ON users(email)`,
  `CREATE INDEX IF NOT EXISTS idx_users_phone ON users(phone)`,
  `CREATE INDEX IF NOT EXISTS idx_users_google_id ON users(google_id)`,
  `CREATE INDEX IF NOT EXISTS idx_grievances_user_id ON grievances(user_id)`,
  `CREATE INDEX IF NOT EXISTS idx_grievances_tracking_id ON grievances(tracking_id)`,
  `CREATE INDEX IF NOT EXISTS idx_status_events_grievance_id ON grievance_status_events(grievance_id)`,
  `CREATE INDEX IF NOT EXISTS idx_dispatch_logs_grievance_id ON dispatch_logs(grievance_id)`,
];
