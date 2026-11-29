import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import pg from 'pg';
import initSqlJs, { type Database as SqlJsDatabase, type SqlValue } from 'sql.js';
import { SCHEMA_STATEMENTS } from './schema';

export type DatabaseEngineKind = 'postgresql' | 'sqlite';

export interface DatabaseEngineInfo {
  engine: DatabaseEngineKind;
  label: string;
  badge: string;
  configured: boolean;
  storageTarget: string;
}

export const DEMO_USER_ID = 'usr_demo_citizen_01';
export const DEMO_IDENTIFIER = 'demo@voice2ward.in';
export const DEMO_PHONE = '+91 98104 52190';

const DATA_DIR = path.resolve(process.cwd(), 'server', 'data');
const SQLITE_PATH = path.resolve(DATA_DIR, 'voice2ward.sqlite');

type ParamValue = string | number | boolean | null | undefined;

interface DbAdapter {
  engine: DatabaseEngineKind;
  storageTarget: string;
  query<T extends Record<string, unknown>>(sql: string, params?: ParamValue[]): Promise<T[]>;
  execute(sql: string, params?: ParamValue[]): Promise<void>;
  close(): Promise<void>;
}

function convertPlaceholdersToPg(sql: string): string {
  let index = 0;
  return sql.replace(/\?/g, () => {
    index += 1;
    return `$${index}`;
  });
}

function normalizeParam(v: ParamValue): string | number | null {
  if (v === undefined || v === null) return null;
  if (typeof v === 'boolean') return v ? 1 : 0;
  return v;
}

class PostgresAdapter implements DbAdapter {
  readonly engine: DatabaseEngineKind = 'postgresql';
  readonly storageTarget = 'PostgreSQL 16';
  private pool: pg.Pool;

  constructor(pool: pg.Pool) {
    this.pool = pool;
  }

  async query<T extends Record<string, unknown>>(sql: string, params: ParamValue[] = []): Promise<T[]> {
    const pgSql = convertPlaceholdersToPg(sql);
    const res = await this.pool.query(pgSql, params.map(normalizeParam));
    return res.rows as T[];
  }

  async execute(sql: string, params: ParamValue[] = []): Promise<void> {
    const pgSql = convertPlaceholdersToPg(sql);
    await this.pool.query(pgSql, params.map(normalizeParam));
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}

class SqliteAdapter implements DbAdapter {
  readonly engine: DatabaseEngineKind = 'sqlite';
  readonly storageTarget: string;
  private db: SqlJsDatabase;
  private filePath: string;
  private persistQueue: Promise<void> = Promise.resolve();

  constructor(db: SqlJsDatabase, filePath: string) {
    this.db = db;
    this.filePath = filePath;
    this.storageTarget = path.relative(process.cwd(), filePath);
  }

  async query<T extends Record<string, unknown>>(sql: string, params: ParamValue[] = []): Promise<T[]> {
    const stmt = this.db.prepare(sql);
    try {
      stmt.bind(params.map(normalizeParam) as SqlValue[]);
      const rows: T[] = [];
      while (stmt.step()) {
        rows.push(stmt.getAsObject() as T);
      }
      return rows;
    } finally {
      stmt.free();
    }
  }

  async execute(sql: string, params: ParamValue[] = []): Promise<void> {
    const stmt = this.db.prepare(sql);
    try {
      stmt.run(params.map(normalizeParam) as SqlValue[]);
    } finally {
      stmt.free();
    }
    await this.flushToDisk();
  }

  async flushToDisk(): Promise<void> {
    const exported = this.db.export();
    const buffer = Buffer.from(exported);
    this.persistQueue = this.persistQueue.then(async () => {
      await fsp.mkdir(path.dirname(this.filePath), { recursive: true });
      const tmp = `${this.filePath}.${process.pid}.${Date.now()}.tmp`;
      await fsp.writeFile(tmp, buffer);
      await fsp.rename(tmp, this.filePath);
    });
    return this.persistQueue;
  }

  async close(): Promise<void> {
    await this.flushToDisk();
    this.db.close();
  }
}

let activeAdapter: DbAdapter | null = null;
let initPromise: Promise<DbAdapter> | null = null;

function resolveSqlJsWasmPath(): string {
  return path.resolve(process.cwd(), 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm');
}

async function createSqliteAdapter(sqliteFilePath = SQLITE_PATH): Promise<SqliteAdapter> {
  const wasmPath = resolveSqlJsWasmPath();
  const SQL = await initSqlJs({
    locateFile: () => wasmPath,
  });

  await fsp.mkdir(path.dirname(sqliteFilePath), { recursive: true });
  let db: SqlJsDatabase;
  if (fs.existsSync(sqliteFilePath)) {
    const existingBytes = await fsp.readFile(sqliteFilePath);
    db = new SQL.Database(new Uint8Array(existingBytes));
  } else {
    db = new SQL.Database();
  }
  db.run('PRAGMA foreign_keys = ON;');
  return new SqliteAdapter(db, sqliteFilePath);
}

async function tryConnectPostgres(connectionString: string): Promise<PostgresAdapter | null> {
  const pool = new pg.Pool({
    connectionString,
    connectionTimeoutMillis: 3500,
    max: 10,
  });
  try {
    await pool.query('SELECT 1');
    return new PostgresAdapter(pool);
  } catch (err) {
    console.warn(
      '[Voice2Ward DB] PostgreSQL unreachable, falling back to Embedded SQLite:',
      err instanceof Error ? err.message : err,
    );
    await pool.end().catch(() => undefined);
    return null;
  }
}

async function runMigrations(adapter: DbAdapter): Promise<void> {
  for (const ddl of SCHEMA_STATEMENTS) {
    await adapter.execute(ddl);
  }
}

async function seedInitialData(adapter: DbAdapter): Promise<void> {
  const existing = await adapter.query<{ id: string }>('SELECT id FROM users WHERE id = ?', [
    DEMO_USER_ID,
  ]);
  if (existing.length > 0) {
    return;
  }

  const now = new Date();
  const daysAgo = (d: number, hoursOffset = 0): string =>
    new Date(now.getTime() - d * 86400000 - hoursOffset * 3600000).toISOString();
  const daysFrom = (iso: string, d: number): string =>
    new Date(new Date(iso).getTime() + d * 86400000).toISOString();

  const demoPasswordHash = bcrypt.hashSync('demo1234', 10);
  const userCreatedAt = daysAgo(18);

  await adapter.execute(
    `INSERT INTO users (
      id, email, phone, password_hash, google_id, auth_provider, avatar_url,
      full_name, age, address, ward, city, pincode, latitude, longitude,
      profile_skipped, profile_completed, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      DEMO_USER_ID,
      DEMO_IDENTIFIER,
      DEMO_PHONE,
      demoPasswordHash,
      null,
      'demo',
      null,
      'Aarav Sharma',
      34,
      'Sector 5, Near Hanuman Mandir, Indiranagar, Bengaluru 560038',
      'Ward 12 — Indiranagar',
      'Bengaluru',
      '560038',
      12.9784,
      77.6408,
      0,
      1,
      userCreatedAt,
      userCreatedAt,
    ],
  );

  // Seed Sample Grievance 1 (In Progress)
  const g1Id = 'grv_seed_01';
  const g1Created = daysAgo(4, 3);
  const g1Updated = daysAgo(1, 2);
  const g1Escalation = daysFrom(g1Created, 7);
  const g1LetterEn = `Date: ${new Date(g1Created).toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' })}\n\nTo,\nThe Chief Engineer,\nMunicipal Jal Board\nWard 12, Bengaluru\n\nSubject: Urgent complaint regarding contaminated water supply at Sector 5, Mandir Wali Gali\n\nRespected Sir/Madam,\n\nI am writing to respectfully bring to your urgent attention that residents of Sector 5, Mandir Wali Gali (near Hanuman Mandir, Ward 12) have been receiving contaminated drinking water along with an active pipeline leak for the past 3 days.\n\nKindly dispatch a technical inspection and water-quality testing team at the earliest to repair the main line and restore clean water supply.\n\nCitizen Details:\nName: Aarav Sharma\nPhone: ${DEMO_PHONE}\nLocation: Sector 5, Mandir Wali Gali, Indiranagar, Bengaluru\nGPS Ref: 12.9784° N, 77.6408° E\n\nSincerely,\nAarav Sharma`;
  const g1LetterHi = `दिनांक: ${new Date(g1Created).toLocaleDateString('hi-IN')}\n\nसेवा में,\nमुख्य अभियंता,\nनगर जल बोर्ड (Municipal Jal Board)\nवार्ड 12, बेंगलुरु\n\nविषय: सेक्टर 5, मंदिर वाली गली में दूषित पेयजल आपूर्ति एवं पाइपलाइन रिसाव के संबंध में शिकायत।\n\nमहोदय/महोदया,\n\nसविनय निवेदन है कि सेक्टर 5, मंदिर वाली गली (हनुमान मंदिर के पास, वार्ड 12) में पिछले 3 दिनों से नलों में दूषित पानी आ रहा है। कृपया शीघ्र तकनीकी टीम भेजकर पाइपलाइन की मरम्मत एवं स्वच्छ पेयजल आपूर्ति सुनिश्चित की जाए।\n\nनागरिक विवरण:\nनाम: आरव शर्मा (Aarav Sharma)\nमोबाइल: ${DEMO_PHONE}\nस्थान: सेक्टर 5, मंदिर वाली गली, वार्ड 12\n\nसधन्यवाद,\nआरव शर्मा`;

  await adapter.execute(
    `INSERT INTO grievances (
      id, tracking_id, user_id, citizen_name, citizen_phone, raw_transcript, cleaned_transcript,
      cleanup_notes_json, category, department, authority_endpoint, location_text, ward, landmark,
      latitude, longitude, duration, urgency, summary_en, summary_hi, formal_letter_en, formal_letter_hi,
      status, assigned_officer, engine_used, voice_tier_used, escalation_date, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      g1Id,
      'V2W-2026-4812',
      DEMO_USER_ID,
      'Aarav Sharma',
      DEMO_PHONE,
      'Arre Sector 5 mein Mandir wali gali mein teen din se ganda paani aa raha hai, pipeline leak kar rahi hai.',
      'Sector 5 Mandir wali gali mein teen din se ganda paani aa raha hai, pipeline leak kar rahi hai.',
      JSON.stringify(['Removed conversational filler ("Arre")', 'Normalized Hindi civic terminology']),
      'Water Supply',
      'Municipal Jal Board',
      'https://grievance.jalboard.gov.in/api/v1/tickets',
      'Sector 5, Mandir Wali Gali, Indiranagar, Bengaluru',
      'Ward 12',
      'Near Hanuman Mandir',
      12.9784,
      77.6408,
      '3 days',
      'High',
      'Contaminated water supply and pipeline leakage reported at Sector 5, Mandir Wali Gali (Ward 12) for 3 days.',
      'सेक्टर 5, मंदिर वाली गली (वार्ड 12) में पिछले 3 दिनों से दूषित पानी और पाइपलाइन रिसाव की समस्या दर्ज की गई है।',
      g1LetterEn,
      g1LetterHi,
      'In Progress',
      'JE Rajeev Nair (Ward 12)',
      'local-civic-nlp',
      'Wispr Flow Native / Web Speech',
      g1Escalation,
      g1Created,
      g1Updated,
    ],
  );

  const g1Events = [
    ['evt_seed_01_1', g1Id, 'Submitted', 'Grievance registered and dispatched directly to Municipal Jal Board gateway.', 'शिकायत पंजीकृत होकर नगर जल बोर्ड सर्वर पर भेज दी गई है।', 'Voice2Ward Gateway', g1Created],
    ['evt_seed_01_2', g1Id, 'Acknowledged', 'Ticket acknowledged by Jal Board Central Control (Ref: JB-W12-8841).', 'जल बोर्ड नियंत्रण कक्ष द्वारा शिकायत स्वीकार कर ली गई है।', 'Municipal Jal Board', daysAgo(3, 18)],
    ['evt_seed_01_3', g1Id, 'Officer Assigned', 'Assigned to Jr. Engineer Rajeev Nair (Ward 12 Water Wing).', 'कनिष्ठ अभियंता राजीव नायर (वार्ड 12) को कार्य सौंपा गया है।', 'Ward 12 Desk', daysAgo(2, 10)],
    ['evt_seed_01_4', g1Id, 'In Progress', 'Valve inspection completed; pipeline joint replacement crew is on-site.', 'वाल्व जांच पूरी हो गई है; मरम्मत टीम मौके पर कार्य कर रही है।', 'JE Rajeev Nair', g1Updated],
  ];
  for (const row of g1Events) {
    await adapter.execute(
      `INSERT INTO grievance_status_events (id, grievance_id, status, note_en, note_hi, actor, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      row,
    );
  }

  await adapter.execute(
    `INSERT INTO dispatch_logs (
      id, grievance_id, endpoint_url, authority_ref_code, expected_sla_hours,
      request_payload_json, response_payload_json, http_status, dispatched_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      'dlog_seed_01',
      g1Id,
      'https://grievance.jalboard.gov.in/api/v1/tickets',
      'JB-W12-8841',
      48,
      JSON.stringify({
        trackingId: 'V2W-2026-4812',
        department: 'Municipal Jal Board',
        category: 'Water Supply',
        urgency: 'High',
        ward: 'Ward 12',
        gps: { lat: 12.9784, lng: 77.6408 },
      }),
      JSON.stringify({
        status: 'accepted',
        authorityRefCode: 'JB-W12-8841',
        assignedOfficer: 'JE Rajeev Nair (Ward 12)',
        slaHours: 48,
        timestamp: g1Created,
      }),
      201,
      g1Created,
    ],
  );

  // Seed Sample Grievance 2 (Officer Assigned)
  const g2Id = 'grv_seed_02';
  const g2Created = daysAgo(2, 5);
  const g2Updated = daysAgo(1, 14);
  const g2Escalation = daysFrom(g2Created, 7);
  const g2LetterEn = `Date: ${new Date(g2Created).toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' })}\n\nTo,\nThe Executive Engineer,\nMunicipal Streetlight Division\nWard 12, Bengaluru\n\nSubject: Request for repair of non-functional streetlights near MG Road Bus Stand\n\nRespected Sir/Madam,\n\nI wish to report that three streetlight poles near MG Road Bus Stand (Ward 12) have been out of order for the past 1 week. Kindly arrange for electrical inspection and bulb/fixture replacement at the earliest.\n\nCitizen Details:\nName: Aarav Sharma\nPhone: ${DEMO_PHONE}\nLocation: MG Road Bus Stand, Ward 12\nGPS Ref: 12.9756° N, 77.6066° E\n\nSincerely,\nAarav Sharma`;
  const g2LetterHi = `दिनांक: ${new Date(g2Created).toLocaleDateString('hi-IN')}\n\nसेवा में,\nअधिशासी अभियंता,\nनगर स्ट्रीटलाइट विभाग\nवार्ड 12, बेंगलुरु\n\nविषय: एमजी रोड बस स्टैंड के पास बंद स्ट्रीटलाइट्स की मरम्मत हेतु अनुरोध।\n\nमहोदय/महोदया,\n\nनिवेदन है कि एमजी रोड बस स्टैंड (वार्ड 12) के पास तीन खंभों की स्ट्रीटलाइट पिछले एक सप्ताह से बंद पड़ी हैं। कृपया शीघ्र मरम्मत कर प्रकाश व्यवस्था बहाल करें।\n\nसधन्यवाद,\nआरव शर्मा`;

  await adapter.execute(
    `INSERT INTO grievances (
      id, tracking_id, user_id, citizen_name, citizen_phone, raw_transcript, cleaned_transcript,
      cleanup_notes_json, category, department, authority_endpoint, location_text, ward, landmark,
      latitude, longitude, duration, urgency, summary_en, summary_hi, formal_letter_en, formal_letter_hi,
      status, assigned_officer, engine_used, voice_tier_used, escalation_date, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      g2Id,
      'V2W-2026-4839',
      DEMO_USER_ID,
      'Aarav Sharma',
      DEMO_PHONE,
      'MG Road Bus Stand ke paas teen khambe ki streetlight ek hafte se band hai, raat mein chalna unsafe hai.',
      'MG Road Bus Stand ke paas teen khambe ki streetlight ek hafte se band hai, raat mein chalna unsafe hai.',
      JSON.stringify(['Standardized Hinglish term "khamba" -> "electric pole / streetlight"']),
      'Streetlights',
      'Municipal Streetlight Division',
      'https://grievance.municipal.gov.in/api/v1/streetlights',
      'MG Road Bus Stand, Ward 12, Bengaluru',
      'Ward 12',
      'MG Road Bus Stand',
      12.9756,
      77.6066,
      '1 week',
      'Medium',
      'Three streetlight poles near MG Road Bus Stand have been non-functional for 1 week, creating night safety concerns.',
      'एमजी रोड बस स्टैंड के पास तीन स्ट्रीटलाइट खंभे एक सप्ताह से बंद हैं, जिससे रात्रि सुरक्षा प्रभावित हो रही है।',
      g2LetterEn,
      g2LetterHi,
      'Officer Assigned',
      'Supervisor Kavita Deshmukh',
      'local-civic-nlp',
      'Demo Voice Simulator',
      g2Escalation,
      g2Created,
      g2Updated,
    ],
  );

  const g2Events = [
    ['evt_seed_02_1', g2Id, 'Submitted', 'Complaint logged and transmitted to Municipal Streetlight Division.', 'शिकायत नगर स्ट्रीटलाइट विभाग को भेज दी गई है।', 'Voice2Ward Gateway', g2Created],
    ['evt_seed_02_2', g2Id, 'Acknowledged', 'Registered in Streetlight Maintenance Queue (Ref: SL-W12-3019).', 'स्ट्रीटलाइट रखरखाव कतार में दर्ज (संदर्भ: SL-W12-3019)।', 'Streetlight Control Room', daysAgo(2, 1)],
    ['evt_seed_02_3', g2Id, 'Officer Assigned', 'Assigned to Electrical Supervisor Kavita Deshmukh.', 'विद्युत पर्यवेक्षक कविता देशमुख को सौंपा गया है।', 'Ward 12 Desk', g2Updated],
  ];
  for (const row of g2Events) {
    await adapter.execute(
      `INSERT INTO grievance_status_events (id, grievance_id, status, note_en, note_hi, actor, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      row,
    );
  }

  await adapter.execute(
    `INSERT INTO dispatch_logs (
      id, grievance_id, endpoint_url, authority_ref_code, expected_sla_hours,
      request_payload_json, response_payload_json, http_status, dispatched_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      'dlog_seed_02',
      g2Id,
      'https://grievance.municipal.gov.in/api/v1/streetlights',
      'SL-W12-3019',
      72,
      JSON.stringify({
        trackingId: 'V2W-2026-4839',
        department: 'Municipal Streetlight Division',
        category: 'Streetlights',
        urgency: 'Medium',
        ward: 'Ward 12',
        gps: { lat: 12.9756, lng: 77.6066 },
      }),
      JSON.stringify({
        status: 'accepted',
        authorityRefCode: 'SL-W12-3019',
        assignedOfficer: 'Supervisor Kavita Deshmukh',
        slaHours: 72,
        timestamp: g2Created,
      }),
      201,
      g2Created,
    ],
  );
}

export async function initDatabase(customSqlitePath?: string): Promise<DbAdapter> {
  if (activeAdapter && !customSqlitePath) return activeAdapter;
  if (initPromise && !customSqlitePath) return initPromise;

  const runner = async (): Promise<DbAdapter> => {
    let adapter: DbAdapter | null = null;
    const dbUrl = !customSqlitePath ? process.env.DATABASE_URL?.trim() : undefined;

    if (dbUrl && !dbUrl.includes('your_database_url')) {
      adapter = await tryConnectPostgres(dbUrl);
    }

    if (!adapter) {
      adapter = await createSqliteAdapter(customSqlitePath || SQLITE_PATH);
    }

    await runMigrations(adapter);
    await seedInitialData(adapter);

    if (!customSqlitePath) {
      activeAdapter = adapter;
    }
    console.log(
      `[Voice2Ward DB] Active SQL Engine: ${
        adapter.engine === 'postgresql' ? 'PostgreSQL 16' : `Embedded SQLite (${adapter.storageTarget})`
      }`,
    );
    return adapter;
  };

  if (customSqlitePath) {
    return runner();
  }
  initPromise = runner();
  return initPromise;
}

export async function getDb(): Promise<DbAdapter> {
  return initDatabase();
}

export function getDatabaseEngineInfo(): DatabaseEngineInfo {
  const isPg = activeAdapter?.engine === 'postgresql';
  return {
    engine: isPg ? 'postgresql' : 'sqlite',
    label: isPg ? 'PostgreSQL 16' : 'Embedded SQLite (sql.js)',
    badge: isPg
      ? 'PostgreSQL 16 Connected (Persistent SQL)'
      : 'DATABASE_URL not set — using Embedded SQLite (voice2ward.sqlite)',
    configured: isPg,
    storageTarget: activeAdapter?.storageTarget || 'server/data/voice2ward.sqlite',
  };
}
