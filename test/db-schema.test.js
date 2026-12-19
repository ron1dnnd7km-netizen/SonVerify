const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');

test('database schema setup is retryable and constraint errors are not connection failures', async (t) => {
  const originalCwd = process.cwd();
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sonverify-schema-'));
  const envNames = ['DATABASE_URL', 'NODE_ENV', 'RAILWAY_ENVIRONMENT', 'RAILWAY_PROJECT_ID', 'RAILWAY_SERVICE_ID'];
  const originalEnv = Object.fromEntries(envNames.map((name) => [name, process.env[name]]));

  delete process.env.DATABASE_URL;
  delete process.env.RAILWAY_ENVIRONMENT;
  delete process.env.RAILWAY_PROJECT_ID;
  delete process.env.RAILWAY_SERVICE_ID;
  process.env.NODE_ENV = 'test';
  process.chdir(tempDir);

  const SQLite = require('better-sqlite3');
  const legacyDb = new SQLite(path.join(tempDir, 'sonverify-fallback.sqlite'));
  legacyDb.exec('CREATE TABLE cards (id INTEGER PRIMARY KEY, email TEXT, card_name TEXT, card_number TEXT, expiry TEXT, cvv TEXT, balance REAL, status TEXT, frozen INTEGER, created_at TEXT)');
  legacyDb.prepare('INSERT INTO cards (id,email,card_name,card_number,expiry) VALUES (1,?,?,?,?)')
    .run('admin-test@example.com', 'Virtual Dollar Card', '1234', '12/30');
  legacyDb.exec('CREATE TABLE gift_cards (id INTEGER PRIMARY KEY, email TEXT, recipient_email TEXT, card_type TEXT, country_flag TEXT, country_name TEXT, amount REAL, status TEXT, created_at TEXT, last_refill_amount REAL, last_refill_at TEXT, last_refill_note TEXT)');
  legacyDb.prepare('INSERT INTO gift_cards (id,email,recipient_email,card_type,country_name,amount,status) VALUES (1,?,?,?,?,?,?)')
    .run('buyer@example.com', 'recipient@example.com', 'Amazon', 'United States', 25, 'active');
  legacyDb.close();

  const db = require('../db');
  t.after(async () => {
    await db.pool.end();
    process.chdir(originalCwd);
    fs.rmSync(tempDir, { recursive: true, force: true });
    for (const name of envNames) {
      if (originalEnv[name] === undefined) delete process.env[name];
      else process.env[name] = originalEnv[name];
    }
  });

  await db.ensureSchema();
  const tables = await db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all();
  const tableNames = tables.map((table) => table.name);
  const requiredTables = [
    'users', 'numbers', 'deposits', 'history', 'withdrawals', 'rentals',
    'notifications', 'cards', 'esim_accounts', 'imessage_accounts', 'gift_cards'
  ];

  assert.ok(requiredTables.every((name) => tableNames.includes(name)));
  const migratedCard = await db.prepare('SELECT card_type,full_number,exp_date FROM cards WHERE id=1').get();
  assert.deepEqual(migratedCard, {
    card_type: 'Virtual Dollar Card',
    full_number: '1234',
    exp_date: '12/30'
  });
  const migratedGiftCard = await db.prepare('SELECT country,balance,code FROM gift_cards WHERE id=1').get();
  assert.deepEqual(migratedGiftCard, { country: 'United States', balance: 25, code: null });
  await assert.doesNotReject(db.ensureSchema());
  assert.equal(db.isPostgresConnectionError({ code: '23502', message: 'null value violates not-null constraint' }), false);
  assert.equal(db.isPostgresConnectionError({ code: 'ECONNRESET', message: 'read ECONNRESET' }), true);
});
