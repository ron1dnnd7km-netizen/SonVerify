'use strict';

const express = require('express');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const nodemailer = require('nodemailer');

module.exports = function createPasswordResetLinkRouter(db) {
  const router = express.Router();

  const LINK_TTL_MS = parseInt(process.env.RESET_LINK_TTL_MS || '600000', 10);
  const PASSWORD_MIN_LEN = 8;
  const RATE_WINDOW_MS = 60 * 1000;
  const FROM_ADDRESS = process.env.MAIL_FROM || 'Sonverify <no-reply@sonverify.com>';
  const APP_NAME = process.env.APP_NAME || 'Sonverify';
  const APP_URL = (process.env.APP_URL || process.env.FRONTEND_URL || 'https://sonverify.com').replace(/\/+$/, '');

  async function ensureResetTable() {
    await db.prepare(`CREATE TABLE IF NOT EXISTS password_reset_links (
      token_hash TEXT PRIMARY KEY,
      email TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      used_at TEXT
    )`).run();
  }

  async function findUserByEmail(email) {
    return await db.prepare('SELECT email FROM users WHERE email=$1').get(email);
  }

  async function updateUserPassword(email, newPassword) {
    await db.prepare('UPDATE users SET password=$1 WHERE email=$2').run(bcrypt.hashSync(newPassword, 12), email);
  }

  function hashToken(token) {
    return crypto.createHash('sha256').update(String(token)).digest('hex');
  }

  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: parseInt(process.env.SMTP_PORT || '587', 10),
    secure: process.env.SMTP_SECURE === 'true',
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
  });

  function buildLinkEmail(toEmail, link) {
    const subject = 'Reset your password';
    const html = '<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>' +
      '<body style="margin:0;padding:0;background:#f4f4f1;font-family:Arial,Helvetica,sans-serif">' +
      '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f1;padding:24px 12px"><tr><td align="center">' +
      '<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border-radius:14px;overflow:hidden;box-shadow:0 4px 18px rgba(0,0,0,.05);border:1px solid #e2e0da">' +
      '<tr><td style="background:linear-gradient(135deg,#0da882,#0a8a68);padding:22px 28px"><span style="color:#fff;font-size:18px;font-weight:800;letter-spacing:.3px">' + APP_NAME + '</span></td></tr>' +
      '<tr><td style="padding:28px 28px 8px"><h1 style="margin:0 0 8px;font-size:20px;color:#000;font-weight:800">Reset your password</h1>' +
      '<p style="margin:0 0 22px;font-size:14px;line-height:1.6;color:#222228">We received a request to reset the password for your ' + APP_NAME + ' account. Click the button below to choose a new password. This link expires in 10 minutes.</p>' +
      '<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:8px 0 22px"><a href="' + link + '" style="display:inline-block;background:linear-gradient(135deg,#0da882,#0a8a68);color:#fff;font-size:15px;font-weight:700;text-decoration:none;padding:14px 34px;border-radius:10px;box-shadow:0 2px 10px rgba(13,168,130,.30)">Reset Password</a></td></tr></table>' +
      '<p style="margin:0 0 10px;font-size:13px;line-height:1.6;color:#50505a">If the button does not work, copy and paste this link into your browser:</p>' +
      '<p style="margin:0 0 18px;font-size:12px;line-height:1.6;word-break:break-all"><a href="' + link + '" style="color:#0da882;text-decoration:none">' + link + '</a></p>' +
      '<p style="margin:0 0 10px;font-size:14px;line-height:1.6;color:#222228">If you did not request a password reset, you can safely ignore this email — your password will not be changed.</p>' +
      '<p style="margin:0;font-size:12px;line-height:1.6;color:#50505a">For your security, never share this link with anyone. ' + APP_NAME + ' support will never ask for it.</p></td></tr>' +
      '<tr><td style="padding:18px 28px 26px;border-top:1px solid #e2e0da"><p style="margin:0;font-size:12px;color:#50505a;line-height:1.6">This is an automated message, please do not reply.<br>&copy; ' + new Date().getFullYear() + ' ' + APP_NAME + ' &middot; <a href="' + APP_URL + '" style="color:#0da882;text-decoration:none">sonverify.com</a></p></td></tr>' +
      '</table></td></tr></table></body></html>';

    const text = 'Reset your ' + APP_NAME + ' password.\n\nOpen this link to choose a new password (expires in 10 minutes):\n' + link + '\n\nIf you did not request this, ignore this email.\n\n' + APP_URL;
    return { to: toEmail, from: FROM_ADDRESS, subject: subject, html: html, text: text };
  }

  const rl = new Map();
  const recentlySent = new Map();
  function rateLimit(ip, action, max) {
    const key = ip + ':' + action;
    const now = Date.now();
    let entry = rl.get(key);
    if (!entry || now > entry.resetAt) entry = { count: 0, resetAt: now + RATE_WINDOW_MS };
    entry.count++;
    rl.set(key, entry);
    return entry.count <= max;
  }

  router.post('/request', async function(req, res) {
    const ip = String((req.headers['x-forwarded-for'] || req.socket.remoteAddress || '')).split(',')[0].trim();
    if (!rateLimit(ip, 'link-request', 3)) return res.status(429).json({ ok:false, code:'RATE_LIMITED', error:'Too many requests. Try again in a minute.' });

    const email = String(req.body && req.body.email || '').trim().toLowerCase();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      return res.status(400).json({ ok:false, code:'BAD_EMAIL', error:'A valid email is required.' });
    }

    try {
      await ensureResetTable();
      const user = await findUserByEmail(email);
      if (!user) return res.json({ ok:true });

      const now = Date.now();
      const lastSent = recentlySent.get(email);
      if (lastSent && now - lastSent < 60000) return res.json({ ok:true });

      const token = crypto.randomBytes(32).toString('hex');
      await db.prepare('INSERT INTO password_reset_links (token_hash,email,expires_at,used_at) VALUES ($1,$2,$3,NULL)').run(hashToken(token), email, new Date(Date.now()+LINK_TTL_MS).toISOString());
      const link = APP_URL + '/?page=newpassword&token=' + token;

      try {
        await transport.sendMail(buildLinkEmail(email, link));
      } catch (mailErr) {
        console.error('[password-reset-link] mail send failed:', mailErr.message);
      }
      recentlySent.set(email, Date.now());
      res.json({ ok:true });
    } catch (err) {
      console.error('[password-reset-link] request error:', err.message);
      res.status(500).json({ ok:false, code:'SERVER', error:'Server error.' });
    }
  });

  router.get('/verify-token', async function(req, res) {
    const ip = String((req.headers['x-forwarded-for'] || req.socket.remoteAddress || '')).split(',')[0].trim();
    if (!rateLimit(ip, 'link-verify', 10)) return res.status(429).json({ ok:false, valid:false, code:'RATE_LIMITED', error:'Too many requests.' });

    const token = String(req.query.token || '');
    if (!token || !/^([0-9a-f]{64}|[0-9a-zA-Z]{10,})$/i.test(token)) {
      return res.status(400).json({ ok:false, valid:false, code:'INVALID', error:'Invalid token.' });
    }

    try {
      await ensureResetTable();
      const entry = await db.prepare('SELECT email,expires_at,used_at FROM password_reset_links WHERE token_hash=$1').get(hashToken(token));
      if (!entry) return res.status(400).json({ ok:false, valid:false, code:'INVALID', error:'This reset link is invalid or has expired.' });
      if (entry.used_at) return res.status(400).json({ ok:false, valid:false, code:'USED', error:'This reset link has already been used.' });
      if (new Date(entry.expires_at).getTime() <= Date.now()) return res.status(400).json({ ok:false, valid:false, code:'EXPIRED', error:'This reset link has expired.' });

      const parts = entry.email.split('@');
      const masked = parts.length === 2 ? parts[0].substring(0,2) + '***@' + parts[1] : '***';
      res.json({ ok:true, valid:true, email:masked });
    } catch (err) {
      res.status(500).json({ ok:false, valid:false, code:'SERVER', error:'Server error.' });
    }
  });

  router.post('/set-password', async function(req, res) {
    const ip = String((req.headers['x-forwarded-for'] || req.socket.remoteAddress || '')).split(',')[0].trim();
    if (!rateLimit(ip, 'link-set', 5)) return res.status(429).json({ ok:false, code:'RATE_LIMITED', error:'Too many attempts. Try again in a minute.' });

    const token = String(req.body.token || '');
    const newPassword = String(req.body.newPassword || '');
    if (!token) return res.status(400).json({ ok:false, code:'INVALID', error:'Invalid reset link.' });
    if (newPassword.length < PASSWORD_MIN_LEN) return res.status(400).json({ ok:false, code:'WEAK_PASSWORD', error:'Password must be at least 8 characters.' });

    try {
      await ensureResetTable();
      const entry = await db.prepare('SELECT email,expires_at,used_at FROM password_reset_links WHERE token_hash=$1').get(hashToken(token));
      if (!entry) return res.status(400).json({ ok:false, code:'INVALID', error:'This reset link is invalid.' });
      if (entry.used_at) return res.status(400).json({ ok:false, code:'USED', error:'This reset link has already been used.' });
      if (new Date(entry.expires_at).getTime() <= Date.now()) return res.status(400).json({ ok:false, code:'EXPIRED', error:'This reset link has expired.' });

      await db.prepare('UPDATE password_reset_links SET used_at=$1 WHERE token_hash=$2').run(new Date().toISOString(), hashToken(token));
      await updateUserPassword(entry.email, newPassword);
      res.json({ ok:true });
    } catch (err) {
      console.error('[password-reset-link] set-password error:', err.message);
      res.status(500).json({ ok:false, code:'SERVER', error:'Server error.' });
    }
  });

  return router;
};
