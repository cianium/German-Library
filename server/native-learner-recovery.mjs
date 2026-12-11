import { createHash, randomBytes } from 'node:crypto';
import { canonicalEmail, learnerPasswordDigest } from './native-learner-auth.mjs';

const tokenShape = (value) => typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value) &&
  Buffer.from(value, 'base64url').toString('base64url') === value;
const digest = (token) => createHash('sha256').update(token, 'ascii').digest();

// Issued tokens belong in a trusted delivery channel; never in a public response.
export function nativeLearnerRecovery(db) {
  async function canUse(token){
    if(!tokenShape(token))return false;
    const {rows}=await db.query(
      `SELECT 1 FROM lex_identity.password_recoveries r
       JOIN lex_identity.accounts a ON a.id=r.account_id AND a.session_epoch=r.account_epoch
       WHERE r.token_digest=$1::bytea AND r.expires_at>statement_timestamp() AND a.enabled AND a.role='learner'`,[digest(token)]);
    return rows.length===1;
  }
  return {
    canUse,
    async issue(emailInput) {
      const email = canonicalEmail(emailInput);
      if (!email) return null;
      const token = randomBytes(32).toString('base64url');
      const { rows } = await db.query(
        `INSERT INTO lex_identity.password_recoveries
           (account_id, account_epoch, token_digest, issued_at, expires_at)
         SELECT id, session_epoch, $2::bytea, statement_timestamp(),
           statement_timestamp() + interval '30 minutes'
         FROM lex_identity.accounts
         WHERE verified_email = $1 AND enabled AND role = 'learner' AND password_digest IS NOT NULL
         ON CONFLICT (account_id) DO UPDATE SET account_epoch = excluded.account_epoch,
           token_digest = excluded.token_digest, issued_at = excluded.issued_at, expires_at = excluded.expires_at
         RETURNING expires_at`, [email, digest(token)]);
      return rows[0] ? { email, token, expiresAt: rows[0].expires_at } : null;
    },
    async complete(token, password) {
      if(!await canUse(token))return false;
      const hash=digest(token);
      const passwordDigest = await learnerPasswordDigest(password);
      if (!passwordDigest) return false;
      const { rows } = await db.query(
        `WITH consumed AS (
           DELETE FROM lex_identity.password_recoveries WHERE token_digest = $1::bytea
             AND expires_at > statement_timestamp() RETURNING account_id, account_epoch
         )
         UPDATE lex_identity.accounts AS a SET password_digest = $2
         FROM consumed AS c WHERE a.id = c.account_id AND a.session_epoch = c.account_epoch
           AND a.enabled AND a.role = 'learner'
         RETURNING a.id`, [hash, passwordDigest]);
      return rows.length === 1;
    }
  };
}
