import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { nativeLearnerAuth } from '../server/native-learner-auth.mjs';
import { nativeSessions } from '../server/native-sessions.mjs';

const { PGlite } = createRequire(import.meta.url)(process.env.LEX_FIXTURE_PGLITE_MODULE || '@electric-sql/pglite');
const db = new PGlite('memory://');
try {
  for (const migration of ['0001_identity', '0002_learner_credentials']) {
    await db.exec(await readFile(new URL(`../backend/native/${migration}.sql`, import.meta.url), 'utf8'));
  }
  const auth = nativeLearnerAuth(db);
  const sessions = nativeSessions(db);
  const email = 'learner@example.invalid';
  const password = 'این یک رمز ساختگی برای آزمون Lexipfad است';
  const other = 'a different synthetic password';
  assert.equal(await auth.registerWithVerifiedEmail(email, 'too short'), null);
  const { id } = await auth.registerWithVerifiedEmail(' Learner@EXAMPLE.INVALID ', password, 'admin');
  const current = async () => (await db.query('SELECT role, verified_email, password_digest FROM lex_identity.accounts WHERE id = $1', [id])).rows[0];
  const before = await current();
  assert.equal(before.verified_email, email);
  assert.equal(before.role, 'learner');
  assert.match(before.password_digest, /^scrypt-v1\$[a-f0-9]{32}\$[a-f0-9]{64}$/);
  assert.equal(await auth.registerWithVerifiedEmail(email, other), null);
  assert.deepEqual(await current(), before);
  assert.equal(await auth.signIn(email, other), null);
  assert.equal(await auth.signIn('missing@example.invalid', password), null);
  const { token } = await auth.signIn(email, password);
  assert.deepEqual(await sessions.resolve(token), { id, role: 'learner' });
  await db.query("UPDATE lex_identity.accounts SET role = 'editor' WHERE id = $1", [id]);
  assert.equal(await auth.signIn(email, password), null);
  assert.equal(await sessions.resolve(token), null);
  await db.query("UPDATE lex_identity.accounts SET role = 'learner' WHERE id = $1", [id]);
  const live = await auth.signIn(email, password);
  await db.query("UPDATE lex_identity.accounts SET verified_email = 'renamed@example.invalid' WHERE id = $1", [id]);
  assert.equal(await sessions.resolve(live.token), null);
  assert.equal(await auth.signIn(email, password), null);
  const afterRename = await auth.signIn('renamed@example.invalid', password);
  assert.ok(afterRename);
  await auth.registerWithVerifiedEmail('replacement-fixture@example.invalid', other);
  const replacement = (await db.query(
    'SELECT password_digest FROM lex_identity.accounts WHERE verified_email = $1',
    ['replacement-fixture@example.invalid'])).rows[0].password_digest;
  await db.query('UPDATE lex_identity.accounts SET password_digest = $1 WHERE id = $2', [replacement, id]);
  assert.equal(await sessions.resolve(afterRename.token), null);
  assert.equal(await auth.signIn('renamed@example.invalid', password), null);
  assert.ok(await auth.signIn('renamed@example.invalid', other));
  console.log('Native learner auth QA passed: additive migration, Unicode password, normalization, unique identity, session, staff denial, credential-change revocation.');
} finally {
  await db.close();
}
