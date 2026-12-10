import {createCipheriv,createDecipheriv,createHmac,randomBytes,timingSafeEqual} from 'node:crypto';
import {canonicalEmail,verifyNativePassword} from './native-learner-auth.mjs';
import {nativeSessionDigest} from './native-sessions.mjs';
const seedSize=20,ivSize=12,tagSize=16;
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const aad=id=>Buffer.from('lexipfad:staff-totp:v1:'+id,'ascii');
const keyOK=key=>Buffer.isBuffer(key)&&key.length===32;

// Offline enrollment primitive for a trusted operator; never exposed as an API.
export function sealStaffTotp(seed,key,id){
  if(!Buffer.isBuffer(seed)||seed.length!==seedSize||!keyOK(key)||!uuid.test(id))throw Error('Invalid enrollment input.');
  const iv=randomBytes(ivSize),cipher=createCipheriv('aes-256-gcm',key,iv);
  cipher.setAAD(aad(id));
  return Buffer.concat([iv,cipher.update(seed),cipher.final(),cipher.getAuthTag()]);
}
function openStaffTotp(sealed,key,id){
  if(sealed.length!==ivSize+seedSize+tagSize)throw Error('Invalid sealed seed.');
  const decipher=createDecipheriv('aes-256-gcm',key,sealed.subarray(0,ivSize));
  decipher.setAAD(aad(id));
  decipher.setAuthTag(sealed.subarray(ivSize+seedSize));
  return Buffer.concat([decipher.update(sealed.subarray(ivSize,ivSize+seedSize)),decipher.final()]);
}
// RFC 6238 30-second step, six decimal digits, HMAC-SHA-1 for authenticator compatibility.
export function staffTotpAt(seed,counter){
  const msg=Buffer.alloc(8);msg.writeBigUInt64BE(BigInt(counter));
  const digest=createHmac('sha1',seed).update(msg).digest(),offset=digest.at(-1)&15;
  return String((digest.readUInt32BE(offset)&0x7fffffff)%1000000).padStart(6,'0');
}

export function nativeStaffAuth(db,key,{now=Date.now}={}){
  if(!keyOK(key))throw Error('Staff MFA needs a server-only key.');
  const storedKey=Buffer.from(key);
  return async ({email:enteredEmail,password,otp})=>{
    const email=canonicalEmail(enteredEmail);
    if(!email||typeof otp!=='string'||!/^\d{6}$/.test(otp)||typeof password!=='string')return null;
    const {rows:[global]}=await db.query(
      `INSERT INTO lex_identity.staff_login_budget AS b(id,budget_window,attempts)
       VALUES (1,floor(extract(epoch from statement_timestamp())/600)::bigint,1)
       ON CONFLICT(id) DO UPDATE SET budget_window=EXCLUDED.budget_window,
        attempts=CASE WHEN b.budget_window=EXCLUDED.budget_window THEN b.attempts+1 ELSE 1 END
       WHERE b.budget_window<EXCLUDED.budget_window OR (b.budget_window=EXCLUDED.budget_window AND b.attempts<100)
       RETURNING id`);
    if(!global)return null;
    const {rows:[record]}=await db.query(
      `UPDATE lex_identity.staff_credentials c
       SET budget_window=w.t,attempts=CASE WHEN c.budget_window=w.t THEN c.attempts+1 ELSE 1 END
       FROM lex_identity.accounts a CROSS JOIN
         (SELECT floor(extract(epoch from statement_timestamp())/600)::bigint AS t) w
       WHERE c.email=$1 AND c.account_id=a.id AND a.enabled AND a.role='admin'
        AND (c.budget_window IS NULL OR c.budget_window<w.t OR (c.budget_window=w.t AND c.attempts<6))
       RETURNING a.id,a.session_epoch,c.password_digest,c.totp_ciphertext`,[email]);
    if(!await verifyNativePassword(password,record?.password_digest)||!record)return null;
    let seed;
    try{seed=openStaffTotp(Buffer.from(record.totp_ciphertext),storedKey,record.id);}catch{return null;}
    const counter=Math.floor(now()/30000);
    if(!Number.isSafeInteger(counter)||counter<1){seed.fill(0);return null;}
    const entered=Buffer.from(otp,'ascii');
    const exact=timingSafeEqual(entered,Buffer.from(staffTotpAt(seed,counter),'ascii'));
    const prior=timingSafeEqual(entered,Buffer.from(staffTotpAt(seed,counter-1),'ascii'));
    seed.fill(0);
    if(!exact&&!prior)return null;
    const token=randomBytes(32).toString('base64url');
    const {rows:[session]}=await db.query(
      `WITH accepted AS (
         UPDATE lex_identity.staff_credentials c SET last_counter=$1
         FROM lex_identity.accounts a WHERE c.account_id=a.id AND a.id=$2
         AND a.enabled AND a.role='admin' AND a.session_epoch=$3
         AND c.password_digest=$4 AND c.totp_ciphertext=$5::bytea AND c.last_counter<$1
         RETURNING a.id,a.session_epoch
       )
       INSERT INTO lex_identity.sessions(token_digest,account_id,account_epoch,expires_at,staff_mfa_at)
       SELECT $6::bytea,id,session_epoch,statement_timestamp()+interval '2 hours',statement_timestamp()
       FROM accepted RETURNING expires_at`,[exact?counter:counter-1,record.id,record.session_epoch,
       record.password_digest,record.totp_ciphertext,nativeSessionDigest(token)]);
    return session?{token,expiresAt:session.expires_at}:null;
  };
}
