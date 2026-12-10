import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {nativeMigrationManifest} from '../server/native-migration-preflight.mjs';
import {nativeSessions} from '../server/native-sessions.mjs';
import {nativeMembership} from '../server/native-membership.mjs';
import {reserveNativeCoach} from '../server/native-coach-allowance.mjs';
const require=createRequire(import.meta.url);
const {PGlite}=require(process.env.LEX_FIXTURE_PGLITE_MODULE||'@electric-sql/pglite');
const db=new PGlite('memory://');
try{
  for(const entry of await nativeMigrationManifest())await db.exec(await readFile(new URL('../backend/native/'+entry.filename,import.meta.url),'utf8'));
  const sessions=nativeSessions(db),membership=nativeMembership(db);
  async function learner(n){
    const {rows:[row]}=await db.query("INSERT INTO lex_identity.accounts(role,verified_email,password_digest) VALUES ('learner',$1,'fixture') RETURNING id,session_epoch",
      [n+'@example.invalid']);
    return {...row,token:(await sessions.issueAfterVerification(row.id,row.session_epoch)).token};
  }
  const [free,a,b,c,paid]=await Promise.all(['free','a','b','c','paid'].map(learner));
  const quota=(account,mode='tutor',consent=true)=>reserveNativeCoach(db,{token:account?.token,mode,consent});
  const allCounters=async()=>(await db.query('SELECT (SELECT count(*) FROM lex_billing.coach_account_usage)+(SELECT count(*) FROM lex_billing.coach_platform_usage) AS n')).rows[0].n;
  assert.equal(await quota(null),'membership_required');
  assert.equal(await quota(free),'membership_required');
  for(const account of [a,b,c])assert.equal((await membership.startTrial(account.id)).tier,'trial');
  assert.equal(await quota(a,'tutor',false),'consent_required');
  assert.equal(await quota(a),'unavailable');
  assert.equal(Number(await allCounters()),0);
  await db.query("INSERT INTO lex_billing.coach_limits VALUES ('tutor','trial',2,3),('tutor','paid',4,4),('voice','trial',1,1)");
  const results=await Promise.all([0,1,2].map(()=>quota(a)));
  assert.equal(results.filter(result=>result==='reserved').length,2);
  assert.equal(results.filter(result=>result==='account_limit').length,1);
  assert.equal(await quota(b),'reserved');
  assert.equal(await quota(c),'platform_limit');
  assert.equal((await db.query("SELECT used FROM lex_billing.coach_account_usage WHERE account_id=$1 AND mode='tutor'",[c.id])).rows.length,0);
  assert.equal(await quota(c,'voice'),'reserved');
  assert.equal(await quota(a,'voice'),'platform_limit');
  await db.query("INSERT INTO lex_billing.access(account_id,expires_at) VALUES ($1,statement_timestamp()+interval '1 month')",[paid.id]);
  assert.equal(await quota(paid),'reserved','paid cohort not crowded out by the trial');
  await db.query("UPDATE lex_billing.access SET trial_started_at=statement_timestamp()-interval '337 hours',trial_expires_at=statement_timestamp()-interval '1 hour' WHERE account_id=$1",[a.id]);
  assert.equal(await quota(a),'membership_required','expired trial has no provider allowance');
  await sessions.revoke(b.token);
  assert.equal(await quota(b),'membership_required');
  await db.query("UPDATE lex_billing.coach_account_usage SET usage_day=usage_day-1");
  await db.query("UPDATE lex_billing.coach_platform_usage SET usage_day=usage_day-1");
  assert.equal(await quota(c),'reserved','new UTC day has a fresh quota');
  assert.equal(await reserveNativeCoach({query(){throw Error('offline');}},{token:c.token,mode:'tutor',consent:true}),'unavailable');
  console.log('Native coach allowance PASS: no default quota, consent, daily account/cohort caps, rollback, expiry, logout and no provider calls.');
}finally{await db.close();}
