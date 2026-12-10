import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { createNativeAuthRehearsal } from '../server/native-auth-rehearsal.mjs';
import { nativeLearnerAuth } from '../server/native-learner-auth.mjs';

const { PGlite } = createRequire(import.meta.url)(process.env.LEX_FIXTURE_PGLITE_MODULE || '@electric-sql/pglite');
const db = new PGlite('memory://');
const origin = 'https://lexipfad.example.invalid';
const email = 'learner@example.invalid';
const staff = 'staff@example.invalid';
const before = 'a synthetic old passphrase';
const after = 'a synthetic new passphrase';
const inbox = [];
try {
  for (const migration of ['0001_identity', '0002_learner_credentials', '0003_signup_confirmation',
    '0004_signup_context','0005_password_recovery']) {
    await db.exec(await readFile(new URL(`../backend/native/${migration}.sql`, import.meta.url), 'utf8'));
  }
  const auth = nativeLearnerAuth(db);
  const learner = await auth.registerWithVerifiedEmail(email, before);
  const staffAccount = await auth.registerWithVerifiedEmail(staff, before);
  await db.query("UPDATE lex_identity.accounts SET role='editor' WHERE id=$1", [staffAccount.id]);
  const route = createNativeAuthRehearsal({ db, origin, deliverFixture() {},
    deliverRecoveryFixture: (mail) => inbox.push(mail) });
  const call = (action, data={}, options={}) => route(new Request(origin+'/api/native-auth/'+action, {
    method:'POST', headers:{origin, 'content-type':'application/json', ...(options.headers || {})},
    body:JSON.stringify(data)
  }), options.peer || 'fixture-default');
  const login = (password) => call('login', { email, password });
  const status = (cookie) => call('session', {}, {headers:{cookie}});
  const old = await login(before);
  const oldCookie = old.headers.get('set-cookie').split(';')[0];
  assert.equal((await status(oldCookie)).status, 200);
  const reset = (token, password=after) => call('recovery-complete',{token,password}, {peer:'fixture-confirm'});
  for (const address of [email, 'unknown@example.invalid', staff]) {
    const response = await call('recovery',{email:address});
    assert.equal(response.status,202);
    assert.deepEqual(await response.json(),{status:'pending'});
  }
  assert.equal(inbox.length,1);
  const first = inbox[0].token;
  const { token_digest } = (await db.query('SELECT token_digest FROM lex_identity.password_recoveries')).rows[0];
  assert.notEqual(token_digest.toString('base64url'),first);
  await db.query(`UPDATE lex_identity.password_recoveries SET issued_at=statement_timestamp()-interval '31 minutes',
    expires_at=statement_timestamp()-interval '1 minute'`);
  assert.equal((await reset(first)).status,400);
  const issue = () => call('recovery',{email},{peer:'fixture-second'});
  await issue();
  await issue();
  assert.equal((await reset(inbox[1].token)).status,400);
  const latest = inbox[2].token;
  assert.equal((await reset(latest,'short')).status,400);
  const changed=await reset(latest);
  assert.equal(changed.status,200);
  assert.equal(changed.headers.get('set-cookie'),null);
  assert.equal((await reset(latest)).status,400);
  assert.equal((await status(oldCookie)).status,401);
  assert.equal((await login(before)).status,401);
  assert.equal((await login(after)).status,200);

  await call('recovery',{email},{peer:'fixture-promoted'});
  const beforePromotion=inbox.at(-1).token;
  await db.query("UPDATE lex_identity.accounts SET role='editor' WHERE id=$1", [learner.id]);
  assert.equal((await reset(beforePromotion)).status,400);
  console.log('Native recovery QA passed: neutral response, learner-only delivery, expiry, replacement, consumption, session invalidation, old and new password, changed role.');
} finally { await db.close(); }
