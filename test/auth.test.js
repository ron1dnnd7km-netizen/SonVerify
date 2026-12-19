const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

async function getPort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const port = server.address().port;
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  return port;
}

async function waitForServer(url, child, getOutput) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (child.exitCode !== null) throw new Error('Auth test server exited early: ' + getOutput());
    try {
      const response = await fetch(url + '/api/health/db');
      if (response.ok) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('Auth test server did not start: ' + getOutput());
}

test('manual signup saves the name and the account can sign in', async (t) => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sonverify-auth-'));
  const port = await getPort();
  const env = { ...process.env, DATABASE_URL: '', NODE_ENV: 'test', PORT: String(port) };
  delete env.RAILWAY_ENVIRONMENT;
  delete env.RAILWAY_PROJECT_ID;
  delete env.RAILWAY_SERVICE_ID;

  const child = spawn(process.execPath, [path.join(__dirname, '..', 'index.js')], {
    cwd: tempDir,
    env,
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let output = '';
  child.stdout.on('data', (chunk) => { output += chunk; });
  child.stderr.on('data', (chunk) => { output += chunk; });
  t.after(async () => {
    if (child.exitCode === null) {
      child.kill('SIGTERM');
      await new Promise((resolve) => child.once('exit', resolve));
    }
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  const url = 'http://127.0.0.1:' + port;
  await waitForServer(url, child, () => output);
  const signedOutSession = await fetch(url + '/api/auth/session');
  assert.equal(signedOutSession.status, 401);

  const email = 'auth-' + crypto.randomUUID() + '@example.test';
  const signup = await fetch(url + '/api/auth/signup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Auth Test User', email: email.toUpperCase(), password: 'test-password' })
  });
  assert.equal(signup.status, 200);
  const signupCookie = (signup.headers.get('set-cookie') || '').split(';', 1)[0];
  assert.match(signupCookie, /^sv_user_session=/);

  const restoredSession = await fetch(url + '/api/auth/session', {
    headers: { Cookie: signupCookie }
  });
  assert.equal(restoredSession.status, 200);
  assert.deepEqual(await restoredSession.json(), { email: email.toLowerCase() });

  const login = await fetch(url + '/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'test-password' })
  });
  assert.equal(login.status, 200);
  assert.deepEqual(await login.json(), { email, name: 'Auth Test User' });

  const wrongPassword = await fetch(url + '/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'wrong-password' })
  });
  assert.equal(wrongPassword.status, 400);
});

test('app restores a signed-in user from the server when browser storage is blocked', async () => {
  const elements = new Map();
  const document = {
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, { style: {}, textContent: '' });
      return elements.get(id);
    }
  };
  const blockedStorage = {
    getItem() { throw new Error('Storage blocked'); },
    setItem() { throw new Error('Storage blocked'); }
  };
  const window = {
    location: { search: '', pathname: '/app', hash: '' },
    history: { replaceState() {} }
  };
  Object.defineProperties(window, {
    sessionStorage: { get() { return blockedStorage; } },
    localStorage: { get() { return blockedStorage; } }
  });
  const context = {
    URLSearchParams,
    document,
    window,
    fetch: async (url) => {
      assert.equal(url, '/api/auth/session');
      return { ok: true, json: async () => ({ email: 'restored@example.test' }) };
    },
    renderSidebar() {},
    console: { warn() {} }
  };
  Object.defineProperties(context, {
    sessionStorage: { get() { return blockedStorage; } },
    localStorage: { get() { return blockedStorage; } }
  });

  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'public/js/auth.js'), 'utf8'), context);
  await context.checkSession();

  assert.equal(window.currentUser.email, 'restored@example.test');
  assert.equal(elements.get('userEmailDisplay').textContent, 'restored@example.test');
  assert.equal(elements.get('authPages').style.display, 'none');
  assert.equal(elements.get('appPages').style.display, 'block');
});

test('Google auth creates an account only for a verified email', async () => {
  const originalFetch = global.fetch;
  const originalClientId = process.env.GOOGLE_CLIENT_ID;
  process.env.GOOGLE_CLIENT_ID = 'test-google-client';

  const users = [];
  const routes = new Map();
  const app = {
    get(route, handler) { routes.set('GET ' + route, handler); },
    post(route, handler) { routes.set('POST ' + route, handler); }
  };
  const db = {
    ensureSocialAuthColumns: async () => {},
    prepare(sql) {
      if (sql.startsWith('SELECT * FROM users WHERE google_subject')) {
        return {
          get: async (subject, email) => users.find((user) => user.google_subject === subject || user.email.toLowerCase() === email)
        };
      }
      if (sql.startsWith('INSERT INTO users')) {
        return {
          run: async (email, name, password, _referralCode, subject, provider) => {
            assert.equal(password, '', 'social accounts must work with legacy NOT NULL password columns');
            users.push({ email, name, password, google_subject: subject, auth_provider: provider });
          }
        };
      }
      throw new Error('Unexpected SQL in Google auth test');
    }
  };
  const sessions = [];
  const setupSocialAuth = require('../social-auth');
  setupSocialAuth(app, db, (email) => sessions.push(email), async () => {});

  let verified = true;
  global.fetch = async () => ({
    ok: true,
    json: async () => ({
      sub: 'google-subject-1',
      email: 'Google.User@example.com',
      email_verified: verified,
      name: 'Google User'
    })
  });
  const handler = routes.get('POST /api/auth/google');
  function makeResponse() {
    return {
      statusCode: 200,
      status(code) { this.statusCode = code; return this; },
      json(body) { this.body = body; return this; }
    };
  }

  try {
    const success = makeResponse();
    await handler({ body: { accessToken: 'test-token' } }, success);
    assert.equal(success.statusCode, 200);
    assert.deepEqual(success.body, { email: 'google.user@example.com', name: 'Google User' });
    assert.equal(users.length, 1);
    assert.equal(users[0].password, '');
    assert.equal(users[0].auth_provider, 'google');
    assert.deepEqual(sessions, ['google.user@example.com']);

    verified = false;
    const rejected = makeResponse();
    await handler({ body: { accessToken: 'unverified-token' } }, rejected);
    assert.equal(rejected.statusCode, 401);
    assert.equal(users.length, 1);
    assert.equal(sessions.length, 1);
  } finally {
    global.fetch = originalFetch;
    if (originalClientId === undefined) delete process.env.GOOGLE_CLIENT_ID;
    else process.env.GOOGLE_CLIENT_ID = originalClientId;
  }
});
