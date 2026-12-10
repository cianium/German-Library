import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { nativeSessions } from './native-sessions.mjs';

const derive = promisify(scrypt);
const policy = { N: 2 ** 17, r: 8, p: 1, maxmem: 160 * 1024 * 1024 };
const keyLength = 32;
const COST_LIMIT = 1;
let hashing = 0;
const dummySalt = randomBytes(16);
const dummyHash = randomBytes(keyLength);
const format = /^scrypt-v1\$([a-f0-9]{32})\$([a-f0-9]{64})$/;

export function canonicalEmail(value) {
  if (typeof value !== 'string' || value.length > 260) return null;
  const email = value.trim().toLowerCase();
  const local = email.split('@')[0];
  return email.length <= 254 && local.length <= 64 &&
    /^[a-z0-9_+%-]+(?:\.[a-z0-9_+%-]+)*@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(email)
    ? email : null;
}

function validPassword(value) {
  return typeof value === 'string' && value.length <= 512 &&
    Buffer.byteLength(value, 'utf8') <= 512 && value.isWellFormed() &&
    [...value].length >= 15;
}

async function hashWithinBudget(password, salt) {
  if (hashing >= COST_LIMIT) throw Object.assign(new Error('Authentication busy'), { code: 'LEX_AUTH_BUSY' });
  hashing++;
  try {
    return await derive(password, salt, keyLength, policy);
  } finally {
    hashing--;
  }
}

export async function learnerPasswordDigest(password) {
  if (!validPassword(password)) return null;
  const salt = randomBytes(16);
  const hash = await hashWithinBudget(password, salt);
  return ['scrypt-v1', salt.toString('hex'), hash.toString('hex')].join('$');
}

// Common password verifier and work budget for both isolated sign-in paths.
export async function verifyNativePassword(password,encoded){
  if(!validPassword(password))return false;
  const record=typeof encoded==='string' ? encoded.match(format) : null;
  const computed=await hashWithinBudget(password,record ? Buffer.from(record[1],'hex') : dummySalt);
  return Boolean(timingSafeEqual(computed,record ? Buffer.from(record[2],'hex') : dummyHash)&&record);
}

// Internal only: do not expose until proof of email ownership, rate limits and
// secure cookie handling are wired. Staff cannot use this password-only flow.
export function nativeLearnerAuth(db) {
  const sessions = nativeSessions(db);
  return {
    async registerWithVerifiedEmail(emailFromTrustedVerification, password) {
      const email = canonicalEmail(emailFromTrustedVerification);
      if (!email) return null;
      const passwordDigest = await learnerPasswordDigest(password);
      if (!passwordDigest) return null;
      const { rows } = await db.query(
        `INSERT INTO lex_identity.accounts (verified_email, password_digest, role)
         VALUES ($1, $2, 'learner') ON CONFLICT (verified_email) DO NOTHING RETURNING id`,
        [email, passwordDigest]);
      return rows[0] ?? null;
    },
    async signIn(emailInput, password) {
      const email = canonicalEmail(emailInput);
      if (!email || !validPassword(password)) return null;
      const { rows } = await db.query(
        `SELECT id, session_epoch, password_digest FROM lex_identity.accounts
         WHERE verified_email = $1 AND enabled AND role = 'learner'`, [email]);
      const row = rows[0];
      if(!await verifyNativePassword(password,row?.password_digest)||!row)return null;
      return sessions.issueAfterVerification(row.id, row.session_epoch);
    }
  };
}
