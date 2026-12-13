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

const countries = [
  { code: 'us', name: 'United States', flag: '🇺🇸', prefix: '+1', basePrice: 2.90 },
  { code: 'gb', name: 'United Kingdom', flag: '🇬🇧', prefix: '+44', basePrice: 0.65 },
  { code: 'de', name: 'Germany', flag: '🇩🇪', prefix: '+49', basePrice: 0.60 },
  { code: 'fr', name: 'France', flag: '🇫🇷', prefix: '+33', basePrice: 0.55 },
  { code: 'ca', name: 'Canada', flag: '🇨🇦', prefix: '+1', basePrice: 0.60 },
  { code: 'au', name: 'Australia', flag: '🇦🇺', prefix: '+61', basePrice: 0.70 },
  { code: 'it', name: 'Italy', flag: '🇮🇹', prefix: '+39', basePrice: 0.50 },
  { code: 'es', name: 'Spain', flag: '🇪🇸', prefix: '+34', basePrice: 0.50 },
  { code: 'sa', name: 'Saudi Arabia', flag: '🇸🇦', prefix: '+966', basePrice: 0.50 },
  { code: 'ae', name: 'United Arab Emirates', flag: '🇦🇪', prefix: '+971', basePrice: 0.50 },
  { code: 'il', name: 'Israel', flag: '🇮🇱', prefix: '+972', basePrice: 0.50 },
  { code: 'ps', name: 'Palestine', flag: '🇵🇸', prefix: '+970', basePrice: 0.50 },
  { code: 'tr', name: 'Turkey', flag: '🇹🇷', prefix: '+90', basePrice: 0.50 },
  { code: 'qa', name: 'Qatar', flag: '🇶🇦', prefix: '+974', basePrice: 0.50 },
  { code: 'jp', name: 'Japan', flag: '🇯🇵', prefix: '+81', basePrice: 0.50 },
  { code: 'mg', name: 'Madagascar', flag: '🇲🇬', prefix: '+261', basePrice: 0.50 },
  { code: 'at', name: 'Austria', flag: '🇦🇹', prefix: '+43', basePrice: 0.50 },
  { code: 'ng', name: 'Nigeria', flag: '🇳🇬', prefix: '+234', basePrice: 0.50 },
  { code: 'lt', name: 'Lithuania', flag: '🇱🇹', prefix: '+370', basePrice: 0.50 },
  { code: 'eg', name: 'Egypt', flag: '🇪🇬', prefix: '+20', basePrice: 0.50 },
  { code: 'ie', name: 'Ireland', flag: '🇮🇪', prefix: '+353', basePrice: 0.50 },
  { code: 'ci', name: 'Ivory Coast', flag: '🇨🇮', prefix: '+225', basePrice: 0.50 },
  { code: 'sg', name: 'Singapore', flag: '🇸🇬', prefix: '+65', basePrice: 0.50 },
  { code: 'ee', name: 'Estonia', flag: '🇪🇪', prefix: '+372', basePrice: 0.50 },
  { code: 'vn', name: 'Vietnam', flag: '🇻🇳', prefix: '+84', basePrice: 0.50 },
  { code: 'ro', name: 'Romania', flag: '🇷🇴', prefix: '+40', basePrice: 0.50 },
  { code: 'th', name: 'Thailand', flag: '🇹🇭', prefix: '+66', basePrice: 0.50 },
  { code: 'in', name: 'India', flag: '🇮🇳', prefix: '+91', basePrice: 0.50 },
  { code: 'ru', name: 'Russia', flag: '🇷🇺', prefix: '+7', basePrice: 0.50 },
  { code: 'co', name: 'Colombia', flag: '🇨🇴', prefix: '+57', basePrice: 0.50 },
  { code: 'rs', name: 'Serbia', flag: '🇷🇸', prefix: '+381', basePrice: 0.50 },
  { code: 'ua', name: 'Ukraine', flag: '🇺🇦', prefix: '+380', basePrice: 0.50 },
  { code: 'cy', name: 'Cyprus', flag: '🇨🇾', prefix: '+357', basePrice: 0.50 },
  { code: 'lv', name: 'Latvia', flag: '🇱🇻', prefix: '+371', basePrice: 0.50 },
  { code: 'my', name: 'Malaysia', flag: '🇲🇾', prefix: '+60', basePrice: 0.50 },
  { code: 'bo', name: 'Bolivia', flag: '🇧🇴', prefix: '+591', basePrice: 0.50 },
  { code: 'id', name: 'Indonesia', flag: '🇮🇩', prefix: '+62', basePrice: 0.50 },
  { code: 'pa', name: 'Panama', flag: '🇵🇦', prefix: '+507', basePrice: 0.50 },
  { code: 'ph', name: 'Philippines', flag: '🇵🇭', prefix: '+63', basePrice: 0.50 },
  { code: 'dk', name: 'Denmark', flag: '🇩🇰', prefix: '+45', basePrice: 0.50 },
  { code: 'ge', name: 'Georgia', flag: '🇬🇪', prefix: '+995', basePrice: 0.50 },
  { code: 'cm', name: 'Cameroon', flag: '🇨🇲', prefix: '+237', basePrice: 0.50 },
  { code: 'bj', name: 'Benin', flag: '🇧🇯', prefix: '+229', basePrice: 0.50 },
  { code: 'nz', name: 'New Zealand', flag: '🇳🇿', prefix: '+64', basePrice: 0.50 },
  { code: 'ni', name: 'Nicaragua', flag: '🇳🇮', prefix: '+505', basePrice: 0.50 },
  { code: 'kh', name: 'Cambodia', flag: '🇰🇭', prefix: '+855', basePrice: 0.50 },
  { code: 'mx', name: 'Mexico', flag: '🇲🇽', prefix: '+52', basePrice: 0.50 },
  { code: 'kz', name: 'Kazakhstan', flag: '🇰🇿', prefix: '+7', basePrice: 0.50 },
  { code: 'af', name: 'Afghanistan', flag: '🇦🇫', prefix: '+93', basePrice: 0.50 },
  { code: 'al', name: 'Albania', flag: '🇦🇱', prefix: '+355', basePrice: 0.50 },
  { code: 'dz', name: 'Algeria', flag: '🇩🇿', prefix: '+213', basePrice: 0.50 },
  { code: 'ao', name: 'Angola', flag: '🇦🇴', prefix: '+244', basePrice: 0.50 },
  { code: 'ar', name: 'Argentina', flag: '🇦🇷', prefix: '+54', basePrice: 0.50 },
  { code: 'am', name: 'Armenia', flag: '🇦🇲', prefix: '+374', basePrice: 0.50 },
  { code: 'la', name: 'Laos', flag: '🇱🇦', prefix: '+856', basePrice: 0.50 },
  { code: 'bd', name: 'Bangladesh', flag: '🇧🇩', prefix: '+880', basePrice: 0.50 },
  { code: 'za', name: 'South Africa', flag: '🇿🇦', prefix: '+27', basePrice: 0.50 },
  { code: 'ma', name: 'Morocco', flag: '🇲🇦', prefix: '+212', basePrice: 0.50 },
  { code: 'mm', name: 'Myanmar', flag: '🇲🇲', prefix: '+95', basePrice: 0.50 },
  { code: 'tj', name: 'Tajikistan', flag: '🇹🇯', prefix: '+992', basePrice: 0.50 },
  { code: 'az', name: 'Azerbaijan', flag: '🇦🇿', prefix: '+994', basePrice: 0.50 },
  { code: 'bh', name: 'Bahrain', flag: '🇧🇭', prefix: '+973', basePrice: 0.50 },
  { code: 'nl', name: 'Netherlands', flag: '🇳🇱', prefix: '+31', basePrice: 0.50 },
  { code: 'by', name: 'Belarus', flag: '🇧🇾', prefix: '+375', basePrice: 0.50 },
  { code: 'bw', name: 'Botswana', flag: '🇧🇼', prefix: '+267', basePrice: 0.50 },
  { code: 'br', name: 'Brazil', flag: '🇧🇷', prefix: '+55', basePrice: 0.50 },
  { code: 'bg', name: 'Bulgaria', flag: '🇧🇬', prefix: '+359', basePrice: 0.50 },
  { code: 'ke', name: 'Kenya', flag: '🇰🇪', prefix: '+254', basePrice: 0.50 },
  { code: 'tz', name: 'Tanzania', flag: '🇹🇿', prefix: '+255', basePrice: 0.50 },
  { code: 'kg', name: 'Kyrgyzstan', flag: '🇰🇬', prefix: '+996', basePrice: 0.50 },
  { code: 'pl', name: 'Poland', flag: '🇵🇱', prefix: '+48', basePrice: 0.50 }
];

function generatePhone(prefix) {
  return prefix + ' ' + Math.floor(Math.random() * 900 + 100) + ' ' + Math.floor(Math.random() * 900 + 100) + ' ' + Math.floor(Math.random() * 9000 + 1000);
}

const app = express();
app.disable('etag'); // Prevent ETag/304 so caches can never serve stale admin/user HTML.
app.use(cors());
app.use(express.json());
// Serve static assets and HTML from the public/ subdirectory, where the
// project's css/, js/, assets/ and *.html files live. We expose only the
// public folder (never the root, which holds index.js, db.js and the DB).
app.use('/css', express.static(path.join(__dirname, 'public', 'css')));
app.use('/js', express.static(path.join(__dirname, 'public', 'js')));
app.use('/assets', express.static(path.join(__dirname, 'public', 'assets')));

// ====================================================================
// ====== AUTH ======
// ====================================================================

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

app.post('/api/auth/forgot-password', function(req, res) {
  if (!req.body.email) return res.status(400).json({ error: 'Email is required' });
  res.json({ message: 'If an account with that email exists, a password reset link has been sent.' });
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
      Object.keys(cryptomusPayload).forEach(function(k) { if (cryptomusPayload[k] === undefined) delete cryptomusPayload[k]; });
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

// ====== LIVE NUMBER REQUEST (used by purchase modal) ======
app.post('/api/numbers/request', async function(req, res) {
  try {
    var email = req.body.email;
    var serviceName = String(req.body.serviceName || '').trim();
    var serviceId = String(req.body.serviceId || '').trim();
    var countryCode = String(req.body.countryCode || '').toLowerCase().trim();
    var cost = parseFloat(req.body.cost) || 0;

    if (!email || !serviceName || !countryCode) return res.status(400).json({ error:'Missing purchase details' });

    var user = await db.prepare('SELECT balance FROM users WHERE email = $1').get(email);
    if (!user) return res.status(404).json({ error:'User not found' });
    if (parseFloat(user.balance) < cost) return res.status(400).json({ error:'Insufficient balance' });

    var provider = require('./sms-provider');
    var countryId = provider.getCountryCode(countryCode);
    var projectId = (serviceId.indexOf('custom-') === 0 || serviceId === 'any-other' || serviceId === 'any' || serviceId === 'all') ? '330' : provider.getServiceCode(serviceName, serviceId);
    if (!countryId) return res.status(400).json({ error:'Country is not supported by the SMS provider' });
    if (!projectId) return res.status(400).json({ error:'Service is not supported by the SMS provider' });

    if (!projectId) return res.status(400).json({ error:'Service is not supported by the SMS provider' });
    var result = await provider.getNumber(projectId, countryId);
    if (!result.success) return res.status(400).json({ error:result.error || 'No number available' });

    await db.prepare('UPDATE users SET balance = balance - $1 WHERE email = $2').run(cost, email);
    var createdAt = new Date().toISOString();

    await db.prepare(
      'INSERT INTO numbers (email, provider_request_id, phone, service_name, service_id, cost, status, created_at, total_time, time_left) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)'
    ).run(email, result.requestId, result.phone, serviceName, serviceId, cost, 'waiting', createdAt, 300, 300);

    await db.prepare(
      "INSERT INTO history (email, service_name, phone, code, status, cost) VALUES ($1, $2, $3, NULL, 'pending', $4)"
    ).run(email, serviceName, result.phone, cost);

    var updated = await db.prepare('SELECT balance FROM users WHERE email = $1').get(email);
    res.json({ success:true, id:result.requestId, phone:result.phone, balance:parseFloat(updated.balance), serviceName:serviceName, countryCode:countryCode });
  } catch (err) {
    console.error('[NUMBER REQUEST] Error:', err.message);
    res.status(500).json({ error:err.message });
  }
});

// ====================================================================
// ====== NUMBERS SAVE (for SMS-Bus proxy purchases) ======
// ====================================================================

app.post('/api/numbers/save', async function(req, res) {
  try {
    var email = req.body.email;
    var activationId = req.body.activationId;
    var phone = req.body.phone;
    var serviceName = req.body.serviceName;
    var serviceId = req.body.serviceId;
    var serviceIcon = req.body.serviceIcon || null;
    var countryCode = req.body.countryCode || null;
    var countryFlag = req.body.countryFlag || null;
    var countryName = req.body.countryName || null;
    var cost = parseFloat(req.body.cost) || 0;
    var status = req.body.status || 'waiting';
    var createdAt = req.body.createdAt;
    var totalTime = req.body.totalTime || 300;

    if (!email || !activationId || !phone) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    var user = await db.prepare('SELECT balance FROM users WHERE email = $1').get(email);
    if (!user) return res.status(404).json({ error: 'User not found' });
    if (parseFloat(user.balance) < cost) return res.status(400).json({ error: 'Insufficient balance' });

        // Deduct balance
    await db.prepare('UPDATE users SET balance = balance - $1 WHERE email = $2').run(cost, email);

    // Try full insert, fall back to basic if columns missing
    try {
      await db.prepare(
        'INSERT INTO numbers (email, provider_request_id, phone, service_name, service_id, service_icon, country_code, country_flag, country_name, cost, status, created_at, total_time, time_left, code, sms_text) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, NULL, NULL)'
      ).run(email, activationId, phone, serviceName, serviceId, serviceIcon || null, countryCode || null, countryFlag || null, countryName || null, cost, status, createdAt, totalTime, totalTime);
    } catch (colErr) {
      console.log('[DB] Using basic insert:', colErr.message);
      await db.prepare(
        'INSERT INTO numbers (email, provider_request_id, phone, service_name, service_id, cost, status, created_at, total_time, time_left) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)'
      ).run(email, activationId, phone, serviceName, serviceId, cost, status, createdAt, totalTime, totalTime);
    }

    // Add to history
    await db.prepare(
      "INSERT INTO history (email, service_name, phone, code, status, cost) VALUES ($1, $2, $3, NULL, 'pending', $4)"
    ).run(email, serviceName, phone, cost);

    var updatedUser = await db.prepare('SELECT balance FROM users WHERE email = $1').get(email);
    res.json({ success: true, balance: parseFloat(updatedUser.balance) });

  } catch (err) {
    console.error('Save number error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ====================================================================
// ====== HISTORY - WITH DEDUPLICATION ======
// ====================================================================

app.get('/api/history/:email', async function(req, res) {
  try {
    var email = req.params.email;

    // ✅ FIX: Use a subquery to get only the LATEST entry per phone number
    // This prevents duplicate entries for the same phone.
    // NOTE: $1 appears twice (subquery + outer WHERE). The SQLite fallback
    // expands each $1 to a separate ? placeholder, so we must pass email twice.
    var rows = await db.prepare(`
      SELECT h.* FROM history h
      INNER JOIN (
        SELECT phone, MAX(created_at) as max_date
        FROM history
        WHERE email = $1
        GROUP BY phone
      ) latest ON h.phone = latest.phone AND h.created_at = latest.max_date
      WHERE h.email = $1
      ORDER BY h.created_at DESC
      LIMIT 100
    `).all(email, email);

    // ✅ Additional client-side safety: if code exists, force status to 'success'
    var cleaned = rows.map(function(row) {
      if (row.code && row.status !== 'success') {
        row.status = 'success';
      }
      return row;
    });

    res.json(cleaned);
  } catch (err) {
    console.error('History error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ====================================================================
// ====== DEPOSITS HISTORY ======
// ====================================================================

app.get('/api/deposits/:email', async function(req, res) {
  var rows = await db.prepare('SELECT * FROM deposits WHERE email = $1 ORDER BY created_at DESC').all(req.params.email);
  res.json(rows);
});

// ====================================================================
// ====== USER RENTALS HISTORY ======
// ====================================================================
app.post('/api/rentals/save', async function(req, res) {
  try {
    var email = req.body.email;
    var rentId = String(req.body.rentId || req.body.smsFetchId || req.body.order_id || '').trim();
    var phone = String(req.body.phone || '').trim();
    var cost = parseFloat(req.body.cost) || 0;
    if (!email || !rentId || !phone) return res.status(400).json({ error: 'Missing rental details' });

    var user = await db.prepare('SELECT balance FROM users WHERE email = $1').get(email);
    if (!user) return res.status(404).json({ error: 'User not found' });
    if (parseFloat(user.balance) < cost) return res.status(400).json({ error: 'Insufficient balance' });

    await db.prepare('UPDATE users SET balance = balance - $1 WHERE email = $2').run(cost, email);

    var expiresAt = req.body.expiresAt || new Date(Date.now() + (parseInt(req.body.durationMonths,10)||1) * 30 * 24 * 3600000).toISOString();
    var createdAt = req.body.createdAt || new Date().toISOString();

    await db.prepare(
      'INSERT INTO rentals (email, rent_id, phone, dialing_code, plan_name, duration_months, provider_cost, cost, status, expires_at, country_code, country_flag, country_name, created_at, sms_fetch_id, sms) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)'
    ).run(email, rentId, phone, String(req.body.dialingCode || ''), req.body.planName || '1 Month', parseInt(req.body.durationMonths,10)||1, parseFloat(req.body.providerCost)||0, cost, 'active', expiresAt, req.body.countryCode || req.body.areaCode || '', req.body.countryFlag || '', req.body.countryName || '', createdAt, rentId, '[]');

    var updated = await db.prepare('SELECT balance FROM users WHERE email = $1').get(email);
    res.json({ success: true, balance: updated ? parseFloat(updated.balance) : null, rentId: rentId });
  } catch (err) {
    console.error('[RENT SAVE] Error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/rentals/:email', async function(req, res) {
  try {
    var rows = await db.prepare(
      'SELECT id, rent_id, sms_fetch_id, phone, dialing_code, plan_name, duration_months, provider_cost, cost, ' +
      'country_code, country_flag, country_name, status, expires_at, created_at, sms ' +
      'FROM rentals WHERE email = $1 ORDER BY created_at DESC'
    ).all(req.params.email);
    var mapped = (rows || []).map(function(r) {
      var sms = [];
      try { sms = r.sms ? (typeof r.sms === 'string' ? JSON.parse(r.sms) : r.sms) : []; } catch(e) { sms = []; }
      return {
        id: r.id,
        rentId: r.rent_id,
        smsFetchId: r.sms_fetch_id || r.rent_id,
        phone: r.phone,
        dialingCode: r.dialing_code,
        planName: r.plan_name,
        durationMonths: r.duration_months,
        providerCost: parseFloat(r.provider_cost)||0,
        cost: parseFloat(r.cost)||0,
        countryCode: r.country_code,
        countryFlag: r.country_flag,
        countryName: r.country_name,
        status: r.status,
        expiresAt: r.expires_at,
        createdAt: r.created_at,
        sms: sms
      };
    });
    res.json(mapped);
  } catch (e) {
    console.error('[RENTALS] user list error:', e.message);
    res.json([]);
  }
});

// ====================================================================
// ====== USER CARDS HISTORY ======
// ====================================================================
app.get('/api/cards/:email', async function(req, res) {
  try {
    var rows = await db.prepare(
      'SELECT id, card_name, card_number, expiry, balance, status, frozen, created_at ' +
      'FROM cards WHERE email = $1 ORDER BY created_at DESC'
    ).all(req.params.email);
    res.json(rows || []);
  } catch (e) {
    console.error('[CARDS] user list error:', e.message);
    res.json([]);
  }
});

// ====================================================================
// ====== DEPOSIT STATUS CHECK (frontend polling) ======
// ====================================================================

app.get('/api/deposit/status/:reference', async function(req, res) {
  try {
    var deposit = await db.prepare('SELECT * FROM deposits WHERE reference = $1').get(req.params.reference);
    if (!deposit) return res.status(404).json({ error: 'Deposit not found' });
    res.json({
      status: deposit.status,
      amount: parseFloat(deposit.amount),
      method: deposit.method
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ====================================================================
// ====== REFERRAL SYSTEM ======
// ====================================================================

app.get('/api/referral/code/:email', async function(req, res) {
  var user = await db.prepare('SELECT referral_code FROM users WHERE email = $1').get(req.params.email);
  if (!user) return res.status(404).json({ error: 'User not found' });

  var code = user.referral_code;
  if (!code) {
    code = 'REF-' + crypto.randomBytes(3).toString('hex').toUpperCase();
    await db.prepare('UPDATE users SET referral_code = $1 WHERE email = $2').run(code, req.params.email);
  }

  var frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3002';
  res.json({ code: code, link: frontendUrl + '/?ref=' + code });
});

app.post('/api/referral/track', async function(req, res) {
  var referrerEmail = req.body.referrerEmail;
  var referredEmail = req.body.referredEmail;
  if (!referrerEmail || !referredEmail) return res.status(400).json({ error: 'Missing data' });
  if (referrerEmail === referredEmail) return res.status(400).json({ error: 'Cannot refer yourself' });

  var existingRef = await db.prepare('SELECT referred_by FROM users WHERE email = $1').get(referredEmail);
  if (existingRef && existingRef.referred_by) {
    return res.json({ message: 'Already tracked' });
  }

  await db.prepare('UPDATE users SET referred_by = $1 WHERE email = $2').run(referrerEmail, referredEmail);
  res.json({ success: true });
});

app.get('/api/referral/stats/:email', async function(req, res) {
  var email = req.params.email;

  var countResult = await db.prepare('SELECT COUNT(*) as total FROM users WHERE referred_by = $1').get(email);
  var totalReferrals = countResult ? countResult.total : 0;

  var historyResult = await db.prepare(
    "SELECT COALESCE(SUM(cost), 0) as total_spent FROM history WHERE email IN (SELECT email FROM users WHERE referred_by = $1) AND status = 'success'"
  ).get(email);
  var totalEarnings = historyResult ? (parseFloat(historyResult.total_spent) * 0.10) : 0;

  var referredUsers = await db.prepare('SELECT email, created_at FROM users WHERE referred_by = $1 ORDER BY created_at DESC').all(email);

  res.json({
    totalReferrals: totalReferrals,
    totalEarnings: totalEarnings.toFixed(2),
    list: referredUsers
  });
});

// ====================================================================
// ====== WITHDRAWAL REQUEST ======
// ====================================================================

app.post('/api/withdraw', async function(req, res) {
  try {
    var email = req.body.email;
    var method = req.body.method;
    var address = req.body.address;
    var amount = parseFloat(req.body.amount);

    if (!email || !method || !address || !amount) {
      return res.status(400).json({ error: 'All fields are required' });
    }
    if (amount < 1) {
      return res.status(400).json({ error: 'Minimum withdrawal is $1.00' });
    }

    // Calculate available commissions
    var historyResult = await db.prepare(
      "SELECT COALESCE(SUM(cost), 0) as total_spent FROM history WHERE email IN (SELECT email FROM users WHERE referred_by = $1) AND status = 'success'"
    ).get(email);
    var totalCommissions = historyResult ? (parseFloat(historyResult.total_spent) * 0.10) : 0;

    // Subtract already-withdrawn amounts
    var withdrawnResult = await db.prepare("SELECT COALESCE(SUM(amount), 0) as total FROM withdrawals WHERE email = $1 AND status != 'rejected'").get(email);
    var alreadyWithdrawn = withdrawnResult ? parseFloat(withdrawnResult.total) : 0;
    var available = totalCommissions - alreadyWithdrawn;

    if (amount > available) {
      return res.status(400).json({ error: 'Insufficient commission balance. Available: $' + available.toFixed(2) });
    }

    await db.prepare("INSERT INTO withdrawals (email, method, address, amount, status) VALUES ($1, $2, $3, $4, 'pending')").run(email, method, address, amount);

    res.json({ success: true, message: 'Withdrawal request submitted' });
  } catch (err) {
    console.error('Withdrawal error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ====================================================================
// ====== ADMIN AUTH ======
// ====================================================================

var ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'SonVerify2025';
console.log('Admin password is set.');

app.post('/api/admin/login', function(req, res) {
  if (req.body.password === ADMIN_PASSWORD) {
    res.json({ success: true });
  } else {
    res.status(401).json({ error: 'Invalid admin password' });
  }
});

function requireAdmin(req, res, next) {
  var token = req.headers['authorization'];
  if (!token || token !== 'Bearer admin-' + ADMIN_PASSWORD) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  next();
}

// Ensure notifications table exists in Postgres/fallback before alert queries.
async function ensureNotificationsSchema() {
  try {
    await db.prepare("CREATE TABLE IF NOT EXISTS notifications (id SERIAL PRIMARY KEY, title TEXT, message TEXT, type TEXT, active INTEGER DEFAULT 1, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)").run();
  } catch (e) {}
}

// ===== URGENT ALERTS (admin + user) =====
// All DB access uses the app's async SQLite-style shim: db.prepare(sql).all(...)/.get(...)/.run(...)
// with $1,$2 placeholders (auto-converted to ? for the local fallback DB).
// --- Public: any logged-in user fetches the latest active urgent alert(s) ---
app.get('/api/notifications/active', async function(req, res) {
  try {
    await ensureNotificationsSchema();
    var rows = await db.prepare(
      "SELECT id, title, message, type, created_at FROM notifications " +
      "WHERE active = 1 ORDER BY created_at DESC LIMIT 10"
    ).all();
    res.json({ alerts: rows || [] });
  } catch (e) {
    console.error('[NOTIFICATIONS] active error:', e.message);
    res.json({ alerts: [] });
  }
});

// --- Admin: list ALL alerts (active + inactive) ---
app.get('/api/admin/alerts', requireAdmin, async function(req, res) {
  try {
    await ensureNotificationsSchema();
    var rows = await db.prepare(
      "SELECT id, title, message, type, active, created_at FROM notifications " +
      "ORDER BY created_at DESC LIMIT 200"
    ).all();
    res.json({ alerts: rows || [] });
  } catch (e) {
    console.error('[ADMIN ALERTS] list error:', e.message);
    res.status(500).json({ error: 'Failed to load alerts' });
  }
});

// --- Admin: create + broadcast a new urgent alert to all users ---
app.post('/api/admin/alerts', requireAdmin, async function(req, res) {
  try {
    await ensureNotificationsSchema();
    var title = (req.body && req.body.title ? String(req.body.title) : '').trim();
    var message = (req.body && req.body.message ? String(req.body.message) : '').trim();
    var type = (req.body && req.body.type ? String(req.body.type) : 'urgent').trim();
    if (!title && !message) return res.status(400).json({ error: 'Title or message is required' });
    if (!title) title = 'Urgent Alert';
    var allowedTypes = ['urgent', 'info', 'warning', 'success'];
    if (allowedTypes.indexOf(type) === -1) type = 'urgent';

    await db.prepare(
      "INSERT INTO notifications (title, message, type, active) VALUES ($1, $2, $3, 1)"
    ).run(title, message, type);
    // Retrieve the id of the row we just inserted (RETURNING isn't used for fallback safety).
    var row = await db.prepare("SELECT MAX(id) AS id FROM notifications").get();
    var newId = row ? row.id : null;
    console.log('[ADMIN ALERTS] broadcast id=' + newId + ' title="' + title + '"');
    res.json({ ok: true, id: newId, message: 'Alert broadcast to all users' });
  } catch (e) {
    console.error('[ADMIN ALERTS] create error:', e.message);
    res.status(500).json({ error: 'Failed to broadcast alert' });
  }
});

// --- Admin: deactivate (dismiss) an alert so users no longer see it ---
app.post('/api/admin/alerts/:id/deactivate', requireAdmin, async function(req, res) {
  try {
    var id = parseInt(req.params.id, 10);
    if (!id) return res.status(400).json({ error: 'Invalid id' });
    await db.prepare("UPDATE notifications SET active = 0 WHERE id = $1").run(id);
    console.log('[ADMIN ALERTS] deactivated id=' + id);
    res.json({ ok: true, message: 'Alert dismissed for all users' });
  } catch (e) {
    console.error('[ADMIN ALERTS] deactivate error:', e.message);
    res.status(500).json({ error: 'Failed to dismiss alert' });
  }
});

// --- Admin: delete an alert permanently ---
app.delete('/api/admin/alerts/:id', requireAdmin, async function(req, res) {
  try {
    var id = parseInt(req.params.id, 10);
    if (!id) return res.status(400).json({ error: 'Invalid id' });
    await db.prepare("DELETE FROM notifications WHERE id = $1").run(id);
    console.log('[ADMIN ALERTS] deleted id=' + id);
    res.json({ ok: true, message: 'Alert deleted' });
  } catch (e) {
    console.error('[ADMIN ALERTS] delete error:', e.message);
    res.status(500).json({ error: 'Failed to delete alert' });
  }
});

// ====================================================================
// ====== ADMIN: VIRTUAL CARDS (list + manual refill) =====
// ====================================================================

// Ensure the cards table has a data column for a refill audit note (idempotent).
// Kept simple: balance lives directly on the cards row; we just add an optional
// notes column for the admin refill reason if it is missing.
async function ensureCardsSchema() {
  if (!db || !db.prepare) return;
  try {
    await db.prepare('ALTER TABLE cards ADD COLUMN last_refill_amount REAL DEFAULT 0').run();
  } catch (e) { /* column already exists */ }
  try {
    await db.prepare('ALTER TABLE cards ADD COLUMN last_refill_at TEXT').run();
  } catch (e) { /* column already exists */ }
  try {
    await db.prepare('ALTER TABLE cards ADD COLUMN last_refill_note TEXT').run();
  } catch (e) { /* column already exists */ }
}

// --- Admin: list all virtual cards (paginated, optional email/status filter) ---
app.get('/api/admin/cards', requireAdmin, async function(req, res) {
  try {
    await ensureCardsSchema();
    var page = parseInt(req.query.page, 10) || 1;
    var limit = 20;
    var offset = (page - 1) * limit;
    var where = [];
    var params = [];
    if (req.query.email) { params.push('%' + String(req.query.email) + '%'); where.push('email LIKE $' + params.length); }
    if (req.query.status) { params.push(String(req.query.status)); where.push('status = $' + params.length); }
    var whereClause = where.length ? ('WHERE ' + where.join(' AND ')) : '';

    var countRow = await db.prepare('SELECT COUNT(*) AS total FROM cards ' + whereClause).get(...params);
    var total = countRow ? parseInt(countRow.total, 10) : 0;

    var rows = await db.prepare(
      'SELECT id, email, card_name, card_number, expiry, balance, status, frozen, created_at, ' +
      'last_refill_amount, last_refill_at, last_refill_note FROM cards ' +
      whereClause + ' ORDER BY created_at DESC LIMIT ' + limit + ' OFFSET ' + offset
    ).all(...params);

    // Join user balances for context.
    var byEmail = {};
    for (var i = 0; i < rows.length; i++) byEmail[rows[i].email] = null;
    var emails = Object.keys(byEmail);
    if (emails.length) {
      for (var j = 0; j < emails.length; j++) {
        try {
          var u = await db.prepare('SELECT balance FROM users WHERE email = $1').get(emails[j]);
          if (u) byEmail[emails[j]] = parseFloat(u.balance);
        } catch (e) {}
      }
    }
    var enriched = rows.map(function(r) {
      r.balance = parseFloat(r.balance) || 0;
      r.frozen = r.frozen ? 1 : 0;
      r.user_balance = (byEmail[r.email] !== null) ? byEmail[r.email] : null;
      r.last_refill_amount = r.last_refill_amount != null ? parseFloat(r.last_refill_amount) : null;
      return r;
    });

    res.json({ cards: enriched, total: total, pages: Math.max(1, Math.ceil(total / limit)), page: page });
  } catch (e) {
    console.error('[ADMIN CARDS] list error:', e.message);
    res.status(500).json({ error: 'Failed to load cards' });
  }
});

// --- Admin: get a single card's full detail (includes cvv for admin support) ---
app.get('/api/admin/cards/:id', requireAdmin, async function(req, res) {
  try {
    await ensureCardsSchema();
    var id = parseInt(req.params.id, 10);
    if (!id) return res.status(400).json({ error: 'Invalid id' });
    var row = await db.prepare(
      'SELECT id, email, card_name, card_number, expiry, cvv, balance, status, frozen, created_at, ' +
      'last_refill_amount, last_refill_at, last_refill_note FROM cards WHERE id = $1'
    ).get(id);
    if (!row) return res.status(404).json({ error: 'Card not found' });
    row.balance = parseFloat(row.balance) || 0;
    row.frozen = row.frozen ? 1 : 0;
    res.json({ card: row });
  } catch (e) {
    console.error('[ADMIN CARDS] detail error:', e.message);
    res.status(500).json({ error: 'Failed to load card' });
  }
});

// --- Admin: manually refill (top up) a virtual card's balance ---
// Body: { amount: number, note: string }
app.post('/api/admin/cards/:id/refill', requireAdmin, async function(req, res) {
  try {
    await ensureCardsSchema();
    var id = parseInt(req.params.id, 10);
    if (!id) return res.status(400).json({ error: 'Invalid id' });
    var amount = parseFloat(req.body && req.body.amount);
    if (!isFinite(amount) || amount === 0) {
      return res.status(400).json({ error: 'Amount must be a non-zero number (use negative to deduct)' });
    }
    var note = req.body && req.body.note ? String(req.body.note).trim().slice(0, 200) : '';
    var card = await db.prepare('SELECT id, email, balance, status, frozen FROM cards WHERE id = $1').get(id);
    if (!card) return res.status(404).json({ error: 'Card not found' });

    var newBalance = (parseFloat(card.balance) || 0) + amount;
    if (newBalance < 0) {
      return res.status(400).json({ error: 'Resulting balance cannot be negative (current $' + (parseFloat(card.balance) || 0).toFixed(2) + ')' });
    }

    await db.prepare(
      'UPDATE cards SET balance = $1, last_refill_amount = $2, last_refill_at = $3, last_refill_note = $4 WHERE id = $5'
    ).run(newBalance, amount, new Date().toISOString(), note, id);

    console.log('[ADMIN CARDS] refill id=' + id + ' amount=' + amount + ' newBalance=' + newBalance);
    res.json({ ok: true, cardId: id, amount: amount, newBalance: newBalance, message: 'Card balance updated' });
  } catch (e) {
    console.error('[ADMIN CARDS] refill error:', e.message);
    res.status(500).json({ error: 'Failed to refill card' });
  }
});

// --- Admin: freeze / unfreeze a virtual card ---
app.post('/api/admin/cards/:id/freeze', requireAdmin, async function(req, res) {
  try {
    var id = parseInt(req.params.id, 10);
    if (!id) return res.status(400).json({ error: 'Invalid id' });
    var frozen = req.body && req.body.frozen ? 1 : 0;
    await db.prepare('UPDATE cards SET frozen = $1 WHERE id = $2').run(frozen, id);
    res.json({ ok: true, frozen: frozen });
  } catch (e) {
    console.error('[ADMIN CARDS] freeze error:', e.message);
    res.status(500).json({ error: 'Failed to update card' });
  }
});

// ====================================================================
// ====== ADMIN: eSIM ACCOUNTS (list + manual data top-up) =====
// ====================================================================

// Ensure esim_accounts has a numeric data_balance_gb column (idempotent).
async function ensureEsimSchema() {
  if (!db || !db.prepare) return;
  try {
    await db.prepare('ALTER TABLE esim_accounts ADD COLUMN data_balance_gb REAL DEFAULT 0').run();
  } catch (e) { /* column already exists */ }
  try {
    await db.prepare('ALTER TABLE esim_accounts ADD COLUMN last_topup_gb REAL').run();
  } catch (e) { /* column already exists */ }
  try {
    await db.prepare('ALTER TABLE esim_accounts ADD COLUMN last_topup_at TEXT').run();
  } catch (e) { /* column already exists */ }
}

// --- Admin: list all eSIM accounts (paginated, optional email/status filter) ---
app.get('/api/admin/esim', requireAdmin, async function(req, res) {
  try {
    await ensureEsimSchema();
    var page = parseInt(req.query.page, 10) || 1;
    var limit = 20;
    var offset = (page - 1) * limit;
    var where = [];
    var params = [];
    if (req.query.email) { params.push('%' + String(req.query.email) + '%'); where.push('email LIKE $' + params.length); }
    if (req.query.status) { params.push(String(req.query.status)); where.push('status = $' + params.length); }
    var whereClause = where.length ? ('WHERE ' + where.join(' AND ')) : '';

    var countRow = await db.prepare('SELECT COUNT(*) AS total FROM esim_accounts ' + whereClause).get(...params);
    var total = countRow ? parseInt(countRow.total, 10) : 0;

    var rows = await db.prepare(
      'SELECT id, email, provider, phone, status, details, created_at, data_balance_gb, last_topup_gb, last_topup_at ' +
      'FROM esim_accounts ' + whereClause + ' ORDER BY created_at DESC LIMIT ' + limit + ' OFFSET ' + offset
    ).all(...params);

    var enriched = rows.map(function(r) {
      r.data_balance_gb = parseFloat(r.data_balance_gb) || 0;
      r.last_topup_gb = r.last_topup_gb != null ? parseFloat(r.last_topup_gb) : null;
      return r;
    });

    res.json({ esim: enriched, total: total, pages: Math.max(1, Math.ceil(total / limit)), page: page });
  } catch (e) {
    console.error('[ADMIN ESIM] list error:', e.message);
    res.status(500).json({ error: 'Failed to load eSIM accounts' });
  }
});

// --- Admin: get a single eSIM account detail ---
app.get('/api/admin/esim/:id', requireAdmin, async function(req, res) {
  try {
    await ensureEsimSchema();
    var id = parseInt(req.params.id, 10);
    if (!id) return res.status(400).json({ error: 'Invalid id' });
    var row = await db.prepare(
      'SELECT id, email, provider, phone, status, details, created_at, data_balance_gb, last_topup_gb, last_topup_at ' +
      'FROM esim_accounts WHERE id = $1'
    ).get(id);
    if (!row) return res.status(404).json({ error: 'eSIM not found' });
    row.data_balance_gb = parseFloat(row.data_balance_gb) || 0;
    row.last_topup_gb = row.last_topup_gb != null ? parseFloat(row.last_topup_gb) : null;
    res.json({ esim: row });
  } catch (e) {
    console.error('[ADMIN ESIM] detail error:', e.message);
    res.status(500).json({ error: 'Failed to load eSIM' });
  }
});

// --- Admin: manually top up eSIM data balance (in GB) ---
// Body: { gb: number, note: string }
app.post('/api/admin/esim/:id/refill', requireAdmin, async function(req, res) {
  try {
    await ensureEsimSchema();
    var id = parseInt(req.params.id, 10);
    if (!id) return res.status(400).json({ error: 'Invalid id' });
    var gb = parseFloat(req.body && req.body.gb);
    if (!isFinite(gb) || gb === 0) {
      return res.status(400).json({ error: 'Data amount must be a non-zero number in GB (use negative to deduct)' });
    }
    var sim = await db.prepare('SELECT id, email, data_balance_gb, status FROM esim_accounts WHERE id = $1').get(id);
    if (!sim) return res.status(404).json({ error: 'eSIM not found' });

    var newBalance = (parseFloat(sim.data_balance_gb) || 0) + gb;
    if (newBalance < 0) {
      return res.status(400).json({ error: 'Resulting data balance cannot be negative (current ' + (parseFloat(sim.data_balance_gb) || 0).toFixed(2) + ' GB)' });
    }

    await db.prepare(
      'UPDATE esim_accounts SET data_balance_gb = $1, last_topup_gb = $2, last_topup_at = $3 WHERE id = $4'
    ).run(newBalance, gb, new Date().toISOString(), id);

    console.log('[ADMIN ESIM] topup id=' + id + ' gb=' + gb + ' newBalance=' + newBalance + 'GB');
    res.json({ ok: true, esimId: id, addedGb: gb, newDataBalanceGb: newBalance, message: 'eSIM data balance updated' });
  } catch (e) {
    console.error('[ADMIN ESIM] topup error:', e.message);
    res.status(500).json({ error: 'Failed to top up eSIM balance' });
  }
});

// ====================================================================
// ====== ADMIN: DASHBOARD STATS ======
// ====================================================================

app.get('/api/admin/stats', requireAdmin, async function(req, res) {
  try {
    // Counts that may reference tables/columns that don't exist yet are guarded
    // individually so one missing table doesn't break the whole dashboard.
    var stats = {
      totalUsers: 0, totalBalance: 0, activeNumbers: 0,
      totalDeposits: 0, todayDeposits: 0, pendingWithdrawals: 0,
      activeRentals: 0, totalCommissions: 0, totalReferrals: 0,
      totalCards: 0, totalCardBalance: 0,
      totalEsim: 0, totalEsimDataGb: 0,
      totalGiftCards: 0, totalGiftValue: 0,
      totalImessage: 0
    };
    try { var r = await db.prepare('SELECT COUNT(*) AS c, COALESCE(SUM(balance),0) AS bal FROM users').get(); stats.totalUsers = parseInt(r.c,10)||0; stats.totalBalance = parseFloat(r.bal)||0; } catch(e){}
    try { var r = await db.prepare("SELECT COUNT(*) AS c FROM numbers WHERE status IN ('waiting','received')").get(); stats.activeNumbers = parseInt(r.c,10)||0; } catch(e){}
    try { var r = await db.prepare("SELECT COALESCE(SUM(amount),0) AS total, COALESCE(SUM(CASE WHEN date(created_at)=date('now') THEN amount ELSE 0 END),0) AS today FROM deposits WHERE status='completed'").get(); stats.totalDeposits = parseFloat(r.total)||0; stats.todayDeposits = parseFloat(r.today)||0; } catch(e){}
    try { var r = await db.prepare("SELECT COUNT(*) AS c FROM withdrawals WHERE status='pending'").get(); stats.pendingWithdrawals = parseInt(r.c,10)||0; } catch(e){}
    try { var r = await db.prepare("SELECT COUNT(*) AS c FROM rentals WHERE status='active'").get(); stats.activeRentals = parseInt(r.c,10)||0; } catch(e){}
    try { var r = await db.prepare('SELECT COUNT(*) AS c, COALESCE(SUM(amount),0) AS total FROM number_refunds').get(); stats.activeRentals = stats.activeRentals; stats.totalCommissions = parseFloat(r.total)||0; stats.totalReferrals = parseInt(r.c,10)||0; } catch(e){}
    try { await ensureCardsSchema(); var r = await db.prepare('SELECT COUNT(*) AS c, COALESCE(SUM(balance),0) AS bal FROM cards').get(); stats.totalCards = parseInt(r.c,10)||0; stats.totalCardBalance = parseFloat(r.bal)||0; } catch(e){}
    try { await ensureEsimSchema(); var r = await db.prepare('SELECT COUNT(*) AS c, COALESCE(SUM(data_balance_gb),0) AS bal FROM esim_accounts WHERE status=\'active\'').get(); stats.totalEsim = parseInt(r.c,10)||0; stats.totalEsimDataGb = parseFloat(r.bal)||0; } catch(e){}
    try { await ensureGiftSchema(); var r = await db.prepare('SELECT COUNT(*) AS c, COALESCE(SUM(amount),0) AS total FROM gift_cards').get(); stats.totalGiftCards = parseInt(r.c,10)||0; stats.totalGiftValue = parseFloat(r.total)||0; } catch(e){}
    try { var r = await db.prepare("SELECT COUNT(*) AS c FROM imessage_accounts WHERE status='active'").get(); stats.totalImessage = parseInt(r.c,10)||0; } catch(e){}
    res.json(stats);
  } catch (e) {
    console.error('[ADMIN STATS] error:', e.message);
    res.status(500).json({ error: 'Failed to load stats' });
  }
});

// --- Admin: list withdrawals (optionally filtered by status) ---
app.get('/api/admin/withdrawals', requireAdmin, async function(req, res) {
  try {
    var status = req.query.status || '';
    var page = parseInt(req.query.page, 10) || 1;
    var limit = parseInt(req.query.limit, 10) || 50;
    var offset = (page - 1) * limit;
    var where = ''; var params = [];
    if (status) { params.push(status); where = 'WHERE status = $' + params.length; }
    var countRow = await db.prepare('SELECT COUNT(*) AS total FROM withdrawals ' + where).get(...params);
    var total = countRow ? parseInt(countRow.total, 10) : 0;
    var rows = await db.prepare('SELECT id, email, method, address, amount, status, created_at FROM withdrawals ' + where + ' ORDER BY created_at DESC LIMIT ' + limit + ' OFFSET ' + offset).all(...params);
    res.json({ withdrawals: rows || [], total: total, pages: Math.max(1, Math.ceil(total / limit)), page: page });
  } catch (e) {
    console.error('[ADMIN WITHDRAWALS] error:', e.message);
    res.status(500).json({ error: 'Failed to load withdrawals' });
  }
});

// ====================================================================
// ====== ADMIN: GIFT CARDS (list + manual issue/refill) =====
// ====================================================================

// Idempotent schema for gift_cards (does not exist in db.js fallback yet).
async function ensureGiftSchema() {
  if (!db || !db.prepare) return;
  try { await db.prepare('ALTER TABLE gift_cards ADD COLUMN last_refill_amount REAL').run(); } catch(e){}
  try { await db.prepare('ALTER TABLE gift_cards ADD COLUMN last_refill_at TEXT').run(); } catch(e){}
  try { await db.prepare('ALTER TABLE gift_cards ADD COLUMN last_refill_note TEXT').run(); } catch(e){}
}

app.get('/api/admin/giftcards', requireAdmin, async function(req, res) {
  try {
    await ensureGiftSchema();
    var page = parseInt(req.query.page, 10) || 1;
    var limit = 20;
    var offset = (page - 1) * limit;
    var where = []; var params = [];
    if (req.query.email) { params.push('%' + String(req.query.email) + '%'); where.push('email LIKE $' + params.length); }
    if (req.query.status) { params.push(String(req.query.status)); where.push('status = $' + params.length); }
    var whereClause = where.length ? ('WHERE ' + where.join(' AND ')) : '';

    var countRow = await db.prepare('SELECT COUNT(*) AS total FROM gift_cards ' + whereClause).get(...params);
    var total = countRow ? parseInt(countRow.total, 10) : 0;
    var rows = await db.prepare(
      'SELECT id, email, recipient_email, card_type, country, amount, balance, status, code, created_at, last_refill_amount, last_refill_at, last_refill_note ' +
      'FROM gift_cards ' + whereClause + ' ORDER BY created_at DESC LIMIT ' + limit + ' OFFSET ' + offset
    ).all(...params);
    var enriched = (rows || []).map(function(r) {
      r.amount = parseFloat(r.amount) || 0;
      r.balance = parseFloat(r.balance) || 0;
      r.last_refill_amount = r.last_refill_amount != null ? parseFloat(r.last_refill_amount) : null;
      return r;
    });
    res.json({ giftCards: enriched, total: total, pages: Math.max(1, Math.ceil(total / limit)), page: page });
  } catch (e) {
    console.error('[ADMIN GIFTCARDS] list error:', e.message);
    res.status(500).json({ error: 'Failed to load gift cards' });
  }
});

app.get('/api/admin/giftcards/:id', requireAdmin, async function(req, res) {
  try {
    await ensureGiftSchema();
    var id = parseInt(req.params.id, 10);
    if (!id) return res.status(400).json({ error: 'Invalid id' });
    var row = await db.prepare(
      'SELECT id, email, recipient_email, card_type, country, amount, balance, status, code, created_at, last_refill_amount, last_refill_at, last_refill_note FROM gift_cards WHERE id = $1'
    ).get(id);
    if (!row) return res.status(404).json({ error: 'Gift card not found' });
    row.amount = parseFloat(row.amount) || 0;
    row.balance = parseFloat(row.balance) || 0;
    res.json({ giftCard: row });
  } catch (e) {
    console.error('[ADMIN GIFTCARDS] detail error:', e.message);
    res.status(500).json({ error: 'Failed to load gift card' });
  }
});

// Body: { amount, note } — manually top up (or deduct) a gift card balance.
app.post('/api/admin/giftcards/:id/refill', requireAdmin, async function(req, res) {
  try {
    await ensureGiftSchema();
    var id = parseInt(req.params.id, 10);
    if (!id) return res.status(400).json({ error: 'Invalid id' });
    var amount = parseFloat(req.body && req.body.amount);
    if (!isFinite(amount) || amount === 0) return res.status(400).json({ error: 'Amount must be a non-zero number (use negative to deduct)' });
    var note = req.body && req.body.note ? String(req.body.note).trim().slice(0, 200) : '';
    var gc = await db.prepare('SELECT id, balance FROM gift_cards WHERE id = $1').get(id);
    if (!gc) return res.status(404).json({ error: 'Gift card not found' });
    var newBalance = (parseFloat(gc.balance) || 0) + amount;
    if (newBalance < 0) return res.status(400).json({ error: 'Resulting balance cannot be negative' });
    await db.prepare('UPDATE gift_cards SET balance = $1, last_refill_amount = $2, last_refill_at = $3, last_refill_note = $4 WHERE id = $5')
      .run(newBalance, amount, new Date().toISOString(), note, id);
    console.log('[ADMIN GIFTCARDS] refill id=' + id + ' amount=' + amount + ' newBalance=' + newBalance);
    res.json({ ok: true, giftCardId: id, amount: amount, newBalance: newBalance, message: 'Gift card balance updated' });
  } catch (e) {
    console.error('[ADMIN GIFTCARDS] refill error:', e.message);
    res.status(500).json({ error: 'Failed to refill gift card' });
  }
});

// ====================================================================
// ====== ADMIN: iMESSAGE NUMBERS (list + detail + status) =====
// ====================================================================

app.get('/api/admin/imessage', requireAdmin, async function(req, res) {
  try {
    var page = parseInt(req.query.page, 10) || 1;
    var limit = 20;
    var offset = (page - 1) * limit;
    var where = []; var params = [];
    if (req.query.email) { params.push('%' + String(req.query.email) + '%'); where.push('email LIKE $' + params.length); }
    if (req.query.status) { params.push(String(req.query.status)); where.push('status = $' + params.length); }
    var whereClause = where.length ? ('WHERE ' + where.join(' AND ')) : '';

    var countRow = await db.prepare('SELECT COUNT(*) AS total FROM imessage_accounts ' + whereClause).get(...params);
    var total = countRow ? parseInt(countRow.total, 10) : 0;
    var rows = await db.prepare(
      'SELECT id, email, provider, email_address, status, details, created_at FROM imessage_accounts ' +
      whereClause + ' ORDER BY created_at DESC LIMIT ' + limit + ' OFFSET ' + offset
    ).all(...params);
    res.json({ imessage: rows || [], total: total, pages: Math.max(1, Math.ceil(total / limit)), page: page });
  } catch (e) {
    console.error('[ADMIN IMESSAGE] list error:', e.message);
    res.status(500).json({ error: 'Failed to load iMessage accounts' });
  }
});

app.get('/api/admin/imessage/:id', requireAdmin, async function(req, res) {
  try {
    var id = parseInt(req.params.id, 10);
    if (!id) return res.status(400).json({ error: 'Invalid id' });
    var row = await db.prepare('SELECT id, email, provider, email_address, password, status, details, created_at FROM imessage_accounts WHERE id = $1').get(id);
    if (!row) return res.status(404).json({ error: 'iMessage account not found' });
    res.json({ imessage: row });
  } catch (e) {
    console.error('[ADMIN IMESSAGE] detail error:', e.message);
    res.status(500).json({ error: 'Failed to load iMessage' });
  }
});

// Body: { status } — set active/removed (admin re-enable or disable).
app.post('/api/admin/imessage/:id/status', requireAdmin, async function(req, res) {
  try {
    var id = parseInt(req.params.id, 10);
    if (!id) return res.status(400).json({ error: 'Invalid id' });
    var status = String(req.body && req.body.status || '').trim();
    if (status !== 'active' && status !== 'removed') return res.status(400).json({ error: 'status must be active or removed' });
    await db.prepare('UPDATE imessage_accounts SET status = $1 WHERE id = $2').run(status, id);
    res.json({ ok: true, status: status });
  } catch (e) {
    console.error('[ADMIN IMESSAGE] status error:', e.message);
    res.status(500).json({ error: 'Failed to update iMessage' });
  }
});

// ====================================================================
// ====== ADMIN: USERS (list + detail + balance adjust) =====
// ====================================================================

app.get('/api/admin/users', requireAdmin, async function(req, res) {
  try {
    var page = parseInt(req.query.page, 10) || 1;
    var limit = 20;
    var offset = (page - 1) * limit;
    var where = []; var params = [];
    var search = req.query.search || '';
    if (search) {
      params.push('%' + search + '%'); where.push('email LIKE $' + params.length);
      params.push('%' + search + '%'); where.push('referral_code LIKE $' + params.length);
    }
    var whereClause = where.length ? ('WHERE ' + where.join(' OR ')) : '';

    var countRow = await db.prepare('SELECT COUNT(*) AS total FROM users ' + whereClause).get(...params);
    var total = countRow ? parseInt(countRow.total, 10) : 0;
    var rows = await db.prepare(
      'SELECT email, name, balance, referral_code, referred_by, created_at FROM users ' +
      whereClause + ' ORDER BY created_at DESC LIMIT ' + limit + ' OFFSET ' + offset
    ).all(...params);

    // Enrich each user with total_spent and referral_count (not stored columns).
    var enriched = [];
    for (var i = 0; i < rows.length; i++) {
      var u = rows[i];
      u.balance = parseFloat(u.balance) || 0;
      try { var s = await db.prepare("SELECT COALESCE(SUM(amount),0) AS s FROM deposits WHERE email=$1 AND status='completed'").get(u.email); u.total_spent = parseFloat(s.s) || 0; } catch(e){ u.total_spent = 0; }
      try { var rc = await db.prepare('SELECT COUNT(*) AS c FROM users WHERE referred_by=$1').get(u.email); u.referral_count = parseInt(rc.c,10)||0; } catch(e){ u.referral_count = 0; }
      enriched.push(u);
    }
    res.json({ users: enriched, total: total, pages: Math.max(1, Math.ceil(total / limit)), page: page });
  } catch (e) {
    console.error('[ADMIN USERS] list error:', e.message);
    res.status(500).json({ error: 'Failed to load users' });
  }
});

app.get('/api/admin/user/:email', requireAdmin, async function(req, res) {
  try {
    var email = req.params.email;
    var u = await db.prepare('SELECT email, name, balance, referral_code, referred_by, created_at FROM users WHERE email = $1').get(email);
    if (!u) return res.status(404).json({ error: 'User not found' });
    u.balance = parseFloat(u.balance) || 0;
    var stats = { totalDeposits: 0, totalWithdrawals: 0, totalSpent: 0, referralCount: 0, activeNumbers: 0, activeRentals: 0 };
    try { var r = await db.prepare("SELECT COALESCE(SUM(amount),0) AS s FROM deposits WHERE email=$1 AND status='completed'").get(email); stats.totalDeposits = parseFloat(r.s)||0; } catch(e){}
    try { var r = await db.prepare("SELECT COALESCE(SUM(amount),0) AS s FROM withdrawals WHERE email=$1 AND status='approved'").get(email); stats.totalWithdrawals = parseFloat(r.s)||0; } catch(e){}
    try { var r = await db.prepare("SELECT COALESCE(SUM(cost),0) AS s FROM numbers WHERE email=$1").get(email); stats.totalSpent = parseFloat(r.s)||0; } catch(e){}
    try { var r = await db.prepare('SELECT COUNT(*) AS c FROM users WHERE referred_by=$1').get(email); stats.referralCount = parseInt(r.c,10)||0; } catch(e){}
    try { var r = await db.prepare("SELECT COUNT(*) AS c FROM numbers WHERE email=$1 AND status IN ('waiting','received')").get(email); stats.activeNumbers = parseInt(r.c,10)||0; } catch(e){}
    try { var r = await db.prepare("SELECT COUNT(*) AS c FROM rentals WHERE email=$1 AND status='active'").get(email); stats.activeRentals = parseInt(r.c,10)||0; } catch(e){}
    var recent = [];
    try { recent = await db.prepare('SELECT id, email, amount, method, status, created_at FROM deposits WHERE email=$1 ORDER BY created_at DESC LIMIT 5').all(email); } catch(e){}
    res.json({ user: u, stats: stats, recentDeposits: recent || [] });
  } catch (e) {
    console.error('[ADMIN USER] detail error:', e.message);
    res.status(500).json({ error: 'Failed to load user' });
  }
});

// Body: { amount, reason } — credit/debit a user's balance (negative to debit).
app.post('/api/admin/user/:email/balance', requireAdmin, async function(req, res) {
  try {
    var email = req.params.email;
    var amount = parseFloat(req.body && req.body.amount);
    if (!isFinite(amount) || amount === 0) return res.status(400).json({ error: 'Amount must be a non-zero number (use negative to debit)' });
    var reason = req.body && req.body.reason ? String(req.body.reason).trim().slice(0, 200) : '';
    var u = await db.prepare('SELECT balance FROM users WHERE email = $1').get(email);
    if (!u) return res.status(404).json({ error: 'User not found' });
    var newBalance = (parseFloat(u.balance) || 0) + amount;
    if (newBalance < 0) return res.status(400).json({ error: 'Resulting balance cannot be negative' });
    await db.prepare('UPDATE users SET balance = $1 WHERE email = $2').run(newBalance, email);
    console.log('[ADMIN USER] balance adjust ' + email + ' ' + amount + ' -> ' + newBalance + ' (' + reason + ')');
    res.json({ ok: true, email: email, amount: amount, newBalance: newBalance, message: 'Balance updated' });
  } catch (e) {
    console.error('[ADMIN USER] balance error:', e.message);
    res.status(500).json({ error: 'Failed to update balance' });
  }
});

// ====================================================================
// ====== ADMIN: DEPOSITS (list) =====
// ====================================================================

app.get('/api/admin/deposits', requireAdmin, async function(req, res) {
  try {
    var page = parseInt(req.query.page, 10) || 1;
    var limit = 20;
    var offset = (page - 1) * limit;
    var where = []; var params = [];
    if (req.query.status) { params.push(String(req.query.status)); where.push('status = $' + params.length); }
    var whereClause = where.length ? ('WHERE ' + where.join(' AND ')) : '';
    var countRow = await db.prepare('SELECT COUNT(*) AS total FROM deposits ' + whereClause).get(...params);
    var total = countRow ? parseInt(countRow.total, 10) : 0;
    var rows = await db.prepare('SELECT id, email, amount, method, status, reference, pay_currency, created_at FROM deposits ' + whereClause + ' ORDER BY created_at DESC LIMIT ' + limit + ' OFFSET ' + offset).all(...params);
    var enriched = (rows || []).map(function(r){ r.amount = parseFloat(r.amount)||0; return r; });
    res.json({ deposits: enriched, total: total, pages: Math.max(1, Math.ceil(total / limit)), page: page });
  } catch (e) {
    console.error('[ADMIN DEPOSITS] error:', e.message);
    res.status(500).json({ error: 'Failed to load deposits' });
  }
});

// ====================================================================
// ====== ADMIN: NUMBERS / SMS ACTIVATIONS (list) =====
// ====================================================================

app.get('/api/admin/numbers', requireAdmin, async function(req, res) {
  try {
    var page = parseInt(req.query.page, 10) || 1;
    var limit = 20;
    var offset = (page - 1) * limit;
    var where = []; var params = [];
    if (req.query.status) { params.push(String(req.query.status)); where.push('status = $' + params.length); }
    var whereClause = where.length ? ('WHERE ' + where.join(' AND ')) : '';
    var countRow = await db.prepare('SELECT COUNT(*) AS total FROM numbers ' + whereClause).get(...params);
    var total = countRow ? parseInt(countRow.total, 10) : 0;
    var rows = await db.prepare('SELECT id, email, service_name, service_id, phone, status, code, sms_text, cost, country_name, country_flag, created_at FROM numbers ' + whereClause + ' ORDER BY created_at DESC LIMIT ' + limit + ' OFFSET ' + offset).all(...params);
    var enriched = (rows || []).map(function(r){ r.cost = parseFloat(r.cost)||0; return r; });
    res.json({ numbers: enriched, total: total, pages: Math.max(1, Math.ceil(total / limit)), page: page });
  } catch (e) {
    console.error('[ADMIN NUMBERS] error:', e.message);
    res.status(500).json({ error: 'Failed to load numbers' });
  }
});

// ====================================================================
// ====== ADMIN: REFERRALS (top referrers leaderboard) =====
// ====================================================================

app.get('/api/admin/referrals', requireAdmin, async function(req, res) {
  try {
    // Users who have at least one referred user, ranked by referral count.
    var rows = await db.prepare(
      "SELECT u.email, u.referral_code, u.created_at, " +
      "(SELECT COUNT(*) FROM users r WHERE r.referred_by = u.email) AS referral_count, " +
      "(SELECT COALESCE(SUM(r2.cost),0) FROM numbers r2 JOIN users ru ON r2.email = ru.email WHERE ru.referred_by = u.email) AS total_spent_by_referrals, " +
      "(SELECT COALESCE(SUM(amount),0) FROM number_refunds) AS commission_earned " +
      "FROM users u " +
      "WHERE (SELECT COUNT(*) FROM users r WHERE r.referred_by = u.email) > 0 " +
      "ORDER BY referral_count DESC LIMIT 100"
    ).all();
    var referrers = (rows || []).map(function(r){
      r.referral_count = parseInt(r.referral_count,10)||0;
      r.total_spent_by_referrals = parseFloat(r.total_spent_by_referrals)||0;
      r.commission_earned = parseFloat(r.commission_earned)||0;
      return r;
    });
    res.json({ referrers: referrers });
  } catch (e) {
    console.error('[ADMIN REFERRALS] error:', e.message);
    res.status(500).json({ error: 'Failed to load referrals' });
  }
});

// ====================================================================
// ====== ADMIN: WITHDRAWAL APPROVE/REJECT =====
// ====================================================================

// Body: { action: 'approve' | 'reject' }
app.post('/api/admin/withdrawal/:id', requireAdmin, async function(req, res) {
  try {
    var id = parseInt(req.params.id, 10);
    if (!id) return res.status(400).json({ error: 'Invalid id' });
    var action = String(req.body && req.body.action || '').trim();
    if (action !== 'approve' && action !== 'reject') return res.status(400).json({ error: 'action must be approve or reject' });

    var w = await db.prepare('SELECT id, email, amount, status FROM withdrawals WHERE id = $1').get(id);
    if (!w) return res.status(404).json({ error: 'Withdrawal not found' });
    if (w.status !== 'pending') return res.status(400).json({ error: 'Withdrawal is not pending (current: ' + w.status + ')' });

    var newStatus = action === 'approve' ? 'approved' : 'rejected';
    await db.prepare('UPDATE withdrawals SET status = $1 WHERE id = $2').run(newStatus, id);

    // If rejected, refund the user's balance.
    if (action === 'reject') {
      try { await db.prepare('UPDATE users SET balance = balance + $1 WHERE email = $2').run(parseFloat(w.amount) || 0, w.email); } catch(e){}
    }
    console.log('[ADMIN WITHDRAWAL] ' + id + ' ' + newStatus);
    res.json({ ok: true, id: id, status: newStatus, message: 'Withdrawal ' + newStatus });
  } catch (e) {
    console.error('[ADMIN WITHDRAWAL] action error:', e.message);
    res.status(500).json({ error: 'Failed to update withdrawal' });
  }
});

// ====================================================================
// ====== ADMIN: ALL RENTALS (ADD HERE) ======
// ====================================================================

app.get('/api/admin/rentals', requireAdmin, async function(req, res) {
  console.log('[ADMIN RENTALS] Route hit!');
  try {
    var status = req.query.status || '';
    var page = parseInt(req.query.page) || 1;
    var limit = 20;
    var offset = (page - 1) * limit;

    var whereClause = '';
    var params = [];

    if (status) {
      whereClause = "WHERE r.status = $1";
      params = [status];
    }

    var countQuery = 'SELECT COUNT(*) as total FROM rentals r ' + whereClause;
    var countResult = await db.prepare(countQuery).get(...params);

    var dataQuery = 'SELECT r.*, u.balance as user_balance FROM rentals r LEFT JOIN users u ON r.email = u.email ' +
                     whereClause + ' ORDER BY r.created_at DESC LIMIT ' + limit + ' OFFSET ' + offset;
    var rows = await db.prepare(dataQuery).all(...params);

    var enriched = rows.map(function(r) {
      var smsList = [];
      if (r.sms) {
        try {
          smsList = typeof r.sms === 'string' ? JSON.parse(r.sms) : r.sms;
        } catch(e) {
          smsList = [];
        }
      }
      return {
        id: r.id,
        rentId: r.rent_id,
        email: r.email,
        phone: r.phone,
        dialingCode: r.dialing_code,
        countryCode: r.country_code,
        countryFlag: r.country_flag,
        countryName: r.country_name,
        planId: r.plan_id,
        planName: r.plan_name,
        durationMonths: r.duration_months,
        providerCost: parseFloat(r.provider_cost) || 0,
        cost: parseFloat(r.cost) || 0,
        status: r.status,
        createdAt: r.created_at,
        expiresAt: r.expires_at,
        smsFetchId: r.sms_fetch_id,
        sms: smsList,
        smsCount: smsList.length
      };
    });

    console.log('[ADMIN RENTALS] Returning', enriched.length, 'rentals');
    res.json({
      rentals: enriched,
      total: parseInt(countResult.total),
      pages: Math.ceil(parseInt(countResult.total) / limit)
    });
  } catch (err) {
    console.error('[ADMIN RENTALS] Error:', err.message);
    res.status(500).json({ error: err.message });
  }
});


// ====================================================================
// ====== ADMIN: SINGLE RENTAL DETAIL ======
// ====================================================================

app.get('/api/admin/rental/:id', requireAdmin, async function(req, res) {
  try {
    // ✅ FIX: Query by database ID only (integer), not rent_id
    var rental = await db.prepare("SELECT * FROM rentals WHERE id = $1").get(req.params.id);
    if (!rental) return res.status(404).json({ error: 'Rental not found' });

    var smsList = [];
    if (rental.sms) {
      try { smsList = typeof rental.sms === 'string' ? JSON.parse(rental.sms) : rental.sms; } catch(e) {}
    }

    res.json({
      rental: {
        id: rental.id,               // Database ID
        rentId: rental.rent_id,       // Provider ID
        phone: rental.phone,
        email: rental.email,
        countryCode: rental.country_code,
        countryFlag: rental.country_flag,
        countryName: rental.country_name,
        planName: rental.plan_name,
        durationMonths: rental.duration_months,
        cost: parseFloat(rental.cost) || 0,
        status: rental.status,
        createdAt: rental.created_at,
        expiresAt: rental.expires_at,
        smsFetchId: rental.sms_fetch_id,
        sms: smsList
      }
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ====================================================================
// ====== ADMIN: CANCEL RENTAL ======
// ====================================================================

app.post('/api/admin/rental/:id/cancel', requireAdmin, async function(req, res) {
  try {
    // ✅ FIX: Query by database ID only
    var rental = await db.prepare("SELECT * FROM rentals WHERE id = $1 AND status = 'active'").get(req.params.id);
    if (!rental) return res.status(404).json({ error: 'Rental not found or not active' });

    var cost = parseFloat(rental.cost) || 0;
    await db.prepare('UPDATE users SET balance = balance + $1 WHERE email = $2').run(cost, rental.email);
    await db.prepare("UPDATE rentals SET status = 'cancelled' WHERE id = $1").run(req.params.id);
    
    var user = await db.prepare('SELECT balance FROM users WHERE email = $1').get(rental.email);
    res.json({ success: true, message: 'Rental cancelled', refundAmount: cost, newBalance: user ? parseFloat(user.balance) : null });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ====================================================================
// ====== TABLE SETUP ======
// ====================================================================

async function setupTables() {
  await new Promise(function(resolve) { setTimeout(resolve, 500); });
  if (!db || !db.prepare) return;
  
  try {
    await db.prepare(`
      CREATE TABLE IF NOT EXISTS rentals (
        id SERIAL PRIMARY KEY,
        email VARCHAR(255) NOT NULL,
        rent_id VARCHAR(255) NOT NULL UNIQUE,
        sms_fetch_id VARCHAR(255),
        phone VARCHAR(50) NOT NULL,
        dialing_code VARCHAR(10),
        plan_id VARCHAR(50),
        plan_name VARCHAR(100),
        duration_months INTEGER DEFAULT 1,
        provider_cost DECIMAL(10,2) DEFAULT 0,
        cost DECIMAL(10,2) NOT NULL,
        country_code VARCHAR(10),
        country_flag VARCHAR(10),
        country_name VARCHAR(100),
        status VARCHAR(50) DEFAULT 'active',
        expires_at TIMESTAMP,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        sms JSONB DEFAULT '[]'
      )
    `).run();
    console.log('✅ Rentals table ready');
  } catch (err) {
    console.error('Rentals table error:', err.message);
  }
}

// ====================================================================
// ====== LOAD PROVIDER MAPS ======
// ====================================================================

var providerServiceListCache = null;
var providerCountryListCache = null;

async function loadProviderMaps() {
  await new Promise(function(resolve) { setTimeout(resolve, 1000); });
  if (!db || !db.prepare) return;
  try {
    var provider = require('./sms-provider');
    var token = process.env.SMS_API_KEY || 'd4a7951968ed4e59a647a0ac1d1af637';
    var cRes = await fetch('https://sms-bus.com/api/control/list/countries?token=' + token);
    var cData = await cRes.json();
    var countryMap = {};
    if (cData.code === 200 && cData.data) Object.values(cData.data).forEach(function(c) { countryMap[c.code.toLowerCase()] = String(c.id); });
    var pRes = await fetch('https://sms-bus.com/api/control/list/projects?token=' + token);
    var pData = await pRes.json();
    var serviceMap = {};
    if (pData.code === 200 && pData.data) Object.values(pData.data).forEach(function(p) { serviceMap[p.code.toLowerCase()] = String(p.id); });
    providerServiceListCache = pData.data || null;
    providerCountryListCache = cData.data || null;
    provider.setMaps(serviceMap, countryMap);
    console.log('✅ Provider maps loaded');
  } catch (err) { console.error('Provider maps error:', err.message); }
}

// ====== SMS PROVIDER SERVICE/CURRENCY DATA ======
app.get('/api/v2/services', async function(req, res) {
  try {
    if (!providerServiceListCache) {
      var token = process.env.SMS_API_KEY || 'd4a7951968ed4e59a647a0ac1d1af637';
      var response = await fetch('https://sms-bus.com/api/control/list/projects?token=' + token);
      var data = await response.json();
      if (data && data.code === 200 && data.data) providerServiceListCache = data.data;
    }
    if (!providerServiceListCache) return res.status(502).json({ error: 'Provider service list unavailable' });

    var mapped = {};
    Object.values(providerServiceListCache).forEach(function(service) {
      if (service && service.id && service.code) mapped[String(service.id)] = { code: service.code, name: service.name || service.code };
    });
    res.json({ status: 'success', data: mapped });
  } catch (err) {
    res.status(502).json({ error: 'Provider service list unavailable' });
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

// ---- Shared virtual card viewer (renderSharedCardPage) ----
// Looks up a card by share token. We store the token as card_number's last 4 +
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
    var newExpiresAt = req.body.newExpiresAt || new Date(Date.now() + months * 30 * 24 * 3600000).toISOString();
    if (!email || !rentalId) return res.status(400).json({ error: 'Missing email or rentalId' });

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

setupTables();
loadProviderMaps();