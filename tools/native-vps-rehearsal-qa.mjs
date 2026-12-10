import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {learnerPasswordDigest} from '../server/native-learner-auth.mjs';
import {sealStaffTotp,staffTotpAt} from '../server/native-staff-auth.mjs';
import {copyFile,mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {nativeMigrationManifest,nativeMigrationPreflight} from '../server/native-migration-preflight.mjs';
import {nativeSessions} from '../server/native-sessions.mjs';
import {startNativeVpsRehearsal} from '../server/native-vps-rehearsal.mjs';
const require=createRequire(import.meta.url);
const {PGlite}=require(process.env.LEX_FIXTURE_PGLITE_MODULE||'@electric-sql/pglite');
let db=new PGlite('memory://'),app;
const deliveries=[],recoveries=[];
const staffMfaKey=randomBytes(32),adminSeed=randomBytes(20);
let staffTime=1_800_000_000_000;const staffClock=()=>staffTime;
const tmp=await mkdtemp(path.join(os.tmpdir(),'lex-vps-storage-'));
let storageRoot=path.join(tmp,'storage');
await mkdir(storageRoot,{mode:0o700});
const start=async()=>{app=await startNativeVpsRehearsal({db,storageRoot,staffMfaKey,staffClock,deliverFixture:item=>deliveries.push(item),deliverRecoveryFixture:item=>recoveries.push(item)});};
let cookie='';
async function call(path,status,{data,method=data===undefined?'GET':'POST',origin=app.origin,auth=true}={}){
  const response=await fetch(app.url+path,{method,headers:{
    ...(data===undefined?{}:{'content-type':'application/json'}),
    ...(method==='POST'?{origin}:{}),...(cookie&&auth?{cookie}:{})
  },body:data===undefined?undefined:JSON.stringify(data)});
  assert.equal(response.status,status,path);
  assert.match(response.headers.get('cache-control'),/no-store/);
  const set=response.headers.get('set-cookie');
  if(set){
    assert.match(set,/; Secure; HttpOnly; SameSite=Lax/);
    cookie=set.split(';')[0];
  }
  return response.json();
}
async function download(id,expected,{auth=true}={}){
  const res=await fetch(app.url+'/api/native/downloads/'+id,{headers:cookie&&auth?{cookie}:{}});
  assert.equal(res.status,expected);
  assert.match(res.headers.get('cache-control'),/no-store/);
  if(expected!==200){
    assert.deepEqual(await res.json(),{status:'not_found'});
    return;
  }
  assert.equal(res.headers.get('content-type'),'application/octet-stream');
  assert.match(res.headers.get('content-disposition'),/^attachment;/);
  return Buffer.from(await res.arrayBuffer());
}
try{
  await start();
  await call('/health',503);
  const migrations=new URL('../backend/native/',import.meta.url);
  const manifest=await nativeMigrationManifest(),recorded=[];
  const onlyRead={query:(sql,values)=>{
    assert.match(sql,/^WITH ns AS/);
    assert.doesNotMatch(sql,/\b(?:INSERT|UPDATE|DELETE|TRUNCATE|ALTER|DROP|CREATE)\b/i);
    return db.query(sql,values);
  }};
  let plan=await nativeMigrationPreflight(onlyRead,recorded);
  assert.deepEqual(plan,{status:'pending_migrations',productionReady:false,pending:manifest});
  for(const entry of manifest){
    assert.deepEqual(plan.pending[0],entry);
    await db.exec(await readFile(new URL(entry.filename,migrations),'utf8'));
    assert.equal((await nativeMigrationPreflight(onlyRead,recorded)).reason,'schema_history_disagree');
    recorded.push(entry);
    plan=await nativeMigrationPreflight(onlyRead,recorded);
  }
  assert.deepEqual(plan,{status:'schema_matches',productionReady:false,pending:[]});
  assert.equal((await nativeMigrationPreflight(onlyRead,[])).reason,'schema_history_disagree');
  const incorrect=[{...manifest[0],sha256:'0'.repeat(64)}];
  assert.equal((await nativeMigrationPreflight(onlyRead,incorrect)).reason,'migration_history_mismatch');
  assert.equal((await nativeMigrationPreflight(onlyRead,[manifest[1]])).reason,'migration_history_mismatch');
  assert.equal((await nativeMigrationPreflight({query(){throw Error('unavailable');}},recorded)).reason,'preflight_unavailable');
  assert.deepEqual(await call('/health',200),{status:'rehearsal_ready',productionReady:false});
  await call('/admin.html',404);
  await call('/api/coach',404);
  await db.query("INSERT INTO lex_catalog.readings(slug,publication,title,body) VALUES ('fictional-text','published','Fixture','A synthetic paragraph')");
  const managerRows=(await db.query("INSERT INTO lex_identity.accounts(role) VALUES ('admin'),('author'),('editor') RETURNING id,role,session_epoch")).rows;
  const sessionService=nativeSessions(db);
  const adminPath='/api/native/admin/readings/staff-fixture',publicPath='/api/native/readings/staff-fixture';
  const draft={operation:'draft',title:'Draft fixture',body:'Synthetic staff only',visibility:'public'};
  async function actAs(role){
    const row=managerRows.find(x=>x.role===role);
    const token=await sessionService.issueAfterVerification(row.id,row.session_epoch);
    cookie='__Host-lexipfad_session='+token.token;
  }
  await call(adminPath,404,{data:draft});
  for(const role of ['author','editor']){
    await actAs(role);
    await call(adminPath,404,{data:draft});
  }
  await actAs('admin');
  await call(adminPath,404,{data:draft});
  const staff=managerRows.find(x=>x.role==='admin'),staffEmail='admin@local.example.invalid',staffPass='synthetic admin passphrase';
  assert.equal(staffTotpAt(Buffer.from('12345678901234567890'),1),'287082');
  await db.query("INSERT INTO lex_identity.staff_credentials(account_id,email,password_digest,totp_ciphertext) VALUES ($1,$2,$3,$4)",
    [staff.id,staffEmail,await learnerPasswordDigest(staffPass),sealStaffTotp(adminSeed,staffMfaKey,staff.id)]);
  const staffRoute='/api/native-staff-auth/login',step=Math.floor(staffClock()/30000);
  const otp=staffTotpAt(adminSeed,step),badOtp=otp==='123456'?'234567':'123456';
  const staffInput={email:staffEmail,password:staffPass,otp};
  await call('/api/native-auth/login',401,{data:{email:staffEmail,password:staffPass}});
  await call(staffRoute,401,{data:{...staffInput,otp:badOtp}});
  await call(staffRoute,401,{data:{...staffInput,password:'wrong passphrase value'}});
  await call(staffRoute,200,{data:staffInput});
  const adminCookie=cookie;
  await call(staffRoute,401,{data:staffInput});
  assert.equal(cookie,adminCookie);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM lex_identity.sessions WHERE staff_mfa_at IS NOT NULL AND expires_at-created_at=interval '2 hours'")).rows[0].n,1);
  assert.equal((await call(adminPath,201,{data:draft})).reading.publication,'draft');
  assert.equal((await call(adminPath,200)).reading.body,draft.body);
  await call(publicPath,404,{auth:false});
  await call(adminPath,409,{data:draft});
  const edited={...draft,operation:'edit',revision:1,title:'New title'};
  assert.equal((await call(adminPath,200,{data:edited})).reading.revision,2);
  await call(adminPath,409,{data:{operation:'publish',revision:1}});
  await call(adminPath,403,{data:{operation:'publish',revision:2},origin:'https://elsewhere.example.invalid'});
  const publication=await Promise.all([0,1].map(async()=>await fetch(app.url+adminPath,{method:'POST',
    headers:{origin:app.origin,'content-type':'application/json',cookie},body:JSON.stringify({operation:'publish',revision:2})})));
  assert.deepEqual(publication.map(response=>response.status).sort(),[200,409]);
  assert.equal((await publication.find(response=>response.ok).json()).reading.publication,'published');
  await publication.find(response=>!response.ok).json();
  assert.equal((await call(publicPath,200,{auth:false})).reading.title,'New title');
  assert.equal((await call(adminPath,200,{data:{operation:'archive',revision:3}})).reading.publication,'archived');
  await call(publicPath,404,{auth:false});
  assert.deepEqual((await db.query("SELECT revision,operation FROM lex_catalog.reading_history WHERE reading_slug='staff-fixture' ORDER BY revision")).rows,
    [{revision:1,operation:'draft'},{revision:2,operation:'edit'},{revision:3,operation:'publish'},{revision:4,operation:'archive'}]);
  await db.query("UPDATE lex_identity.staff_credentials SET attempts=6,budget_window=floor(extract(epoch from statement_timestamp())/600)::bigint");
  staffTime+=30000;
  // A fresh time-step credential does not override the durable attempt budget.
  await call(staffRoute,401,{data:{...staffInput,otp:staffTotpAt(adminSeed,step+1)}});
  await db.query("UPDATE lex_identity.accounts SET role='learner' WHERE role='admin'");
  await call(adminPath,404);
  cookie='';
  const email='local-learner@example.invalid',password='native-only test phrase';
  const base='/api/native-auth/',member='/api/native/membership',reading='/api/native/readings/fictional-text';
  const bytes=Buffer.from('%PDF-1.4\nSynthetic local download fixture\n%%EOF\n');
  const file=(await db.query("INSERT INTO lex_catalog.downloads(reading_slug,format,byte_size) VALUES ('fictional-text','pdf',$1) RETURNING id",[bytes.length])).rows[0].id;
  await writeFile(path.join(storageRoot,file),bytes,{mode:0o600});
  await download(file,404);
  await call(member,401);
  await call(reading,404);
  await call(base+'register',403,{data:{email},origin:'https://another-fixture.example.invalid'});
  await call(base+'register',202,{data:{email}});
  assert.equal(deliveries.length,1);
  await call(base+'confirm',200,{data:{token:deliveries[0].token,password,displayName:'Fixture Learner'}});
  await call(base+'login',200,{data:{email,password}});
  assert.equal((await call(base+'session',200,{data:{}})).account.display_name,'Fixture Learner');
  await call(adminPath,404,{data:{operation:'archive',revision:4}});
  assert.equal((await call(member,200)).tier,'free');
  await call(reading,404);
  await download(file,404);
  await call(member+'/trial',405);
  await call(member+'/trial',400,{data:{}});
  assert.equal((await call(member+'/trial',200,{method:'POST'})).started,true);
  assert.equal((await call(member+'/trial',200,{method:'POST'})).started,false);
  assert.equal((await call(reading,200)).reading.body,'A synthetic paragraph');
  assert.deepEqual(await download(file,200),bytes);
  await download(file,404,{auth:false});
  await db.query("UPDATE lex_catalog.readings SET publication='archived' WHERE slug='fictional-text'");
  await download(file,404);
  await db.query("UPDATE lex_catalog.readings SET publication='published' WHERE slug='fictional-text'");
  const backup=await db.dumpDataDir('gzip');
  const backupFile=path.join(tmp,'download.backup');
  await copyFile(path.join(storageRoot,file),backupFile);
  assert.ok(backup.size>0);
  await app.close();app=null;await db.close();
  await rm(storageRoot,{recursive:true});
  storageRoot=path.join(tmp,'restored');
  await mkdir(storageRoot,{mode:0o700});
  db=new PGlite({loadDataDir:backup});await start();
  assert.deepEqual(await nativeMigrationPreflight(onlyRead,recorded),plan);
  await download(file,404);
  await copyFile(backupFile,path.join(storageRoot,file));
  assert.deepEqual(await download(file,200),bytes);
  assert.equal((await call(member,200)).tier,'trial');
  assert.equal((await call(member+'/trial',200,{method:'POST'})).started,false);
  await call(reading,200);
  await call(reading,404,{auth:false});
  const old=cookie;
  await call(base+'logout',200,{data:{}});
  cookie=old;
  await call(member,401);
  await call(reading,404);
  await call(base+'recovery',202,{data:{email}});
  assert.equal(recoveries.length,1);
  const newPassword='native recovered phrase';
  await call(base+'recovery-complete',200,{data:{token:recoveries[0].token,password:newPassword}});
  await call(base+'login',401,{data:{email,password}});
  await call(base+'login',200,{data:{email,password:newPassword}});
  await db.query("UPDATE lex_billing.access SET trial_started_at=statement_timestamp()-interval '337 hours',trial_expires_at=statement_timestamp()-interval '1 hour'");
  assert.equal((await call(member,200)).tier,'free');
  await call(reading,404);
  await download(file,404);
  await download(file,404);
  console.log('Native VPS HTTP rehearsal PASS: schema readiness, registration, recovery, trial, staff MFA and publication/audit, protected reading/download, logout and PGlite restore. No cloud services.');
}finally{
  await app?.close();
  await db.close();
  await rm(tmp,{recursive:true,force:true});
}
