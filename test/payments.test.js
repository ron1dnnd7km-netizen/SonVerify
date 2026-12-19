const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const Database = require('better-sqlite3');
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
    if (child.exitCode !== null) throw new Error('Payment test server exited early: ' + getOutput());
    try {
      const response = await fetch(url + '/api/health/db');
      if (response.ok) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('Payment test server did not start: ' + getOutput());
}

test('Kora deposits are authenticated, status is owner-scoped, and signed credits are idempotent', async (t) => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sonverify-payments-'));
  const port = await getPort();
  const indexPath = path.join(__dirname, '..', 'index.js');
  const capturePath = path.join(tempDir, 'kora-request.json');
  const launcherPath = path.join(tempDir, 'start.js');
  fs.writeFileSync(launcherPath, `
    const fs = require('node:fs');
    const nativeFetch = global.fetch;
    global.fetch = async (url, options) => {
      if (String(url) === 'https://api.korapay.com/merchant/api/v1/charges/initialize') {
        const request = JSON.parse(options.body);
        fs.writeFileSync(process.env.KORA_CAPTURE_FILE, JSON.stringify(request));
        return {
          ok: true,
          json: async () => ({ status: true, data: { checkout_url: 'https://checkout.test/' + request.reference } })
        };
      }
      return nativeFetch(url, options);
    };
    require(${JSON.stringify(indexPath)});
  `);

  const env = {
    ...process.env,
    DATABASE_URL: '',
    NODE_ENV: 'test',
    PORT: String(port),
    KORAPAY_SECRET_KEY: 'test-korapay-secret',
    NOWPAYMENTS_API_KEY: 'test-nowpayments-key',
    CRYPTOMUS_API_KEY: 'test-cryptomus-key',
    PLISIO_SECRET_KEY: 'test-plisio-key',
    FRONTEND_URL: 'https://sonverify.test',
    BACKEND_URL: 'https://api.sonverify.test',
    KORA_CAPTURE_FILE: capturePath
  };
  delete env.RAILWAY_ENVIRONMENT;
  delete env.RAILWAY_PROJECT_ID;
  delete env.RAILWAY_SERVICE_ID;

  const child = spawn(process.execPath, [launcherPath], {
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
  const email = 'payment-' + crypto.randomUUID() + '@example.test';
  const signup = await fetch(url + '/api/auth/signup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Payment Test User', email, password: 'test-password' })
  });
  assert.equal(signup.status, 200);
  const cookie = (signup.headers.get('set-cookie') || '').split(';', 1)[0];
  assert.match(cookie, /^sv_user_session=/);

  const unauthenticatedCheckout = await fetch(url + '/api/deposit/kora', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, amount: 10, currency: 'NGN' })
  });
  assert.equal(unauthenticatedCheckout.status, 401);

  const checkout = await fetch(url + '/api/deposit/kora', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ email, amount: 10, currency: 'NGN' })
  });
  assert.equal(checkout.status, 200, output);
  const checkoutData = await checkout.json();
  assert.match(checkoutData.payment_link, /^https:\/\/checkout\.test\//);

  const providerRequest = JSON.parse(fs.readFileSync(capturePath, 'utf8'));
  assert.equal(providerRequest.amount, 15000);
  assert.equal(providerRequest.currency, 'NGN');
  assert.deepEqual(providerRequest.channels, ['bank_transfer', 'card', 'pay_with_bank']);
  assert.equal(providerRequest.notification_url, 'https://api.sonverify.test/api/webhook/korapay');
  assert.equal(providerRequest.redirect_url, 'https://sonverify.test/app?deposit=success&ref=' + encodeURIComponent(checkoutData.reference));

  const unsupportedRequest = fs.readFileSync(capturePath, 'utf8');
  for (const currency of ['USD', 'GBP', 'EUR', 'GHS', 'KES', 'ZAR', 'XAF', 'XOF', 'EGP', 'TZS', 'CNY', 'RWF', 'ETB', 'UGX']) {
    const currencyCheckout = await fetch(url + '/api/deposit/kora', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ email, amount: 10, currency })
    });
    assert.equal(currencyCheckout.status, 400, currency);
    assert.equal((await currencyCheckout.json()).error, 'Unsupported payment currency');
  }
  assert.equal(fs.readFileSync(capturePath, 'utf8'), unsupportedRequest);

  const statusUrl = url + '/api/deposit/status/' + encodeURIComponent(checkoutData.reference);
  const pendingStatus = await fetch(statusUrl, { headers: { Cookie: cookie } });
  assert.deepEqual(await pendingStatus.json(), { status: 'pending', amount: 10 });
  assert.equal((await fetch(statusUrl)).status, 401);

  const otherSignup = await fetch(url + '/api/auth/signup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Other User', email: 'other-' + crypto.randomUUID() + '@example.test', password: 'test-password' })
  });
  const otherCookie = (otherSignup.headers.get('set-cookie') || '').split(';', 1)[0];
  assert.equal((await fetch(statusUrl, { headers: { Cookie: otherCookie } })).status, 404);

  const paymentData = {
    reference: checkoutData.reference,
    currency: 'NGN',
    amount: 15000,
    status: 'success'
  };
  const webhookBody = { event: 'charge.success', data: paymentData };
  const signature = crypto.createHmac('sha256', env.KORAPAY_SECRET_KEY)
    .update(JSON.stringify(paymentData))
    .digest('hex');
  const sendWebhook = (body, webhookSignature) => fetch(url + '/api/webhook/korapay', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-korapay-signature': webhookSignature },
    body: JSON.stringify(body)
  });

  const credited = await sendWebhook(webhookBody, signature);
  assert.equal(credited.status, 200, output);
  const completedStatus = await fetch(statusUrl, { headers: { Cookie: cookie } });
  assert.deepEqual(await completedStatus.json(), { status: 'completed', amount: 10 });

  const database = new Database(path.join(tempDir, 'sonverify-fallback.sqlite'));
  const balanceAfterFirstCallback = database.prepare('SELECT balance FROM users WHERE email = ?').get(email).balance;
  assert.equal(balanceAfterFirstCallback, 10);
  const replay = await sendWebhook(webhookBody, signature);
  assert.equal(replay.status, 200);
  assert.equal(database.prepare('SELECT balance FROM users WHERE email = ?').get(email).balance, balanceAfterFirstCallback);

  const secondCheckout = await fetch(url + '/api/deposit/kora', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ email, amount: 20, currency: 'NGN' })
  });
  assert.equal(secondCheckout.status, 200);
  const secondReference = (await secondCheckout.json()).reference;
  const secondStatusUrl = url + '/api/deposit/status/' + encodeURIComponent(secondReference);
  const mismatchedData = {
    reference: secondReference,
    currency: 'NGN',
    amount: 30001,
    status: 'success'
  };
  const mismatchedBody = { event: 'charge.success', data: mismatchedData };
  const mismatchedSignature = crypto.createHmac('sha256', env.KORAPAY_SECRET_KEY)
    .update(JSON.stringify(mismatchedData))
    .digest('hex');
  assert.equal((await sendWebhook(mismatchedBody, mismatchedSignature)).status, 200);
  assert.deepEqual(await (await fetch(secondStatusUrl, { headers: { Cookie: cookie } })).json(), {
    status: 'pending',
    amount: 20
  });

  const validSecondData = { ...mismatchedData, amount: 30000 };
  const invalidSignature = await sendWebhook(
    { event: 'charge.success', data: validSecondData },
    '0'.repeat(64)
  );
  assert.equal(invalidSignature.status, 401);
  assert.equal(database.prepare('SELECT balance FROM users WHERE email = ?').get(email).balance, balanceAfterFirstCallback);
  assert.deepEqual(await (await fetch(secondStatusUrl, { headers: { Cookie: cookie } })).json(), {
    status: 'pending',
    amount: 20
  });

  const unauthenticatedPlisio = await fetch(url + '/api/deposit/plisio', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, amount: 5 })
  });
  assert.equal(unauthenticatedPlisio.status, 401);

  const cryptoReference = 'DEP-NOW-' + crypto.randomUUID();
  database.prepare(
    "INSERT INTO deposits (email,amount,method,status,reference,pay_currency) VALUES (?,?,?,?,?,?)"
  ).run(email, 5, 'crypto', 'pending', cryptoReference, 'TRX');
  const unverifiedCryptoCallback = await fetch(url + '/api/deposit/crypto-callback', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ order_id: cryptoReference, payment_status: 'finished', price_amount: 5 })
  });
  assert.equal(unverifiedCryptoCallback.status, 401);
  assert.equal(database.prepare('SELECT balance FROM users WHERE email = ?').get(email).balance, balanceAfterFirstCallback);

  const cryptoToken = crypto.createHmac('sha256', env.NOWPAYMENTS_API_KEY).update(cryptoReference).digest('hex');
  const sendCryptoCallback = () => fetch(url + '/api/deposit/crypto-callback?sv_token=' + cryptoToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      order_id: cryptoReference,
      payment_status: 'finished',
      price_amount: 5,
      actually_paid: 500000
    })
  });
  const cryptoCallbacks = await Promise.all([sendCryptoCallback(), sendCryptoCallback()]);
  assert.deepEqual(cryptoCallbacks.map((response) => response.status), [200, 200]);
  assert.equal(database.prepare('SELECT balance FROM users WHERE email = ?').get(email).balance, balanceAfterFirstCallback + 5);

  const plisioReference = 'DEP-PLISIO-' + crypto.randomUUID();
  database.prepare(
    "INSERT INTO deposits (email,amount,method,status,reference,pay_currency) VALUES (?,?,?,?,?,?)"
  ).run(email, 7, 'crypto', 'pending', plisioReference, 'TRX');
  const unverifiedPlisioCallback = await fetch(url + '/api/deposit/plisio-callback', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ order_number: plisioReference, status: 'completed', source_amount: 7000 })
  });
  assert.equal(unverifiedPlisioCallback.status, 401);

  const plisioToken = crypto.createHmac('sha256', env.PLISIO_SECRET_KEY).update(plisioReference).digest('hex');
  const sendPlisioCallback = () => fetch(url + '/api/deposit/plisio-callback?sv_token=' + plisioToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ order_number: plisioReference, status: 'completed', source_amount: 7000 })
  });
  const plisioCallbacks = await Promise.all([sendPlisioCallback(), sendPlisioCallback()]);
  assert.deepEqual(plisioCallbacks.map((response) => response.status), [200, 200]);
  assert.equal(database.prepare('SELECT balance FROM users WHERE email = ?').get(email).balance, balanceAfterFirstCallback + 12);

  const numbersUrl = url + '/api/numbers/' + encodeURIComponent(email);
  assert.equal((await fetch(numbersUrl)).status, 401);
  assert.equal((await fetch(numbersUrl, { headers: { Cookie: otherCookie } })).status, 403);
  const expiredNumber = database.prepare(
    'INSERT INTO numbers (email,service_name,service_id,phone,status,time_left,total_time,cost,code,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)'
  ).run(email, 'Test', 'test', '+15555550100', 'waiting', 0, 60, 4, null, '2000-01-01 00:00:00');
  const loadNumbers = () => fetch(numbersUrl, { headers: { Cookie: cookie } });
  const loads = await Promise.all([loadNumbers(), loadNumbers()]);
  assert.deepEqual(loads.map((response) => response.status), [200, 200]);
  const autoRefundBalance = loads.map((response) => response.headers.get('x-user-balance')).find((value) => value !== null);
  assert.equal(Number(autoRefundBalance), balanceAfterFirstCallback + 12 + 4);
  assert.equal(database.prepare('SELECT status FROM numbers WHERE id = ?').get(expiredNumber.lastInsertRowid).status, 'expired');
  assert.equal(database.prepare('SELECT balance FROM users WHERE email = ?').get(email).balance, balanceAfterFirstCallback + 16);

  const manuallyExpiredNumber = database.prepare(
    'INSERT INTO numbers (email,service_name,service_id,phone,status,time_left,total_time,cost,code,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)'
  ).run(email, 'Test', 'test', '+15555550101', 'waiting', 300, 300, 6, null, new Date().toISOString());
  const expireNumber = () => fetch(url + '/api/numbers/' + manuallyExpiredNumber.lastInsertRowid + '/expire', {
    method: 'POST',
    headers: { Cookie: cookie }
  });
  const unauthenticatedExpire = await fetch(url + '/api/numbers/' + manuallyExpiredNumber.lastInsertRowid + '/expire', { method: 'POST' });
  assert.equal(unauthenticatedExpire.status, 401);
  const earlyExpire = await expireNumber();
  assert.equal(earlyExpire.status, 409);
  assert.equal(database.prepare('SELECT balance FROM users WHERE email = ?').get(email).balance, balanceAfterFirstCallback + 16);
  database.prepare('UPDATE numbers SET created_at = ? WHERE id = ?')
    .run('2000-01-01 00:00:00', manuallyExpiredNumber.lastInsertRowid);
  const expireResponses = await Promise.all([expireNumber(), expireNumber()]);
  assert.deepEqual(expireResponses.map((response) => response.status), [200, 200]);
  assert.equal(database.prepare('SELECT balance FROM users WHERE email = ?').get(email).balance, balanceAfterFirstCallback + 22);

  const deletedNumber = database.prepare(
    'INSERT INTO numbers (email,service_name,service_id,phone,status,time_left,total_time,cost,code,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)'
  ).run(email, 'Test', 'test', '+15555550102', 'waiting', 300, 300, 2, null, new Date().toISOString());
  const deleteNumber = () => fetch(url + '/api/numbers/' + deletedNumber.lastInsertRowid, {
    method: 'DELETE',
    headers: { Cookie: cookie }
  });
  assert.equal((await fetch(url + '/api/numbers/' + deletedNumber.lastInsertRowid, { method: 'DELETE' })).status, 401);
  const deleteResponses = await Promise.all([deleteNumber(), deleteNumber()]);
  assert.equal(deleteResponses.filter((response) => response.status === 200).length, 1);
  assert.equal(database.prepare('SELECT balance FROM users WHERE email = ?').get(email).balance, balanceAfterFirstCallback + 24);

  const cancelledNumber = database.prepare(
    'INSERT INTO numbers (email,service_name,service_id,phone,status,time_left,total_time,cost,code,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)'
  ).run(email, 'Test', 'test', '+15555550103', 'waiting', 300, 300, 3, null, new Date().toISOString());
  const cancelNumber = () => fetch(url + '/api/numbers/' + cancelledNumber.lastInsertRowid + '/cancel', {
    method: 'POST',
    headers: { Cookie: cookie }
  });
  const cancelResponses = await Promise.all([cancelNumber(), cancelNumber()]);
  assert.deepEqual(cancelResponses.map((response) => response.status), [200, 200]);
  assert.equal(database.prepare('SELECT balance FROM users WHERE email = ?').get(email).balance, balanceAfterFirstCallback + 27);
  database.close();
});
