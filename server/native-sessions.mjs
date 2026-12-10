import { createHash, randomBytes } from 'node:crypto';

const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const uuid = (value) => typeof value === 'string' && UUID.test(value);
const tokenShape = (value) => typeof value === 'string' && TOKEN.test(value) &&
  Buffer.from(value, 'base64url').toString('base64url') === value;
const digest = (token) => createHash('sha256').update(token, 'ascii').digest();

// Used by native protected resources to check session and entitlement together.
export const nativeSessionDigest = token => tokenShape(token) ? digest(token) : null;

// Unwired server-only repository. The caller must pass the epoch obtained during
// trusted credential verification, never an id/epoch from a client payload.
export function nativeSessions(db) {
  return {
    async issueAfterVerification(accountId, verifiedEpoch) {
      if (!uuid(accountId) || !uuid(verifiedEpoch)) return null;
      const token = randomBytes(32).toString('base64url');
      const { rows } = await db.query(
        `INSERT INTO lex_identity.sessions (token_digest, account_id, account_epoch, expires_at)
         SELECT $1::bytea, id, session_epoch, statement_timestamp() + interval '12 hours'
         FROM lex_identity.accounts WHERE id = $2::uuid AND session_epoch = $3::uuid AND enabled
         RETURNING expires_at`, [digest(token), accountId, verifiedEpoch]);
      return rows[0] ? { token, expiresAt: rows[0].expires_at } : null;
    },
    async resolve(token) {
      if (!tokenShape(token)) return null;
      const { rows } = await db.query(
        `SELECT a.id, a.role FROM lex_identity.sessions AS s
         JOIN lex_identity.accounts AS a ON a.id = s.account_id AND a.session_epoch = s.account_epoch
         WHERE s.token_digest = $1::bytea AND s.expires_at > statement_timestamp() AND a.enabled`,
        [digest(token)]);
      return rows[0] ?? null;
    },
    async resolveLearnerProfile(token) {
      if (!tokenShape(token)) return null;
      const { rows } = await db.query(
        `SELECT a.id, a.role, a.display_name FROM lex_identity.sessions AS s
         JOIN lex_identity.accounts AS a ON a.id = s.account_id AND a.session_epoch = s.account_epoch
         WHERE s.token_digest = $1::bytea AND s.expires_at > statement_timestamp() AND a.enabled AND a.role = 'learner'`,
        [digest(token)]);
      return rows[0] ?? null;
    },
    async revoke(token) {
      if (!tokenShape(token)) return;
      await db.query('DELETE FROM lex_identity.sessions WHERE token_digest = $1::bytea', [digest(token)]);
    }
  };
}
