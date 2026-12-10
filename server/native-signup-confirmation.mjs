import { createHash, randomBytes } from 'node:crypto';
import { canonicalEmail, learnerPasswordDigest } from './native-learner-auth.mjs';

const tokenShape = (value) => typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value) &&
  Buffer.from(value, 'base64url').toString('base64url') === value;
const digest = (token) => createHash('sha256').update(token, 'ascii').digest();

const resumeKey = (value) => value === 'author-request' ? value : 'profile';
export const signupDestination = (value) => resumeKey(value) === 'author-request'
  ? '/author-request.html' : '/profile.html';

function cleanDisplayName(value) {
  if (typeof value !== 'string' || value.length > 160 || !value.isWellFormed()) return null;
  const name = value.normalize('NFC').trim();
  return name && [...name].length <= 80 && !/[\p{Cc}\u202A-\u202E\u2066-\u2069]/u.test(name) ? name : null;
}

// Server-only. issue's return value is for a trusted mail dispatcher only,
// never part of a public response. A caller must enforce abuse limits first.
export function nativeSignupConfirmation(db) {
  return {
    async issue(emailInput, requestedResumeKey) {
      const email = canonicalEmail(emailInput);
      if (!email) return null;
      const token = randomBytes(32).toString('base64url');
      const { rows } = await db.query(
        `INSERT INTO lex_identity.signup_confirmations (email, token_digest, issued_at, expires_at, resume_key)
         SELECT $1::text, $2::bytea, statement_timestamp(), statement_timestamp() + interval '30 minutes', $3
         WHERE NOT EXISTS (SELECT 1 FROM lex_identity.accounts WHERE verified_email = $1::text)
         ON CONFLICT (email) DO UPDATE SET token_digest = excluded.token_digest,
           issued_at = excluded.issued_at, expires_at = excluded.expires_at, resume_key = excluded.resume_key
         RETURNING expires_at`, [email, digest(token), resumeKey(requestedResumeKey)]);
      return rows[0] ? { email, token, expiresAt: rows[0].expires_at } : null;
    },
    async complete(token, password, displayNameInput = undefined) {
      if (!tokenShape(token)) return null;
      const displayName = cleanDisplayName(displayNameInput);
      if (displayNameInput !== undefined && !displayName) return null;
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
           RETURNING email, resume_key
         ), created AS (
           INSERT INTO lex_identity.accounts (verified_email, password_digest, role, display_name)
           SELECT email, $2, 'learner', $3 FROM confirmed
           ON CONFLICT (verified_email) DO NOTHING RETURNING id
         )
         SELECT created.id, confirmed.resume_key FROM created CROSS JOIN confirmed`, [hash, passwordDigest, displayName]);
      return rows[0] ?? null;
    }
  };
}
