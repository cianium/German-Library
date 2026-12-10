import { createHash, randomBytes } from 'node:crypto';
import { canonicalEmail, learnerPasswordDigest } from './native-learner-auth.mjs';

const tokenShape = (value) => typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value) &&
  Buffer.from(value, 'base64url').toString('base64url') === value;
const digest = (token) => createHash('sha256').update(token, 'ascii').digest();

// Server-only. issue's return value is for a trusted mail dispatcher only,
// never part of a public response. A caller must enforce abuse limits first.
export function nativeSignupConfirmation(db) {
  return {
    async issue(emailInput) {
      const email = canonicalEmail(emailInput);
      if (!email) return null;
      const token = randomBytes(32).toString('base64url');
      const { rows } = await db.query(
        `INSERT INTO lex_identity.signup_confirmations (email, token_digest, issued_at, expires_at)
         SELECT $1::text, $2::bytea, statement_timestamp(), statement_timestamp() + interval '30 minutes'
         WHERE NOT EXISTS (SELECT 1 FROM lex_identity.accounts WHERE verified_email = $1::text)
         ON CONFLICT (email) DO UPDATE SET token_digest = excluded.token_digest,
           issued_at = excluded.issued_at, expires_at = excluded.expires_at
         RETURNING expires_at`, [email, digest(token)]);
      return rows[0] ? { email, token, expiresAt: rows[0].expires_at } : null;
    },
    async complete(token, password) {
      if (!tokenShape(token)) return null;
      const hash = digest(token);
      const ready = await db.query(
        `SELECT 1 FROM lex_identity.signup_confirmations
         WHERE token_digest = $1::bytea AND expires_at > statement_timestamp()`, [hash]);
      if (!ready.rows.length) return null;
      const passwordDigest = await learnerPasswordDigest(password);
      if (!passwordDigest) return null;
      // Recheck expiry atomically and take the email from the consumed record, not from the browser.
      const { rows } = await db.query(
        `WITH confirmed AS (
           DELETE FROM lex_identity.signup_confirmations
           WHERE token_digest = $1::bytea AND expires_at > statement_timestamp()
           RETURNING email
         )
         INSERT INTO lex_identity.accounts (verified_email, password_digest, role)
         SELECT email, $2, 'learner' FROM confirmed
         ON CONFLICT (verified_email) DO NOTHING RETURNING id`, [hash, passwordDigest]);
      return rows[0] ?? null;
    }
  };
}
