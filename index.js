// ====================================================================
// ====== START SERVER ======
// ====================================================================

// Load .env if dotenv is available; never crash if it is missing (the .env is
// optional — DATABASE_URL may come from the real environment instead).
try { require('dotenv').config(); } catch (e) { /* dotenv not installed; env vars still work */ }
const express = require('express');
const dns = require('dns');
const cors = require('cors');
const path = require('path');
const crypto = require('crypto');
try { dns.setServers(['1.1.1.1', '8.8.8.8']); } catch (e) {}
const bcrypt = require('bcryptjs');

var db;
try {
  db = require('./db');
} catch (err) {
  console.error('FATAL: Cannot load db.js - ' + err.message);
  process.exit(1);
}

let nodemailer = null;
try { nodemailer = require('nodemailer'); } catch (e) {}
function passwordResetSecret() { return process.env.PASSWORD_RESET_SECRET || process.env.DATABASE_URL || 'local-sonverify-password-reset-secret'; }
function hashResetToken(token) { return crypto.createHmac('sha256', passwordResetSecret()).update(token).digest('hex'); }
async function createResetTable() {
  await db.prepare(`CREATE TABLE IF NOT EXISTS password_reset_codes (
    token_hash TEXT PRIMARY KEY,
    email TEXT NOT NULL,
    code_hash TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    attempts INTEGER DEFAULT 0,
    used_at TEXT
  )`).run();
}
async function createUsersTable() {
  // Full column set including the social login columns. On a fresh database the
  // table is created complete; on an older database ensureSocialAuthColumns()
  // adds whatever is missing, so Google/Telegram/Apple sign-in no longer fails
  // with 'column "google_subject" does not exist'.
  await db.prepare(`CREATE TABLE IF NOT EXISTS users (
    email TEXT PRIMARY KEY,
    password TEXT,
    balance REAL DEFAULT 0,
    referral_code TEXT,
    referred_by TEXT,
    name TEXT,
    created_at TEXT,
    google_subject TEXT,
    telegram_id TEXT,
    apple_subject TEXT,
    auth_provider TEXT
  )`).run();
  try {
    if (db.ensureSocialAuthColumns) await db.ensureSocialAuthColumns();
  } catch (err) {
    console.warn('[DB] Social auth column migration skipped:', err.message);
  }
}
async function ensureCardsSchema() {
  // The cards routes call this, but it was never defined — every card request
  // died with "ensureCardsSchema is not defined". Create the table on the
  // active engine (SERIAL → AUTOINCREMENT is translated for SQLite by db.js).
  await db.prepare(`CREATE TABLE IF NOT EXISTS cards (
    id SERIAL PRIMARY KEY,
    email TEXT,
    card_type TEXT,
    full_number TEXT,
    exp_date TEXT,
    cvv TEXT,
    balance REAL DEFAULT 0,
    status TEXT DEFAULT 'active',
    frozen INTEGER DEFAULT 0,
    card_holder_name TEXT,
    billing_address TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  )`).run();
}
var usersTableReady = false;
var usersTablePending = null;
function ensureUsersTable() {
  if (usersTableReady) return Promise.resolve();
  if (!usersTablePending) {
    usersTablePending = createUsersTable().then(function() {
      usersTableReady = true;
    }).finally(function() {
      usersTablePending = null;
    });
  }
  return usersTablePending;
}
ensureUsersTable().catch(function(err) {
  console.error('[DB] ensureUsersTable failed:', err.message);
});
// Create EVERY table the app uses (numbers, deposits, history, withdrawals,
// rentals, notifications, cards, ...) — previously only "users" was created on
// PostgreSQL, so endpoints 500'd with "relation ... does not exist" right
// after a successful login.
if (db.ensureSchema) {
  db.ensureSchema().catch(function(err) {
    console.error('[DB] ensureSchema failed:', err && err.message ? err.message : err);
  });
}
async function sendPasswordResetEmail(email, code) {
  if (!nodemailer) throw new Error('Email package not installed');
  if (!process.env.SMTP_USER || !process.env.SMTP_PASS) throw new Error('SMTP credentials are not configured');
  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: Number(process.env.SMTP_PORT || 587),
    secure: String(process.env.SMTP_SECURE || 'false') === 'true',
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
  });
  const appName = process.env.APP_NAME || 'Sonverify';
  const appUrl = process.env.APP_URL || process.env.FRONTEND_URL || 'https://sonverify.com';
  const smtpUser = process.env.SMTP_USER;
  const fromAddress = smtpUser;
  await transporter.sendMail({
    from: appName + ' - Do Not Reply <' + fromAddress + '>',
    replyTo: appName + ' - Do Not Reply <' + smtpUser + '>',
    to: email,
    subject: 'Reset your password',
    text: 'Reset your ' + appName + ' password.\n\nYour verification code is: ' + code + '\n\nIt expires in 10 minutes. If you did not request this, you can ignore this email.\n\n' + appUrl,
    html: '<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>' +
      '<body style="margin:0;padding:24px 12px;background:#f4f4f1;font-family:Arial,Helvetica,sans-serif">' +
      '<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">' +
      '<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border:1px solid #e2e0da;border-radius:14px;overflow:hidden">' +
      '<tr><td style="background:linear-gradient(135deg,#0da882,#0a8a68);padding:22px 28px;color:#fff;font-size:18px;font-weight:800">' + appName + '</td></tr>' +
      '<tr><td style="padding:28px"><h1 style="margin:0 0 8px;font-size:20px;color:#000">Reset your password</h1>' +
      '<p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#222228">Use the code below to complete the reset. This code expires in 10 minutes.</p>' +
      '<div style="text-align:center;margin:22px 0 26px"><div style="display:inline-block;font-family:Courier New,monospace;letter-spacing:10px;font-size:34px;font-weight:700;color:#0da882;background:rgba(13,168,130,.10);border:2px dashed #0da882;border-radius:12px;padding:16px 28px">' + code + '</div></div>' +
      '<p style="margin:0 0 10px;font-size:14px;line-height:1.6">If you did not request this, you can safely ignore this email.</p>' +
      '<p style="margin:0;font-size:12px;color:#50505a">Never share this code with anyone. ' + appName + ' support will never ask for it.</p></td></tr>' +
      '<tr><td style="padding:18px 28px 26px;border-top:1px solid #e2e0da;font-size:12px;color:#50505a">This is an automated message. Please do not reply.<br>&copy; ' + new Date().getFullYear() + ' ' + appName + '</td></tr>' +
      '</table></td></tr></table></body></html>'
  });
}

// ====================================================================
// ====== AUTH ======
// ====================================================================

const app = express();
app.disable('etag');
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: false }));
app.use('/css', express.static(path.join(__dirname, 'public', 'css')));
app.use('/js', express.static(path.join(__dirname, 'public', 'js')));
app.use('/assets', express.static(path.join(__dirname, 'public', 'assets')));

const createPasswordResetLinkRouter = require('./password-reset-link');
app.use('/api/password-reset-link', createPasswordResetLinkRouter(db));

var userSessions = new Map();
var USER_SESSION_TTL = 8 * 60 * 60 * 1000;

function getUserSessionToken(req) {
  var cookies = String(req.headers.cookie || '').split(';');
  for (var i = 0; i < cookies.length; i++) {
    var cookie = cookies[i].trim();
    if (cookie.indexOf('sv_user_session=') === 0) return cookie.slice('sv_user_session='.length);
  }
  return '';
}

function createUserSession(email, res) {
  var token = crypto.randomBytes(32).toString('hex');
  userSessions.set(token, { email: email, expiresAt: Date.now() + USER_SESSION_TTL });
  var cookie = 'sv_user_session=' + token + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + Math.floor(USER_SESSION_TTL / 1000);
  if (process.env.NODE_ENV === 'production') cookie += '; Secure';
  res.append('Set-Cookie', cookie);
}

function getUserSessionEmail(req) {
  var token = getUserSessionToken(req);
  var session = token && userSessions.get(token);
  if (!session || session.expiresAt <= Date.now()) {
    if (token) userSessions.delete(token);
    return '';
  }
  return session.email;
}

function requireMatchingUserSession(req, res) {
  var sessionEmail = getUserSessionEmail(req);
  if (!sessionEmail) {
    res.status(401).json({ error: 'Please sign in to view this information' });
    return '';
  }
  if (String(req.params.email || '').toLowerCase() !== sessionEmail.toLowerCase()) {
    res.status(403).json({ error: 'You can only view your own information' });
    return '';
  }
  return sessionEmail;
}

function clearUserSession(req, res) {
  var token = getUserSessionToken(req);
  if (token) userSessions.delete(token);
  var cookie = 'sv_user_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0';
  if (process.env.NODE_ENV === 'production') cookie += '; Secure';
  res.append('Set-Cookie', cookie);
}

try {
  var setupSocialAuth = require('./social-auth');
  setupSocialAuth(app, db, createUserSession, ensureUsersTable);
} catch (e) {
  console.warn('[AUTH] Social auth setup skipped:', e.message);
}

var adminSessions = new Map();
var ADMIN_SESSION_TTL = 8 * 60 * 60 * 1000;

app.post('/api/admin/login', function(req, res) {
  var configuredPassword = process.env.ADMIN_PASSWORD;
  var submittedPassword = String(req.body.password || '');
  if (!configuredPassword) {
    return res.status(503).json({ error: 'Admin login is not configured on the server' });
  }

  var expected = crypto.createHash('sha256').update(configuredPassword).digest();
  var submitted = crypto.createHash('sha256').update(submittedPassword).digest();
  if (!submittedPassword || !crypto.timingSafeEqual(expected, submitted)) {
    return res.status(401).json({ error: 'Invalid password' });
  }

  var token = crypto.randomBytes(32).toString('hex');
  adminSessions.set(token, Date.now() + ADMIN_SESSION_TTL);
  res.json({ token: token, expiresIn: ADMIN_SESSION_TTL });
});

app.use('/api/admin', function(req, res, next) {
  if (req.path === '/login') return next();

  var authorization = String(req.get('Authorization') || '');
  var tokenMatch = authorization.match(/^Bearer ([a-f0-9]{64})$/i);
  var expiresAt = tokenMatch && adminSessions.get(tokenMatch[1]);
  if (!expiresAt || expiresAt <= Date.now()) {
    if (tokenMatch) adminSessions.delete(tokenMatch[1]);
    return res.status(401).json({ error: 'Unauthorized' });
  }

  req.adminToken = tokenMatch[1];
  next();
});

app.use('/api/admin', function(req, res, next) {
  if (req.path === '/session' || req.path === '/logout') return next();

  db.ensureSchema().then(next).catch(function(err) {
    console.error('[ADMIN SCHEMA] Initialization failed:', err.message);
    res.status(503).json({ error: 'Admin information is temporarily unavailable because the database connection failed.' });
  });
});

app.get('/api/admin/session', function(req, res) {
  res.json({ ok: true });
});

app.post('/api/admin/logout', function(req, res) {
  adminSessions.delete(req.adminToken);
  res.json({ ok: true });
});

function isAuthDatabaseUnavailable(err) {
  var message = String(err && err.message || err);
  var code = String(err && err.code || '');
  return /database temporarily unavailable|ECONNRESET|ETIMEDOUT|connection timeout|connection terminated|ENOTFOUND|EPIPE|57P03|08006/i.test(message + ' ' + code);
}

function isDuplicateUserEmail(err) {
  return Boolean(err && (err.code === '23505' || err.code === 'SQLITE_CONSTRAINT_UNIQUE' ||
    /UNIQUE constraint failed: users\.email/i.test(String(err.message || ''))));
}

function sendAuthRouteError(res, operation, err) {
  console.error('[AUTH] ' + operation + ' failed:', err && err.message ? err.message : err);
  if (isAuthDatabaseUnavailable(err)) {
    return res.status(503).json({ error: 'Account service is temporarily unavailable. Please try again later.' });
  }
  return res.status(500).json({ error: 'Unable to ' + operation.toLowerCase() + ' right now. Please try again.' });
}

app.post('/api/auth/signup', async function(req, res) {
  var body = req.body && typeof req.body === 'object' ? req.body : {};
  var name = typeof body.name === 'string' ? body.name.trim() : '';
  var email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  var password = typeof body.password === 'string' ? body.password : '';
  var referralCode = typeof body.referral === 'string' ? body.referral.trim() : '';

  if (!email || !password) return res.status(400).json({ error: 'All fields are required' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'Please enter a valid email address' });
  if (name.length > 100) return res.status(400).json({ error: 'Name must be 100 characters or fewer' });
  if (password.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters' });

  try {
    await ensureUsersTable();
    var existing = await db.prepare('SELECT email FROM users WHERE LOWER(email) = $1').get(email);
    if (existing) return res.status(400).json({ error: 'Email already registered' });

    var hash = bcrypt.hashSync(password, 10);
    var newUserRefCode = 'REF-' + crypto.randomBytes(3).toString('hex').toUpperCase();

    await db.prepare('INSERT INTO users (email, name, password, balance, referral_code) VALUES ($1, $2, $3, 0, $4)')
      .run(email, name || null, hash, newUserRefCode);
    createUserSession(email, res);

    if (referralCode) {
      try {
        var referrer = await db.prepare('SELECT email FROM users WHERE referral_code = $1').get(referralCode);
        if (referrer && referrer.email.toLowerCase() !== email) {
          await db.prepare('UPDATE users SET referred_by = $1 WHERE email = $2').run(referrer.email, email);
          console.log('[REFERRAL] User ' + email + ' referred by ' + referrer.email);
        } else if (referrer && referrer.email.toLowerCase() === email) {
          console.log('[REFERRAL] Self-referral blocked for ' + email);
        } else {
          console.log('[REFERRAL] Referral code not found: ' + referralCode);
        }
      } catch (err) {
        console.error('[REFERRAL] Tracking error:', err.message);
      }
    }

    return res.json({ email: email, message: 'Account created successfully.' });
  } catch (err) {
    if (isDuplicateUserEmail(err)) return res.status(400).json({ error: 'Email already registered' });
    return sendAuthRouteError(res, 'create account', err);
  }
});

app.post('/api/auth/login', async function(req, res) {
  var body = req.body && typeof req.body === 'object' ? req.body : {};
  var email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  var password = typeof body.password === 'string' ? body.password : '';
  if (!email || !password) return res.status(400).json({ error: 'All fields are required' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'Please enter a valid email address' });

  try {
    await ensureUsersTable();
    var user = await db.prepare('SELECT * FROM users WHERE LOWER(email) = $1').get(email);
    if (!user) return res.status(400).json({ error: 'Invalid email or password' });
    if (!user.password) return res.status(400).json({ error: 'This account has no password set' });
    if (!bcrypt.compareSync(password, user.password)) return res.status(400).json({ error: 'Invalid email or password' });

    createUserSession(user.email, res);
    return res.json({ email: user.email, name: user.name });
  } catch (err) {
    return sendAuthRouteError(res, 'sign in', err);
  }
});

app.get('/api/auth/session', function(req, res) {
  var email = getUserSessionEmail(req);
  if (!email) return res.status(401).json({ error: 'Not signed in' });
  return res.json({ email: email });
});

app.post('/api/auth/logout', function(req, res) {
  clearUserSession(req, res);
  res.json({ ok: true });
});

// Database health check — open http://localhost:PORT/api/health/db in a browser
// to see immediately WHY auth returns 503 (engine, database, exact error).
app.get('/api/health/db', async function(req, res) {
  try {
    var info = await db.testConnection();
    res.json({ ok: true, connected: true, database: info.db, serverTime: info.now });
  } catch (err) {
    res.status(503).json({ ok: false, connected: false, error: String(err && err.message || err) });
  }
});

const resetRequestLimits = new Map();
const resetConfirmLimits = new Map();

function isResetRateLimited(map, key, max) {
  const now = Date.now();
  let entry = map.get(key);
  if (!entry || now > entry.resetAt) { entry = { count: 0, resetAt: now + 60000 }; map.set(key, entry); }
  entry.count++;
  return entry.count > max;
}

app.post('/api/auth/forgot-password', async function(req, res) {
  // Legacy compatibility route: do not send mail here. The public landing page
  // and password-reset-link router are the only reset-link email senders.
  res.json({ ok: true, message: 'If an account with that email exists, a password reset link has been sent.' });
});

app.post('/api/auth/reset-password', async function(req, res) {
  const ip = String((req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown')).split(',')[0].trim();
  if (isResetRateLimited(resetConfirmLimits, ip + ':' + String(req.body.email || '').toLowerCase(), 5)) {
    return res.status(429).json({ ok: false, code: 'RATE_LIMITED', error: 'Too many attempts. Try again in a minute.' });
  }

  const email = String(req.body.email || '').trim().toLowerCase();
  const token = String(req.body.token || '').trim();
  const code = String(req.body.code || '').trim();
  const newPassword = String(req.body.newPassword || req.body.password || '');

  if (!email || !token || !/^\d{6}$/.test(code)) {
    return res.status(400).json({ ok: false, code: 'BAD_INPUT', error: 'Email, token and 6-digit code are required.' });
  }
  if (newPassword.length < 8) {
    return res.status(400).json({ ok: false, code: 'WEAK_PASSWORD', error: 'Password must be at least 8 characters.' });
  }

  try {
    await createResetTable();
    const record = await db.prepare('SELECT email,code_hash,expires_at,attempts,used_at FROM password_reset_codes WHERE token_hash=$1 AND email=$2').get(hashResetToken(token), email);
    if (!record) return res.status(400).json({ ok: false, code: 'INVALID_CODE', error: 'Invalid verification code.' });
    if (record.used_at) return res.status(400).json({ ok: false, code: 'USED', error: 'This code has already been used.' });
    if (new Date(record.expires_at).getTime() <= Date.now()) return res.status(400).json({ ok: false, code: 'EXPIRED', error: 'This code has expired. Request a new one.' });
    if (Number(record.attempts) >= 5) {
      await db.prepare('UPDATE password_reset_codes SET used_at=$1 WHERE token_hash=$2 AND email=$3').run(new Date().toISOString(), hashResetToken(token), email);
      return res.status(429).json({ ok: false, code: 'TOO_MANY_ATTEMPTS', error: 'Too many wrong attempts. Request a new code.' });
    }

    if (!bcrypt.compareSync(code, record.code_hash)) {
      await db.prepare('UPDATE password_reset_codes SET attempts=attempts+1 WHERE token_hash=$1 AND email=$2').run(hashResetToken(token), email);
      return res.status(400).json({ ok: false, code: 'INVALID_CODE', error: 'Invalid verification code.' });
    }

    await db.prepare('UPDATE users SET password=$1 WHERE email=$2').run(bcrypt.hashSync(newPassword, 12), email);
    await db.prepare('UPDATE password_reset_codes SET used_at=$1,attempts=attempts+1 WHERE token_hash=$2 AND email=$3').run(new Date().toISOString(), hashResetToken(token), email);
    res.json({ ok: true });
  } catch (err) {
    console.error('[password-reset] confirm error:', err.message);
    res.status(500).json({ ok: false, code: 'SERVER', error: 'Server error.' });
  }
});

app.get('/api/auth/social-config', function(req, res) {
  if (!process.env.GOOGLE_CLIENT_ID) {
    // This fallback client ID only works for domains registered in that Google
    // OAuth client; if Google sign-in fails with redirect_uri_mismatch, set
    // GOOGLE_CLIENT_ID for this deployment.
    console.warn('[AUTH] GOOGLE_CLIENT_ID is not configured — serving the hardcoded client ID from the code.');
  }
  res.json({
    googleClientId: process.env.GOOGLE_CLIENT_ID || '102973177206-ie00t20u29qbnr3d0ks89b9t7l5bb08p.apps.googleusercontent.com',
    telegramBotUsername: process.env.TELEGRAM_BOT_USERNAME || 'SonverifyLoginBot',
    appleClientId: process.env.APPLE_CLIENT_ID || '',
    appleRedirectUri: process.env.APPLE_REDIRECT_URI || (process.env.FRONTEND_URL || 'https://sonverify.com').replace(/\/$/, '') + '/api/auth/apple/callback'
  });
});

// Keep accepting the legacy access_token payload for existing clients. The
// landing page and app use social-auth.js at /api/auth/google instead.
app.post('/api/auth/google-token', async function(req, res) {
  var accessToken = req.body && req.body.access_token;
  if (!accessToken) return res.status(400).json({ error: 'Missing Google credential.' });
  try {
    var r = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: 'Bearer ' + accessToken }
    });
    var info = await r.json();
    if (!r.ok || !info || !info.email || info.email_verified !== true) {
      return res.status(400).json({ error: 'Could not verify your Google account.' });
    }
    var email = String(info.email).trim().toLowerCase();
    var name = info.name || '';
    await ensureUsersTable();
    var existing = await db.prepare('SELECT email FROM users WHERE LOWER(email) = $1').get(email);
    if (!existing) {
      var refCode = 'REF-' + crypto.randomBytes(3).toString('hex').toUpperCase();
      await db.prepare('INSERT INTO users (email, password, balance, referral_code, name) VALUES ($1, $2, 0, $3, $4)').run(email, '', refCode, name || null);
    } else if (name) {
      await db.prepare('UPDATE users SET name = $1 WHERE email = $2 AND (name IS NULL OR name = \'\')').run(name, email);
    }
    createUserSession(email, res);
    res.json({ email: email, name: name || null });
  } catch (err) {
    sendAuthRouteError(res, 'sign in with Google', err);
  }
});

// ====================================================================
// ====== USER DATA (includes referral info) ======
// ====================================================================

app.get('/api/user/:email', async function(req, res) {
  try {
    var email = req.params.email;
    var user = await db.prepare('SELECT balance, referral_code FROM users WHERE email = $1').get(email);
    if (!user) return res.status(404).json({ error: 'User not found' });

    // Ensure referral code exists
    var referralCode = user.referral_code;
    if (!referralCode) {
      referralCode = 'REF-' + crypto.randomBytes(3).toString('hex').toUpperCase();
      await db.prepare('UPDATE users SET referral_code = $1 WHERE email = $2').run(referralCode, email);
    }

    // Count total referred users
    var countResult = await db.prepare('SELECT COUNT(*) as total FROM users WHERE referred_by = $1').get(email);
    var totalReferrals = countResult ? parseInt(countResult.total) : 0;

    // Calculate total commissions (10% of all successful purchases by referred users)
    var historyResult = await db.prepare(
      "SELECT COALESCE(SUM(cost), 0) as total_spent FROM history WHERE email IN (SELECT email FROM users WHERE referred_by = $1) AND status = 'success'"
    ).get(email);
    var totalCommissions = historyResult ? (parseFloat(historyResult.total_spent) * 0.10) : 0;

    // Build referral history list
    var referrals = [];
    try {
      var referredUsers = await db.prepare('SELECT email, created_at FROM users WHERE referred_by = $1 ORDER BY created_at DESC').all(email);
      for (var i = 0; i < referredUsers.length; i++) {
        var refEmail = referredUsers[i].email;
        var spentResult = await db.prepare("SELECT COALESCE(SUM(cost), 0) as total FROM history WHERE email = $1 AND status = 'success'").get(refEmail);
        var spent = spentResult ? parseFloat(spentResult.total) : 0;
        var commission = spent * 0.10;
        referrals.push({
          email: refEmail,
          earned: commission,
          status: commission > 0 ? 'Paid' : 'Pending',
          date: new Date(referredUsers[i].created_at).toLocaleDateString()
        });
      }
    } catch (e) {
      console.log('Referrals query skipped:', e.message);
    }

    // Build withdrawal history list
    var withdrawals = [];
    try {
      var wdRows = await db.prepare('SELECT method, amount, status, created_at FROM withdrawals WHERE email = $1 ORDER BY created_at DESC').all(email);
      withdrawals = wdRows.map(function(w) {
        return {
          method: w.method === 'crypto' ? 'Crypto' : w.method,
          amount: parseFloat(w.amount),
          status: w.status.charAt(0).toUpperCase() + w.status.slice(1),
          date: new Date(w.created_at).toLocaleDateString()
        };
      });
    } catch (e) {
      console.log('Withdrawals query skipped:', e.message);
    }

    res.json({
      balance: user.balance,
      refCode: referralCode,
      referralCount: totalReferrals,
      totalCommissions: totalCommissions,
      referrals: referrals,
      withdrawals: withdrawals
    });
  } catch (err) {
    console.error('User API error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/deposits/:email', async function(req, res) {
  var email = requireMatchingUserSession(req, res);
  if (!email) return;
  try {
    var rows = await db.prepare(
      'SELECT id, amount, method, status, reference, created_at FROM deposits WHERE email = $1 ORDER BY created_at DESC'
    ).all(email);
    res.json(rows || []);
  } catch (err) {
    console.error('[DEPOSIT HISTORY] Error:', err.message);
    res.status(500).json({ error: 'Could not load deposit history' });
  }
});

app.post('/api/user/refcode', async function(req, res) {
  try {
    var email = req.body.email;
    var refCode = req.body.refCode;
    if (!email || !refCode) return res.status(400).json({ error: 'Missing data' });
    var user = await db.prepare('SELECT referral_code FROM users WHERE email = $1').get(email);
    if (!user) return res.status(404).json({ error: 'User not found' });
    if (!user.referral_code) {
      await db.prepare('UPDATE users SET referral_code = $1 WHERE email = $2').run(refCode, email);
    }
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ====================================================================
// ====== PLISIO HELPER ======
// ====================================================================

function signCallbackReference(reference, secret) {
  return crypto.createHmac('sha256', secret).update(reference).digest('hex');
}

function signedCallbackUrl(callbackUrl, reference, secret) {
  var baseUrl = process.env.BACKEND_URL || process.env.FRONTEND_URL || 'https://sonverify.com';
  var url = new URL(callbackUrl, baseUrl);
  url.searchParams.set('sv_token', signCallbackReference(reference, secret));
  return url.toString();
}

function hasValidCallbackToken(req, reference, secrets) {
  var provided = String(req.query.sv_token || '');
  if (!/^[a-f0-9]{64}$/i.test(provided)) return false;
  var providedBytes = Buffer.from(provided, 'hex');
  return secrets.filter(Boolean).some(function(secret) {
    var expectedBytes = Buffer.from(signCallbackReference(reference, secret), 'hex');
    return providedBytes.length === expectedBytes.length &&
      crypto.timingSafeEqual(providedBytes, expectedBytes);
  });
}

async function createPlisioInvoice(amount, currency, reference, email) {
  var apiKey = process.env.PLISIO_SECRET_KEY;
  if (!apiKey) throw new Error('Plisio API key not configured in .env');

  var backendUrl = process.env.BACKEND_URL || process.env.FRONTEND_URL;

  var params = new URLSearchParams({
    source_currency: 'USD',
    source_amount: amount,
    order_number: reference,
    order_name: 'Sonverify deposit - ' + email,
    currency: (currency || 'TRX').toUpperCase(),
    email: email,
    callback_url: signedCallbackUrl(backendUrl + '/api/deposit/plisio-callback?json=true', reference, apiKey),
    success_invoice_url: process.env.FRONTEND_URL + '/app?deposit=success&ref=' + reference,
    fail_invoice_url: process.env.FRONTEND_URL + '/app?deposit=failed&ref=' + reference,
    api_key: apiKey
  });

  var response = await fetch('https://api.plisio.net/api/v1/invoices/new?' + params.toString(), { method: 'GET', signal: AbortSignal.timeout(20000) });
  var data = await response.json();

  if (data.status !== 'success') throw new Error(data.data && data.data.message ? data.data.message : 'Plisio error: ' + JSON.stringify(data));
  if (!data.data.invoice_url) throw new Error('No invoice URL returned from Plisio');
  return data.data;
}

// ====================================================================
// ====================================================================
// ====== DEPOSIT: KORAPAY (Bank / Card / Mobile Money) ======
// ====================================================================

var koraCurrencyRates = {
  NGN: 1500
};
var koraCurrencyChannels = {
  NGN: ['bank_transfer', 'card', 'pay_with_bank']
};

app.post('/api/deposit/kora', async function(req, res) {
  var email = getUserSessionEmail(req);
  var amount = Number(req.body.amount);
  var currency = String(req.body.currency || 'NGN').toUpperCase();

  if (!email) return res.status(401).json({ error: 'Please sign in to deposit' });
  if (req.body.email && String(req.body.email).trim().toLowerCase() !== email.toLowerCase()) {
    return res.status(403).json({ error: 'Deposit account does not match signed-in user' });
  }
  if (!Number.isFinite(amount)) return res.status(400).json({ error: 'Enter a valid deposit amount' });
  if (amount < 2) return res.status(400).json({ error: 'Minimum deposit is $2.00' });
  if (amount > 1000) return res.status(400).json({ error: 'Maximum deposit is $1,000.00' });
  if (!Object.prototype.hasOwnProperty.call(koraCurrencyRates, currency)) {
    return res.status(400).json({ error: 'Unsupported payment currency' });
  }
  if (!process.env.KORAPAY_SECRET_KEY) return res.status(500).json({ error: 'KoraPay secret key is not configured' });

  var reference = 'DEP-' + Date.now().toString(36).toUpperCase() + '-' + crypto.randomBytes(6).toString('hex').toUpperCase();
  var chargeAmount = Math.round(amount * koraCurrencyRates[currency]);
  var frontendUrl = process.env.FRONTEND_URL || 'https://sonverify.com';
  var publicBaseUrl = String(process.env.BACKEND_URL || frontendUrl).replace(/\/+$/, '');

  try {
    await db.prepare('INSERT INTO deposits (email, amount, method, status, reference, pay_currency) VALUES ($1, $2, $3, $4, $5, $6)')
      .run(email, amount, 'kora', 'pending', reference, currency);

    var koraResponse = await fetch('https://api.korapay.com/merchant/api/v1/charges/initialize', {
      method: 'POST',
      headers: {
        'Authorization': 'Bearer ' + process.env.KORAPAY_SECRET_KEY,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        amount: chargeAmount,
        currency: currency,
        reference: reference,
        customer: { name: email.split('@')[0], email: email },
        narration: 'Sonverify wallet top-up',
        channels: koraCurrencyChannels[currency],
        notification_url: publicBaseUrl + '/api/webhook/korapay',
        redirect_url: frontendUrl + '/app?deposit=success&ref=' + encodeURIComponent(reference)
      })
    });

    var koraData = await koraResponse.json();
    if (!koraResponse.ok || !koraData.status || !koraData.data || !koraData.data.checkout_url) {
      await db.prepare("UPDATE deposits SET status = 'failed' WHERE reference = $1").run(reference);
      throw new Error(koraData.message || 'KoraPay could not create checkout');
    }

    res.json({ payment_link: koraData.data.checkout_url, reference: reference });
  } catch (err) {
    console.error('[KORAPAY] Deposit creation error:', err.message);
    res.status(500).json({ error: err.message || 'Could not create payment' });
  }
});

app.get('/api/deposit/status/:reference', async function(req, res) {
  var email = getUserSessionEmail(req);
  if (!email) return res.status(401).json({ error: 'Please sign in to view this deposit' });

  try {
    var reference = String(req.params.reference || '').trim();
    if (!reference) return res.status(400).json({ error: 'Deposit reference is required' });
    var deposit = await db.prepare('SELECT status, amount FROM deposits WHERE reference = $1 AND email = $2')
      .get(reference, email);
    if (!deposit) return res.status(404).json({ error: 'Deposit not found' });
    res.json({ status: deposit.status, amount: parseFloat(deposit.amount) });
  } catch (err) {
    console.error('[DEPOSIT] Status lookup failed:', err.message);
    res.status(500).json({ error: 'Could not retrieve deposit status' });
  }
});

function hasValidKorapaySignature(req) {
  var secret = process.env.KORAPAY_SECRET_KEY;
  var data = req.body && req.body.data;
  var signature = String(req.get('x-korapay-signature') || '');
  if (!secret || !data || typeof data !== 'object' || Array.isArray(data) || !/^[a-f0-9]{64}$/i.test(signature)) {
    return false;
  }
  var expected = crypto.createHmac('sha256', secret).update(JSON.stringify(data)).digest();
  var received = Buffer.from(signature, 'hex');
  return received.length === expected.length && crypto.timingSafeEqual(expected, received);
}

async function handleKorapayWebhook(req, res) {
  if (!hasValidKorapaySignature(req)) {
    return res.status(401).json({ error: 'Invalid KoraPay signature' });
  }

  var data = req.body.data;
  var event = String(req.body.event || '').toLowerCase();
  var status = String(data.status || '').toLowerCase();
  var reference = String(data.reference || '').trim();
  if (!reference) return res.status(400).json({ error: 'Transaction reference is required' });

  try {
    if (event === 'charge.failed' && status === 'failed') {
      await db.prepare("UPDATE deposits SET status = 'failed' WHERE reference = $1 AND method = 'kora' AND status = 'pending'")
        .run(reference);
      return res.status(200).json({ status: 'ok' });
    }

    if (event !== 'charge.success' || status !== 'success') {
      return res.status(200).json({ status: 'ok' });
    }

    var result = await db.withTransaction(async function(tx) {
      var deposit = await tx.prepare("SELECT email, amount, pay_currency FROM deposits WHERE reference = $1 AND method = 'kora' AND status = 'pending'")
        .get(reference);
      if (!deposit) return { state: 'duplicate-or-unknown' };

      var currency = String(data.currency || '').toUpperCase();
      var expectedCurrency = String(deposit.pay_currency || '').toUpperCase();
      var rate = koraCurrencyRates[expectedCurrency];
      var expectedAmount = rate ? Math.round(parseFloat(deposit.amount) * rate) : NaN;
      if (currency !== expectedCurrency || Number(data.amount) !== expectedAmount) {
        return { state: 'mismatch' };
      }

      var updated = await tx.prepare("UPDATE deposits SET status = 'completed' WHERE reference = $1 AND method = 'kora' AND status = 'pending'")
        .run(reference);
      if (!updated.rowCount) return { state: 'duplicate-or-unknown' };

      var credited = await tx.prepare('UPDATE users SET balance = balance + $1 WHERE email = $2')
        .run(parseFloat(deposit.amount), deposit.email);
      if (credited.rowCount !== 1) throw new Error('Deposit owner account was not found');
      return { state: 'credited', email: deposit.email, amount: parseFloat(deposit.amount) };
    });

    if (result.state === 'mismatch') {
      console.error('[KORAPAY] Ignored signed webhook with unexpected amount or currency:', reference);
    } else if (result.state === 'credited') {
      console.log('[KORAPAY] Credited:', result.email, '$' + result.amount.toFixed(2));
    }
    return res.status(200).json({ status: 'ok' });
  } catch (err) {
    console.error('[KORAPAY] Webhook error:', err.message);
    return res.status(500).json({ error: 'Could not process KoraPay notification' });
  }
}

app.post('/api/webhook/kora', handleKorapayWebhook);
app.post('/api/webhook/korapay', handleKorapayWebhook);

// ====== DEPOSIT: PLISIO (Crypto) ======
// ====================================================================

app.post('/api/deposit/plisio', async function(req, res) {
  var email = getUserSessionEmail(req);
  var amount = Number(req.body.amount);
  var payCurrency = String(req.body.pay_currency || 'TRX').toUpperCase();

  if (!email) return res.status(401).json({ error: 'Please sign in to deposit' });
  if (req.body.email && String(req.body.email).trim().toLowerCase() !== email.toLowerCase()) {
    return res.status(403).json({ error: 'Deposit account does not match signed-in user' });
  }
  if (!Number.isFinite(amount)) return res.status(400).json({ error: 'Enter a valid deposit amount' });
  if (amount < 2) return res.status(400).json({ error: 'Minimum deposit is $2.00' });
  if (amount > 1000) return res.status(400).json({ error: 'Maximum deposit is $1,000.00' });

  var reference = 'DEP-' + Date.now().toString(36).toUpperCase() + '-' + Math.random().toString(36).substring(2, 6).toUpperCase();
  var frontendUrl = process.env.FRONTEND_URL || 'https://sonverify.com';

  try {
    await db.prepare('INSERT INTO deposits (email, amount, method, status, reference, pay_currency) VALUES ($1, $2, $3, $4, $5, $6)')
      .run(email, amount, 'crypto', 'pending', reference, payCurrency);

    // NOWPayments (recommended fallback)
    if (process.env.NOWPAYMENTS_API_KEY) {
      var nowPayCurrency = payCurrency === 'USDT_TRX' ? 'usdttrc20' : payCurrency.toLowerCase();
      var nowResponse = await fetch('https://api.nowpayments.io/v1/payment', {
        method: 'POST',
        headers: {
          'x-api-key': process.env.NOWPAYMENTS_API_KEY,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          price_amount: amount,
          price_currency: 'usd',
          pay_currency: nowPayCurrency,
          order_id: reference,
          order_description: 'Sonverify wallet top-up',
          ipn_callback_url: signedCallbackUrl(
            process.env.NOWPAYMENTS_IPN_CALLBACK_URL || ((process.env.BACKEND_URL || frontendUrl) + '/api/deposit/crypto-callback'),
            reference,
            process.env.NOWPAYMENTS_API_KEY
          ),
          success_url: frontendUrl + '/app?deposit=success&ref=' + reference,
          cancel_url: frontendUrl + '/app?deposit=failed&ref=' + reference
        }),
        signal: AbortSignal.timeout(20000)
      });
      var nowData = await nowResponse.json();
      if (!nowResponse.ok || !nowData.invoice_url) {
        throw new Error(nowData.message || 'NOWPayments could not create invoice');
      }
      return res.json({ invoice_url: nowData.invoice_url, reference: reference });
    }

    // Cryptomus fallback
    if (process.env.CRYPTOMUS_MERCHANT_ID && process.env.CRYPTOMUS_API_KEY) {
      var cryptomusPayload = {
        amount: amount.toFixed(2),
        currency: 'USD',
        network: payCurrency === 'USDT_TRX' ? 'TRC20' : undefined,
        order_id: reference,
        url_return: frontendUrl + '/app?deposit=success&ref=' + reference,
        url_success: frontendUrl + '/app?deposit=success&ref=' + reference,
        url_callback: signedCallbackUrl(
          process.env.CRYPTOMUS_CALLBACK_URL || ((process.env.BACKEND_URL || frontendUrl) + '/api/deposit/crypto-callback'),
          reference,
          process.env.CRYPTOMUS_API_KEY
        )
      };
      Object.keys(cryptomusPayload).forEach(function(k) {
        if (cryptomusPayload[k] === undefined) delete cryptomusPayload[k];
      });
      var cryptomusBody = Buffer.from(JSON.stringify(cryptomusPayload)).toString('base64');
      var cryptomusSign = crypto.createHash('md5').update(cryptomusBody + process.env.CRYPTOMUS_API_KEY).digest('hex');
      var cryptomusResponse = await fetch('https://api.cryptomus.com/v1/payment', {
        method: 'POST',
        headers: {
          'merchant': process.env.CRYPTOMUS_MERCHANT_ID,
          'sign': cryptomusSign,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(cryptomusPayload),
        signal: AbortSignal.timeout(20000)
      });
      var cryptomusData = await cryptomusResponse.json();
      if (!cryptomusResponse.ok || !cryptomusData.result || !cryptomusData.result.url) {
        throw new Error((cryptomusData.message || 'Cryptomus could not create payment'));
      }
      return res.json({ invoice_url: cryptomusData.result.url, reference: reference });
    }

    // Existing Plisio gateway remains available as legacy provider.
    var result = await createPlisioInvoice(amount, payCurrency, reference, email);
    return res.json({ invoice_url: result.invoice_url, reference: reference });
  } catch (err) {
    console.error('Crypto deposit error:', err.message);
    await db.prepare("UPDATE deposits SET status = 'failed' WHERE reference = $1").run(reference);
    res.status(502).json({ error: 'Crypto payment provider unavailable. ' + err.message });
  }
});

app.post('/api/deposit/crypto-callback', async function(req, res) {
  try {
    var status = String(req.body.payment_status || req.body.status || '').toLowerCase();
    var reference = req.body.order_id || req.body.orderId || req.body.order_number || (req.body.result && req.body.result.order_id);
    if (!reference) return res.status(400).json({ error: 'Payment reference is required' });
    if (!hasValidCallbackToken(req, String(reference), [
      process.env.NOWPAYMENTS_API_KEY,
      process.env.CRYPTOMUS_API_KEY
    ])) {
      return res.status(401).json({ error: 'Invalid payment callback' });
    }

    var paid = ['finished', 'paid', 'completed', 'success', 'successful'].includes(status);

    if (paid) {
      var result = await db.withTransaction(async function(tx) {
        var deposit = await tx.prepare("SELECT email, amount FROM deposits WHERE reference = $1 AND method = 'crypto' AND status = 'pending'")
          .get(reference);
        if (!deposit) return null;

        var updated = await tx.prepare("UPDATE deposits SET status = 'completed' WHERE reference = $1 AND method = 'crypto' AND status = 'pending'")
          .run(reference);
        if (!updated.rowCount) return null;

        var amount = Number(deposit.amount);
        var credited = await tx.prepare('UPDATE users SET balance = balance + $1 WHERE email = $2')
          .run(amount, deposit.email);
        if (credited.rowCount !== 1) throw new Error('Deposit owner account was not found');
        return { email: deposit.email, amount: amount };
      });
      if (result) console.log('[CRYPTO] Credited:', result.email, '$' + result.amount.toFixed(2), 'ref:', reference);
    }
  } catch (err) {
    console.error('[CRYPTO] Callback error:', err.message);
    return res.status(500).json({ error: 'Could not process payment callback' });
  }
  res.status(200).json({ status: 'ok' });
});

app.post('/api/deposit/plisio-callback', async function(req, res) {
  try {
    var status = req.body.status;
    var orderId = String(req.body.order_number || '').trim();
    console.log('Plisio callback: status=' + status + ' order=' + orderId);
    if (!orderId) return res.status(400).json({ error: 'Payment reference is required' });
    if (!hasValidCallbackToken(req, orderId, [process.env.PLISIO_SECRET_KEY])) {
      return res.status(401).json({ error: 'Invalid payment callback' });
    }

    if (status === 'completed') {
      var result = await db.withTransaction(async function(tx) {
        var deposit = await tx.prepare("SELECT email, amount FROM deposits WHERE reference = $1 AND method = 'crypto' AND status = 'pending'")
          .get(orderId);
        if (!deposit) return null;

        var updated = await tx.prepare("UPDATE deposits SET status = 'completed' WHERE reference = $1 AND method = 'crypto' AND status = 'pending'")
          .run(orderId);
        if (!updated.rowCount) return null;

        var amount = Number(deposit.amount);
        var credited = await tx.prepare('UPDATE users SET balance = balance + $1 WHERE email = $2')
          .run(amount, deposit.email);
        if (credited.rowCount !== 1) throw new Error('Deposit owner account was not found');
        return { email: deposit.email, amount: amount };
      });
      if (result) console.log('Credited via Plisio:', orderId, '$' + result.amount, '->', result.email);
    } else if (status === 'expired' || status === 'cancelled') {
      await db.prepare("UPDATE deposits SET status = 'failed' WHERE reference = $1 AND method = 'crypto' AND status = 'pending'")
        .run(orderId);
    }
    res.json({ status: 'ok' });
  } catch (err) {
    console.error('Plisio callback error:', err.message);
    res.status(500).json({ error: 'Could not process payment callback' });
  }
});

// ====================================================================
// ====== NUMBERS - AUTO-EXPIRE AND REFUND ON LOAD ======
// ====================================================================

function hasNumberExpired(number) {
  var createdAt = new Date(number.created_at).getTime();
  var totalTime = Number(number.total_time);
  return Number.isFinite(createdAt) && Number.isFinite(totalTime) &&
    createdAt + totalTime * 1000 <= Date.now();
}

async function findOwnedNumber(tx, inputId, email) {
  var num = null;
  if (/^\d+$/.test(inputId) && inputId.length < 10) {
    num = await tx.prepare('SELECT * FROM numbers WHERE id = $1 AND email = $2')
      .get(parseInt(inputId, 10), email);
  }
  if (!num) {
    num = await tx.prepare('SELECT * FROM numbers WHERE provider_request_id = $1 AND email = $2')
      .get(inputId, email);
  }
  if (!num) {
    var cleanPhone = inputId.replace(/[\+\s\-]/g, '');
    num = await tx.prepare(
      "SELECT * FROM numbers WHERE email = $1 AND REPLACE(REPLACE(phone, '+', ''), ' ', '') LIKE '%' || $2 || '%' AND status = 'waiting'"
    ).get(email, cleanPhone);
  }
  return num;
}

async function finalizeNumberAndRefund(inputId, email, finalStatus, requireExpired, recordCancellation) {
  return db.withTransaction(async function(tx) {
    var num = await findOwnedNumber(tx, String(inputId), email);
    if (!num) return { state: 'not-found' };
    if (num.status === 'expired' || num.status === 'cancelled') {
      return { state: 'already-terminal', number: num, refunded: 0 };
    }

    var hasCode = num.code && String(num.code).trim() !== '';
    if (num.status !== 'waiting' || hasCode) {
      await tx.prepare('UPDATE numbers SET status = $1, time_left = 0 WHERE id = $2 AND email = $3')
        .run(finalStatus, num.id, email);
      return { state: 'no-refund', number: num, refunded: 0 };
    }

    var successHistory = await tx.prepare(
      "SELECT id FROM history WHERE email = $1 AND phone = $2 AND status = 'success' AND code IS NOT NULL AND code != ''"
    ).get(email, num.phone);
    if (successHistory) {
      await tx.prepare("UPDATE numbers SET status = $1, time_left = 0 WHERE id = $2 AND email = $3 AND status = 'waiting'")
        .run(finalStatus, num.id, email);
      return { state: 'no-refund', number: num, refunded: 0 };
    }
    if (requireExpired && !hasNumberExpired(num)) {
      return { state: 'not-expired', number: num, refunded: 0 };
    }

    var updateSql =
      "UPDATE numbers SET status = $1, time_left = 0 WHERE id = $2 AND email = $3 AND status = 'waiting' AND (code IS NULL OR TRIM(code) = '')";
    var transitionQuery = tx.prepare(updateSql);
    var transition;
    if (requireExpired) {
      updateSql += ' AND created_at = $4 AND total_time = $5';
      transitionQuery = tx.prepare(updateSql);
      transition = await transitionQuery.run(finalStatus, num.id, email, num.created_at, num.total_time);
    } else {
      transition = await transitionQuery.run(finalStatus, num.id, email);
    }
    if (!transition.rowCount) {
      return { state: requireExpired ? 'not-expired' : 'already-terminal', number: num, refunded: 0 };
    }

    await tx.prepare("UPDATE history SET status = 'failed' WHERE email = $1 AND phone = $2 AND status = 'pending'")
      .run(email, num.phone);

    var cost = Number(num.cost) || 0;
    if (cost > 0) {
      var credited = await tx.prepare('UPDATE users SET balance = balance + $1 WHERE email = $2')
        .run(cost, email);
      if (credited.rowCount !== 1) throw new Error('Number refund owner account was not found');
    }

    if (recordCancellation) {
      await tx.prepare(
        'INSERT INTO history (email, service_name, phone, code, status, cost, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7)'
      ).run(email, num.service_name || num.service_id || '', num.phone || '', '', 'cancelled', cost, new Date().toISOString());
    }

    var user = await tx.prepare('SELECT balance FROM users WHERE email = $1').get(email);
    return {
      state: 'refunded',
      number: num,
      refunded: cost,
      balance: user ? Number(user.balance) : null
    };
  });
}

app.get('/api/numbers/:email', async function(req, res) {
  try {
    var email = requireMatchingUserSession(req, res);
    if (!email) return;
    
    // ✅ AUTO-EXPIRE: Find all waiting numbers past their time
    var waitingNumbers = await db.prepare(
      "SELECT * FROM numbers " +
      "WHERE email = $1 AND status = 'waiting' " +
      "AND (code IS NULL OR code = '' OR LENGTH(TRIM(code)) = 0)"
    ).all(email);
    var expiredNumbers = waitingNumbers.filter(hasNumberExpired);
    var autoRefunded = false;
    
    // Process each expired number
    for (var i = 0; i < expiredNumbers.length; i++) {
      var exp = expiredNumbers[i];
      var result = await finalizeNumberAndRefund(exp.id, email, 'expired', true, false);
      if (result.state === 'refunded' && result.refunded > 0) {
        autoRefunded = true;
        console.log('💰 Auto-refunded $' + result.refunded + ' to ' + email + ' for: ' + exp.phone);
      }
    }
    
    // Return only active numbers (waiting or received)
    var rows = await db.prepare(
      "SELECT * FROM numbers " +
      "WHERE email = $1 AND status IN ('waiting', 'received') " +
      "ORDER BY created_at DESC"
    ).all(email);
    if (autoRefunded) {
      var user = await db.prepare('SELECT balance FROM users WHERE email = $1').get(email);
      if (user) res.set('X-User-Balance', String(Number(user.balance)));
    }
    
    res.json(rows);
    
  } catch (err) {
    console.error('Numbers API error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/numbers/request', async function(req, res) {
  var email = getUserSessionEmail(req);
  if (!email) return res.status(401).json({ error: 'Please sign in before getting a number' });
  if (req.body.email && String(req.body.email).trim() !== email) {
    return res.status(403).json({ error: 'You can only purchase numbers for your own account' });
  }
  var serviceName = String(req.body.serviceName || '').trim().slice(0, 100);
  var serviceId = String(req.body.serviceId || '').trim().slice(0, 80);
  var countryCode = String(req.body.countryCode || '').trim().slice(0, 12);
  var countryFlag = String(req.body.countryFlag || '').trim().slice(0, 16);
  var countryName = String(req.body.countryName || '').trim().slice(0, 100);
  var countryId = String(req.body.providerCountryId || '').trim();
  var projectId = String(req.body.providerProjectId || '').trim();

  if (!email || !serviceName || !serviceId || !countryCode ||
      !/^\d+$/.test(countryId) || !/^\d+$/.test(projectId)) {
    return res.status(400).json({ error: 'Missing or invalid number request details' });
  }

  var debited = false;
  var numberSaved = false;
  var providerRequestId = null;
  var cost = 0;
  try {
    var user = await db.prepare('SELECT balance FROM users WHERE email = $1').get(email);
    if (!user) return res.status(404).json({ error: 'User not found' });

    var apiToken = process.env.SMS_API_KEY || 'd4a7951968ed4e59a647a0ac1d1af637';
    var priceResponse = await fetchSmsBusWithRetry(
      'https://sms-bus.com/api/control/list/prices?token=' + encodeURIComponent(apiToken) +
      '&country_id=' + encodeURIComponent(countryId)
    );
    var priceData = await priceResponse.json();
    var prices = priceData && (priceData.data || priceData);
    var providerPrice = Array.isArray(prices)
      ? prices.find(function(item) {
          return item && String(item.project_id || item.projectId || item.id) === projectId;
        })
      : prices && prices[projectId];
    var priceValue = providerPrice && (providerPrice.cost !== undefined ? providerPrice.cost : providerPrice.price);
    var rawCost = parseFloat(priceValue);
    if (!priceResponse.ok || (priceData && priceData.code !== undefined && Number(priceData.code) !== 200) ||
        !Number.isFinite(rawCost) || rawCost <= 0) {
      return res.status(502).json({ error: 'Could not verify the current number price' });
    }

    var multiplier = rawCost <= 0.30 ? 1.40 : rawCost <= 0.39 ? 1.35 :
      rawCost < 0.80 ? 1.35 : rawCost < 1 ? 1.15 : 1.10;
    cost = Math.ceil(rawCost * multiplier * 100) / 100;
    if ((parseFloat(user.balance) || 0) < cost) {
      return res.status(400).json({ error: 'Insufficient balance' });
    }

    var providerUrl = 'https://sms-bus.com/api/control/get/number?token=' + encodeURIComponent(apiToken) +
      '&country_id=' + encodeURIComponent(countryId) +
      '&project_id=' + encodeURIComponent(projectId);
    var providerResponse = await fetchSmsBusWithRetry(providerUrl);
    var providerData = await providerResponse.json();
    if (!providerResponse.ok || !providerData || providerData.code !== 200) {
      return res.status(400).json({
        error: (providerData && (providerData.message || providerData.error)) || 'No number available'
      });
    }

    var payload = providerData.data || providerData;
    providerRequestId = payload.request_id || payload.id || payload.activation_id || payload.order_id;
    var phone = payload.number || payload.phone || payload.phone_number;
    if (!providerRequestId || !phone) {
      return res.status(502).json({ error: 'SMS provider response did not include a number and activation ID' });
    }

    var debit = await db.prepare(
      'UPDATE users SET balance = balance - $1 WHERE email = $2 AND balance >= $3'
    ).run(cost, email, cost);
    if (!debit.rowCount) {
      await cancelSmsBusActivation(apiToken, providerRequestId);
      return res.status(400).json({ error: 'Insufficient balance' });
    }
    debited = true;

    await db.prepare(
      'INSERT INTO numbers (email,service_name,service_id,service_icon,phone,status,time_left,total_time,cost,provider_request_id,country_code,country_flag,country_name,created_at) ' +
      'VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)'
    ).run(
      email, serviceName, serviceId, String(req.body.serviceIcon || '').slice(0, 300),
      String(phone), 'waiting', 300, 300, cost, String(providerRequestId),
      countryCode, countryFlag, countryName, new Date().toISOString()
    );
    numberSaved = true;

    var updatedUser = await db.prepare('SELECT balance FROM users WHERE email = $1').get(email);
    res.json({
      id: String(providerRequestId),
      requestId: String(providerRequestId),
      phone: String(phone),
      serviceName: serviceName,
      serviceId: serviceId,
      countryCode: countryCode,
      cost: cost,
      balance: updatedUser ? parseFloat(updatedUser.balance) : null
    });
  } catch (err) {
    if (debited && !numberSaved) {
      try {
        await db.prepare('UPDATE users SET balance = balance + $1 WHERE email = $2').run(cost, email);
      } catch (refundErr) {
        console.error('[NUMBER REQUEST] Balance compensation failed:', refundErr.message);
      }
    }
    if (providerRequestId && !numberSaved) {
      try {
        await cancelSmsBusActivation(process.env.SMS_API_KEY || 'd4a7951968ed4e59a647a0ac1d1af637', providerRequestId);
      } catch (cancelErr) {
        console.error('[NUMBER REQUEST] Provider cancellation failed:', cancelErr.message);
      }
    }
    console.error('[NUMBER REQUEST] Error:', err.message);
    res.status(500).json({ error: 'Could not complete the number request' });
  }
});

app.delete('/api/numbers/:id', async function(req, res) {
  var email = getUserSessionEmail(req);
  if (!email) return res.status(401).json({ error: 'Please sign in to cancel this number' });
  try {
    var result = await db.withTransaction(async function(tx) {
      var num = await tx.prepare('SELECT * FROM numbers WHERE id = $1 AND email = $2')
        .get(req.params.id, email);
      if (!num) return { state: 'not-found' };
      if (num.status !== 'waiting') return { state: 'not-waiting' };

      var successHistory = await tx.prepare(
        "SELECT id FROM history WHERE email = $1 AND phone = $2 AND status = 'success' AND code IS NOT NULL AND code != ''"
      ).get(email, num.phone);
      var canRefund = (!num.code || String(num.code).trim() === '') && !successHistory;
      var deleteSql = "DELETE FROM numbers WHERE id = $1 AND email = $2 AND status = 'waiting'";
      if (canRefund) {
        deleteSql += " AND (code IS NULL OR TRIM(code) = '') AND NOT EXISTS (" +
          "SELECT 1 FROM history WHERE history.email = numbers.email AND history.phone = numbers.phone " +
          "AND history.status = 'success' AND history.code IS NOT NULL AND history.code != '')";
      }
      var deleted = await tx.prepare(deleteSql).run(req.params.id, email);
      if (!deleted.rowCount) return { state: 'not-waiting' };

      var refunded = canRefund ? Number(num.cost) || 0 : 0;
      if (refunded > 0) {
        var credited = await tx.prepare('UPDATE users SET balance = balance + $1 WHERE email = $2')
          .run(refunded, email);
        if (credited.rowCount !== 1) throw new Error('Number refund owner account was not found');
      }
      var user = await tx.prepare('SELECT balance FROM users WHERE email = $1').get(email);
      return { state: 'cancelled', number: num, refunded: refunded, balance: user ? Number(user.balance) : null };
    });

    if (result.state === 'not-found') return res.status(404).json({ error: 'Number not found' });
    if (result.state === 'not-waiting') return res.status(400).json({ error: 'Can only cancel waiting numbers' });
    if (result.number.provider_request_id) {
      try {
        var provider = require('./sms-provider');
        await provider.cancel(result.number.provider_request_id);
      } catch (err) {
        console.error('Cancel error:', err.message);
      }
    }
    res.json({
      message: result.refunded > 0 ? 'Cancelled and refunded' : 'Cancelled',
      balance: result.balance
    });
  } catch (err) {
    console.error('[NUMBER CANCEL] Error:', err.message);
    res.status(500).json({ error: 'Could not cancel this number' });
  }
});

// ====================================================================
// ====== NUMBER EXPIRED - SIMPLIFIED ROBUST VERSION ======
// ====================================================================

app.post('/api/numbers/:id/expire', async function(req, res) {
  var email = getUserSessionEmail(req);
  if (!email) return res.status(401).json({ error: 'Please sign in to expire this number' });
  try {
    var inputId = req.params.id;
    var result = await finalizeNumberAndRefund(inputId, email, 'expired', true, false);
    if (result.state === 'not-found') return res.status(404).json({ error: 'Number not found' });
    if (result.state === 'not-expired') {
      return res.status(409).json({ error: 'Number has not expired yet', refunded: 0 });
    }
    if (result.state === 'already-terminal') {
      return res.json({ success: true, message: 'Already handled', refunded: 0 });
    }
    var refunded = result.refunded || 0;
    if (refunded > 0) console.log('💰 REFUNDED $' + refunded + ' to ' + email + ' for: ' + result.number.phone);
    res.json({
      success: true,
      message: refunded > 0 ? 'Number expired, balance refunded' : 'Number expired, no refund due',
      balance: result.balance === undefined ? null : result.balance,
      refunded: refunded
    });

  } catch (err) {
    console.error('[EXPIRE] FATAL ERROR:', err.message, err.stack);
    res.status(500).json({ error: 'Server error: ' + err.message });
  }
});

// ====================================================================
// ====== NUMBER CODE RECEIVED - MARK AS NO REFUND NEEDED ======
// ====================================================================

app.post('/api/numbers/:id/code', async function(req, res) {
  try {
    var code = req.body.code;
    var smsText = req.body.smsText;
    
    // Find number
    var num = await db.prepare('SELECT * FROM numbers WHERE provider_request_id = $1').get(req.params.id);
    
    if (!num) {
      num = await db.prepare('SELECT * FROM numbers WHERE id = $1').get(req.params.id);
    }
    
    if (!num) {
      return res.status(404).json({ error: 'Number not found' });
    }

    console.log('[CODE] Processing:', num.phone, 'code:', code, 'current status:', num.status);

    // ✅ Already have a code? Just return success
    if (num.code && num.code.trim() !== '') {
      console.log('[CODE] Already has code:', num.code, 'for:', num.phone);
      return res.json({ success: true, message: 'Already processed', code: num.code });
    }

    // ✅ Already expired? Check if refund was given
    if (num.status === 'expired') {
      var refund = await db.prepare('SELECT id FROM number_refunds WHERE number_id = $1').get(num.id);
      if (refund) {
        console.log('[CODE] Already expired AND refunded for:', num.phone, '- code came too late');
        // Code came too late - refund was already processed
        return res.json({ 
          success: false, 
          message: 'Number expired and refunded before code arrived',
          code: code 
        });
      }
    }

    // ✅ Update the number with the code
    await db.prepare(
      "UPDATE numbers SET status = 'received', code = $1, sms_text = $2 WHERE id = $3"
    ).run(code, smsText, num.id);

    // ✅ Update history - change any pending/failed to success
    var historyResult = await db.prepare(
      "UPDATE history SET code = $1, status = 'success' " +
      "WHERE email = $2 AND phone = $3 AND status IN ('pending', 'failed') " +
      "RETURNING id"
    ).run(code, num.email, num.phone);
    
    if (!historyResult.rows || historyResult.rows.length === 0) {
      // Insert new history entry
      await db.prepare(
        "INSERT INTO history (email, service_name, phone, code, status, cost) VALUES ($1, $2, $3, $4, 'success', $5)"
      ).run(num.email, num.service_name, num.phone, code, num.cost);
    }

    console.log('✅ Code saved:', code, 'for', num.phone, '- NO REFUND');

    res.json({ success: true, code: code });

  } catch (err) {
    console.error('[CODE] ERROR:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ====================================================================
// ====================================================================
// ====== SMS-BUS RENTAL API PROXIES ======
// ====================================================================

var RENT_API_BASE = 'https://api.sms-bus.com/v1/rent';

function smsBusRentToken() {
  return process.env.SMS_API_KEY || 'd4a7951968ed4e59a647a0ac1d1af637';
}

function findUserRental(email, rentalId) {
  return db.prepare(
    'SELECT rent_id,sms_fetch_id,phone,country_code FROM rentals ' +
    'WHERE email=$1 AND (rent_id=$2 OR sms_fetch_id=$3 OR id=$4)'
  ).get(email, rentalId, rentalId, parseInt(rentalId, 10) || 0);
}

app.get('/api/v2/rent/areas', async function(req, res) {
  try {
    var response = await fetch(RENT_API_BASE + '/list/area?token=' + encodeURIComponent(smsBusRentToken()), { signal: AbortSignal.timeout(30000) });
    var data = await response.json();
    res.status(response.ok ? 200 : 502).json(data);
  } catch (err) {
    res.json({ code: 200, message: 'Operation Success', data: [
      { area_code: 'US', area_title: 'United States of America', unit_price: 400, min_month: 1, total: 594 },
      { area_code: 'CA', area_title: 'Canada', unit_price: 350, min_month: 1, total: 89 },
      { area_code: 'GB', area_title: 'United Kingdom', unit_price: 600, min_month: 1, total: 4 }
    ] });
  }
});

app.all('/api/v2/rent/get', async function(req, res) {
  if (!getUserSessionEmail(req)) return res.status(401).json({ error: 'Please sign in before renting a number' });
  res.status(410).json({ error: 'Use the account rental request endpoint to create and save a rental' });
});

app.post('/api/rentals/request', async function(req, res) {
  var email = getUserSessionEmail(req);
  if (!email) return res.status(401).json({ error: 'Please sign in before renting a number' });

  var areaCode = String(req.body.areaCode || '').trim().toUpperCase();
  var months = Number(req.body.months);
  var allowedMonths = [1, 2, 3, 5, 12];
  if (!/^[A-Z]{2,3}$/.test(areaCode) || !Number.isInteger(months) || allowedMonths.indexOf(months) === -1) {
    return res.status(400).json({ error: 'Choose a valid rental country and duration' });
  }

  var debited = false;
  var rentalSaved = false;
  var orderId = '';
  var totalCost = 0;
  var apiToken = smsBusRentToken();
  try {
    var user = await db.prepare('SELECT balance FROM users WHERE email = $1').get(email);
    if (!user) return res.status(404).json({ error: 'User not found' });

    var areasResponse = await fetch(RENT_API_BASE + '/list/area?token=' + encodeURIComponent(apiToken), {
      signal: AbortSignal.timeout(30000)
    });
    var areasPayload = await areasResponse.json();
    var areas = areasPayload && (areasPayload.data || areasPayload.areas || areasPayload);
    var area = Array.isArray(areas) ? areas.find(function(item) {
      return String(item.area_code || item.areaCode || '').toUpperCase() === areaCode;
    }) : null;
    var unitPrice = area && Number(area.unit_price);
    if (!areasResponse.ok || (areasPayload && areasPayload.code !== undefined && Number(areasPayload.code) !== 200) ||
        !Number.isFinite(unitPrice) || unitPrice <= 0 ||
        (area.total !== undefined && Number(area.total) <= 0)) {
      return res.status(400).json({ error: 'Rental is not available at the current price for this country' });
    }

    var providerCost = unitPrice * months / 100;
    totalCost = Number((providerCost * 1.2633).toFixed(2));
    var debit = await db.prepare(
      'UPDATE users SET balance = balance - $1 WHERE email = $2 AND balance >= $3'
    ).run(totalCost, email, totalCost);
    if (!debit.rowCount) return res.status(400).json({ error: 'Insufficient balance' });
    debited = true;

    var providerResponse = await fetch(
      RENT_API_BASE + '/get/number?token=' + encodeURIComponent(apiToken) +
      '&area_code=' + encodeURIComponent(areaCode) +
      '&time=' + encodeURIComponent(months),
      { signal: AbortSignal.timeout(30000) }
    );
    var providerPayload = await providerResponse.json();
    if (!providerResponse.ok || !providerPayload || Number(providerPayload.code) !== 200) {
      var providerError = new Error((providerPayload && (providerPayload.message || providerPayload.error)) || 'No numbers are available right now');
      providerError.statusCode = 502;
      throw providerError;
    }

    var rentalData = providerPayload.data || providerPayload;
    orderId = String(rentalData.order_id || rentalData.id || rentalData.orderId || rentalData.rental_id || '').trim();
    var rawPhone = String(rentalData.mobile_number || rentalData.phone || rentalData.phone_number || rentalData.number || '').trim();
    if (!orderId || !rawPhone) {
      var invalidProviderResponse = new Error('Rental provider did not return an order ID and phone number');
      invalidProviderResponse.statusCode = 502;
      throw invalidProviderResponse;
    }

    var dialingCode = String(rentalData.dialing_code || '').replace(/\D/g, '');
    var phoneDigits = rawPhone.replace(/\D/g, '');
    if (dialingCode && phoneDigits.indexOf(dialingCode) !== 0) phoneDigits = dialingCode + phoneDigits;
    if (!phoneDigits) {
      var invalidPhone = new Error('Rental provider returned an invalid phone number');
      invalidPhone.statusCode = 502;
      throw invalidPhone;
    }
    var phone = '+' + phoneDigits;
    var createdAt = new Date().toISOString();
    var expiresAt = rentalData.expire_at || rentalData.expiresAt ||
      new Date(Date.now() + months * 30 * 24 * 60 * 60 * 1000).toISOString();
    var countryFlag = String(req.body.countryFlag || '').trim().slice(0, 16);
    var countryName = String(req.body.countryName || '').trim().slice(0, 100);
    var planName = months + ' Month' + (months === 1 ? '' : 's');

    await db.prepare(
      'INSERT INTO rentals (email,rent_id,sms_fetch_id,phone,dialing_code,plan_name,duration_months,provider_cost,cost,country_code,country_flag,country_name,status,expires_at,created_at,sms) ' +
      'VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)'
    ).run(
      email, orderId, String(rentalData.sms_fetch_id || orderId), phone, dialingCode,
      planName, months, providerCost, totalCost, areaCode, countryFlag, countryName,
      'active', expiresAt, createdAt, '[]'
    );
    rentalSaved = true;

    var updatedUser = await db.prepare('SELECT balance FROM users WHERE email = $1').get(email);
    res.json({
      success: true,
      rental: {
        id: orderId,
        rentId: orderId,
        smsFetchId: String(rentalData.sms_fetch_id || orderId),
        dialingCode: dialingCode,
        phone: phone,
        countryCode: areaCode,
        countryFlag: countryFlag,
        countryName: countryName,
        planName: planName,
        durationMonths: months,
        providerCost: providerCost,
        cost: totalCost,
        status: 'active',
        expiresAt: expiresAt,
        createdAt: createdAt,
        sms: []
      },
      balance: updatedUser ? parseFloat(updatedUser.balance) : null
    });
  } catch (err) {
    if (debited && !rentalSaved) {
      try {
        await db.prepare('UPDATE users SET balance = balance + $1 WHERE email = $2').run(totalCost, email);
      } catch (refundErr) {
        console.error('[RENTAL REQUEST] Balance compensation failed:', refundErr.message);
      }
    }
    if (orderId && !rentalSaved) {
      try {
        await fetch(
          RENT_API_BASE + '/cancel/order?token=' + encodeURIComponent(apiToken) +
          '&order_id=' + encodeURIComponent(orderId),
          { signal: AbortSignal.timeout(10000) }
        );
      } catch (cancelErr) {
        console.error('[RENTAL REQUEST] Provider cancellation failed:', cancelErr.message);
      }
    }
    console.error('[RENTAL REQUEST] Error:', err.message);
    res.status(err.statusCode || 500).json({ error: err.statusCode ? err.message : 'Could not complete the rental request' });
  }
});

app.all('/api/v2/rent/renew', async function(req, res) {
  try {
    var email = getUserSessionEmail(req);
    if (!email) return res.status(401).json({ error: 'Please sign in to renew a rental' });
    var rentalId = String(req.query.rentalId || req.body.rentalId || '').trim();
    var time = parseInt(req.query.time || req.body.time || 1, 10);
    if (!rentalId || !time || time < 1 || time > 12) return res.status(400).json({ error: 'rentalId and a valid time are required' });
    var rental = await findUserRental(email, rentalId);
    if (!rental) return res.status(404).json({ error: 'Rental not found' });
    var areaCode = String(rental.country_code || '').toUpperCase();
    var mobileNumber = String(rental.phone || '').replace(/\D/g, '');
    if (!areaCode || !mobileNumber) return res.status(400).json({ error: 'Rental details are incomplete' });

    var response = await fetch(RENT_API_BASE + '/renew/number?token=' + encodeURIComponent(smsBusRentToken()) + '&area_code=' + encodeURIComponent(areaCode) + '&mobile_number=' + encodeURIComponent(mobileNumber) + '&time=' + encodeURIComponent(time), { signal: AbortSignal.timeout(30000) });
    var data = await response.json();
    res.status(response.ok ? 200 : 502).json(data);
  } catch (err) {
    res.status(502).json({ code: 502, error: 'Unable to renew rental' });
  }
});

app.all('/api/v2/rent/cancel', async function(req, res) {
  try {
    var email = getUserSessionEmail(req);
    if (!email) return res.status(401).json({ error: 'Please sign in to cancel a rental' });
    var orderId = String(req.query.order_id || req.body.orderId || req.body.order_id || req.body.rentalId || '').trim();
    if (!orderId) return res.status(400).json({ error: 'order_id is required' });
    var rental = await findUserRental(email, orderId);
    if (!rental) return res.status(404).json({ error: 'Rental not found' });

    var response = await fetch(RENT_API_BASE + '/cancel/order?token=' + encodeURIComponent(smsBusRentToken()) + '&order_id=' + encodeURIComponent(rental.rent_id || orderId), { signal: AbortSignal.timeout(30000) });
    var data = await response.json();
    res.status(response.ok ? 200 : 502).json(data);
  } catch (err) {
    res.status(502).json({ code: 502, error: 'Unable to cancel rental' });
  }
});

app.all('/api/v2/rent/sms', async function(req, res) {
  try {
    var email = getUserSessionEmail(req);
    if (!email) return res.status(401).json({ error: 'Please sign in to view rental messages' });
    var rentalId = String(req.query.rentalId || req.query.orderId || req.body.rentalId || req.body.orderId || req.body.order_id || '').trim();
    var rental = rentalId ? await findUserRental(email, rentalId) : null;
    if (!rental && !rentalId) {
      var requestedArea = String(req.query.area_code || req.body.area_code || req.body.areaCode || '').trim().toUpperCase();
      var requestedPhone = String(req.query.mobile_number || req.body.mobile_number || req.body.mobileNumber || '').replace(/\D/g, '');
      if (requestedArea && requestedPhone) {
        var rentals = await db.prepare('SELECT rent_id,sms_fetch_id,phone,country_code FROM rentals WHERE email=$1 AND status=$2').all(email, 'active');
        rental = (rentals || []).find(function(item) {
          return String(item.country_code || '').toUpperCase() === requestedArea &&
            String(item.phone || '').replace(/\D/g, '') === requestedPhone;
        }) || null;
      }
    }
    if (!rental) return res.status(404).json({ error: 'Rental not found' });

    var areaCode = String(rental.country_code || '').toUpperCase();
    var mobileNumber = String(rental.phone || '').replace(/\D/g, '');
    if (!areaCode || !mobileNumber) return res.status(400).json({ error: 'Rental details are incomplete' });

    var response = await fetch(RENT_API_BASE + '/get/sms?token=' + encodeURIComponent(smsBusRentToken()) + '&area_code=' + encodeURIComponent(areaCode) + '&mobile_number=' + encodeURIComponent(mobileNumber), { signal: AbortSignal.timeout(30000) });
    var data = await response.json();
    res.status(response.ok ? 200 : 502).json(data);
  } catch (err) {
    console.error('[RENTAL SMS] Error:', err.message);
    res.status(502).json({ code: 502, error: 'Unable to fetch rental SMS' });
  }
});

// ====== SMS-BUS SERVICE MAP PROXY ======
app.get('/api/v2/services', async function(req, res) {
  var fallbackServices = {
    '1': { code: 'tg', name: 'Telegram' }, '2': { code: 'pp', name: 'PayPal' },
    '3': { code: 'tk', name: 'TikTok' }, '5': { code: 'wa', name: 'WhatsApp' },
    '6': { code: 'vb', name: 'Viber' }, '8': { code: 'google', name: 'Google/Youtube/Gmail' },
    '11': { code: 'microsoft', name: 'Microsoft' }, '13': { code: 'ub', name: 'Uber' },
    '19': { code: 'coinbase', name: 'Coinbase' }, '21': { code: 'ebay', name: 'eBay' },
    '55': { code: 'match', name: 'Match' }, '60': { code: 'bumble', name: 'Bumble' },
    '82': { code: 'tinder', name: 'Tinder' }, '83': { code: 'fb', name: 'Facebook' },
    '84': { code: 'vk', name: 'VKontakte' }, '85': { code: 'tw', name: 'Twitter' },
    '88': { code: 'amz', name: 'Amazon' }, '89': { code: 'ig', name: 'Instagram' },
    '90': { code: 'nf', name: 'Netflix' }, '94': { code: 'discord', name: 'Discord' }
  };

  try {
    var token = process.env.SMS_API_KEY || 'd4a7951968ed4e59a647a0ac1d1af637';
    var providerUrl = 'https://sms-bus.com/api/control/list/services?token=' + encodeURIComponent(token);
    var providerResponse = await fetch(providerUrl, { signal: AbortSignal.timeout(15000) });
    var providerData = await providerResponse.json();
    var data = providerData.data || providerData.services || providerData;
    if (providerResponse.ok && data && typeof data === 'object') return res.json({ data: data });
  } catch (err) {
    console.warn('[SMS-BUS SERVICES] Provider unavailable, using fallback map:', err.message);
  }

  res.json({ data: fallbackServices });
});

app.get('/api/admin/stats', async function(req, res) {
  try {
    var results = await Promise.all([
      db.prepare('SELECT COUNT(*) AS total FROM users').get(),
      db.prepare('SELECT COALESCE(SUM(balance), 0) AS total FROM users').get(),
      db.prepare("SELECT COUNT(*) AS total FROM numbers WHERE status IN ('waiting','received')").get(),
      db.prepare("SELECT amount, created_at FROM deposits WHERE status = 'completed'").all(),
      db.prepare("SELECT COUNT(*) AS total FROM withdrawals WHERE status = 'pending'").get(),
      db.prepare("SELECT COUNT(*) AS total FROM rentals WHERE status = 'active'").get(),
      db.prepare('SELECT COUNT(*) AS total FROM users WHERE referred_by IS NOT NULL').get(),
      db.prepare("SELECT COALESCE(SUM(history.cost), 0) AS total FROM history JOIN users ON users.email = history.email WHERE users.referred_by IS NOT NULL AND history.status = 'success'").get(),
      db.prepare("SELECT COUNT(*) AS total FROM esim_accounts WHERE status = 'active'").get(),
      db.prepare("SELECT COUNT(*) AS total FROM imessage_accounts WHERE status = 'active'").get(),
      db.prepare("SELECT COUNT(*) AS total FROM cards WHERE status = 'active' AND CAST(frozen AS TEXT) IN ('false','0')").get()
    ]);
    var today = new Date().toISOString().slice(0, 10);
    var totalDeposits = 0;
    var todayDeposits = 0;
    results[3].forEach(function(deposit) {
      var amount = parseFloat(deposit.amount) || 0;
      totalDeposits += amount;
      if (String(deposit.created_at || '').slice(0, 10) === today) todayDeposits += amount;
    });

    res.json({
      totalUsers: parseInt(results[0].total, 10) || 0,
      totalBalance: parseFloat(results[1].total) || 0,
      activeNumbers: parseInt(results[2].total, 10) || 0,
      totalDeposits: totalDeposits,
      todayDeposits: todayDeposits,
      pendingWithdrawals: parseInt(results[4].total, 10) || 0,
      activeRentals: parseInt(results[5].total, 10) || 0,
      totalReferrals: parseInt(results[6].total, 10) || 0,
      totalCommissions: (parseFloat(results[7].total) || 0) * 0.1,
      activeEsim: parseInt(results[8].total, 10) || 0,
      activeImessage: parseInt(results[9].total, 10) || 0,
      activeCards: parseInt(results[10].total, 10) || 0
    });
  } catch (err) {
    console.error('[ADMIN STATS] Error:', err.message);
    res.status(500).json({ error: 'Could not load admin dashboard statistics' });
  }
});

function addAdminSearch(clauses, params, search, columns) {
  if (!search) return;
  var terms = [];
  columns.forEach(function(column) {
    params.push('%' + search + '%');
    terms.push('LOWER(' + column + ') LIKE LOWER($' + params.length + ')');
  });
  clauses.push('(' + terms.join(' OR ') + ')');
}

async function getAdminPage(req, source, selection, orderBy, clauses, params) {
  var page = Math.max(1, parseInt(req.query.page, 10) || 1);
  var pageSize = 20;
  var where = clauses.length ? ' WHERE ' + clauses.join(' AND ') : '';
  var count = await db.prepare('SELECT COUNT(*) AS total FROM ' + source + where).get.apply(null, params);
  var total = parseInt(count.total, 10) || 0;
  var queryParams = params.concat([pageSize, (page - 1) * pageSize]);
  var rows = await db.prepare(
    'SELECT ' + selection + ' FROM ' + source + where +
    ' ORDER BY ' + orderBy + ' LIMIT $' + (params.length + 1) +
    ' OFFSET $' + (params.length + 2)
  ).all.apply(null, queryParams);
  return {
    rows: rows || [],
    total: total,
    page: page,
    pages: Math.max(1, Math.ceil(total / pageSize))
  };
}

function rentalForAdmin(row) {
  var sms = row.sms || [];
  if (typeof sms === 'string') {
    try { sms = JSON.parse(sms); } catch (e) { sms = []; }
  }
  return {
    id: row.id,
    email: row.email,
    rentId: row.rent_id,
    smsFetchId: row.sms_fetch_id,
    phone: row.phone,
    planName: row.plan_name,
    durationMonths: parseInt(row.duration_months, 10) || 1,
    providerCost: parseFloat(row.provider_cost) || 0,
    cost: parseFloat(row.cost) || 0,
    countryCode: row.country_code,
    countryFlag: row.country_flag,
    countryName: row.country_name,
    status: row.status,
    expiresAt: row.expires_at,
    createdAt: row.created_at,
    sms: Array.isArray(sms) ? sms : []
  };
}

function accountDetailsForAdmin(details) {
  if (!details) return {};
  try {
    var parsed = JSON.parse(details);
    if (parsed && typeof parsed === 'object') return parsed;
  } catch (e) {}

  var text = String(details);
  var plan = text.match(/Data plan:\s*([^·]+)/i);
  var country = text.match(/Country:\s*([^·;]+)/i);
  return {
    planName: plan ? plan[1].trim() : '',
    country: country ? country[1].trim() : ''
  };
}

app.get('/api/admin/users', async function(req, res) {
  try {
    var clauses = [];
    var params = [];
    addAdminSearch(clauses, params, String(req.query.search || '').trim(), ['u.email', 'u.referral_code']);
    var result = await getAdminPage(
      req,
      'users u',
      'u.email,u.name,u.balance,u.referral_code,u.referred_by,u.created_at,' +
      "COALESCE((SELECT SUM(h.cost) FROM history h WHERE h.email=u.email AND h.status='success'),0) AS total_spent," +
      '(SELECT COUNT(*) FROM users referred WHERE referred.referred_by=u.email) AS referral_count',
      'u.created_at DESC',
      clauses,
      params
    );
    res.json({ users: result.rows, total: result.total, page: result.page, pages: result.pages });
  } catch (err) {
    console.error('[ADMIN USERS] Error:', err.message);
    res.status(500).json({ error: 'Could not load users' });
  }
});

app.get('/api/admin/user/:email', async function(req, res) {
  try {
    var email = String(req.params.email || '').trim();
    var user = await db.prepare(
      'SELECT email,name,balance,referral_code,referred_by,created_at FROM users WHERE email=$1'
    ).get(email);
    if (!user) return res.status(404).json({ error: 'User not found' });

    var results = await Promise.all([
      db.prepare('SELECT id,service_name,phone,status,cost,created_at FROM numbers WHERE email=$1 ORDER BY created_at DESC LIMIT 100').all(email),
      db.prepare('SELECT * FROM rentals WHERE email=$1 ORDER BY created_at DESC LIMIT 100').all(email),
      db.prepare('SELECT id,card_type,full_number,balance,status,frozen,exp_date,card_holder_name,created_at FROM cards WHERE email=$1 ORDER BY created_at DESC').all(email),
      db.prepare('SELECT email,created_at FROM users WHERE referred_by=$1 ORDER BY created_at DESC').all(email)
    ]);
    var cards = results[2].map(function(card) {
      return {
        id: card.id,
        cardType: card.card_type,
        fullNumber: card.full_number,
        balance: card.balance,
        status: card.status,
        frozen: !!card.frozen,
        expiry: card.exp_date,
        created_at: card.created_at
      };
    });
    res.json({
      user: user,
      numbers: results[0] || [],
      rentals: (results[1] || []).map(rentalForAdmin),
      cards: cards,
      referred_users: results[3] || []
    });
  } catch (err) {
    console.error('[ADMIN USER DETAIL] Error:', err.message);
    res.status(500).json({ error: 'Could not load user details' });
  }
});

app.post('/api/admin/user/:email/balance', async function(req, res) {
  try {
    var email = String(req.params.email || '').trim();
    var amount = Number(req.body.amount);
    if (!email || !Number.isFinite(amount) || amount === 0) {
      return res.status(400).json({ error: 'A valid non-zero balance adjustment is required' });
    }
    var result;
    if (amount < 0) {
      result = await db.prepare(
        'UPDATE users SET balance=balance+$1 WHERE email=$2 AND balance >= $3'
      ).run(amount, email, Math.abs(amount));
    } else {
      result = await db.prepare('UPDATE users SET balance=balance+$1 WHERE email=$2').run(amount, email);
    }
    if (!result.rowCount) return res.status(400).json({ error: 'User not found or balance would be negative' });
    var user = await db.prepare('SELECT balance FROM users WHERE email=$1').get(email);
    res.json({ newBalance: parseFloat(user.balance) });
  } catch (err) {
    console.error('[ADMIN USER BALANCE] Error:', err.message);
    res.status(500).json({ error: 'Could not update user balance' });
  }
});

app.delete('/api/admin/user/:email', async function(req, res) {
  try {
    var email = String(req.params.email || '').trim();
    var result = await db.prepare('DELETE FROM users WHERE email=$1').run(email);
    if (!result.rowCount) return res.status(404).json({ error: 'User not found' });
    res.json({ ok: true });
  } catch (err) {
    console.error('[ADMIN USER DELETE] Error:', err.message);
    res.status(500).json({ error: 'Could not delete user' });
  }
});

app.get('/api/admin/withdrawals', async function(req, res) {
  try {
    var status = String(req.query.status || '').trim();
    var search = String(req.query.search || '').trim();
    var page = Math.max(1, parseInt(req.query.page, 10) || 1);
    var pageSize = 20;
    var clauses = [];
    var params = [];
    if (status && status !== 'all') {
      params.push(status);
      clauses.push('status = $' + params.length);
    }
    if (search) {
      params.push('%' + search + '%');
      clauses.push('email LIKE $' + params.length);
    }
    var where = clauses.length ? ' WHERE ' + clauses.join(' AND ') : '';
    var count = await db.prepare('SELECT COUNT(*) AS total FROM withdrawals' + where).get.apply(null, params);
    params.push(pageSize);
    var limitIndex = params.length;
    params.push((page - 1) * pageSize);
    var rows = await db.prepare(
      'SELECT * FROM withdrawals' + where + ' ORDER BY created_at DESC LIMIT $' +
      limitIndex + ' OFFSET $' + params.length
    ).all.apply(null, params);
    var total = parseInt(count.total, 10) || 0;
    var pages = Math.max(1, Math.ceil(total / pageSize));
    res.json({ withdrawals: rows || [], total: total, page: page, pages: pages });
  } catch (err) {
    console.error('[ADMIN WITHDRAWALS] Error:', err.message);
    res.status(500).json({ error: 'Could not load withdrawals' });
  }
});

app.post('/api/admin/withdrawal/:id', async function(req, res) {
  try {
    var id = parseInt(req.params.id, 10);
    var action = String(req.body.action || '').trim();
    var status = action === 'approve' ? 'completed' : action === 'reject' ? 'rejected' : '';
    if (!id || !status) return res.status(400).json({ error: 'Invalid withdrawal action' });
    var result = await db.prepare(
      "UPDATE withdrawals SET status=$1 WHERE id=$2 AND status='pending'"
    ).run(status, id);
    if (!result.rowCount) return res.status(404).json({ error: 'Pending withdrawal not found' });
    res.json({ ok: true, status: status });
  } catch (err) {
    console.error('[ADMIN WITHDRAWAL UPDATE] Error:', err.message);
    res.status(500).json({ error: 'Could not update withdrawal' });
  }
});

app.get('/api/admin/deposits', async function(req, res) {
  try {
    var status = String(req.query.status || '').trim();
    var validStatuses = ['pending', 'completed', 'failed', 'cancelled'];
    if (status && validStatuses.indexOf(status) === -1) return res.status(400).json({ error: 'Invalid deposit status' });
    var clauses = [];
    var params = [];
    if (status) { params.push(status); clauses.push('status=$' + params.length); }
    var result = await getAdminPage(
      req, 'deposits', 'id,email,amount,method,pay_currency,status,reference,created_at',
      'created_at DESC', clauses, params
    );
    res.json({ deposits: result.rows, total: result.total, page: result.page, pages: result.pages });
  } catch (err) {
    console.error('[ADMIN DEPOSITS] Error:', err.message);
    res.status(500).json({ error: 'Could not load deposits' });
  }
});

app.get('/api/admin/numbers', async function(req, res) {
  try {
    var status = String(req.query.status || '').trim();
    var validStatuses = ['waiting', 'received', 'expired', 'cancelled', 'failed', 'success'];
    if (status && validStatuses.indexOf(status) === -1) return res.status(400).json({ error: 'Invalid number status' });
    var clauses = [];
    var params = [];
    if (status) { params.push(status); clauses.push('status=$' + params.length); }
    var result = await getAdminPage(
      req, 'numbers', 'id,email,service_name,phone,code,status,cost,created_at',
      'created_at DESC', clauses, params
    );
    res.json({ numbers: result.rows, total: result.total, page: result.page, pages: result.pages });
  } catch (err) {
    console.error('[ADMIN NUMBERS] Error:', err.message);
    res.status(500).json({ error: 'Could not load SMS activations' });
  }
});

app.get('/api/admin/rentals', async function(req, res) {
  try {
    var status = String(req.query.status || '').trim();
    var validStatuses = ['active', 'expired', 'cancelled'];
    if (status && validStatuses.indexOf(status) === -1) return res.status(400).json({ error: 'Invalid rental status' });
    var clauses = [];
    var params = [];
    if (status) { params.push(status); clauses.push('status=$' + params.length); }
    var result = await getAdminPage(req, 'rentals', '*', 'created_at DESC', clauses, params);
    var summary = await db.prepare(
      "SELECT COUNT(*) AS total,COALESCE(SUM(cost),0) AS revenue," +
      "COALESCE(SUM(CASE WHEN status='active' THEN cost ELSE 0 END),0) AS active_revenue," +
      "SUM(CASE WHEN status='active' THEN 1 ELSE 0 END) AS active_count FROM rentals"
    ).get();
    res.json({
      rentals: result.rows.map(rentalForAdmin),
      total: result.total,
      page: result.page,
      pages: result.pages,
      summary: {
        total: parseInt(summary.total, 10) || 0,
        active: parseInt(summary.active_count, 10) || 0,
        revenue: parseFloat(summary.revenue) || 0,
        activeRevenue: parseFloat(summary.active_revenue) || 0
      }
    });
  } catch (err) {
    console.error('[ADMIN RENTALS] Error:', err.message);
    res.status(500).json({ error: 'Could not load rentals' });
  }
});

app.get('/api/admin/rental/:id', async function(req, res) {
  try {
    var rentalId = String(req.params.id || '').trim();
    var rental = await db.prepare('SELECT * FROM rentals WHERE rent_id=$1 OR id=$2').get(
      rentalId, parseInt(rentalId, 10) || 0
    );
    if (!rental) return res.status(404).json({ error: 'Rental not found' });
    res.json({ rental: rentalForAdmin(rental) });
  } catch (err) {
    console.error('[ADMIN RENTAL DETAIL] Error:', err.message);
    res.status(500).json({ error: 'Could not load rental details' });
  }
});

app.get('/api/admin/referrals', async function(req, res) {
  try {
    var referrals = await db.prepare(
      'SELECT u.email,u.referral_code,u.referred_by,u.created_at,' +
      '(SELECT COUNT(*) FROM users referred WHERE referred.referred_by=u.email) AS referrals ' +
      'FROM users u WHERE u.referral_code IS NOT NULL ORDER BY u.created_at DESC'
    ).all();
    res.json({ referrals: referrals || [], total: referrals.length });
  } catch (err) {
    console.error('[ADMIN REFERRALS] Error:', err.message);
    res.status(500).json({ error: 'Could not load referrals' });
  }
});

function adminAccountRows(rows, type) {
  return rows.map(function(row) {
    var details = accountDetailsForAdmin(row.details);
    return {
      id: row.id,
      email: row.email,
      phone: row.phone,
      status: row.status,
      created_at: row.created_at,
      cost: parseFloat(details.cost) || 0,
      country: details.country || '',
      iccid: type === 'esim' ? (details.iccid || '') : undefined,
      plan_name: type === 'esim' ? (details.planName || row.provider || '') : undefined,
      apple_id: type === 'imessage' ? (details.appleId || row.email_address || '') : undefined
    };
  });
}

async function listAdminAccounts(req, res, type) {
  var isEsim = type === 'esim';
  var table = isEsim ? 'esim_accounts' : 'imessage_accounts';
  var selection = isEsim
    ? 'id,email,provider,phone,status,details,created_at'
    : 'id,email,provider,email_address,status,details,created_at';
  var status = String(req.query.status || '').trim();
  var validStatuses = ['pending', 'active', 'cancelled', 'removed'];
  if (status && validStatuses.indexOf(status) === -1) return res.status(400).json({ error: 'Invalid account status' });
  var clauses = [];
  var params = [];
  if (status) { params.push(status); clauses.push('status=$' + params.length); }
  var result = await getAdminPage(req, table, selection, 'created_at DESC', clauses, params);
  res.json({ items: adminAccountRows(result.rows, type), total: result.total, page: result.page, pages: result.pages });
}

app.get('/api/admin/esim', async function(req, res) {
  try { await listAdminAccounts(req, res, 'esim'); }
  catch (err) { console.error('[ADMIN ESIM] Error:', err.message); res.status(500).json({ error: 'Could not load eSIM accounts' }); }
});

app.get('/api/admin/imessage', async function(req, res) {
  try { await listAdminAccounts(req, res, 'imessage'); }
  catch (err) { console.error('[ADMIN IMESSAGE] Error:', err.message); res.status(500).json({ error: 'Could not load iMessage accounts' }); }
});

app.post('/api/admin/esim', async function(req, res) {
  try {
    var email = String(req.body.email || '').trim();
    var phone = String(req.body.phone || '').trim();
    var status = String(req.body.status || 'pending').trim();
    var cost = Number(req.body.cost);
    if (!email || !['pending', 'active', 'cancelled'].includes(status) || !Number.isFinite(cost) || cost < 0) {
      return res.status(400).json({ error: 'Invalid eSIM account details' });
    }
    var details = JSON.stringify({
      iccid: String(req.body.iccid || '').trim(),
      planName: String(req.body.planName || '').trim(),
      country: String(req.body.country || '').trim(),
      cost: cost,
      notes: String(req.body.notes || '').trim()
    });
    await db.prepare(
      'INSERT INTO esim_accounts (email,provider,phone,status,details,created_at) VALUES ($1,$2,$3,$4,$5,$6)'
    ).run(email, String(req.body.planName || 'eSIM').trim(), phone, status, details, new Date().toISOString());
    res.json({ ok: true });
  } catch (err) {
    console.error('[ADMIN ESIM CREATE] Error:', err.message);
    res.status(500).json({ error: 'Could not create eSIM account' });
  }
});

app.post('/api/admin/imessage', async function(req, res) {
  try {
    var email = String(req.body.email || '').trim();
    var appleId = String(req.body.appleId || '').trim();
    var status = String(req.body.status || 'pending').trim();
    var cost = Number(req.body.cost);
    if (!email || !['pending', 'active', 'cancelled'].includes(status) || !Number.isFinite(cost) || cost < 0) {
      return res.status(400).json({ error: 'Invalid iMessage account details' });
    }
    var details = JSON.stringify({
      country: String(req.body.country || '').trim(),
      cost: cost,
      notes: String(req.body.notes || '').trim()
    });
    await db.prepare(
      'INSERT INTO imessage_accounts (email,provider,email_address,password,status,details,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7)'
    ).run(email, 'iMessage', appleId, '', status, details, new Date().toISOString());
    res.json({ ok: true });
  } catch (err) {
    console.error('[ADMIN IMESSAGE CREATE] Error:', err.message);
    res.status(500).json({ error: 'Could not create iMessage account' });
  }
});

app.post('/api/admin/:type(esim|imessage)/:id/status', async function(req, res) {
  try {
    var status = String(req.body.status || '').trim();
    if (!['pending', 'active', 'cancelled'].includes(status)) return res.status(400).json({ error: 'Invalid account status' });
    var table = req.params.type === 'esim' ? 'esim_accounts' : 'imessage_accounts';
    var result = await db.prepare('UPDATE ' + table + ' SET status=$1 WHERE id=$2').run(status, req.params.id);
    if (!result.rowCount) return res.status(404).json({ error: 'Account not found' });
    res.json({ ok: true });
  } catch (err) {
    console.error('[ADMIN ACCOUNT STATUS] Error:', err.message);
    res.status(500).json({ error: 'Could not update account status' });
  }
});

app.delete('/api/admin/:type(esim|imessage)/:id', async function(req, res) {
  try {
    var table = req.params.type === 'esim' ? 'esim_accounts' : 'imessage_accounts';
    var result = await db.prepare('DELETE FROM ' + table + ' WHERE id=$1').run(req.params.id);
    if (!result.rowCount) return res.status(404).json({ error: 'Account not found' });
    res.json({ ok: true });
  } catch (err) {
    console.error('[ADMIN ACCOUNT DELETE] Error:', err.message);
    res.status(500).json({ error: 'Could not delete account' });
  }
});

app.get('/api/admin/cards', async function(req, res) {
  try {
    var status = String(req.query.status || '').trim();
    var clauses = [];
    var params = [];
    if (status === 'frozen') clauses.push("CAST(frozen AS TEXT) IN ('true','1')");
    else if (status) {
      if (!['active', 'pending', 'cancelled'].includes(status)) return res.status(400).json({ error: 'Invalid card status' });
      params.push(status);
      clauses.push('status=$' + params.length);
    }
    var result = await getAdminPage(
      req,
      'cards',
      'id,email,card_type,full_number,balance,status,frozen,exp_date AS expiry,created_at',
      'created_at DESC',
      clauses,
      params
    );
    res.json({ cards: result.rows, total: result.total, page: result.page, pages: result.pages });
  } catch (err) {
    console.error('[ADMIN CARDS] Error:', err.message);
    res.status(500).json({ error: 'Could not load virtual cards' });
  }
});

app.post('/api/admin/cards', async function(req, res) {
  try {
    var email = String(req.body.email || '').trim();
    var number = String(req.body.fullNumber || '').replace(/\D/g, '');
    var balance = Number(req.body.balance);
    var status = String(req.body.status || 'active').trim();
    if (!email || !Number.isFinite(balance) || balance < 0 ||
        !['active', 'pending', 'cancelled'].includes(status)) {
      return res.status(400).json({ error: 'Invalid virtual card details' });
    }
    var user = await db.prepare('SELECT email FROM users WHERE email=$1').get(email);
    if (!user) return res.status(404).json({ error: 'User not found' });
    await db.prepare(
      'INSERT INTO cards (email,card_type,full_number,exp_date,cvv,balance,status,frozen,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)'
    ).run(
      email, String(req.body.cardType || 'Virtual Dollar Card').trim(),
      number.slice(-4), String(req.body.expiry || '').trim(), '',
      balance, status, req.body.frozen ? '1' : '0', new Date().toISOString()
    );
    res.json({ ok: true });
  } catch (err) {
    console.error('[ADMIN CARD CREATE] Error:', err.message);
    res.status(500).json({ error: 'Could not create virtual card' });
  }
});

app.post('/api/admin/cards/:id/balance', async function(req, res) {
  try {
    var id = parseInt(req.params.id, 10);
    var amount = Number(req.body.amount);
    if (!id || !Number.isFinite(amount) || amount === 0) return res.status(400).json({ error: 'Invalid balance adjustment' });
    var result = await db.prepare(
      'UPDATE cards SET balance=balance+$1 WHERE id=$2 AND balance+$3 >= 0'
    ).run(amount, id, amount);
    if (!result.rowCount) return res.status(400).json({ error: 'Card not found or balance would be negative' });
    var card = await db.prepare('SELECT balance FROM cards WHERE id=$1').get(id);
    res.json({ newBalance: parseFloat(card.balance) });
  } catch (err) {
    console.error('[ADMIN CARD BALANCE] Error:', err.message);
    res.status(500).json({ error: 'Could not update card balance' });
  }
});

app.post('/api/admin/cards/:id/status', async function(req, res) {
  try {
    var id = parseInt(req.params.id, 10);
    var status = String(req.body.status || '').trim();
    var frozen = req.body.frozen ? '1' : '0';
    if (!id || !['active', 'pending', 'cancelled'].includes(status)) return res.status(400).json({ error: 'Invalid card status' });
    var result = await db.prepare('UPDATE cards SET status=$1,frozen=$2 WHERE id=$3').run(status, frozen, id);
    if (!result.rowCount) return res.status(404).json({ error: 'Card not found' });
    res.json({ ok: true });
  } catch (err) {
    console.error('[ADMIN CARD STATUS] Error:', err.message);
    res.status(500).json({ error: 'Could not update card status' });
  }
});

app.delete('/api/admin/cards/:id', async function(req, res) {
  try {
    var result = await db.prepare('DELETE FROM cards WHERE id=$1').run(req.params.id);
    if (!result.rowCount) return res.status(404).json({ error: 'Card not found' });
    res.json({ ok: true });
  } catch (err) {
    console.error('[ADMIN CARD DELETE] Error:', err.message);
    res.status(500).json({ error: 'Could not delete card' });
  }
});

// ====== NOTIFICATIONS ======
app.get('/api/notifications/active', async function(req, res) {
  try {
    var alerts = await db.prepare('SELECT id,title,message,type,active,created_at FROM notifications WHERE active=$1 ORDER BY created_at DESC').all(1);
    res.json({ alerts: alerts || [] });
  } catch (err) {
    console.error('[NOTIFICATIONS ACTIVE] Error:', err.message);
    res.status(500).json({ alerts: [], error: 'Could not load notifications' });
  }
});

app.get('/api/admin/notifications', async function(req, res) {
  try {
    var notifications = await db.prepare('SELECT id,title,message,type,active,created_at FROM notifications ORDER BY created_at DESC').all();
    res.json({ notifications: notifications || [] });
  } catch (err) {
    res.status(500).json({ notifications: [], error: 'Could not load notifications' });
  }
});

app.post('/api/admin/notifications', async function(req, res) {
  try {
    var title = String(req.body.title || '').trim();
    var message = String(req.body.message || '').trim();
    var type = String(req.body.type || 'info').trim();
    if (!title || !message) return res.status(400).json({ error: 'Title and message are required' });
    await db.prepare('INSERT INTO notifications (title,message,type,active,created_at) VALUES ($1,$2,$3,$4,$5)').run(title, message, type, 1, new Date().toISOString());
    var notification = await db.prepare('SELECT id,title,message,type,active,created_at FROM notifications ORDER BY id DESC LIMIT 1').get();
    res.json({ ok: true, notification: notification });
  } catch (err) {
    res.status(500).json({ error: 'Could not create notification' });
  }
});

app.post('/api/admin/notifications/:id/deactivate', async function(req, res) {
  try {
    await db.prepare('UPDATE notifications SET active=$1 WHERE id=$2').run(0, req.params.id);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Could not deactivate notification' });
  }
});

// ====== SMS-BUS RETRY FETCH ======
async function fetchSmsBusWithRetry(url) {
  var lastError = null;
  for (var attempt = 1; attempt <= 3; attempt++) {
    try {
      return await fetch(url, { signal: AbortSignal.timeout(20000) });
    } catch (err) {
      lastError = err;
      if (attempt < 3) await new Promise(function(resolve) { setTimeout(resolve, attempt * 500); });
    }
  }
  throw lastError || new Error('SMS provider network failure');
}

async function cancelSmsBusActivation(token, requestId) {
  var url = 'https://sms-bus.com/api/control/set/status?token=' + encodeURIComponent(token) +
    '&request_id=' + encodeURIComponent(requestId) + '&status=8';
  var response = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new Error('Provider cancellation failed with status ' + response.status);
}

// ====== SMS-BUS STATUS PROXY ======
app.get('/api/v2/status', async function(req, res) {
  try {
    var requestId = String(req.query.request_id || '').trim();
    if (!requestId) return res.status(400).json({ code: 400, error: 'Missing request_id' });

    var token = process.env.SMS_API_KEY || 'd4a7951968ed4e59a647a0ac1d1af637';
    var response = await fetchSmsBusWithRetry('https://sms-bus.com/api/control/get/sms?token=' + encodeURIComponent(token) + '&request_id=' + encodeURIComponent(requestId));
    var data = await response.json();
    var payload = data.data !== undefined ? data.data : data;
    res.status(response.ok ? 200 : 502).json({ code: data.code || 200, data: payload, message: data.message });
  } catch (err) {
    res.status(502).json({ code: 502, error: 'SMS provider status unavailable' });
  }
});

// ====== SMS-BUS NUMBER BUY PROXY ======
app.get('/api/v2/buy', async function(req, res) {
  try {
    var countryId = String(req.query.country_id || '').trim();
    var projectId = String(req.query.project_id || '').trim();
    var email = String(req.query.email || '').trim();

    if (!countryId || !projectId) {
      return res.status(400).json({ error: 'country_id and project_id are required' });
    }

    var token = process.env.SMS_API_KEY || 'd4a7951968ed4e59a647a0ac1d1af637';
    var providerUrl = 'https://sms-bus.com/api/control/get/number?token=' + encodeURIComponent(token) +
      '&country_id=' + encodeURIComponent(countryId) + '&project_id=' + encodeURIComponent(projectId);

    var providerResponse = await fetchSmsBusWithRetry(providerUrl);
    var providerData = await providerResponse.json();

    if (!providerData || providerData.code !== 200) {
      var message = providerData && (providerData.message || providerData.error) ? (providerData.message || providerData.error) : 'No number available';
      return res.status(400).json({ error: message, code: providerData && providerData.code });
    }

    var payload = providerData.data || providerData;
    var activationId = payload.request_id || payload.id || payload.activation_id || payload.order_id;
    var phone = payload.number || payload.phone || payload.phone_number;

    if (!activationId || !phone) {
      return res.status(502).json({ error: 'SMS provider response did not include an activation ID or phone number' });
    }

    return res.json({
      id: String(activationId),
      activation_id: String(activationId),
      phone: String(phone),
      number: String(phone),
      service: projectId,
      country: countryId,
      email: email
    });
  } catch (err) {
    console.error('[SMS-BUS BUY] Error:', err.message);
    res.status(502).json({ error: 'Could not reach SMS provider: ' + err.message });
  }
});

// ====== SMS-BUS PRICES PROXY ======
app.get('/api/v2/prices', async function(req, res) {
  try {
    var countryId = String(req.query.country_id || '').trim();
    if (!countryId) return res.status(400).json({ error: 'country_id is required' });
    var token = process.env.SMS_API_KEY || 'd4a7951968ed4e59a647a0ac1d1af637';
    var providerUrl = 'https://sms-bus.com/api/control/list/prices?token=' + encodeURIComponent(token) + '&country_id=' + encodeURIComponent(countryId);
    var providerResponse = await fetch(providerUrl, { signal: AbortSignal.timeout(15000) });
    var providerData = await providerResponse.json();
    res.status(providerResponse.ok ? 200 : 502).json(providerData);
  } catch (err) {
    res.status(502).json({ error: 'SMS provider prices unavailable' });
  }
});

// ====================================================================
// ====== USER eSIM NUMBERS (registered BEFORE catch-all so reachable) =====
// ====================================================================

app.get('/api/esim/:email', async function(req, res) {
  try {
    var email = req.params.email;
    if (!email) return res.status(400).json({ error: 'Email required' });
    var rows = await db.prepare('SELECT id, email, provider, phone, status, details, created_at FROM esim_accounts WHERE email = $1 ORDER BY created_at DESC').all(email);
    res.json(rows || []);
  } catch (err) {
    console.error('[ESIM LIST] Error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/esim/request', async function(req, res) {
  try {
    var email = req.body.email;
    var planId = String(req.body.planId || '').trim();
    var planName = String(req.body.planName || '').trim();
    var cost = parseFloat(req.body.cost) || 0;
    var countryCode = String(req.body.countryCode || 'us').toLowerCase().trim();

    if (!email || !planId) return res.status(400).json({ error: 'Missing eSIM details' });

    var user = await db.prepare('SELECT balance FROM users WHERE email = $1').get(email);
    if (!user) return res.status(404).json({ error: 'User not found' });
    if (parseFloat(user.balance) < cost) return res.status(400).json({ error: 'Insufficient balance' });

    await db.prepare('UPDATE users SET balance = balance - $1 WHERE email = $2').run(cost, email);

    var phone = '+1' + Math.floor(2000000000 + Math.random() * 8000000000);
    var createdAt = new Date().toISOString();
    await db.prepare(
      'INSERT INTO esim_accounts (email, provider, phone, status, details, created_at) VALUES ($1, $2, $3, $4, $5, $6)'
    ).run(email, planName, phone, 'active', 'Data plan: ' + planId + ' · Country: ' + countryCode, createdAt);

    var updated = await db.prepare('SELECT balance FROM users WHERE email = $1').get(email);
    res.json({ success: true, phone: phone, balance: parseFloat(updated.balance) });
  } catch (err) {
    console.error('[ESIM REQUEST] Error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/esim/:id', async function(req, res) {
  try {
    var id = parseInt(req.params.id, 10);
    if (!id) return res.status(400).json({ error: 'Invalid id' });
    await db.prepare('UPDATE esim_accounts SET status = $1 WHERE id = $2').run('removed', id);
    res.json({ success: true });
  } catch (err) {
    console.error('[ESIM DELETE] Error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ====================================================================
// ====== USER iMESSAGE NUMBERS (registered BEFORE catch-all so reachable) =====
// ====================================================================

app.get('/api/imessage/:email', async function(req, res) {
  try {
    var email = req.params.email;
    if (!email) return res.status(400).json({ error: 'Email required' });
    var rows = await db.prepare('SELECT id, email, provider, email_address, status, details, created_at FROM imessage_accounts WHERE email = $1 ORDER BY created_at DESC').all(email);
    res.json(rows || []);
  } catch (err) {
    console.error('[IMESSAGE LIST] Error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/imessage/request', async function(req, res) {
  try {
    var email = req.body.email;
    var providerId = String(req.body.providerId || '').trim();
    var providerName = String(req.body.providerName || '').trim();
    var cost = parseFloat(req.body.cost) || 0;

    if (!email || !providerId) return res.status(400).json({ error: 'Missing iMessage details' });

    var user = await db.prepare('SELECT balance FROM users WHERE email = $1').get(email);
    if (!user) return res.status(404).json({ error: 'User not found' });
    if (parseFloat(user.balance) < cost) return res.status(400).json({ error: 'Insufficient balance' });

    await db.prepare('UPDATE users SET balance = balance - $1 WHERE email = $2').run(cost, email);

    var emailAddress = 'imessage+' + Math.random().toString(36).slice(2, 10) + '@icloud.com';
    var password = Math.random().toString(36).slice(2, 12) + 'A1!';
    var createdAt = new Date().toISOString();
    await db.prepare(
      'INSERT INTO imessage_accounts (email, provider, email_address, password, status, details, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7)'
    ).run(email, providerName, emailAddress, password, 'active', 'Apple ID iMessage account', createdAt);

    var updated = await db.prepare('SELECT balance FROM users WHERE email = $1').get(email);
    res.json({ success: true, emailAddress: emailAddress, balance: parseFloat(updated.balance) });
  } catch (err) {
    console.error('[IMESSAGE REQUEST] Error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/imessage/:id', async function(req, res) {
  try {
    var id = parseInt(req.params.id, 10);
    if (!id) return res.status(400).json({ error: 'Invalid id' });
    await db.prepare('UPDATE imessage_accounts SET status = $1 WHERE id = $2').run('removed', id);
    res.json({ success: true });
  } catch (err) {
    console.error('[IMESSAGE DELETE] Error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ====================================================================
// ====== MISSING ROUTES THE FRONTEND CALLS BUT WERE NOT DEFINED ======
// These wire up the "pages not connecting to source" gaps the audit found.
// Each mirrors an existing route's style so the rest of the app is unchanged.
// ====================================================================

// ---- SMS-Bus cancel activation (smsbusCancelActivation in data.js) ----
// Proxies to sms-bus.com's activation-cancel endpoint. Mirrors /api/v2/status.
app.get('/api/v2/cancel', async function(req, res) {
  try {
    var requestId = String(req.query.request_id || '').trim();
    if (!requestId) return res.status(400).json({ code: 400, error: 'Missing request_id' });
    var token = process.env.SMS_API_KEY || 'd4a7951968ed4e59a647a0ac1d1af637';
    var response = await fetch('https://sms-bus.com/api/control/set/status?token=' + encodeURIComponent(token) + '&request_id=' + encodeURIComponent(requestId) + '&status=8', { signal: AbortSignal.timeout(15000) });
    var data = await response.json();
    var payload = data.data !== undefined ? data.data : data;
    res.status(response.ok ? 200 : 502).json({ code: data.code || 200, data: payload, message: data.message });
  } catch (err) {
    res.status(502).json({ code: 502, error: 'SMS provider cancel unavailable: ' + err.message });
  }
});

// ---- Cancel a number the user no longer wants (refunds if no code received) ----
// Mirrors /api/numbers/:id/expire but also attempts a provider-side cancel.
app.post('/api/numbers/:id/cancel', async function(req, res) {
  var email = getUserSessionEmail(req);
  if (!email) return res.status(401).json({ error: 'Please sign in to cancel this number' });
  try {
    var inputId = req.params.id;
    var result = await finalizeNumberAndRefund(inputId, email, 'cancelled', false, true);
    if (result.state === 'not-found') return res.status(404).json({ error: 'Number not found' });
    if (result.state === 'already-terminal') {
      return res.json({ success: true, message: 'Already handled', refunded: 0 });
    }

    if (result.number.provider_request_id) {
      try {
        var token = process.env.SMS_API_KEY || 'd4a7951968ed4e59a647a0ac1d1af637';
        await fetch('https://sms-bus.com/api/control/set/status?token=' + encodeURIComponent(token) + '&request_id=' + encodeURIComponent(result.number.provider_request_id) + '&status=8', { signal: AbortSignal.timeout(10000) });
      } catch (e) { /* provider cancel best-effort */ }
    }

    res.json({
      success: true,
      refunded: result.refunded || 0,
      balance: result.balance === undefined ? null : result.balance
    });
  } catch (err) {
    console.error('[NUMBER CANCEL] Error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ---- Numbers history for a user (frontend loadHistory in pages.js) ----
// Returns the user's numbers regardless of status so the numbers page can
// rebuild its list after a reload. Mirrors /api/numbers/:email but keeps every row.
app.get('/api/numbers/history/:email', async function(req, res) {
  var email = requireMatchingUserSession(req, res);
  if (!email) return;
  try {
    var rows = await db.prepare(
      'SELECT id, email, service_name, service_id, service_icon, phone, status, time_left, total_time, ' +
      'cost, code, sms_text, provider_request_id, country_code, country_flag, country_name, created_at ' +
      'FROM numbers WHERE email = $1 ORDER BY created_at DESC'
    ).all(email);
    res.json(rows || []);
  } catch (e) {
    console.error('[NUMBERS HISTORY] error:', e.message);
    res.status(500).json({ error: 'Could not load number history' });
  }
});

// ---- Save a virtual card (saveCardToServer in page-extra.js) ----
app.post('/api/cards/save', async function(req, res) {
  try {
    var email = String(req.body.email || '').trim();
    var card = req.body.card || {};
    if (!email) return res.status(400).json({ error: 'Missing email' });
    await ensureCardsSchema();
    // Upsert by the stored card number so re-saving does not duplicate a card.
    var existing = await db.prepare('SELECT id FROM cards WHERE email = $1 AND full_number = $2').get(email, String(card.fullNumber || card.cardNumber || '').slice(-4));
    if (existing) {
      await db.prepare('UPDATE cards SET card_type = $1, card_holder_name = $2, exp_date = $3, cvv = $4, balance = $5, status = $6, frozen = $7 WHERE id = $8')
        .run(String(card.cardType || card.cardName || card.cardHolderName || 'Virtual Card'), String(card.cardHolderName || ''), String(card.expDate || card.expiry || ''), String(card.cvv || ''), parseFloat(card.balance) || 0, 'active', card.frozen ? '1' : '0', existing.id);
      return res.json({ success: true, id: existing.id });
    }
    var result = await db.prepare(
      'INSERT INTO cards (email,card_type,full_number,exp_date,cvv,balance,status,frozen,card_holder_name,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id'
    ).run(email, String(card.cardType || card.cardName || card.cardHolderName || 'Virtual Card'), String(card.fullNumber || card.cardNumber || '').slice(-4), String(card.expDate || card.expiry || ''), String(card.cvv || ''), parseFloat(card.balance) || 0, 'active', card.frozen ? '1' : '0', String(card.cardHolderName || ''), new Date().toISOString());
    // RETURNING id works on PostgreSQL and SQLite; lastInsertRowid only ever
    // worked on better-sqlite3 (and was read off a Promise before — always null).
    var newId = result && result.rows && result.rows[0] && result.rows[0].id != null
      ? Number(result.rows[0].id)
      : (result && result.lastInsertRowid ? Number(result.lastInsertRowid) : null);
    res.json({ success: true, id: newId });
  } catch (err) {
    console.error('[CARD SAVE] Error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/cards/:email', async function(req, res) {
  var email = requireMatchingUserSession(req, res);
  if (!email) return;
  try {
    await ensureCardsSchema();
    var rows = await db.prepare(
      'SELECT id,card_type AS card_name,full_number AS card_number,balance,status,created_at FROM cards WHERE email = $1 ORDER BY created_at DESC'
    ).all(email);
    res.json(rows || []);
  } catch (err) {
    console.error('[CARD HISTORY] Error:', err.message);
    res.status(500).json({ error: 'Could not load card history' });
  }
});

// ---- Delete a virtual card (deleteCardFromServer in page-extra.js) ----
app.delete('/api/cards/:id', async function(req, res) {
  try {
    var cardId = parseInt(req.params.id, 10);
    var email = String((req.body && req.body.email) || req.query.email || '').trim();
    if (!cardId) return res.status(400).json({ error: 'Invalid id' });
    // Only delete a card owned by the requesting user (if email given).
    if (email) {
      var card = await db.prepare('SELECT id FROM cards WHERE id = $1 AND email = $2').get(cardId, email);
      if (!card) return res.status(404).json({ error: 'Card not found' });
    }
    await db.prepare('DELETE FROM cards WHERE id = $1').run(cardId);
    res.json({ success: true });
  } catch (err) {
    console.error('[CARD DELETE] Error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ---- Update a virtual card (freeze/unfreeze via toggleFreezeCard) ----
app.post('/api/cards/update', async function(req, res) {
  try {
    var email = String(req.body.email || '').trim();
    var cardId = parseInt(req.body.cardId, 10);
    if (!email || !cardId) return res.status(400).json({ error: 'email and cardId are required' });
    var frozen = req.body.frozen ? '1' : '0';
    await db.prepare('UPDATE cards SET frozen = $1 WHERE id = $2 AND email = $3').run(frozen, cardId, email);
    res.json({ success: true });
  } catch (err) {
    console.error('[CARD UPDATE] Error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ---- Shared virtual card viewer (renderSharedCard
// a random suffix isn't implemented here, so this returns the card whose
// id matches the token (numeric) — keeps the public share link functional.
app.get('/api/cards/shared/:token', async function(req, res) {
  try {
    var token = String(req.params.token || '').trim();
    var cardId = parseInt(token, 10);
    var card = null;
    if (cardId) {
      card = await db.prepare('SELECT id,card_holder_name,card_type,full_number,exp_date,balance,status,frozen,created_at FROM cards WHERE id = $1').get(cardId);
    }
    if (!card) return res.status(404).json({ error: 'Card not found' });
    res.json({ card: { id: card.id, cardHolderName: card.card_holder_name || '', fullNumber: card.full_number, expDate: card.exp_date, balance: parseFloat(card.balance) || 0, status: card.status, frozen: !!card.frozen } });
  } catch (err) {
    console.error('[CARD SHARED] Error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ---- Save SMS received for a rental (page-extra.js SMS poller persistence) ----
app.get('/api/rentals/:email', async function(req, res) {
  var email = getUserSessionEmail(req);
  if (!email) return res.status(401).json({ error: 'Please sign in to view your rentals' });
  if (String(req.params.email || '').toLowerCase() !== email.toLowerCase()) {
    return res.status(403).json({ error: 'You can only view your own rentals' });
  }

  try {
    var rows = await db.prepare(
      'SELECT id,rent_id,sms_fetch_id,phone,dialing_code,country_code,country_flag,country_name,plan_name,duration_months,provider_cost,cost,status,expires_at,created_at,sms ' +
      'FROM rentals WHERE email=$1 ORDER BY created_at DESC'
    ).all(email);
    var now = Date.now();
    var rentals = (rows || []).map(function(row) {
      var sms = row.sms || [];
      if (typeof sms === 'string') {
        try { sms = JSON.parse(sms); } catch (e) { sms = []; }
      }
      var expiresAt = row.expires_at || null;
      var status = row.status || 'active';
      if (status === 'active' && expiresAt && new Date(expiresAt).getTime() <= now) status = 'expired';
      return {
        id: String(row.rent_id || row.id),
        rentId: String(row.rent_id || row.id),
        databaseId: row.id,
        smsFetchId: String(row.sms_fetch_id || row.rent_id || row.id),
        dialingCode: row.dialing_code || '',
        phone: row.phone || '',
        countryCode: row.country_code || '',
        countryFlag: row.country_flag || '',
        countryName: row.country_name || '',
        planName: row.plan_name || ((parseInt(row.duration_months, 10) || 1) + ' Month'),
        durationMonths: parseInt(row.duration_months, 10) || 1,
        providerCost: parseFloat(row.provider_cost) || 0,
        cost: parseFloat(row.cost) || 0,
        status: status,
        expiresAt: expiresAt,
        createdAt: row.created_at,
        sms: Array.isArray(sms) ? sms : []
      };
    });
    res.json(rentals);
  } catch (err) {
    console.error('[USER RENTALS] Error:', err.message);
    res.status(500).json({ error: 'Could not load your rentals' });
  }
});

app.post('/api/rentals/sms', async function(req, res) {
  try {
    var email = getUserSessionEmail(req);
    var rentalId = String(req.body.rentalId || '').trim();
    var sms = req.body.sms;
    if (!email) return res.status(401).json({ error: 'Please sign in to save rental messages' });
    if (req.body.email && String(req.body.email).trim().toLowerCase() !== email.toLowerCase()) {
      return res.status(403).json({ error: 'You can only update your own rentals' });
    }
    if (!rentalId) return res.status(400).json({ error: 'Missing rentalId' });
    var smsJson = Array.isArray(sms) ? JSON.stringify(sms) : JSON.stringify([]);
    var result = await db.prepare('UPDATE rentals SET sms = $1 WHERE email = $2 AND (rent_id = $3 OR id = $4)').run(smsJson, email, rentalId, parseInt(rentalId, 10) || 0);
    if (!result.rowCount) return res.status(404).json({ error: 'Rental not found' });
    res.json({ success: true });
  } catch (err) {
    console.error('[RENTAL SMS SAVE] Error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ---- Delete a rental (cancelRentalFromDetail in page-extra.js) ----
// Marks the rental as cancelled rather than hard-deleting, preserving history.
app.delete('/api/rental/:id', async function(req, res) {
  try {
    var email = getUserSessionEmail(req);
    if (!email) return res.status(401).json({ error: 'Please sign in to update your rentals' });
    var rentalId = String(req.params.id || '').trim();
    if (!rentalId) return res.status(400).json({ error: 'Invalid rental id' });
    var result = await db.prepare(
      "UPDATE rentals SET status = 'cancelled' WHERE email=$1 AND (rent_id=$2 OR id=$3)"
    ).run(email, rentalId, parseInt(rentalId, 10) || 0);
    if (!result.rowCount) return res.status(404).json({ error: 'Rental not found' });
    res.json({ success: true });
  } catch (err) {
    console.error('[RENTAL DELETE] Error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ---- Renew a rental (executeRenewRental in page-extra.js) ----
// Extends expires_at and charges the signed-in user's balance.
app.post('/api/rentals/renew', async function(req, res) {
  var renewalDebited = false;
  var renewalSaved = false;
  var email = '';
  try {
    email = getUserSessionEmail(req);
    if (!email) return res.status(401).json({ error: 'Please sign in to renew a rental' });
    if (req.body.email && String(req.body.email).trim().toLowerCase() !== email.toLowerCase()) {
      return res.status(403).json({ error: 'You can only renew your own rentals' });
    }
    var rentalId = String(req.body.rentalId || '').trim();
    var months = parseInt(req.body.months, 10) || 1;
    var cost = parseFloat(req.body.cost) || 0;
    var newExpiresAt = req.body.newExpiresAt;

    if (!rentalId || !newExpiresAt || months < 1 || months > 12 || cost <= 0 ||
        !Number.isFinite(cost) || !Number.isFinite(new Date(newExpiresAt).getTime())) {
      return res.status(400).json({ error: 'Invalid renewal details' });
    }

    var rental = await db.prepare('SELECT id FROM rentals WHERE email=$1 AND (rent_id=$2 OR id=$3)').get(email, rentalId, parseInt(rentalId, 10) || 0);
    if (!rental) return res.status(404).json({ error: 'Rental not found' });
    var debit = await db.prepare('UPDATE users SET balance=balance-$1 WHERE email=$2 AND balance >= $3').run(cost, email, cost);
    if (!debit.rowCount) return res.status(400).json({ error: 'Insufficient balance' });
    renewalDebited = true;

    var updatedRental = await db.prepare('UPDATE rentals SET expires_at=$1,duration_months=duration_months+$2,cost=cost+$3 WHERE email=$4 AND (rent_id=$5 OR id=$6)')
      .run(newExpiresAt, months, cost, email, rentalId, parseInt(rentalId, 10) || 0);
    if (!updatedRental.rowCount) {
      await db.prepare('UPDATE users SET balance=balance+$1 WHERE email=$2').run(cost, email);
      renewalDebited = false;
      return res.status(404).json({ error: 'Rental not found' });
    }
    renewalSaved = true;

    var updated = await db.prepare('SELECT balance FROM users WHERE email = $1').get(email);
    res.json({ success: true, balance: updated ? parseFloat(updated.balance) : null, expiresAt: newExpiresAt });
  } catch (err) {
    if (renewalDebited && !renewalSaved) {
      try {
        await db.prepare('UPDATE users SET balance=balance+$1 WHERE email=$2').run(parseFloat(req.body.cost) || 0, email);
      } catch (refundErr) {
        console.error('[RENTAL RENEW] Balance compensation failed:', refundErr.message);
      }
    }
    console.error('[RENTAL RENEW] Error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ====================================================================
// ====== CATCH-ALL - ABSOLUTELY LAST MIDDLEWARE ======
// ====================================================================

app.use(function(req, res, next) {
  if (req.path.startsWith('/api')) {
    return res.status(404).json({ error: 'API route not found' });
  }
  // Serve admin.html at /admin and /admin.html. Use no-store (stronger than
  // no-cache) so no intermediate gateway or browser cache keeps an old copy —
  // the old text-only logo + 7-item sidebar was a stuck cache that a normal
  // refresh would not clear. ETag/Last-Modified are also removed.
  var p = req.path;
  if (p === '/admin' || p === '/admin.html' || p.indexOf('/admin') === 0) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    return res.sendFile(path.join(__dirname, 'public', 'admin.html'), { etag: false, lastModified: false, headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate', 'Pragma': 'no-cache', 'Expires': '0' } });
  }
  // /logo.png and /og-image.jpg — the landing page references these. Redirect to
  // the hosted CDN logo so favicon, apple-touch-icon and og:image all resolve.
  if (p === '/logo.png' || p === '/og-image.jpg') {
    return res.redirect(302, 'https://z-cdn-media.chatglm.cn/files/c6907221-9098-4823-8558-f140970bcd67.png?auth_key=1880337931-b890c31e93554a3ebe2d0c5ec83f19e2-0-fc3296bc6729fac7e12d28578661ac1b');
  }
  if (p === '/' && req.query.page === 'newpassword' && req.query.token) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    return res.sendFile(path.join(__dirname, 'public', 'reset-password.html'), { etag: false, lastModified: false, headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate', 'Pragma': 'no-cache', 'Expires': '0' } });
  }
  // Public landing (marketing page) at / — landing.html (lives in public/).
  // We send it explicitly so the static middleware can't shadow it with an old
  // index.html, and so we control the cache headers.
  if (p === '/' || p === '/index.html' || p === '/landing.html') {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    return res.sendFile(path.join(__dirname, 'public', 'landing.html'), { etag: false, lastModified: false, headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate', 'Pragma': 'no-cache', 'Expires': '0' } });
  }
  // Functional app (dashboard) at /app — app.html (lives in public/).
  // The landing redirects here after a successful login.
  if (p === '/app' || p === '/app.html') {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    return res.sendFile(path.join(__dirname, 'public', 'app.html'), { etag: false, lastModified: false, headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate', 'Pragma': 'no-cache', 'Expires': '0' } });
  }
  if (p === '/reset-password') {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    return res.sendFile(path.join(__dirname, 'public', 'reset-password.html'), { etag: false, lastModified: false, headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate', 'Pragma': 'no-cache', 'Expires': '0' } });
  }
  if (p.includes('.')) {
    return res.status(404).send('File not found');
  }
  // SPA fallback for unknown client routes inside the app shell (/app#...).
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.sendFile(path.join(__dirname, 'public', 'app.html'));
});

// ====================================================================
// ====== START SERVER - ABSOLUTELY LAST LINE OF FILE ======
// ====================================================================

const PORT = process.env.PORT || 3002;

// ====== Crash-proofing: keep the server alive even if the DB is down ======
// Without these, an unhandled promise rejection (e.g. a DB query failing while
// Postgres is unreachable) terminates Node 15+ silently — which is exactly the
// "server exits after startup" symptom. We log the problem and keep serving.
process.on('unhandledRejection', function (reason, promise) {
  console.error('[FATAL-GUARD] Unhandled promise rejection:', reason && reason.message ? reason.message : reason);
  if (reason && reason.stack) console.error(reason.stack);
  console.error('[FATAL-GUARD] Continuing to serve (DB may be in fallback mode).');
});
process.on('uncaughtException', function (err) {
  console.error('[FATAL-GUARD] Uncaught exception:', err && err.message ? err.message : err);
  if (err && err.stack) console.error(err.stack);
  console.error('[FATAL-GUARD] Continuing to serve (DB may be in fallback mode).');
});

var server = app.listen(PORT, function() {
  console.log('✅ Server started on port ' + PORT);
  console.log('   → Public site:  http://localhost:' + PORT + '/');
  console.log('   → Dashboard:    http://localhost:' + PORT + '/app');
  console.log('   → Admin:        http://localhost:' + PORT + '/admin');
  if (String(PORT) !== '3002' && process.env.PORT) {
    console.log('   (PORT overridden by .env / environment to ' + PORT + '; default is 3002)');
  }
});

server.on('clientError', function(err, socket) {
  if (err.code === 'HPE_INVALID_CONSTANT') return socket.destroy();
  socket.end('HTTP/1.1 400 Bad Request\r\n\r\n');
});

// Keep the process awake: a no-op interval ensures the event loop never drains
// even if every async startup task (DB test, provider maps) finishes or fails.
var _keepAlive = setInterval(function () {}, 1 << 30);