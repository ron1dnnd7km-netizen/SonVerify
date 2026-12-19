const crypto = require('crypto');

module.exports = function setupSocialAuth(app, db, createUserSession, ensureUsersTable) {
  var socialColumnsReady = false;
  var socialColumnsPending = null;
  var isProductionRuntime = process.env.NODE_ENV === 'production' ||
    Boolean(process.env.RAILWAY_ENVIRONMENT || process.env.RAILWAY_PROJECT_ID || process.env.RAILWAY_SERVICE_ID);
  var defaultFrontendUrl = isProductionRuntime
    ? 'https://sonverify.com'
    : 'http://localhost:' + (process.env.PORT || 3000);
  var frontendUrl = (process.env.FRONTEND_URL || defaultFrontendUrl).replace(/\/$/, '');
  function ensureSocialColumns() {
    if (socialColumnsReady || typeof db.ensureSocialAuthColumns !== 'function') return Promise.resolve();
    if (!socialColumnsPending) {
      socialColumnsPending = Promise.resolve().then(function() {
        return db.ensureSocialAuthColumns();
      }).then(function() {
        socialColumnsReady = true;
      }).finally(function() {
        socialColumnsPending = null;
      });
    }
    return socialColumnsPending;
  }

  function ensureUserSchema() {
    return typeof ensureUsersTable === 'function' ? ensureUsersTable() : Promise.resolve();
  }

  function isVerifiedEmail(value) {
    return value === true || String(value).toLowerCase() === 'true';
  }

  function isDatabaseUnavailable(err) {
    var message = String(err && err.message || err);
    var code = String(err && err.code || '');
    return /database temporarily unavailable|ECONNRESET|ETIMEDOUT|connection timeout|connection terminated|ENOTFOUND|EPIPE|57P03|08006/i.test(message + ' ' + code);
  }

  function sendGoogleAuthError(res, err) {
    console.error('[AUTH] Google login error:', err && err.message ? err.message : err);
    if (isDatabaseUnavailable(err)) {
      return res.status(503).json({ error: 'Account service is temporarily unavailable. Please try again later.' });
    }
    return res.status(500).json({ error: 'Google login failed' });
  }

  app.get('/api/auth/social-config', function(req, res) {
    res.json({
      googleClientId: process.env.GOOGLE_CLIENT_ID || '102973177206-ie00t20u29qbnr3d0ks89b9t7l5bb08p.apps.googleusercontent.com',
      telegramBotUsername: process.env.TELEGRAM_BOT_USERNAME || 'SonverifyLoginBot',
      appleClientId: process.env.APPLE_CLIENT_ID || '',
      appleRedirectUri: process.env.APPLE_REDIRECT_URI || frontendUrl + '/api/auth/apple/callback'
    });
  });

  app.post('/api/auth/google', async function(req, res) {
    try {
      var credential = req.body && req.body.credential;
      var accessToken = req.body && req.body.accessToken;
      var clientId = process.env.GOOGLE_CLIENT_ID || '102973177206-ie00t20u29qbnr3d0ks89b9t7l5bb08p.apps.googleusercontent.com';
      if (!credential && !accessToken) return res.status(400).json({ error: 'Google credential is required' });
      if (!clientId) return res.status(503).json({ error: 'Google login is not configured' });

      var payload;
      if (credential) {
        var idResponse = await fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(credential));
        payload = await idResponse.json();
        var audienceMatches = payload.aud === clientId || payload.azp === clientId;
        if (!idResponse.ok || !audienceMatches || !payload.sub || !payload.email || !isVerifiedEmail(payload.email_verified)) return res.status(401).json({ error: 'Invalid Google credential' });
      } else {
        var userResponse = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
          headers: { Authorization: 'Bearer ' + accessToken }
        });
        payload = await userResponse.json();
        if (!userResponse.ok || !payload.sub || !payload.email || !isVerifiedEmail(payload.email_verified)) return res.status(401).json({ error: 'Invalid Google credential' });
      }
      var email = String(payload.email).trim().toLowerCase();
      var name = payload.name || email.split('@')[0];
      await ensureUserSchema();
      await ensureSocialColumns();
      var existing = await db.prepare('SELECT * FROM users WHERE google_subject = $1 OR LOWER(email) = $2').get(payload.sub, email);
      if (!existing) {
        var refCode = 'REF-' + crypto.randomBytes(3).toString('hex').toUpperCase();
        await db.prepare('INSERT INTO users (email,name,password,balance,referral_code,google_subject,auth_provider) VALUES ($1,$2,$3,0,$4,$5,$6)').run(email, name, '', refCode, payload.sub, 'google');
      } else {
        await db.prepare('UPDATE users SET google_subject=$1,auth_provider=$2 WHERE email=$3').run(payload.sub, 'google', existing.email);
      }
      var authenticatedEmail = existing ? existing.email : email;
      if (createUserSession) createUserSession(authenticatedEmail, res);
      res.json({ email: authenticatedEmail, name: name });
    } catch (err) {
      sendGoogleAuthError(res, err);
    }
  });

  app.post('/api/auth/google/callback', async function(req, res) {
    try {
      var credential = req.body && req.body.credential;
      var clientId = process.env.GOOGLE_CLIENT_ID || '102973177206-ie00t20u29qbnr3d0ks89b9t7l5bb08p.apps.googleusercontent.com';
      if (!credential) return res.status(400).send('Missing Google credential');

      var response = await fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(credential));
      var payload = await response.json();
      var audienceMatches = payload.aud === clientId || payload.azp === clientId;
      if (!response.ok || !audienceMatches || !payload.sub || !payload.email || !isVerifiedEmail(payload.email_verified)) {
        return res.status(401).send('Google sign-in failed');
      }

      var email = String(payload.email).trim().toLowerCase();
      var name = payload.name || email.split('@')[0];
      await ensureUserSchema();
      await ensureSocialColumns();
      var existing = await db.prepare('SELECT * FROM users WHERE google_subject = $1 OR LOWER(email) = $2').get(payload.sub, email);
      if (!existing) {
        var refCode = 'REF-' + crypto.randomBytes(3).toString('hex').toUpperCase();
        await db.prepare('INSERT INTO users (email,name,password,balance,referral_code,google_subject,auth_provider) VALUES ($1,$2,$3,0,$4,$5,$6)').run(email, name, '', refCode, payload.sub, 'google');
      } else {
        await db.prepare('UPDATE users SET google_subject=$1,auth_provider=$2 WHERE email=$3').run(payload.sub, 'google', existing.email);
      }

      var authenticatedEmail = existing ? existing.email : email;
      if (createUserSession) createUserSession(authenticatedEmail, res);
      res.redirect(frontendUrl + '/app?social_email=' + encodeURIComponent(authenticatedEmail));
    } catch (err) {
      console.error('[AUTH] Google redirect callback error:', err.message);
      res.status(isDatabaseUnavailable(err) ? 503 : 500).send(isDatabaseUnavailable(err)
        ? 'Account service is temporarily unavailable. Please try again later.'
        : 'Google sign-in failed');
    }
  });

  async function handleTelegram(req, res) {
    try {
      var token = process.env.TELEGRAM_BOT_TOKEN;
      if (!token) return res.status(503).send('Telegram login is not configured');
      var data = Object.assign({}, req.method === 'GET' ? req.query : req.body);
      var receivedHash = data.hash;
      if (!receivedHash) return res.status(400).send('Missing Telegram verification hash');
      delete data.hash;
      var check = Object.keys(data).sort().map(function(k) { return k + '=' + String(data[k] || ''); }).join('\n');
      var secret = crypto.createHash('sha256').update(token).digest();
      var calculated = crypto.createHmac('sha256', secret).update(check).digest('hex');
      var authDate = Number(data.auth_date || 0);
      if (calculated !== String(receivedHash).toLowerCase()) return res.status(401).send('Invalid Telegram login');
      if (!authDate || Math.abs(Date.now() / 1000 - authDate) > 86400) return res.status(401).send('Telegram login has expired');
      var telegramId = String(data.id || '');
      if (!telegramId) return res.status(400).send('Missing Telegram user ID');
      var name = [data.first_name, data.last_name].filter(Boolean).join(' ').trim() || ('Telegram ' + telegramId);
      var email = 'telegram-' + telegramId + '@telegram.sonverify.local';
      await ensureUserSchema();
      await ensureSocialColumns();
      var existing = await db.prepare('SELECT * FROM users WHERE telegram_id=$1 OR email=$2').get(telegramId, email);
      if (!existing) {
        var refCode = 'REF-' + crypto.randomBytes(3).toString('hex').toUpperCase();
        await db.prepare('INSERT INTO users (email,name,password,balance,referral_code,telegram_id,auth_provider) VALUES ($1,$2,$3,0,$4,$5,$6)').run(email, name, '', refCode, telegramId, 'telegram');
      } else {
        await db.prepare('UPDATE users SET name=$1,telegram_id=$2,auth_provider=$3 WHERE email=$4').run(name, telegramId, 'telegram', existing.email);
      }
      var frontend = frontendUrl;
      var authenticatedEmail = existing ? existing.email : email;
      if (createUserSession) createUserSession(authenticatedEmail, res);
      res.redirect(frontend + '/app?social_email=' + encodeURIComponent(authenticatedEmail));
    } catch (err) {
      console.error('[AUTH] Telegram login error:', err.message);
      res.status(500).send('Telegram login failed');
    }
  }

  app.get('/api/auth/telegram/callback', handleTelegram);
  app.post('/api/auth/telegram/callback', handleTelegram);

  app.post('/api/auth/apple', async function(req, res) {
    try {
      var identityToken = req.body && req.body.identityToken;
      var clientId = process.env.APPLE_CLIENT_ID;
      if (!identityToken) return res.status(400).json({ error: 'Apple credential is required' });
      if (!clientId) return res.status(503).json({ error: 'Apple login is not configured' });

      var parts = identityToken.split('.');
      if (parts.length !== 3) return res.status(401).json({ error: 'Invalid Apple credential' });
      var header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
      var payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));

      var keysRes = await fetch('https://appleid.apple.com/auth/keys');
      if (!keysRes.ok) return res.status(502).json({ error: 'Unable to verify Apple credential' });
      var keys = await keysRes.json();
      var key = (keys.keys || []).find(function(k) { return k.kid === header.kid && k.kty === 'RSA'; });
      if (!key) return res.status(401).json({ error: 'Invalid Apple signing key' });

      var publicKey = crypto.createPublicKey({ key: key, format: 'jwk' });
      var signature = Buffer.from(parts[2], 'base64url');
      var signingInput = Buffer.from(parts[0] + '.' + parts[1]);
      var verified = crypto.verify('RSA-SHA256', signingInput, publicKey, signature);
      if (!verified) return res.status(401).json({ error: 'Invalid Apple credential signature' });
      if (header.alg !== 'RS256') return res.status(401).json({ error: 'Invalid Apple credential algorithm' });
      if (payload.iss !== 'https://appleid.apple.com') return res.status(401).json({ error: 'Invalid Apple issuer' });
      if (payload.aud !== clientId) return res.status(401).json({ error: 'Invalid Apple audience' });
      if (!payload.exp || payload.exp * 1000 <= Date.now()) return res.status(401).json({ error: 'Apple credential has expired' });
      if (!payload.sub) return res.status(401).json({ error: 'Missing Apple user ID' });

      var appleSubject = String(payload.sub);
      var suppliedEmail = req.body.email ? String(req.body.email).trim().toLowerCase() : '';
      var payloadEmail = payload.email ? String(payload.email).trim().toLowerCase() : '';
      var email = payloadEmail || suppliedEmail || ('apple-' + appleSubject + '@apple.sonverify.local');
      var suppliedName = req.body.name ? String(req.body.name).trim() : '';
      var name = suppliedName || email.split('@')[0];

      await ensureUserSchema();
      await ensureSocialColumns();
      var existing = await db.prepare('SELECT * FROM users WHERE apple_subject=$1 OR email=$2').get(appleSubject, email);
      if (!existing) {
        var refCode = 'REF-' + crypto.randomBytes(3).toString('hex').toUpperCase();
        await db.prepare('INSERT INTO users (email,name,password,balance,referral_code,apple_subject,auth_provider) VALUES ($1,$2,$3,0,$4,$5,$6)').run(email, name, '', refCode, appleSubject, 'apple');
      } else {
        await db.prepare('UPDATE users SET apple_subject=$1,auth_provider=$2 WHERE email=$3').run(appleSubject, 'apple', existing.email);
      }

      var authenticatedEmail = existing ? existing.email : email;
      if (createUserSession) createUserSession(authenticatedEmail, res);
      res.json({ email: authenticatedEmail, name: name });
    } catch (err) {
      console.error('[AUTH] Apple login error:', err.message);
      res.status(500).json({ error: 'Apple login failed' });
    }
  });
};
