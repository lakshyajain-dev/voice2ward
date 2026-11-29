import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { DEMO_USER_ID, initDatabase } from './index';

test('Embedded SQLite dual-mode adapter auto-migrates all 4 tables and seeds Demo Citizen idempotently', async () => {
  const tmpFile = path.join(os.tmpdir(), `voice2ward-test-${Date.now()}.sqlite`);
  try {
    const db = await initDatabase(tmpFile);
    assert.equal(db.engine, 'sqlite');

    const tables = await db.query<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
    );
    const tableNames = tables.map((t) => t.name);
    assert.deepEqual(tableNames, [
      'dispatch_logs',
      'grievance_status_events',
      'grievances',
      'users',
    ]);

    const demoUsers = await db.query<{ id: string; auth_provider: string }>(
      'SELECT id, auth_provider FROM users WHERE id = ?',
      [DEMO_USER_ID],
    );
    assert.equal(demoUsers.length, 1);
    assert.equal(demoUsers[0].auth_provider, 'demo');

    const seededGrievances = await db.query<{ tracking_id: string }>(
      'SELECT tracking_id FROM grievances WHERE user_id = ? ORDER BY tracking_id',
      [DEMO_USER_ID],
    );
    assert.equal(seededGrievances.length, 2);

    const events = await db.query<{ id: string }>(
      'SELECT id FROM grievance_status_events WHERE grievance_id = ?',
      ['grv_seed_01'],
    );
    assert.equal(events.length, 4);

    const logs = await db.query<{ http_status: number }>(
      'SELECT http_status FROM dispatch_logs WHERE grievance_id = ?',
      ['grv_seed_01'],
    );
    assert.equal(logs.length, 1);
    assert.equal(logs[0].http_status, 201);

    await db.close();

    // Re-open persisted file and confirm idempotency (zero duplicate rows)
    const reopened = await initDatabase(tmpFile);
    const demoUsersAfter = await reopened.query<{ id: string }>('SELECT id FROM users WHERE id = ?', [
      DEMO_USER_ID,
    ]);
    assert.equal(demoUsersAfter.length, 1);
    await reopened.close();
  } finally {
    await fs.unlink(tmpFile).catch(() => undefined);
  }
});
