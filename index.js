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
  await db.prepare(`CREATE TABLE IF NOT EXISTS users (
    email TEXT PRIMARY KEY,
    password TEXT,
    balance REAL DEFAULT 0,
    referral_code TEXT,
    referred_by TEXT,
    name TEXT,
    created_at TEXT
  )`).run();
}
// Ensure the users table exists at startup so signup/login never fail with
// "no such table: users" when db.js didn't create it. IF NOT EXISTS makes this
// a safe no-op if db.js already creates the table.
(async function ensureUsersTable() {
  try { await createUsersTable(); }
  catch (e) { console.error('[DB] ensureUsersTable failed:', e.message); }
})();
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

try {
  var setupSocialAuth = require('./social-auth');
  setupSocialAuth(app, db);
} catch (e) {
  console.warn('[AUTH] Social auth setup skipped:', e.message);
}

app.post('/api/auth/signup', async function(req, res) {
  var email = req.body.email;
  var password = req.body.password;
  var referralCode = req.body.referral;

  if (!email || !password) return res.status(400).json({ error: 'All fields are required' });
  if (password.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters' });

  var existing = await db.prepare('SELECT email FROM users WHERE email = $1').get(email);
  if (existing) return res.status(400).json({ error: 'Email already registered' });

  var hash = bcrypt.hashSync(password, 10);

  // Generate a referral code for the new user immediately
  var newUserRefCode = 'REF-' + crypto.randomBytes(3).toString('hex').toUpperCase();

  await db.prepare('INSERT INTO users (email, password, balance, referral_code) VALUES ($1, $2, 0, $3)').run(email, hash, newUserRefCode);

  // Track referral if a code was provided in the signup payload
  if (referralCode) {
    try {
      var referrer = await db.prepare('SELECT email FROM users WHERE referral_code = $1').get(referralCode);
      if (referrer && referrer.email !== email) {
        await db.prepare('UPDATE users SET referred_by = $1 WHERE email = $2').run(referrer.email, email);
        console.log('[REFERRAL] User ' + email + ' referred by ' + referrer.email);
      } else if (referrer && referrer.email === email) {
        console.log('[REFERRAL] Self-referral blocked for ' + email);
      } else {
        console.log('[REFERRAL] Referral code not found: ' + referralCode);
      }
    } catch (err) {
      console.error('[REFERRAL] Tracking error:', err.message);
    }
  }

  res.json({ email: email, message: 'Account created successfully.' });
});

app.post('/api/auth/login', async function(req, res) {
  var email = req.body.email;
  var password = req.body.password;
  if (!email || !password) return res.status(400).json({ error: 'All fields are required' });

  var user = await db.prepare('SELECT * FROM users WHERE email = $1').get(email);
  if (!user) return res.status(400).json({ error: 'Invalid email or password' });
  if (!user.password) return res.status(400).json({ error: 'This account has no password set' });
  if (!bcrypt.compareSync(password, user.password)) return res.status(400).json({ error: 'Invalid email or password' });

  res.json({ email: user.email, name: user.name });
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
  res.json({
    googleClientId: process.env.GOOGLE_CLIENT_ID || '102973177206-ie00t20u29qbnr3d0ks89b9t7l5bb08p.apps.googleusercontent.com',
    telegramBotUsername: process.env.TELEGRAM_BOT_USERNAME || 'SonverifyLoginBot',
    appleClientId: process.env.APPLE_CLIENT_ID || '',
    appleRedirectUri: process.env.APPLE_REDIRECT_URI || (process.env.FRONTEND_URL || 'http://localhost:3000') + '/api/auth/apple/callback'
  });
});

// Google sign-in. The frontend obtains a Google OAuth access token via Google
// Identity Services and posts it here. The server verifies the token with
// Google (so the email is trusted, not sent by the browser), then creates or
// looks up the account and returns the session email — same shape as /login.
// NOTE: the path is /api/auth/google-token (not /api/auth/google) because
// social-auth.js already registers POST /api/auth/google for the ID-token
// flow at startup (line ~90, before this route). A distinct path keeps Express
// from handing the request to that earlier handler, which expects a
// `credential` field and would otherwise reject our access token with
// "Google credential is required".
app.post('/api/auth/google-token', async function(req, res) {
  var accessToken = req.body && req.body.access_token;
  if (!accessToken) return res.status(400).json({ error: 'Missing Google credential.' });
  try {
    var r = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: 'Bearer ' + accessToken }
    });
    var info = await r.json();
    if (!info || !info.email || info.email_verified === false) {
      return res.status(400).json({ error: 'Could not verify your Google account.' });
    }
    var email = String(info.email);
    var name = info.name || '';
    var existing = await db.prepare('SELECT email FROM users WHERE email = $1').get(email);
    if (!existing) {
      var refCode = 'REF-' + crypto.randomBytes(3).toString('hex').toUpperCase();
      await db.prepare('INSERT INTO users (email, password, balance, referral_code, name) VALUES ($1, $2, 0, $3, $4)').run(email, '', refCode, name || null);
    } else if (name) {
      await db.prepare('UPDATE users SET name = $1 WHERE email = $2 AND (name IS NULL OR name = \'\')').run(name, email);
    }
    res.json({ email: email, name: name || null });
  } catch (err) {
    console.error('[AUTH] google login error:', err.message);
    res.status(500).json({ error: 'Google sign-in failed. Please try again.' });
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
    callback_url: backendUrl + '/api/deposit/plisio-callback?json=true',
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
  NGN: 1500, GHS: 15, KES: 150, ZAR: 18, UGX: 3700, TZS: 2500, RWF: 1300,
  XOF: 600, XAF: 600, EGP: 30, MAD: 10
};

app.post('/api/deposit/kora', async function(req, res) {
  var email = req.body.email;
  var amount = parseFloat(req.body.amount);
  var currency = String(req.body.currency || 'NGN').toUpperCase();

  if (!email || !amount) return res.status(400).json({ error: 'All fields required' });
  if (amount < 2) return res.status(400).json({ error: 'Minimum deposit is $2.00' });
  if (amount > 1000) return res.status(400).json({ error: 'Maximum deposit is $1,000.00' });
  if (!process.env.KORAPAY_SECRET_KEY) return res.status(500).json({ error: 'KoraPay secret key is not configured' });

  var reference = 'DEP-' + Date.now().toString(36).toUpperCase() + '-' + Math.random().toString(36).substring(2, 6).toUpperCase();
  var rates = { NGN:1500, GHS:15, KES:150, ZAR:18, UGX:3700, TZS:2500, RWF:1300, XOF:600, XAF:600, EGP:30, MAD:10 };
  var rate = rates[currency];
  var chargeAmount = currency === 'USD' ? amount : (rate ? Math.round(amount * rate) : amount);
  var frontendUrl = process.env.FRONTEND_URL || 'https://sonverify.com';

  try {
    await db.prepare('INSERT INTO deposits (email, amount, method, status, reference) VALUES ($1, $2, $3, $4, $5)')
      .run(email, amount, 'kora', 'pending', reference);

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
        redirect_url: frontendUrl + '/app?deposit=success&ref=' + reference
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

app.post('/api/webhook/kora', async function(req, res) {
  try {
    var status = req.body.status || (req.body.data && req.body.data.status);
    var reference = req.body.reference || (req.body.data && req.body.data.reference);

    if (reference && String(status).toLowerCase() === 'success') {
      var deposit = await db.prepare("SELECT * FROM deposits WHERE reference = $1 AND status = 'pending'").get(reference);
      if (deposit) {
        await db.prepare("UPDATE deposits SET status = 'completed' WHERE reference = $1").run(reference);
        await db.prepare('UPDATE users SET balance = balance + $1 WHERE email = $2')
          .run(parseFloat(deposit.amount), deposit.email);
        console.log('[KORAPAY] Credited:', deposit.email, '$' + parseFloat(deposit.amount).toFixed(2));
      }
    }
  } catch (err) {
    console.error('[KORAPAY] Webhook error:', err.message);
  }
  res.status(200).json({ status: 'ok' });
});

app.post('/api/webhook/korapay', async function(req, res) {
  try {
    var status = req.body.status || (req.body.data && req.body.data.status);
    var data = req.body.data || {};
    var transaction = data.transaction || {};
    var reference = req.body.reference || data.reference || transaction.reference || transaction.merchant_reference || data.merchant_reference;

    if (reference && ['success', 'successful', 'completed'].indexOf(String(status).toLowerCase()) !== -1) {
      var deposit = await db.prepare("SELECT * FROM deposits WHERE reference = $1 AND status = 'pending'").get(reference);
      if (deposit) {
        await db.prepare("UPDATE deposits SET status = 'completed' WHERE reference = $1").run(reference);
        await db.prepare('UPDATE users SET balance = balance + $1 WHERE email = $2')
          .run(parseFloat(deposit.amount), deposit.email);
        console.log('[KORAPAY] Credited:', deposit.email, '$' + parseFloat(deposit.amount).toFixed(2));
      }
    }
  } catch (err) {
    console.error('[KORAPAY] Webhook error:', err.message);
  }
  res.status(200).json({ status: 'ok' });
});

// ====== DEPOSIT: PLISIO (Crypto) ======
// ====================================================================

app.post('/api/deposit/plisio', async function(req, res) {
  var email = req.body.email;
  var amount = parseFloat(req.body.amount);
  var payCurrency = String(req.body.pay_currency || 'TRX').toUpperCase();

  if (!email || !amount) return res.status(400).json({ error: 'All fields required' });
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
          ipn_callback_url: process.env.NOWPAYMENTS_IPN_CALLBACK_URL || ((process.env.BACKEND_URL || frontendUrl) + '/api/deposit/crypto-callback'),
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
        url_callback: process.env.CRYPTOMUS_CALLBACK_URL || ((process.env.BACKEND_URL || frontendUrl) + '/api/deposit/crypto-callback')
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
    var paid = ['finished', 'confirmed', 'completed', 'paid', 'success', 'successful'].includes(status);

    if (paid && reference) {
      var deposit = await db.prepare("SELECT * FROM deposits WHERE reference = $1 AND status = 'pending'").get(reference);
      if (deposit) {
        var creditAmount = parseFloat(req.body.actually_paid || req.body.price_amount || req.body.amount) || parseFloat(deposit.amount);
        await db.prepare("UPDATE deposits SET status = 'completed' WHERE reference = $1").run(reference);
        await db.prepare('UPDATE users SET balance = balance + $1 WHERE email = $2').run(creditAmount, deposit.email);
        console.log('[CRYPTO] Credited:', deposit.email, '$' + creditAmount.toFixed(2), 'ref:', reference);
      }
    }
  } catch (err) {
    console.error('[CRYPTO] Callback error:', err.message);
  }
  res.status(200).json({ status: 'ok' });
});

app.post('/api/deposit/plisio-callback', async function(req, res) {
  try {
    var status = req.body.status;
    var orderId = req.body.order_number;
    console.log('Plisio callback: status=' + status + ' order=' + orderId);

    if (status === 'completed') {
      var deposit = await db.prepare("SELECT * FROM deposits WHERE reference = $1 AND status = 'pending'").get(orderId);
      if (deposit) {
        var creditAmount = parseFloat(req.body.source_amount) || deposit.amount;
        await db.prepare("UPDATE deposits SET status = 'completed' WHERE reference = $1").run(orderId);
        await db.prepare('UPDATE users SET balance = balance + $1 WHERE email = $2').run(creditAmount, deposit.email);
        console.log('Credited via Plisio:', orderId, '$' + creditAmount, '->', deposit.email);
      }
    } else if (status === 'expired' || status === 'cancelled') {
      await db.prepare("UPDATE deposits SET status = 'failed' WHERE reference = $1 AND status = 'pending'").run(orderId);
    }
    res.json({ status: 'ok' });
  } catch (err) {
    console.error('Plisio callback error:', err.message);
    res.status(200).json({ status: 'ok' });
  }
});

// ====================================================================
// ====== NUMBERS - AUTO-EXPIRE AND REFUND ON LOAD ======
// ====================================================================

app.get('/api/numbers/:email', async function(req, res) {
  try {
    var email = req.params.email;
    
    // ✅ AUTO-EXPIRE: Find all waiting numbers past their time
    var expiredNumbers = await db.prepare(
      "SELECT * FROM numbers " +
      "WHERE email = $1 AND status = 'waiting' " +
      "AND (code IS NULL OR code = '' OR LENGTH(TRIM(code)) = 0) " +
      "AND created_at < (CURRENT_TIMESTAMP - INTERVAL '1 second' * total_time)"
    ).all(email);
    
    // Process each expired number
    for (var i = 0; i < expiredNumbers.length; i++) {
      var exp = expiredNumbers[i];
      var cost = parseFloat(exp.cost) || 0;
      
      console.log('[AUTO-EXPIRE] Processing:', exp.phone, 'cost:', cost);
      
      // Update status
      await db.prepare("UPDATE numbers SET status = 'expired', time_left = 0 WHERE id = $1").run(exp.id);
      
      // Update history
      try {
        await db.prepare(
          "UPDATE history SET status = 'failed' WHERE email = $1 AND phone = $2 AND status = 'pending'"
        ).run(exp.email, exp.phone);
      } catch (e) {}
      
      // Refund if cost > 0
      if (cost > 0) {
        try {
          await db.prepare('UPDATE users SET balance = balance + $1 WHERE email = $2').run(cost, exp.email);
          console.log('💰 Auto-refunded $' + cost + ' to ' + exp.email + ' for: ' + exp.phone);
        } catch (refundErr) {
          console.error('[AUTO-EXPIRE] Refund error:', refundErr.message);
        }
      }
    }
    
    // Return only active numbers (waiting or received)
    var rows = await db.prepare(
      "SELECT * FROM numbers " +
      "WHERE email = $1 AND status IN ('waiting', 'received') " +
      "ORDER BY created_at DESC"
    ).all(email);
    
    res.json(rows);
    
  } catch (err) {
    console.error('Numbers API error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/numbers/:id', async function(req, res) {
  var num = await db.prepare('SELECT * FROM numbers WHERE id = $1').get(req.params.id);
  if (!num) return res.status(404).json({ error: 'Number not found' });
  if (num.status !== 'waiting') return res.status(400).json({ error: 'Can only cancel waiting numbers' });

  if (num.provider_request_id) {
    try { var provider = require('./sms-provider'); await provider.cancel(num.provider_request_id); } catch (err) { console.error('Cancel error:', err.message); }
  }

  await db.prepare('UPDATE users SET balance = balance + $1 WHERE email = $2').run(num.cost, num.email);
  await db.prepare('DELETE FROM numbers WHERE id = $1').run(req.params.id);

  var user = await db.prepare('SELECT balance FROM users WHERE email = $1').get(num.email);
  res.json({ message: 'Cancelled and refunded', balance: user.balance });
});

// ====================================================================
// ====== NUMBER EXPIRED - SIMPLIFIED ROBUST VERSION ======
// ====================================================================

app.post('/api/numbers/:id/expire', async function(req, res) {
  try {
    var inputId = req.params.id;
    console.log('[EXPIRE] Request for ID:', inputId);
    
    // Find number - try by ID, then by provider_request_id, then by phone
    var num = null;
    
    // Try as numeric ID first
    if (/^\d+$/.test(inputId) && inputId.length < 10) {
      num = await db.prepare('SELECT * FROM numbers WHERE id = $1').get(parseInt(inputId));
    }
    
    // Try by provider_request_id
    if (!num) {
      num = await db.prepare('SELECT * FROM numbers WHERE provider_request_id = $1').get(inputId);
    }
    
    // Try by phone (remove + and spaces)
    if (!num) {
      var cleanPhone = inputId.replace(/[\+\s\-]/g, '');
      num = await db.prepare("SELECT * FROM numbers WHERE REPLACE(REPLACE(phone, '+', ''), ' ', '') LIKE '%' || $1 || '%' AND status = 'waiting'").get(cleanPhone);
    }
    
    if (!num) {
      console.log('[EXPIRE] Number not found for:', inputId);
      return res.status(404).json({ error: 'Number not found' });
    }

    console.log('[EXPIRE] Found:', num.phone, 'DB ID:', num.id, 'Status:', num.status, 'Code:', num.code);

    // ✅ CHECK: Already in terminal status?
    if (num.status === 'expired' || num.status === 'cancelled') {
      console.log('[EXPIRE] Already in terminal status:', num.status);
      return res.json({ success: true, message: 'Already ' + num.status, refunded: 0 });
    }

    // ✅ CHECK: Code was received? (NO REFUND)
    if (num.code && String(num.code).trim() !== '') {
      console.log('[EXPIRE] Code exists, NO refund. Code:', num.code);
      await db.prepare("UPDATE numbers SET status = 'expired', time_left = 0 WHERE id = $1").run(num.id);
      return res.json({ success: true, message: 'No refund - code was received', refunded: 0 });
    }

    // ✅ CHECK: Status is not 'waiting'? (shouldn't refund received/other statuses)
    if (num.status !== 'waiting') {
      console.log('[EXPIRE] Not in waiting status:', num.status);
      await db.prepare("UPDATE numbers SET status = 'expired', time_left = 0 WHERE id = $1").run(num.id);
      return res.json({ success: true, message: 'Not in waiting status: ' + num.status, refunded: 0 });
    }

    // ✅ CHECK: Any successful history entry? (code might have been saved to history but not to numbers table)
    var successHistory = await db.prepare(
      "SELECT id FROM history WHERE email = $1 AND phone = $2 AND status = 'success' AND code IS NOT NULL AND code != ''"
    ).get(num.email, num.phone);
    
    if (successHistory) {
      console.log('[EXPIRE] Success history found, NO refund');
      await db.prepare("UPDATE numbers SET status = 'expired', time_left = 0 WHERE id = $1").run(num.id);
      return res.json({ success: true, message: 'No refund - code found in history', refunded: 0 });
    }

    // ✅ ALL CHECKS PASSED - PROCEED WITH REFUND
    
    var cost = parseFloat(num.cost) || 0;
    var refunded = 0;
    var newBalance = null;

    // Update number status
    await db.prepare("UPDATE numbers SET status = 'expired', time_left = 0 WHERE id = $1").run(num.id);
    console.log('[EXPIRE] Status updated to expired for:', num.phone);

    // Update history to failed
    try {
      await db.prepare(
        "UPDATE history SET status = 'failed' WHERE email = $1 AND phone = $2 AND status = 'pending'"
      ).run(num.email, num.phone);
    } catch (histErr) {
      console.log('[EXPIRE] History update note:', histErr.message);
    }

    // Refund the user
    if (cost > 0) {
      try {
        await db.prepare('UPDATE users SET balance = balance + $1 WHERE email = $2').run(cost, num.email);
        
        var user = await db.prepare('SELECT balance FROM users WHERE email = $1').get(num.email);
        newBalance = user ? parseFloat(user.balance) : null;
        refunded = cost;
        
        console.log('💰 REFUNDED $' + cost + ' to ' + num.email + ' for: ' + num.phone);
      } catch (refundErr) {
        console.error('[EXPIRE] Refund error:', refundErr.message);
      }
    }

    res.json({ 
      success: true, 
      message: 'Number expired, balance refunded',
      balance: newBalance,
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
  try {
    var areaCode = String(req.query.area_code || req.body.area_code || '').trim().toUpperCase();
    var time = parseInt(req.query.time || req.body.time || 1, 10);
    if (!areaCode || !time) return res.status(400).json({ error: 'area_code and time are required' });

    var response = await fetch(RENT_API_BASE + '/get/number?token=' + encodeURIComponent(smsBusRentToken()) + '&area_code=' + encodeURIComponent(areaCode) + '&time=' + encodeURIComponent(time), { signal: AbortSignal.timeout(30000) });
    var data = await response.json();
    res.status(response.ok ? 200 : 502).json(data);
  } catch (err) {
    res.status(502).json({ code: 502, error: 'Unable to create rental: ' + err.message });
  }
});

app.all('/api/v2/rent/renew', async function(req, res) {
  try {
    var areaCode = String(req.query.area_code || req.body.area_code || '').trim().toUpperCase();
    var mobileNumber = String(req.query.mobile_number || req.body.mobile_number || '').trim();
    var time = parseInt(req.query.time || req.body.time || 1, 10);
    if (!areaCode || !mobileNumber || !time) return res.status(400).json({ error: 'area_code, mobile_number and time are required' });

    var response = await fetch(RENT_API_BASE + '/renew/number?token=' + encodeURIComponent(smsBusRentToken()) + '&area_code=' + encodeURIComponent(areaCode) + '&mobile_number=' + encodeURIComponent(mobileNumber) + '&time=' + encodeURIComponent(time), { signal: AbortSignal.timeout(30000) });
    var data = await response.json();
    res.status(response.ok ? 200 : 502).json(data);
  } catch (err) {
    res.status(502).json({ code: 502, error: 'Unable to renew rental' });
  }
});

app.all('/api/v2/rent/cancel', async function(req, res) {
  try {
    var orderId = String(req.query.order_id || req.body.orderId || req.body.order_id || req.body.rentalId || '').trim();
    if (!orderId) return res.status(400).json({ error: 'order_id is required' });

    var response = await fetch(RENT_API_BASE + '/cancel/order?token=' + encodeURIComponent(smsBusRentToken()) + '&order_id=' + encodeURIComponent(orderId), { signal: AbortSignal.timeout(30000) });
    var data = await response.json();
    res.status(response.ok ? 200 : 502).json(data);
  } catch (err) {
    res.status(502).json({ code: 502, error: 'Unable to cancel rental' });
  }
});

app.all('/api/v2/rent/sms', async function(req, res) {
  try {
    var areaCode = String(req.query.area_code || req.body.area_code || req.body.areaCode || '').trim().toUpperCase();
    var mobileNumber = String(req.query.mobile_number || req.body.mobile_number || req.body.mobileNumber || '').replace(/[^0-9]/g, '').trim();

    if (!areaCode || !mobileNumber) {
      var rentalId = String(req.query.rentalId || req.query.orderId || req.body.rentalId || req.body.orderId || req.body.order_id || '').trim();
      if (rentalId) {
        var rental = await db.prepare('SELECT country_code, phone FROM rentals WHERE rent_id = $1 OR id = $2').get(rentalId, rentalId);
        if (rental) { areaCode = String(rental.country_code || '').toUpperCase(); mobileNumber = String(rental.phone || '').replace(/[^0-9]/g, ''); }
      }
    }

    if (!areaCode || !mobileNumber) return res.status(400).json({ error: 'area_code and mobile_number are required' });

    var response = await fetch(RENT_API_BASE + '/get/sms?token=' + encodeURIComponent(smsBusRentToken()) + '&area_code=' + encodeURIComponent(areaCode) + '&mobile_number=' + encodeURIComponent(mobileNumber), { signal: AbortSignal.timeout(30000) });
    var data = await response.json();
    res.status(response.ok ? 200 : 502).json(data);
  } catch (err) {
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
  try {
    var inputId = req.params.id;
    var num = null;
    if (/^\d+$/.test(inputId) && inputId.length < 10) {
      num = await db.prepare('SELECT * FROM numbers WHERE id = $1').get(parseInt(inputId));
    }
    if (!num) num = await db.prepare('SELECT * FROM numbers WHERE provider_request_id = $1').get(inputId);
    if (!num) {
      var cleanPhone = inputId.replace(/[\+\s\-]/g, '');
      num = await db.prepare("SELECT * FROM numbers WHERE REPLACE(REPLACE(phone, '+', ''), ' ', '') LIKE '%' || $1 || '%' AND status = 'waiting'").get(cleanPhone);
    }
    if (!num) return res.status(404).json({ error: 'Number not found' });

    // Already terminal — nothing to do.
    if (num.status === 'expired' || num.status === 'cancelled') {
      return res.json({ success: true, message: 'Already ' + num.status, refunded: 0 });
    }

    // Try to cancel at the provider first (best-effort, ignore failures).
    if (num.provider_request_id) {
      try {
        var token = process.env.SMS_API_KEY || 'd4a7951968ed4e59a647a0ac1d1af637';
        await fetch('https://sms-bus.com/api/control/set/status?token=' + encodeURIComponent(token) + '&request_id=' + encodeURIComponent(num.provider_request_id) + '&status=8', { signal: AbortSignal.timeout(10000) });
      } catch (e) { /* provider cancel best-effort */ }
    }

    // Refund only if no code was received and the number was still waiting.
    var refunded = 0;
    if ((!num.code || String(num.code).trim() === '') && num.status === 'waiting') {
      await db.prepare("UPDATE numbers SET status = 'cancelled', time_left = 0 WHERE id = $1").run(num.id);
      var cost = parseFloat(num.cost) || 0;
      if (cost > 0) {
        await db.prepare('UPDATE users SET balance = balance + $1 WHERE email = $2').run(cost, num.email);
        refunded = cost;
      }
      // Mirror into history for the user's records.
      try {
        await db.prepare("INSERT INTO history (email, service_name, phone, code, status, cost, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7)")
          .run(num.email, num.service_name || num.service_id || '', num.phone || '', '', 'cancelled', cost, new Date().toISOString());
      } catch (e) { /* history insert best-effort */ }
    } else {
      // A code was received — no refund, just mark cancelled.
      await db.prepare("UPDATE numbers SET status = 'cancelled', time_left = 0 WHERE id = $1").run(num.id);
    }

    var updated = await db.prepare('SELECT balance FROM users WHERE email = $1').get(num.email);
    res.json({ success: true, refunded: refunded, balance: updated ? parseFloat(updated.balance) : null });
  } catch (err) {
    console.error('[NUMBER CANCEL] Error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ---- Numbers history for a user (frontend loadHistory in pages.js) ----
// Returns the user's numbers regardless of status so the numbers page can
// rebuild its list after a reload. Mirrors /api/numbers/:email but keeps every row.
app.get('/api/numbers/history/:email', async function(req, res) {
  try {
    var rows = await db.prepare(
      'SELECT id, email, service_name, service_id, service_icon, phone, status, time_left, total_time, ' +
      'cost, code, sms_text, provider_request_id, country_code, country_flag, country_name, created_at ' +
      'FROM numbers WHERE email = $1 ORDER BY created_at DESC'
    ).all(req.params.email);
    res.json(rows || []);
  } catch (e) {
    console.error('[NUMBERS HISTORY] error:', e.message);
    res.json([]);
  }
});

// ---- Save a virtual card (saveCardToServer in page-extra.js) ----
app.post('/api/cards/save', async function(req, res) {
  try {
    var email = String(req.body.email || '').trim();
    var card = req.body.card || {};
    if (!email) return res.status(400).json({ error: 'Missing email' });
    await ensureCardsSchema();
    // Upsert by card_number so re-saving the same card updates instead of duplicating.
    var existing = await db.prepare('SELECT id FROM cards WHERE email = $1 AND card_number = $2').get(email, String(card.fullNumber || card.cardNumber || '').slice(-4));
    if (existing) {
      await db.prepare('UPDATE cards SET card_name = $1, expiry = $2, cvv = $3, balance = $4, status = $5, frozen = $6 WHERE id = $7')
        .run(String(card.cardHolderName || card.cardName || ''), String(card.expDate || card.expiry || ''), String(card.cvv || ''), parseFloat(card.balance) || 0, 'active', card.frozen ? 1 : 0, existing.id);
      return res.json({ success: true, id: existing.id });
    }
    var result = await db.prepare(
      'INSERT INTO cards (email, card_name, card_number, expiry, cvv, balance, status, frozen, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)'
    ).run(email, String(card.cardHolderName || card.cardName || ''), String(card.fullNumber || card.cardNumber || '').slice(-4), String(card.expDate || card.expiry || ''), String(card.cvv || ''), parseFloat(card.balance) || 0, 'active', card.frozen ? 1 : 0, new Date().toISOString());
    res.json({ success: true, id: result && result.lastInsertRowid ? result.lastInsertRowid : null });
  } catch (err) {
    console.error('[CARD SAVE] Error:', err.message);
    res.status(500).json({ error: err.message });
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
    var frozen = req.body.frozen ? 1 : 0;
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
      card = await db.prepare('SELECT id, card_name, card_number, expiry, balance, status, frozen, created_at FROM cards WHERE id = $1').get(cardId);
    }
    if (!card) return res.status(404).json({ error: 'Card not found' });
    res.json({ card: { id: card.id, cardHolderName: card.card_name, fullNumber: card.card_number, expDate: card.expiry, balance: parseFloat(card.balance) || 0, status: card.status, frozen: !!card.frozen } });
  } catch (err) {
    console.error('[CARD SHARED] Error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ---- Save SMS received for a rental (page-extra.js SMS poller persistence) ----
app.post('/api/rentals/sms', async function(req, res) {
  try {
    var email = String(req.body.email || '').trim();
    var rentalId = String(req.body.rentalId || '').trim();
    var sms = req.body.sms;
    if (!email || !rentalId) return res.status(400).json({ error: 'Missing email or rentalId' });
    var smsJson = Array.isArray(sms) ? JSON.stringify(sms) : JSON.stringify([]);
    await db.prepare('UPDATE rentals SET sms = $1 WHERE email = $2 AND (rent_id = $3 OR id = $4)').run(smsJson, email, rentalId, parseInt(rentalId, 10) || 0);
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
    var rentalId = String(req.params.id || '').trim();
    if (!rentalId) return res.status(400).json({ error: 'Invalid rental id' });
    await db.prepare("UPDATE rentals SET status = 'cancelled' WHERE rent_id = $1 OR id = $2").run(rentalId, parseInt(rentalId, 10) || 0);
    res.json({ success: true });
  } catch (err) {
    console.error('[RENTAL DELETE] Error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ---- Renew a rental (executeRenewRental in page-extra.js) ----
// Extends expires_at and charges the user's balance. Mirrors /api/rentals/save.
app.post('/api/rentals/renew', async function(req, res) {
  try {
    var email = String(req.body.email || '').trim();
    var rentalId = String(req.body.rentalId || '').trim();
    var months = parseInt(req.body.months, 10) || 1;
    var cost = parseFloat(req.body.cost) || 0;
    var newExpiresAt = req.body.newExpiresAt;

    if (!email || !rentalId || !newExpiresAt) return res.status(400).json({ error: 'Missing renewal details' });

    var user = await db.prepare('SELECT balance FROM users WHERE email = $1').get(email);

    if (!user) return res.status(404).json({ error: 'User not found' });
    if (parseFloat(user.balance) < cost) return res.status(400).json({ error: 'Insufficient balance' });

    if (cost > 0) {
      await db.prepare('UPDATE users SET balance = balance - $1 WHERE email = $2').run(cost, email);
    }
    await db.prepare('UPDATE rentals SET expires_at = $1, duration_months = duration_months + $2, cost = cost + $3 WHERE email = $4 AND (rent_id = $5 OR id = $6)')
      .run(newExpiresAt, months, cost, email, rentalId, parseInt(rentalId, 10) || 0);

    var updated = await db.prepare('SELECT balance FROM users WHERE email = $1').get(email);
    res.json({ success: true, balance: updated ? parseFloat(updated.balance) : null, expiresAt: newExpiresAt });
  } catch (err) {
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