import {createHmac,randomBytes,randomInt,randomUUID} from 'node:crypto';
import {nativeSessionDigest,nativeSessions} from './native-sessions.mjs';

const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const DIGITS=/^[0-9]{6}$/;
const GRANT=/^[A-Za-z0-9_-]{43}$/;
const textDigits=value=>value.replace(/[۰-۹٠-٩]/g,d=>String(d.codePointAt(0)-(d>='۰'?0x06f0:0x0660)));
export function canonicalOtpPhone(value){
 if(typeof value!=='string'||value.length>40)return null;
 let phone=textDigits(value).trim().replace(/[ ()-]/g,'');
 if(/^09[0-9]{9}$/.test(phone))phone='+98'+phone.slice(1);
 return /^\+[1-9][0-9]{7,14}$/.test(phone)?phone:null;
}
function name(value){
 if(typeof value!=='string'||value.length>90||!value.isWellFormed())return null;
 const n=value.trim().normalize('NFC');
 return [...n].length<=40&&/^[\p{L}\p{M}]+(?:[ ’'\u200c-][\p{L}\p{M}]+)*$/u.test(n)?n:null;
}
const INSERT_REQUEST_SQL=`
 WITH t AS(SELECT statement_timestamp() AS n),
  recent AS (
    SELECT s.account_id FROM lex_identity.sessions s JOIN lex_identity.accounts a
      ON a.id=s.account_id AND a.session_epoch=s.account_epoch
    WHERE s.token_digest=$7::bytea AND s.expires_at>(SELECT n FROM t)
      AND s.created_at>(SELECT n FROM t)-interval '15 minutes'
      AND a.role='learner' AND a.enabled AND a.verified_phone_key IS NULL
  ), budget AS (
    INSERT INTO lex_identity.phone_request_budgets(scope_key,window_at,used)
    SELECT b.key,date_trunc('hour',t.n),1
    FROM (VALUES ($4::bytea),($5::bytea),($6::bytea)) b(key) CROSS JOIN t ORDER BY b.key
    ON CONFLICT(scope_key,window_at) DO UPDATE SET used=lex_identity.phone_request_budgets.used+1
    WHERE lex_identity.phone_request_budgets.used<CASE
      WHEN excluded.scope_key=$4::bytea THEN 4 WHEN excluded.scope_key=$5::bytea THEN 12 ELSE 60 END
    RETURNING scope_key
  )
  INSERT INTO lex_identity.phone_challenges(phone_key,id,code_digest,issued_at,expires_at,link_account_id,link_session_digest)
  SELECT $1,$2,$3,t.n,t.n+interval '5 minutes',(SELECT account_id FROM recent),$7
  FROM t WHERE (SELECT count(*) FROM budget)=3 AND ($7::bytea IS NULL OR EXISTS (SELECT 1 FROM recent))
  ON CONFLICT(phone_key) DO UPDATE SET id=excluded.id,code_digest=excluded.code_digest,
    issued_at=excluded.issued_at,expires_at=excluded.expires_at,attempts=0,verified_at=NULL,grant_digest=NULL,
    consumed_at=NULL,link_account_id=excluded.link_account_id,link_session_digest=excluded.link_session_digest
    WHERE lex_identity.phone_challenges.issued_at <= statement_timestamp()-interval '45 seconds'
  RETURNING id`;

// Isolated fixture only. Browser/HTTP callers must derive peer from a trusted
// listener and obtain linkSession only from the secure cookie. Never log inputs,
// delivery payloads, grants or sessions; production delivery is not wired.
export function nativeLearnerPhoneOtp(db,{secret,deliverFixture,acceptNumber}={}){
 if(!Buffer.isBuffer(secret)||secret.length!==32||typeof deliverFixture!=='function'||typeof acceptNumber!=='function')
   throw TypeError('Expected isolated OTP key, fixture delivery and explicit number policy.');
 const mac=(purpose,data)=>createHmac('sha256',secret).update(purpose).update('\0').update(data).digest();
 const sessions=nativeSessions(db);
 const pending=challenge=>({status:'pending',challenge});
 const completeSession=async row=>{
   const session=row&&await sessions.issueAfterVerification(row.id,row.session_epoch);
   return session?{status:'signed_in',accountId:row.id,session}:null;
 };
 return {
   // Internal housekeeping only; never expose this as a browser action.
   async pruneExpired(){
     const {rows:[result]}=await db.query(`WITH dead_challenges AS (
       SELECT phone_key FROM lex_identity.phone_challenges WHERE expires_at<=statement_timestamp()
       ORDER BY expires_at LIMIT 1000 FOR UPDATE SKIP LOCKED
     ), removed_challenges AS (
       DELETE FROM lex_identity.phone_challenges c USING dead_challenges d WHERE c.phone_key=d.phone_key RETURNING c.id
     ), dead_budgets AS (
       SELECT scope_key,window_at FROM lex_identity.phone_request_budgets
       WHERE window_at<date_trunc('hour',statement_timestamp())-interval '1 hour'
       ORDER BY window_at LIMIT 1000 FOR UPDATE SKIP LOCKED
     ), removed_budgets AS (
       DELETE FROM lex_identity.phone_request_budgets b USING dead_budgets d
       WHERE (b.scope_key,b.window_at)=(d.scope_key,d.window_at) RETURNING b.scope_key
     )
     SELECT (SELECT count(*)::int FROM removed_challenges) AS challenges,
       (SELECT count(*)::int FROM removed_budgets) AS budgets`);
     return result;
   },
   async request(input,{peer,linkSession}={}){
     const phone=canonicalOtpPhone(input), id=randomUUID();
     if(!phone||!acceptNumber(phone)||typeof peer!=='string'||!peer||peer.length>128)return pending(id);
     const session=linkSession===undefined?null:nativeSessionDigest(linkSession);
     if(linkSession!==undefined&&!session)return pending(id);
     const code=String(randomInt(1_000_000)).padStart(6,'0');
     const {rows}=await db.query(INSERT_REQUEST_SQL,[mac('phone',phone),id,mac('otp',id+':'+code),
       mac('number-budget',phone),mac('peer-budget',peer),mac('global-budget','all'),session]);
     if(rows.length){
       try{await deliverFixture({phone,code,challenge:id});}catch{/* return identical state */}
     }
     return pending(id);
   },
   async verify(id,rawCode,{linkSession}={}){
     if(typeof id!=='string'||!UUID.test(id)||typeof rawCode!=='string'||!DIGITS.test(textDigits(rawCode)))return null;
     const proof=linkSession===undefined?null:nativeSessionDigest(linkSession);
     if(linkSession!==undefined&&!proof)return null;
     const grant=randomBytes(32).toString('base64url');
     const {rows:[row]}=await db.query(
       `WITH checked AS (
         UPDATE lex_identity.phone_challenges SET
           attempts=attempts+1,
           verified_at=CASE WHEN code_digest=$2::bytea THEN statement_timestamp() END,
           grant_digest=CASE WHEN code_digest=$2::bytea THEN $3::bytea END
         WHERE id=$1::uuid AND verified_at IS NULL AND expires_at>statement_timestamp() AND attempts<5
           AND link_session_digest IS NOT DISTINCT FROM $4::bytea
         RETURNING phone_key,verified_at,link_account_id
       )
       SELECT c.link_account_id,a.id,a.enabled,a.role,a.session_epoch
       FROM checked c LEFT JOIN lex_identity.accounts a ON a.verified_phone_key=c.phone_key
       WHERE c.verified_at IS NOT NULL`,[id,mac('otp',id+':'+textDigits(rawCode)),mac('grant',id+':'+grant),proof]);
     if(!row)return null;
     if(row.link_account_id)return {status:'link_verified',grant};
     if(!row.id)return {status:'profile_required',grant};
     if(!row.enabled||row.role!=='learner')return null;
     const done=await db.query(
       `UPDATE lex_identity.phone_challenges SET consumed_at=statement_timestamp(),grant_digest=NULL
        WHERE id=$1 AND consumed_at IS NULL AND grant_digest=$2 AND expires_at>statement_timestamp()
        RETURNING id`,[id,mac('grant',id+':'+grant)]);
     return done.rows.length?completeSession(row):null;
   },
   async createProfile(id,grant,{firstName,lastName}={}){
     const first=name(firstName),last=name(lastName);
     if(typeof id!=='string'||!UUID.test(id)||typeof grant!=='string'||!GRANT.test(grant)||!first||!last)return null;
     const {rows:[row]}=await db.query(
       `WITH used AS (
        UPDATE lex_identity.phone_challenges SET consumed_at=statement_timestamp(),grant_digest=NULL
        WHERE id=$1::uuid AND grant_digest=$2 AND consumed_at IS NULL AND verified_at IS NOT NULL
          AND expires_at>statement_timestamp() AND link_account_id IS NULL RETURNING phone_key
       )
       INSERT INTO lex_identity.accounts(verified_phone_key,first_name,last_name,display_name,role)
       SELECT phone_key,$3,$4,left($3||' '||$4,80),'learner' FROM used
       ON CONFLICT(verified_phone_key) DO NOTHING RETURNING id,session_epoch`,[id,mac('grant',id+':'+grant),first,last]);
     return completeSession(row);
   },
   async linkVerifiedPhone(id,grant,linkSession){
     const digest=nativeSessionDigest(linkSession);
     if(!digest||typeof id!=='string'||!UUID.test(id)||typeof grant!=='string'||!GRANT.test(grant))return null;
     try{
       const {rows:[row]}=await db.query(
        `WITH used AS (
         UPDATE lex_identity.phone_challenges AS c SET consumed_at=statement_timestamp(),grant_digest=NULL
         FROM lex_identity.sessions s JOIN lex_identity.accounts a ON a.id=s.account_id AND a.session_epoch=s.account_epoch
         WHERE c.id=$1::uuid AND c.grant_digest=$2 AND c.consumed_at IS NULL
           AND c.verified_at IS NOT NULL AND c.expires_at>statement_timestamp()
           AND c.link_session_digest=s.token_digest AND s.token_digest=$3
           AND s.expires_at>statement_timestamp() AND s.created_at>statement_timestamp()-interval '15 minutes'
           AND c.link_account_id=a.id AND a.role='learner' AND a.enabled AND a.verified_phone_key IS NULL
         RETURNING c.phone_key,c.link_account_id
        )
        UPDATE lex_identity.accounts a SET verified_phone_key=u.phone_key FROM used u
        WHERE a.id=u.link_account_id AND a.role='learner' AND a.enabled AND a.verified_phone_key IS NULL
          AND NOT EXISTS (SELECT 1 FROM lex_identity.accounts owner WHERE owner.verified_phone_key=u.phone_key)
        RETURNING id,session_epoch`,[id,mac('grant',id+':'+grant),digest]);
       return completeSession(row);
     }catch(error){if(error?.code==='23505')return null;throw error;}
   }
 };
}
