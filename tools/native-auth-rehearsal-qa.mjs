import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { createNativeAuthRehearsal } from '../server/native-auth-rehearsal.mjs';

const { PGlite } = createRequire(import.meta.url)(process.env.LEX_FIXTURE_PGLITE_MODULE || '@electric-sql/pglite');
const db = new PGlite('memory://');
const origin = 'https://lexipfad.example.invalid';
const email = 'learner@example.invalid';
const password = 'an invented passphrase for rehearsal only';
const inbox = [];
let now = 0;
try {
  for (const migration of ['0001_identity', '0002_learner_credentials', '0003_signup_confirmation']) {
    await db.exec(await readFile(new URL(`../backend/native/${migration}.sql`, import.meta.url), 'utf8'));
  }
  const route = createNativeAuthRehearsal({ db, origin, now: () => now, deliverFixture: (mail) => inbox.push(mail) });
  const call = (action, data = {}, headers = {}, peer = 'fixture-peer', method = 'POST') => route(
    new Request(`${origin}/api/native-auth/${action}`, {
      method, headers: { origin, 'content-type': 'application/json', ...headers },
      ...(method === 'POST' ? { body: JSON.stringify(data) } : {})
    }), peer);
  assert.equal((await call('register', { email }, { origin: 'https://other.invalid' })).status, 403);
  assert.equal((await call('register', {}, {}, 'fixture-peer', 'GET')).status, 405);
  assert.equal(inbox.length, 0);
  assert.equal((await call('confirm', { password: 'a'.repeat(4100) })).status, 400);
  const started = await call('register', { email });
  assert.equal(started.status, 202);
  assert.equal(started.headers.get('cache-control'), 'no-store');
  assert.equal(inbox.length, 1);
  assert.equal(inbox[0].email, email);
  assert.deepEqual(await started.json(), { status: 'pending' });
  assert.equal((await call('login', { email, password })).status, 401);

  const localMessage = inbox[0];
  const confirmed = await call('confirm', { token: localMessage.token, password });
  assert.equal(confirmed.status, 200);
  assert.equal(confirmed.headers.get('set-cookie'), null);
  assert.equal((await call('confirm', { token: localMessage.token, password })).status, 400);
  const duplicate = await call('register', { email });
  assert.equal(duplicate.status, 202);
  assert.deepEqual(await duplicate.json(), { status: 'pending' });
  assert.equal(inbox.length, 1);
  const signedIn = await call('login', { email, password });
  assert.equal(signedIn.status, 200);
  assert.deepEqual(await signedIn.json(), { status: 'signed_in' });
  const sessionCookie = signedIn.headers.get('set-cookie');
  assert.match(sessionCookie, /^__Host-lexipfad_session=[A-Za-z0-9_-]+; Path=\/; Max-Age=43200; Secure; HttpOnly; SameSite=Lax$/);
  const jar = sessionCookie.split(';')[0];
  assert.equal((await call('session')).status, 401);
  const account = await (await call('session', {}, { cookie: jar })).json();
  assert.equal(account.account.role, 'learner');
  const loggedOut = await call('logout', {}, { cookie: jar });
  assert.match(loggedOut.headers.get('set-cookie'), /Max-Age=0/);
  assert.equal((await call('session', {}, { cookie: jar })).status, 401);
  for (let i = 0; i < 4; i++) assert.equal((await call('register', { email }, {}, 'limit-fixture')).status, 202);
  assert.equal((await call('register', { email }, {}, 'limit-fixture')).status, 429);
  now = 600_000;
  assert.equal((await call('register', { email }, {}, 'limit-fixture')).status, 202);
  console.log('Isolated auth request rehearsal passed: registration, confirmation, sign in/out, secure cookie flags, origin, bounds, and throttling.');
} finally { await db.close(); }
