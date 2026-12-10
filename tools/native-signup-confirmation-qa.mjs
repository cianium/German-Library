import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { nativeSignupConfirmation } from '../server/native-signup-confirmation.mjs';
import { nativeLearnerAuth } from '../server/native-learner-auth.mjs';
import { nativeSessions } from '../server/native-sessions.mjs';

const { PGlite } = createRequire(import.meta.url)(process.env.LEX_FIXTURE_PGLITE_MODULE || '@electric-sql/pglite');
const db = new PGlite('memory://');
try {
  for (const migration of ['0001_identity', '0002_learner_credentials', '0003_signup_confirmation', '0004_signup_context']) {
    await db.exec(await readFile(new URL(`../backend/native/${migration}.sql`, import.meta.url), 'utf8'));
  }
  const signup = nativeSignupConfirmation(db);
  const auth = nativeLearnerAuth(db);
  const sessions = nativeSessions(db);
  const email = 'learner@example.invalid';
  const password = 'an invented passphrase for signup only';
  assert.equal(await signup.issue('not-an-email'), null);
  const early = await signup.issue(email);
  const delivery = await signup.issue(' Learner@EXAMPLE.INVALID ');
  assert.equal(delivery.email, email);
  assert.notEqual(early.token, delivery.token);
  assert.equal(await signup.complete(early.token, password), null);
  const pending = (await db.query('SELECT token_digest FROM lex_identity.signup_confirmations')).rows;
  assert.equal(pending.length, 1);
  assert.notEqual(pending[0].token_digest.toString('base64url'), delivery.token);
  assert.equal(await signup.complete(delivery.token, 'short'), null);
  assert.equal((await db.query('SELECT id FROM lex_identity.accounts')).rows.length, 0);
  // Simulated mail delivery: same application-issued token, no mail provider or network.
  const account = await signup.complete(delivery.token, password);
  assert.ok(account.id);
  assert.equal(await signup.complete(delivery.token, password), null);
  assert.equal(await signup.issue(email), null);
  const { token } = await auth.signIn(email, password);
  assert.deepEqual(await sessions.resolve(token), { id: account.id, role: 'learner' });

  const lateEmail = 'late@example.invalid';
  const late = await signup.issue(lateEmail);
  await db.query(
    `UPDATE lex_identity.signup_confirmations SET issued_at = statement_timestamp() - interval '31 minutes',
       expires_at = statement_timestamp() - interval '1 minute' WHERE email = $1`, [lateEmail]);
  assert.equal(await signup.complete(late.token, password), null);
  assert.equal((await db.query('SELECT id FROM lex_identity.accounts')).rows.length, 1);
  const occupied = 'existing@example.invalid';
  const outstanding = await signup.issue(occupied);
  const oldPassword = 'a different synthetic password';
  const existing = await auth.registerWithVerifiedEmail(occupied, oldPassword);
  assert.equal(await signup.complete(outstanding.token, password), null);
  const login = await auth.signIn(occupied, oldPassword);
  assert.deepEqual(await sessions.resolve(login.token), { id: existing.id, role: 'learner' });
  console.log('Native signup QA passed: no account until confirmation, hashed one-time token, replacement, expiry, retry, creation and login.');
} finally {
  await db.close();
}
