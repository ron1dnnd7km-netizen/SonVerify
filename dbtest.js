// dbtest.js — Railway Postgres connection diagnostic.
// Runs a raw TCP probe (proves network reachability) then tries 4 different
// SSL configs with pg. Prints a clear verdict at the end.
//
// Run:  node dbtest.js
// (loads .env automatically)

const net = require('net');
require('dotenv').config();

const url = process.env.DATABASE_URL;
console.log('\n================ POSTGRES DIAGNOSTIC ================');

if (!url) {
  console.log('DATABASE_URL is NOT set in .env — cannot test.');
  process.exit(1);
}

// 1. Parse the connection string (never print the password)
var host = '?', port = 5432, db = '?', user = '?';
try {
  var u = new URL(url);
  host = u.hostname;
  port = u.port || 5432;
  db = (u.pathname || '').replace('/', '') || '(default)';
  user = u.username || '(none)';
  console.log('Connection string parses OK.');
  console.log('  host    : ' + host);
  console.log('  port    : ' + port);
  console.log('  database: ' + db);
  console.log('  user    : ' + user);
  console.log('  sslmode : ' + (u.searchParams.get('sslmode') || '(not set in URL)'));
} catch (e) {
  console.log('DATABASE_URL is malformed: ' + e.message);
  process.exit(1);
}

// 2. Raw TCP probe — proves the host:port is reachable, independent of Postgres/SSL
function tcpProbe() {
  return new Promise(function (resolve) {
    var sock = net.createConnection({ host: host, port: Number(port) }, function () {
      console.log('\n[TCP] TCP connection to ' + host + ':' + port + ' SUCCEEDED — host/port is reachable.');
      sock.destroy();
      resolve(true);
    });
    sock.setTimeout(10000);
    sock.on('timeout', function () {
      console.log('\n[TCP] TCP connect TIMED OUT (10s) — host unreachable or firewalled.');
      sock.destroy();
      resolve(false);
    });
    sock.on('error', function (e) {
      console.log('\n[TCP] TCP connect FAILED — ' + (e.code || e.message));
      resolve(false);
    });
  });
}

// 3. pg probe with a given SSL config
var Pool = require('pg').Pool;
function pgProbe(label, sslConfig) {
  return new Promise(function (resolve) {
    var p = new Pool({
      connectionString: url,
      ssl: sslConfig,
      connectionTimeoutMillis: 15000,
      max: 1
    });
    p.query('SELECT NOW() AS now, current_database() AS db')
      .then(function (r) {
        console.log('\n[PG ' + label + '] CONNECTED OK — database "' + r.rows[0].db + '" at ' + r.rows[0].now);
        p.end();
        resolve(true);
      })
      .catch(function (e) {
        console.log('\n[PG ' + label + '] FAILED — ' + (e.code ? e.code + ' ' : '') + e.message);
        if (e.errno || e.syscall || e.address) {
          console.log('    errno=' + e.errno + ' syscall=' + e.syscall + ' address=' + e.address + ' port=' + e.port);
        }
        p.end();
        resolve(false);
      });
  });
}

(async function () {
  var tcpOk = await tcpProbe();

  var variants = [
    ['ssl:{rejectUnauthorized:false}', { rejectUnauthorized: false }],
    ['ssl:false (no SSL)', false],
    ['ssl:true', true],
    ['ssl:{rejectUnauthorized:false,checkServerIdentity:noop}', { rejectUnauthorized: false, checkServerIdentity: function () { return undefined; } }]
  ];

  var anyOk = false;
  var workingLabel = null;
  for (var i = 0; i < variants.length; i++) {
    var ok = await pgProbe(variants[i][0], variants[i][1]);
    if (ok) { anyOk = true; workingLabel = variants[i][0]; break; }
  }

  console.log('\n================ VERDICT ================');
  if (anyOk) {
    console.log('A working SSL config was found: ' + workingLabel);
    console.log('The Postgres is ALIVE. Update buildSslConfig() in db.js to return this config for your host.');
  } else if (tcpOk) {
    console.log('TCP reached the host, but EVERY pg/SSL attempt failed.');
    console.log('=> The Railway Postgres SERVICE is down/sleeping/crashed, or rejecting all clients.');
    console.log('   No code change can fix this. Fix it on Railway:');
    console.log('   1) Open the Postgres service in Railway, check its status (sleeping/failed?).');
    console.log('   2) Redeploy it. 3) Copy the current DATABASE_URL into .env. 4) Re-run node dbtest.js');
    console.log('   Or switch to another Postgres provider (Neon / Supabase) — db.js works with any.');
  } else {
    console.log('TCP itself could NOT reach ' + host + ':' + port + '.');
    console.log('=> Network/firewall/VPN is blocking the host, or the Railway proxy endpoint is dead.');
    console.log('   Check VPN/corporate network, and refresh DATABASE_URL from Railway Variables.');
  }
  console.log('========================================\n');
  process.exit(0);
})();
