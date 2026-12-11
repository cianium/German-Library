import { nativeLearnerAuth } from './native-learner-auth.mjs';
import { nativeSignupConfirmation, signupDestination } from './native-signup-confirmation.mjs';
import { nativeLearnerRecovery } from './native-learner-recovery.mjs';
import { nativeSessions } from './native-sessions.mjs';

const COOKIE = '__Host-lexipfad_session';
const actions = new Map([
  ['/api/native-auth/register', ['register', 4]],
  ['/api/native-auth/confirm', ['confirm', 6]],
  ['/api/native-auth/recovery', ['recovery', 4]],
  ['/api/native-auth/recovery-check', ['recovery-check', 10]],
  ['/api/native-auth/recovery-complete', ['recovery-complete', 6]],
  ['/api/native-auth/login', ['login', 8]],
  ['/api/native-auth/session', ['session', 60]],
  ['/api/native-auth/logout', ['logout', 15]]
]);
const cookie = (value, age) => `${COOKIE}=${value}; Path=/; Max-Age=${age}; Secure; HttpOnly; SameSite=Lax`;
const reply = (status, data, extra = {}) => new Response(JSON.stringify(data), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra }
});
const issueResponse = () => reply(202, { status: 'pending' });

async function readJson(request) {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') || '')) return null;
  const reader = request.body?.getReader();
  if (!reader) return null;
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 4096) { await reader.cancel(); return null; }
      chunks.push(Buffer.from(value));
    }
    const body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
    return body && typeof body === 'object' && !Array.isArray(body) ? body : null;
  } catch {
    return null;
  } finally { reader.releaseLock(); }
}

function sessionToken(request) {
  const values = (request.headers.get('cookie') || '').split(';').map(x => x.trim())
    .filter(x => x.startsWith(`${COOKIE}=`));
  return values.length === 1 ? values[0].slice(COOKIE.length + 1) : null;
}

// Internal isolated rehearsal handler, deliberately not imported by the public server.
// peerKey must come from the trusted listener, never a request header.
export function createNativeAuthRehearsal({ db, origin, deliverFixture, deliverRecoveryFixture, now = Date.now }) {
  const canonical = new URL(origin);
  if (canonical.origin !== origin || canonical.protocol !== 'https:' || typeof deliverFixture !== 'function') {
    throw new TypeError('Expected an HTTPS origin and a simulated delivery callback.');
  }
  const register = nativeSignupConfirmation(db);
  const learner = nativeLearnerAuth(db);
  const sessions = nativeSessions(db);
  const recovery = nativeLearnerRecovery(db);
  const limits = new Map();
  let stamp = -1;
  function allow(peer, operation, limit) {
    const current = Math.floor(now() / 600_000);
    if (stamp !== current) { limits.clear(); stamp = current; }
    const key = `${operation}:${peer}`;
    const global = `total:${operation}`;
    const count = limits.get(key) || 0;
    const total = limits.get(global) || 0;
    if (count >= limit || total >= limit * 16 || (!limits.has(key) && limits.size >= 1024)) return false;
    limits.set(key, count + 1);
    limits.set(global, total + 1);
    return true;
  }
  return async (request, peerKey) => {
    const url = new URL(request.url);
    const action = actions.get(url.pathname);
    if (url.origin !== origin || !action || url.search) return reply(404, { status: 'not_found' });
    if (request.method !== 'POST') return reply(405, { status: 'method_not_allowed' }, { Allow: 'POST' });
    if (request.headers.get('origin') !== origin) return reply(403, { status: 'forbidden' });
    const [operation, max] = action;
    if (typeof peerKey !== 'string' || !peerKey || peerKey.length > 128 || !allow(peerKey, operation, max)) {
      return reply(429, { status: 'retry_later' });
    }
    const input = await readJson(request);
    if (!input) return reply(400, { status: 'invalid' });
    try {
      if (operation === 'register') {
        const issued = await register.issue(input.email, input.resume);
        if (issued) {
          try { await deliverFixture(issued); } catch { /* Do not disclose delivery or account state. */ }
        }
        return issueResponse();
      }
      if (operation === 'confirm') {
        const confirmed = await register.complete(input.token, input.password, input.displayName);
        return confirmed ? reply(200, { status: 'confirmed', resume: confirmed.resume_key, next: signupDestination(confirmed.resume_key) }) : reply(400, { status: 'invalid' });
      }
      if (operation === 'recovery') {
        if (typeof deliverRecoveryFixture !== 'function') return issueResponse();
        const issued = await recovery.issue(input.email);
        if (issued) {
          try { await deliverRecoveryFixture(issued); } catch { /* Do not disclose account state. */ }
        }
        return issueResponse();
      }
      if(operation==='recovery-check'){
        const valid=typeof deliverRecoveryFixture==='function'&&await recovery.canUse(input.token);
        return valid?reply(200,{status:'ready'}):reply(400,{status:'invalid'});
      }
      if (operation === 'recovery-complete') {
        if (typeof deliverRecoveryFixture !== 'function') return reply(404, { status: 'not_found' });
        return await recovery.complete(input.token, input.password)
          ? reply(200, { status: 'changed' }) : reply(400, { status: 'invalid' });
      }
      if (operation === 'login') {
        const session = await learner.signIn(input.email, input.password);
        return session ? reply(200, { status: 'signed_in', next: signupDestination(input.resume) }, { 'Set-Cookie': cookie(session.token, 43_200) })
          : reply(401, { status: 'unauthenticated' });
      }
      if (operation === 'logout') {
        await sessions.revoke(sessionToken(request));
        return reply(200, { status: 'signed_out' }, { 'Set-Cookie': cookie('', 0) });
      }
      const account = await sessions.resolveLearnerProfile(sessionToken(request));
      return account ? reply(200, { status: 'signed_in', account }) : reply(401, { status: 'unauthenticated' });
    } catch (error) {
      if (error?.code === 'LEX_AUTH_BUSY') return reply(503, { status: 'retry_later' });
      throw error;
    }
  };
}
