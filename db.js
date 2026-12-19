// db.js — Railway PostgreSQL with proper SSL + resilient pool
//
// index.js uses db.prepare(sql).get()/.all()/.run(); this module adapts that
// interface to PostgreSQL so the application can keep its existing queries.

const { Pool } = require('pg');
const BetterSqlite3 = require('better-sqlite3');
const path = require('path');

var fallbackDb;
var fallbackReady = false;
var postgresUnavailable = false;
var sqliteTransactionQueue = Promise.resolve();

function isPostgresConnectionError(err) {
  var message = String(err && err.message || err);
  var code = String(err && err.code || '');
  return /ECONNRESET|ECONNREFUSED|ETIMEDOUT|connection timeout|connection terminated|ENOTFOUND|EPIPE|57P03|08001|08004|08006|08007|08P01|28P01/i.test(message + ' ' + code);
}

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
    CREATE TABLE IF NOT EXISTS cards (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT, card_type TEXT, full_number TEXT, exp_date TEXT, cvv TEXT, balance REAL DEFAULT 0, status TEXT DEFAULT 'active', frozen INTEGER DEFAULT 0, card_holder_name TEXT, billing_address TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS esim_accounts (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT, provider TEXT, phone TEXT, status TEXT DEFAULT 'active', details TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS imessage_accounts (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT, provider TEXT, email_address TEXT, password TEXT, status TEXT DEFAULT 'active', details TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS number_refunds (id INTEGER PRIMARY KEY AUTOINCREMENT, number_id INTEGER, email TEXT, amount REAL, reason TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS gift_cards (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT, recipient_email TEXT, card_type TEXT, country TEXT, amount REAL DEFAULT 0, balance REAL DEFAULT 0, status TEXT DEFAULT 'active', code TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP, last_refill_amount REAL, last_refill_at TEXT, last_refill_note TEXT);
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

  var cardColumns = fallbackDb.prepare('PRAGMA table_info(cards)').all().map(function(c) { return c.name; });
  var cardColumnsToAdd = {
    card_type: 'TEXT',
    full_number: 'TEXT',
    exp_date: 'TEXT',
    card_holder_name: 'TEXT',
    billing_address: 'TEXT'
  };
  Object.keys(cardColumnsToAdd).forEach(function(column) {
    if (cardColumns.indexOf(column) === -1) fallbackDb.exec('ALTER TABLE cards ADD COLUMN ' + column + ' ' + cardColumnsToAdd[column]);
  });
  if (cardColumns.indexOf('card_name') !== -1) {
    fallbackDb.exec('UPDATE cards SET card_type = COALESCE(card_type, card_name)');
  }
  if (cardColumns.indexOf('card_number') !== -1) {
    fallbackDb.exec('UPDATE cards SET full_number = COALESCE(full_number, card_number)');
  }
  if (cardColumns.indexOf('expiry') !== -1) {
    fallbackDb.exec('UPDATE cards SET exp_date = COALESCE(exp_date, expiry)');
  }

  var giftCardColumns = fallbackDb.prepare('PRAGMA table_info(gift_cards)').all().map(function(c) { return c.name; });
  var giftCardColumnsToAdd = {
    email: 'TEXT',
    recipient_email: 'TEXT',
    card_type: 'TEXT',
    country: 'TEXT',
    amount: 'REAL DEFAULT 0',
    balance: 'REAL',
    status: "TEXT DEFAULT 'active'",
    code: 'TEXT',
    created_at: 'TEXT',
    last_refill_amount: 'REAL',
    last_refill_at: 'TEXT',
    last_refill_note: 'TEXT'
  };
  Object.keys(giftCardColumnsToAdd).forEach(function(column) {
    if (giftCardColumns.indexOf(column) === -1) fallbackDb.exec('ALTER TABLE gift_cards ADD COLUMN ' + column + ' ' + giftCardColumnsToAdd[column]);
  });
  var giftCountrySource = giftCardColumns.indexOf('country_name') !== -1 ? 'country_name' :
    (giftCardColumns.indexOf('country_flag') !== -1 ? 'country_flag' : null);
  if (giftCountrySource) {
    fallbackDb.exec('UPDATE gift_cards SET country = COALESCE(country, ' + giftCountrySource + ')');
  }
  fallbackDb.exec('UPDATE gift_cards SET balance = COALESCE(balance, amount, 0) WHERE balance IS NULL');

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

async function withRetry(fn, label = 'query', retries = 2, baseDelay = 200) {
  let lastErr;
  for (let i = 1; i <= retries; i++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const retryable = isPostgresConnectionError(err);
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

function fallbackQuery(sql, params) {
  try {
    var local = openFallbackDb();
    var localSql = sqliteSql(sql);
    var stmt = local.prepare(localSql);

    if (/^\s*(INSERT|UPDATE|DELETE|CREATE|ALTER)/i.test(localSql)) {
      var result = stmt.run.apply(stmt, params);
      return { rows: [], rowCount: result.changes, changes: result.changes };
    }

    if (/^\s*SELECT/i.test(localSql)) {
      var rows = stmt.all.apply(stmt, params);
      return { rows: rows, rowCount: rows.length };
    }

    stmt.run.apply(stmt, params);
    return { rows: [], rowCount: 0 };
  } catch (fallbackErr) {
    throw new Error('Database temporarily unavailable: ' + fallbackErr.message);
  }
}

async function query(text, params) {
  var pgParams = params || [];

  if (allowSqliteFallback && !connectionString) {
    return fallbackQuery(text, pgParams);
  }

  if (!postgresUnavailable || !allowSqliteFallback) {
    try {
      return await withRetry(() => pool.query(text, pgParams), 'query');
    } catch (pgErr) {
      if (!isPostgresConnectionError(pgErr)) throw pgErr;
      postgresUnavailable = true;
      if (!allowSqliteFallback) {
        console.error('[db] PostgreSQL unavailable; local SQLite fallback is disabled:', pgErr.message);
        throw new Error('Database temporarily unavailable', { cause: pgErr });
      }
      console.warn('[db] PostgreSQL unavailable — switching to local SQLite fallback:', pgErr.message);
    }
  }

  if (!allowSqliteFallback) {
    throw new Error('Database temporarily unavailable');
  }

  return fallbackQuery(text, pgParams);
}

async function testConnection() {
  if (allowSqliteFallback && !connectionString) {
    openFallbackDb().prepare('SELECT 1').get();
    return { now: new Date().toISOString(), db: 'sqlite' };
  }

  return withRetry(async () => {
    const res = await pool.query('SELECT NOW() AS now, current_database() AS db');
    return { now: res.rows[0].now, db: res.rows[0].db };
  }, 'connection-test');
}

function prepareWithQuery(sql, queryFunction) {
  return {
    run: function (...params) {
      return params.length ? queryFunction(sql, params) : queryFunction(sql);
    },
    get: async function (...params) {
      const res = await (params.length ? queryFunction(sql, params) : queryFunction(sql));
      return res.rows[0];
    },
    all: async function (...params) {
      const res = await (params.length ? queryFunction(sql, params) : queryFunction(sql));
      return res.rows;
    }
  };
}

function prepare(sql) {
  return prepareWithQuery(sql, query);
}

async function withTransaction(callback) {
  if (typeof callback !== 'function') throw new TypeError('Transaction callback is required');

  if (connectionString && !postgresUnavailable) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await callback({
        prepare: function(sql) {
          return prepareWithQuery(sql, function(text, params) {
            return client.query(text, params || []);
          });
        }
      });
      await client.query('COMMIT');
      return result;
    } catch (err) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackErr) {
        console.error('[db] Transaction rollback failed:', rollbackErr.message);
      }
      throw err;
    } finally {
      client.release();
    }
  }

  if (allowSqliteFallback) {
    let releaseTransaction;
    const previousTransaction = sqliteTransactionQueue;
    sqliteTransactionQueue = new Promise((resolve) => { releaseTransaction = resolve; });
    await previousTransaction;
    try {
      const local = openFallbackDb();
      local.exec('BEGIN IMMEDIATE');
      try {
        const result = await callback({
          prepare: function(sql) {
            return prepareWithQuery(sql, function(text, params) {
              return fallbackQuery(text, params || []);
            });
          }
        });
        local.exec('COMMIT');
        return result;
      } catch (err) {
        try {
          local.exec('ROLLBACK');
        } catch (rollbackErr) {
          console.error('[db] SQLite transaction rollback failed:', rollbackErr.message);
        }
        throw err;
      }
    } finally {
      releaseTransaction();
    }
  }

  throw new Error('Database transactions are unavailable');
}

const schemaStatements = [
  `CREATE TABLE IF NOT EXISTS users (
    email TEXT PRIMARY KEY, password TEXT, balance REAL DEFAULT 0, referral_code TEXT,
    referred_by TEXT, name TEXT, created_at TEXT, google_subject TEXT,
    telegram_id TEXT, apple_subject TEXT, auth_provider TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS numbers (
    id SERIAL PRIMARY KEY, email TEXT, service_name TEXT, service_id TEXT, service_icon TEXT,
    phone TEXT, status TEXT, time_left INTEGER, total_time INTEGER, cost REAL, code TEXT,
    sms_text TEXT, provider_request_id TEXT, country_code TEXT, country_flag TEXT,
    country_name TEXT, created_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS deposits (
    id SERIAL PRIMARY KEY, email TEXT, amount REAL, method TEXT, status TEXT, reference TEXT,
    created_at TEXT, pay_currency TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS history (
    id SERIAL PRIMARY KEY, email TEXT, service_name TEXT, phone TEXT, code TEXT, status TEXT,
    cost REAL, created_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS withdrawals (
    id SERIAL PRIMARY KEY, email TEXT, method TEXT, address TEXT, amount REAL,
    status TEXT DEFAULT 'pending', created_at TEXT DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS rentals (
    id SERIAL PRIMARY KEY, email TEXT, rent_id TEXT UNIQUE, sms_fetch_id TEXT, phone TEXT,
    dialing_code TEXT, plan_id TEXT, plan_name TEXT, duration_months INTEGER DEFAULT 1,
    provider_cost REAL DEFAULT 0, cost REAL, country_code TEXT, country_flag TEXT,
    country_name TEXT, status TEXT DEFAULT 'active', expires_at TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP, sms TEXT DEFAULT '[]'
  )`,
  `CREATE TABLE IF NOT EXISTS notifications (
    id SERIAL PRIMARY KEY, title TEXT, message TEXT, type TEXT,
    active INTEGER DEFAULT 1, created_at TEXT DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS cards (
    id SERIAL PRIMARY KEY, email TEXT, card_type TEXT, full_number TEXT, exp_date TEXT, cvv TEXT,
    balance REAL DEFAULT 0, status TEXT DEFAULT 'active', frozen INTEGER DEFAULT 0,
    card_holder_name TEXT, billing_address TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS esim_accounts (
    id SERIAL PRIMARY KEY, email TEXT, provider TEXT, phone TEXT,
    status TEXT DEFAULT 'active', details TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS imessage_accounts (
    id SERIAL PRIMARY KEY, email TEXT, provider TEXT, email_address TEXT, password TEXT,
    status TEXT DEFAULT 'active', details TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS number_refunds (
    id SERIAL PRIMARY KEY, number_id INTEGER, email TEXT, amount REAL, reason TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS gift_cards (
    id SERIAL PRIMARY KEY, email TEXT, recipient_email TEXT, card_type TEXT, country TEXT,
    amount REAL DEFAULT 0, balance REAL DEFAULT 0, status TEXT DEFAULT 'active', code TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP, last_refill_amount REAL, last_refill_at TEXT,
    last_refill_note TEXT
  )`
];

const schemaMigrations = [
  'ALTER TABLE users ADD COLUMN IF NOT EXISTS name TEXT, ADD COLUMN IF NOT EXISTS password TEXT, ADD COLUMN IF NOT EXISTS balance REAL DEFAULT 0, ADD COLUMN IF NOT EXISTS referral_code TEXT, ADD COLUMN IF NOT EXISTS referred_by TEXT, ADD COLUMN IF NOT EXISTS created_at TEXT',
  'ALTER TABLE numbers ADD COLUMN IF NOT EXISTS email TEXT, ADD COLUMN IF NOT EXISTS service_name TEXT, ADD COLUMN IF NOT EXISTS service_id TEXT, ADD COLUMN IF NOT EXISTS service_icon TEXT, ADD COLUMN IF NOT EXISTS phone TEXT, ADD COLUMN IF NOT EXISTS status TEXT, ADD COLUMN IF NOT EXISTS time_left INTEGER, ADD COLUMN IF NOT EXISTS total_time INTEGER, ADD COLUMN IF NOT EXISTS cost REAL, ADD COLUMN IF NOT EXISTS code TEXT, ADD COLUMN IF NOT EXISTS sms_text TEXT, ADD COLUMN IF NOT EXISTS provider_request_id TEXT, ADD COLUMN IF NOT EXISTS country_code TEXT, ADD COLUMN IF NOT EXISTS country_flag TEXT, ADD COLUMN IF NOT EXISTS country_name TEXT, ADD COLUMN IF NOT EXISTS created_at TEXT',
  'ALTER TABLE deposits ADD COLUMN IF NOT EXISTS email TEXT, ADD COLUMN IF NOT EXISTS amount REAL, ADD COLUMN IF NOT EXISTS method TEXT, ADD COLUMN IF NOT EXISTS status TEXT, ADD COLUMN IF NOT EXISTS reference TEXT, ADD COLUMN IF NOT EXISTS created_at TEXT, ADD COLUMN IF NOT EXISTS pay_currency TEXT',
  'ALTER TABLE history ADD COLUMN IF NOT EXISTS email TEXT, ADD COLUMN IF NOT EXISTS service_name TEXT, ADD COLUMN IF NOT EXISTS phone TEXT, ADD COLUMN IF NOT EXISTS code TEXT, ADD COLUMN IF NOT EXISTS status TEXT, ADD COLUMN IF NOT EXISTS cost REAL, ADD COLUMN IF NOT EXISTS created_at TEXT',
  'ALTER TABLE withdrawals ADD COLUMN IF NOT EXISTS email TEXT, ADD COLUMN IF NOT EXISTS method TEXT, ADD COLUMN IF NOT EXISTS address TEXT, ADD COLUMN IF NOT EXISTS amount REAL, ADD COLUMN IF NOT EXISTS status TEXT DEFAULT \'pending\', ADD COLUMN IF NOT EXISTS created_at TEXT DEFAULT CURRENT_TIMESTAMP',
  'ALTER TABLE rentals ADD COLUMN IF NOT EXISTS email TEXT, ADD COLUMN IF NOT EXISTS rent_id TEXT, ADD COLUMN IF NOT EXISTS sms_fetch_id TEXT, ADD COLUMN IF NOT EXISTS phone TEXT, ADD COLUMN IF NOT EXISTS dialing_code TEXT, ADD COLUMN IF NOT EXISTS plan_id TEXT, ADD COLUMN IF NOT EXISTS plan_name TEXT, ADD COLUMN IF NOT EXISTS duration_months INTEGER DEFAULT 1, ADD COLUMN IF NOT EXISTS provider_cost REAL DEFAULT 0, ADD COLUMN IF NOT EXISTS cost REAL, ADD COLUMN IF NOT EXISTS country_code TEXT, ADD COLUMN IF NOT EXISTS country_flag TEXT, ADD COLUMN IF NOT EXISTS country_name TEXT, ADD COLUMN IF NOT EXISTS status TEXT DEFAULT \'active\', ADD COLUMN IF NOT EXISTS expires_at TEXT, ADD COLUMN IF NOT EXISTS created_at TEXT DEFAULT CURRENT_TIMESTAMP, ADD COLUMN IF NOT EXISTS sms TEXT DEFAULT \'[]\'',
  'ALTER TABLE notifications ADD COLUMN IF NOT EXISTS title TEXT, ADD COLUMN IF NOT EXISTS message TEXT, ADD COLUMN IF NOT EXISTS type TEXT, ADD COLUMN IF NOT EXISTS active INTEGER DEFAULT 1, ADD COLUMN IF NOT EXISTS created_at TEXT DEFAULT CURRENT_TIMESTAMP',
  'ALTER TABLE cards ADD COLUMN IF NOT EXISTS email TEXT, ADD COLUMN IF NOT EXISTS card_type TEXT, ADD COLUMN IF NOT EXISTS full_number TEXT, ADD COLUMN IF NOT EXISTS exp_date TEXT, ADD COLUMN IF NOT EXISTS cvv TEXT, ADD COLUMN IF NOT EXISTS balance REAL DEFAULT 0, ADD COLUMN IF NOT EXISTS status TEXT DEFAULT \'active\', ADD COLUMN IF NOT EXISTS frozen INTEGER DEFAULT 0, ADD COLUMN IF NOT EXISTS card_holder_name TEXT, ADD COLUMN IF NOT EXISTS billing_address TEXT, ADD COLUMN IF NOT EXISTS created_at TEXT DEFAULT CURRENT_TIMESTAMP',
  'ALTER TABLE esim_accounts ADD COLUMN IF NOT EXISTS email TEXT, ADD COLUMN IF NOT EXISTS provider TEXT, ADD COLUMN IF NOT EXISTS phone TEXT, ADD COLUMN IF NOT EXISTS status TEXT DEFAULT \'active\', ADD COLUMN IF NOT EXISTS details TEXT, ADD COLUMN IF NOT EXISTS created_at TEXT DEFAULT CURRENT_TIMESTAMP',
  'ALTER TABLE imessage_accounts ADD COLUMN IF NOT EXISTS email TEXT, ADD COLUMN IF NOT EXISTS provider TEXT, ADD COLUMN IF NOT EXISTS email_address TEXT, ADD COLUMN IF NOT EXISTS password TEXT, ADD COLUMN IF NOT EXISTS status TEXT DEFAULT \'active\', ADD COLUMN IF NOT EXISTS details TEXT, ADD COLUMN IF NOT EXISTS created_at TEXT DEFAULT CURRENT_TIMESTAMP',
  'ALTER TABLE gift_cards ADD COLUMN IF NOT EXISTS email TEXT, ADD COLUMN IF NOT EXISTS recipient_email TEXT, ADD COLUMN IF NOT EXISTS card_type TEXT, ADD COLUMN IF NOT EXISTS country TEXT, ADD COLUMN IF NOT EXISTS amount REAL DEFAULT 0, ADD COLUMN IF NOT EXISTS balance REAL, ADD COLUMN IF NOT EXISTS status TEXT DEFAULT \'active\', ADD COLUMN IF NOT EXISTS code TEXT, ADD COLUMN IF NOT EXISTS created_at TEXT DEFAULT CURRENT_TIMESTAMP, ADD COLUMN IF NOT EXISTS last_refill_amount REAL, ADD COLUMN IF NOT EXISTS last_refill_at TEXT, ADD COLUMN IF NOT EXISTS last_refill_note TEXT',
  'UPDATE gift_cards SET balance = COALESCE(balance, amount, 0) WHERE balance IS NULL',
  'ALTER TABLE gift_cards ALTER COLUMN balance SET DEFAULT 0'
];

var schemaReady = false;
var schemaPending = null;
function ensureSchema() {
  if (schemaReady) return Promise.resolve();
  if (!schemaPending) {
    schemaPending = (async function() {
      if (!connectionString && allowSqliteFallback) {
        openFallbackDb();
      } else {
        for (const statement of schemaStatements) await query(statement);
        for (const migration of schemaMigrations) await query(migration);
        const giftCardColumns = await query(
          "SELECT column_name FROM information_schema.columns WHERE table_schema=current_schema() AND table_name=$1",
          ['gift_cards']
        );
        const giftCardColumnNames = new Set(giftCardColumns.rows.map(function(column) { return column.column_name; }));
        const countrySource = giftCardColumnNames.has('country_name') ? 'country_name' :
          (giftCardColumnNames.has('country_flag') ? 'country_flag' : null);
        if (countrySource) {
          await query('UPDATE gift_cards SET country=COALESCE(country,' + countrySource + ') WHERE country IS NULL');
        }
        await ensureSocialAuthColumns();
      }
      schemaReady = true;
    })().catch(function(err) {
      schemaPending = null;
      throw err;
    });
  }
  return schemaPending;
}

async function ensureSocialAuthColumns() {
  if (!connectionString) return;
  try {
    const migrations = [
      'ALTER TABLE users ADD COLUMN IF NOT EXISTS google_subject TEXT',
      'ALTER TABLE users ADD COLUMN IF NOT EXISTS telegram_id TEXT',
      'ALTER TABLE users ADD COLUMN IF NOT EXISTS auth_provider TEXT',
      'ALTER TABLE users ADD COLUMN IF NOT EXISTS apple_subject TEXT'
    ];
    for (const migration of migrations) {
      await withRetry(() => pool.query(migration), 'social-auth-migration');
    }
  } catch (err) {
    console.error('[DB] Could not migrate social auth columns:', err.message);
    throw err;
  }
}

module.exports = { pool, query, testConnection, withRetry, prepare, withTransaction, openFallbackDb, ensureSocialAuthColumns, ensureSchema, isPostgresConnectionError };

testConnection()
  .then(function (info) {
    console.log('[DB] ✅ Connected to database "' + info.db + '" at ' + info.now);
  })
  .catch(function (err) {
    if (isPostgresConnectionError(err)) postgresUnavailable = true;
    console.error('[DB] ❌ Cannot connect to database:', err.message);
    if (allowSqliteFallback) {
      openFallbackDb();
    } else {
      console.error('[DB] Local SQLite fallback is disabled; requests will report the database outage instead of showing stale local data.');
    }
    console.error('[DB] Check: (1) DATABASE_URL in .env is current, (2) the Railway Postgres service is running and not paused/sleeping, (3) your network can reach the DB host shown above.');
  });
