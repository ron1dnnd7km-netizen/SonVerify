// db.js — Railway PostgreSQL with proper SSL + resilient pool
// Fixes: ECONNRESET / "Connection terminated due to connection timeout"
//
// IMPORTANT: index.js uses the SQLite-style API: db.prepare(sql).get()/.all()/.run()
// This module wraps the PostgreSQL pool with a compatible prepare() so the whole
// app (auth, balance, numbers, deposits, history, rentals, withdrawals) works
// against Postgres without rewriting every query.

const { Pool } = require('pg');
const BetterSqlite3 = require('better-sqlite3');
const path = require('path');

var fallbackDb;
var fallbackReady = false;
var postgresUnavailable = false;

function openFallbackDb() {
  if (fallbackDb) return fallbackDb;

  fallbackDb = new BetterSqlite3(path.join(process.cwd(), 'sonverify-fallback.sqlite'));
  fallbackDb.pragma('journal_mode = WAL');

  fallbackDb.exec(`
    CREATE TABLE IF NOT EXISTS users (email TEXT PRIMARY KEY, name TEXT, password TEXT, balance REAL DEFAULT 0, referral_code TEXT, referred_by TEXT, created_at TEXT, google_subject TEXT, telegram_id TEXT, apple_subject TEXT, auth_provider TEXT);
    CREATE TABLE IF NOT EXISTS numbers (id INTEGER PRIMARY KEY, email TEXT, service_name TEXT, service_id TEXT, service_icon TEXT, phone TEXT, status TEXT, time_left INTEGER, total_time INTEGER, cost REAL, code TEXT, sms_text TEXT, provider_request_id TEXT, country_code TEXT, country_flag TEXT, country_name TEXT, created_at TEXT);
    CREATE TABLE IF NOT EXISTS deposits (id INTEGER PRIMARY KEY, email TEXT, amount REAL, method TEXT, status TEXT, reference TEXT, created_at TEXT, pay_currency TEXT);
    CREATE TABLE IF NOT EXISTS history (id INTEGER PRIMARY KEY, email TEXT, service_name TEXT, phone TEXT, code TEXT, status TEXT, cost REAL, created_at TEXT);
    CREATE TABLE IF NOT EXISTS withdrawals (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT, method TEXT, address TEXT, amount REAL, status TEXT DEFAULT 'pending', created_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS rentals (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT, rent_id TEXT UNIQUE, sms_fetch_id TEXT, phone TEXT, dialing_code TEXT, plan_id TEXT, plan_name TEXT, duration_months INTEGER DEFAULT 1, provider_cost REAL DEFAULT 0, cost REAL, country_code TEXT, country_flag TEXT, country_name TEXT, status TEXT DEFAULT 'active', expires_at TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP, sms TEXT DEFAULT '[]');
    CREATE TABLE IF NOT EXISTS notifications (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT, message TEXT, type TEXT, active INTEGER DEFAULT 1, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS cards (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT, card_name TEXT, card_number TEXT, expiry TEXT, cvv TEXT, balance REAL DEFAULT 0, status TEXT DEFAULT 'active', frozen INTEGER DEFAULT 0, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS esim_accounts (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT, provider TEXT, phone TEXT, status TEXT DEFAULT 'active', details TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS imessage_accounts (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT, provider TEXT, email_address TEXT, password TEXT, status TEXT DEFAULT 'active', details TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS number_refunds (id INTEGER PRIMARY KEY AUTOINCREMENT, number_id INTEGER, email TEXT, amount REAL, reason TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS gift_cards (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT, recipient_email TEXT, card_type TEXT, country TEXT, amount REAL DEFAULT 0, balance REAL DEFAULT 0, status TEXT DEFAULT 'active', code TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
  `);

  var numberColumns = fallbackDb.prepare('PRAGMA table_info(numbers)').all().map(function(c) { return c.name; });
  var columnsToAdd = { service_icon: 'TEXT', country_code: 'TEXT', country_flag: 'TEXT', country_name: 'TEXT' };
  Object.keys(columnsToAdd).forEach(function(column) {
    if (numberColumns.indexOf(column) === -1) fallbackDb.exec('ALTER TABLE numbers ADD COLUMN ' + column + ' ' + columnsToAdd[column]);
  });

  var userColumns = fallbackDb.prepare('PRAGMA table_info(users)').all().map(function(c) { return c.name; });
  var userColumnsToAdd = { google_subject: 'TEXT', telegram_id: 'TEXT', apple_subject: 'TEXT', auth_provider: 'TEXT' };
  Object.keys(userColumnsToAdd).forEach(function(column) {
    if (userColumns.indexOf(column) === -1) fallbackDb.exec('ALTER TABLE users ADD COLUMN ' + column + ' ' + userColumnsToAdd[column]);
  });

  if (!fallbackReady) {
    try {
      var old = new BetterSqlite3(path.join(process.cwd(), 'smsvirtual.db'), { readonly: true });
      if (old.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='users'").get()) {
        var insertUser = fallbackDb.prepare("INSERT OR IGNORE INTO users (email,name,password,balance,referral_code,referred_by,created_at) VALUES (?,?,?,?,?,?,?)");
        var oldUsers = old.prepare('SELECT * FROM users').all();
        var transaction = fallbackDb.transaction(function(rows) { rows.forEach(function(u) { insertUser.run(u.email, u.name || '', u.password || '', u.balance || 0, u.ref_code || u.referral_code || null, u.referred_by || null, u.created_at || null); }); });
        transaction(oldUsers);
      }
      for (var table of ['numbers', 'deposits', 'history']) {
        if (!old.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(table)) continue;
        var rows = old.prepare('SELECT * FROM "' + table + '"').all();
        if (!rows.length) continue;
        var cols = Object.keys(rows[0]);
        var placeholders = cols.map(function() { return '?'; }).join(',');
        var insert = fallbackDb.prepare('INSERT OR IGNORE INTO "' + table + '" ("' + cols.join('","') + '") VALUES (' + placeholders + ')');
        var tx = fallbackDb.transaction(function(items) { items.forEach(function(row) { insert.run.apply(insert, cols.map(function(c) { return row[c] == null ? null : row[c]; })); }); });
        tx(rows);
      }
      old.close();
    } catch (e) {
      console.error('[DB-FALLBACK] Could not import smsvirtual.db:', e.message);
    }

    try {
      var auth = new BetterSqlite3(path.join(process.cwd(), 'sonverify-auth.sqlite'), { readonly: true });
      var authInsert = fallbackDb.prepare("INSERT OR IGNORE INTO users (email,name,password,balance,referral_code,referred_by,created_at) VALUES (?,?,?,?,?,?,?)");
      var authRows = auth.prepare('SELECT * FROM users').all();
      var authTx = fallbackDb.transaction(function(rows) { rows.forEach(function(u) { authInsert.run(u.email, u.name || '', u.password || '', u.balance || 0, u.ref_code || null, u.referred_by || null, u.created_at || null); }); });
      authTx(authRows);
      auth.close();
    } catch (e) {
      console.error('[DB-FALLBACK] Could not import sonverify-auth.sqlite:', e.message);
    }

    fallbackReady = true;
  }

  console.log('[DB-FALLBACK] Local admin data ready');
  return fallbackDb;
}

function buildSslConfig(connectionString) {
  const isRailway = /rlwy\.net|railway\.app/i.test(connectionString || '');
  if (process.env.PGSSL === 'false') return false;
  if (process.env.PGSSL === 'true' || isRailway) {
    return { rejectUnauthorized: false };
  }
  return false;
}

const connectionString = process.env.DATABASE_URL;
const ssl = buildSslConfig(connectionString);
const isProductionRuntime = process.env.NODE_ENV === 'production' ||
  Boolean(process.env.RAILWAY_ENVIRONMENT || process.env.RAILWAY_PROJECT_ID || process.env.RAILWAY_SERVICE_ID);
const allowSqliteFallback = !isProductionRuntime && !connectionString;

// Log the host (without credentials) so you can confirm you're pointing at the right DB.
try {
  if (connectionString) {
    const u = new URL(connectionString);
    console.log('🔒 DB SSL:', ssl ? 'enabled (rejectUnauthorized:false)' : 'disabled');
    console.log('[DB] Connecting to host:', u.hostname + ':' + (u.port || 5432), '| database:', (u.pathname || '/').replace('/', '') || '(default)');
  } else {
    console.log('🔒 DB SSL: disabled');
    console.error('[DB] ❌ DATABASE_URL is NOT set in .env — the app cannot connect to any database.');
  }
} catch (e) {
  console.log('🔒 DB SSL:', ssl ? 'enabled (rejectUnauthorized:false)' : 'disabled');
}

const pool = new Pool({
  connectionString,
  ssl,
  max: 5,
  idleTimeoutMillis: 10000,
  connectionTimeoutMillis: 5000
});

pool.on('error', (err) => {
  console.error('[db] idle pool error (auto-recovering on next query):', err.message);
});

// More retries + longer backoff so a sleeping/paused Railway Postgres has time to wake up.
// Delays: 500ms, 1s, 2s, 4s, 8s (total ~15.5s across 6 attempts).
async function withRetry(fn, label = 'query', retries = 2, baseDelay = 200) {
  let lastErr;
  for (let i = 1; i <= retries; i++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const retryable = /ECONNRESET|ETIMEDOUT|connection timeout|Connection terminated|ENOTFOUND|EPIPE|57P03|08006/i.test(
        (err.message || '') + ' ' + (err.code || '')
      );
      if (!retryable || i === retries) throw err;
      const delay = baseDelay * Math.pow(2, i - 1);
      console.warn(`[db] ${label} failed (attempt ${i}/${retries}): ${err.message} — retrying in ${delay}ms`);
      await new Promise((r) => setTimeout(r, delay));
    }
  }
  throw lastErr;
}

function sqliteSql(sql) {
  var out = sql.replace(/\$([0-9]+)/g, function() { return '?'; });
  out = out.replace(/ILIKE/gi, 'LIKE')
    .replace(/CURRENT_DATE/gi, "date('now')")
    .replace(/::jsonb/gi, '')
    .replace(/SERIAL PRIMARY KEY/gi, 'INTEGER PRIMARY KEY AUTOINCREMENT')
    .replace(/VARCHAR\([^)]*\)/gi, 'TEXT')
    .replace(/DECIMAL\([^)]*\)/gi, 'REAL')
    .replace(/JSONB/gi, 'TEXT')
    .replace(/COALESCE\(([^,]+),\s*0\)/gi, function(_, expression) { return 'COALESCE(' + expression + ', 0)'; })
    .replace(/CURRENT_TIMESTAMP\s*-\s*INTERVAL\s+'1 second'\s*\*\s*(\w+)/gi, function(_, column) {
      return "datetime('now', '-' || " + column + " || ' seconds')";
    })
    .replace(/created_at\s*<\s*/gi, 'datetime(created_at) < ');
  return out;
}

async function query(text, params) {
  var pgParams = params || [];

  if (!postgresUnavailable) {
    try {
      return await withRetry(() => pool.query(text, pgParams), 'query');
    } catch (pgErr) {
      postgresUnavailable = true;
      if (!allowSqliteFallback) {
        console.error('[db] PostgreSQL unavailable; local SQLite fallback is disabled:', pgErr.message);
        throw new Error('Database temporarily unavailable');
      }
      console.warn('[db] PostgreSQL unavailable — switching to local SQLite fallback:', pgErr.message);
    }
  }

  if (!allowSqliteFallback) {
    throw new Error('Database temporarily unavailable');
  }

  try {
    var local = openFallbackDb();
    var localSql = sqliteSql(text);
    var stmt = local.prepare(localSql);
    var localParams = pgParams;

    if (/^\s*(INSERT|UPDATE|DELETE|CREATE|ALTER)/i.test(localSql)) {
      var result = stmt.run.apply(stmt, localParams);
      return { rows: [], rowCount: result.changes, changes: result.changes };
    }

    if (/^\s*SELECT/i.test(localSql)) {
      var rows = stmt.all.apply(stmt, localParams);
      return { rows: rows, rowCount: rows.length };
    }

    stmt.run.apply(stmt, localParams);
    return { rows: [], rowCount: 0 };
  } catch (fallbackErr) {
    throw new Error('Database temporarily unavailable: ' + fallbackErr.message);
  }
}

async function testConnection() {
  return withRetry(async () => {
    const res = await pool.query('SELECT NOW() AS now, current_database() AS db');
    return { now: res.rows[0].now, db: res.rows[0].db };
  }, 'connection-test');
}

// SQLite-style prepared-statement shim that maps onto pool.query().
//   db.prepare(sql).get(...params) -> single row (or undefined)
//   db.prepare(sql).all(...params) -> array of rows
//   db.prepare(sql).run(...params) -> pg result (resolves to the query result;
//                          callers that only need the side-effect can ignore it)
function prepare(sql) {
  return {
    run: function (...params) {
      return params.length ? query(sql, params) : query(sql);
    },
    get: async function (...params) {
      const res = await (params.length ? query(sql, params) : query(sql));
      return res.rows[0];
    },
    all: async function (...params) {
      const res = await (params.length ? query(sql, params) : query(sql));
      return res.rows;
    }
  };
}

async function ensureSocialAuthColumns() {
  if (!connectionString) return;
  try {
    await pool.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS google_subject TEXT');
    await pool.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS telegram_id TEXT');
    await pool.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS auth_provider TEXT');
    await pool.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS apple_subject TEXT');
  } catch (err) {
    console.error('[DB] Could not migrate social auth columns:', err.message);
  }
}

module.exports = { pool, query, testConnection, withRetry, prepare, openFallbackDb, ensureSocialAuthColumns };

// ===== Startup connectivity self-test (runs on require, non-blocking) =====
// Prints a clear verdict so you know immediately whether the DB is reachable.
// This runs no matter which index.js version is loaded.
testConnection()
  .then(function (info) {
    console.log('[DB] ✅ Connected to database "' + info.db + '" at ' + info.now);
  })
  .catch(function (err) {
    postgresUnavailable = true;
    console.error('[DB] ❌ Cannot connect to database:', err.message);
    if (allowSqliteFallback) {
      openFallbackDb();
    } else {
      console.error('[DB] Local SQLite fallback is disabled; requests will report the database outage instead of showing stale local data.');
    }
    console.error('[DB] Check: (1) DATABASE_URL in .env is current, (2) the Railway Postgres service is running and not paused/sleeping, (3) your network can reach the DB host shown above.');
  });
