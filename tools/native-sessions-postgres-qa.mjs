import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { nativeSessions } from '../server/native-sessions.mjs';

// Use a fresh embedded PostgreSQL instance; there is no connection to a server.
const modulePath = process.env.LEX_FIXTURE_PGLITE_MODULE || '@electric-sql/pglite';
const { PGlite } = createRequire(import.meta.url)(modulePath);
const db = new PGlite('memory://');
try {
  assert.equal((await db.query("SELECT to_regnamespace('lex_identity') AS existing")).rows[0].existing, null);
  await db.exec(await readFile(new URL('../backend/native/0001_identity.sql', import.meta.url), 'utf8'));
  const sessions = nativeSessions(db);
  const accounts = (await db.query(`INSERT INTO lex_identity.accounts (role)
    VALUES ('learner'), ('author'), ('editor'), ('admin') RETURNING id, role, session_epoch`)).rows;
  const tokens = [];
  for (const { id, role, session_epoch } of accounts) {
    const { token, expiresAt } = await sessions.issueAfterVerification(id, session_epoch);
    tokens.push(token);
    assert.ok(expiresAt > new Date());
    assert.deepEqual(await sessions.resolve(token), { id, role });
    assert.equal(await sessions.issueAfterVerification(id, '00000000-0000-0000-0000-000000000000'), null);
  }
  assert.equal(new Set(tokens).size, accounts.length);
  assert.equal(await sessions.resolve('bad token'), null);
  const stored = (await db.query('SELECT token_digest FROM lex_identity.sessions')).rows;
  assert.equal(stored.length, 4);
  assert.ok(stored.every(({ token_digest }) => token_digest.length === 32
    && !tokens.includes(token_digest.toString('base64url'))));
  await sessions.revoke(tokens[0]);
  assert.equal(await sessions.resolve(tokens[0]), null);
  assert.equal((await sessions.resolve(tokens[1])).role, 'author');

  const editor = accounts[2];
  const newEpoch = (await db.query(
    "UPDATE lex_identity.accounts SET role = 'learner' WHERE id = $1 RETURNING session_epoch",
    [editor.id])).rows[0].session_epoch;
  assert.notEqual(newEpoch, editor.session_epoch);
  assert.equal(await sessions.resolve(tokens[2]), null);
  assert.equal(await sessions.issueAfterVerification(editor.id, editor.session_epoch), null);
  const fresh = await sessions.issueAfterVerification(editor.id, newEpoch);
  assert.deepEqual(await sessions.resolve(fresh.token), { id: editor.id, role: 'learner' });

  const admin = accounts[3];
  const disabled = (await db.query(`UPDATE lex_identity.accounts SET enabled = false WHERE id = $1
    RETURNING session_epoch`, [admin.id])).rows[0].session_epoch;
  assert.equal(await sessions.issueAfterVerification(admin.id, disabled), null);
  await db.query('UPDATE lex_identity.accounts SET enabled = true WHERE id = $1', [admin.id]);
  assert.equal(await sessions.resolve(tokens[3]), null);

  await db.query(`UPDATE lex_identity.sessions SET created_at = statement_timestamp() - interval '13 hours',
    expires_at = statement_timestamp() - interval '1 hour' WHERE account_id = $1`, [accounts[1].id]);
  assert.equal(await sessions.resolve(tokens[1]), null);
  await db.query('CREATE ROLE lex_fixture_visitor NOLOGIN');
  await db.query('SET ROLE lex_fixture_visitor');
  await assert.rejects(db.query('SELECT role FROM lex_identity.accounts'), { code: '42501' });
  await db.query('RESET ROLE');
  console.log('Native PostgreSQL session QA passed: roles, digest-only, logout, expiry, privilege change, disable and re-enable, anonymous database access.');
} finally {
  await db.close();
}
