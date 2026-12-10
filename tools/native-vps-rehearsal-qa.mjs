import assert from 'node:assert/strict';
import {copyFile,mkdir,mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {startNativeVpsRehearsal} from '../server/native-vps-rehearsal.mjs';
const require=createRequire(import.meta.url);
const {PGlite}=require(process.env.LEX_FIXTURE_PGLITE_MODULE||'@electric-sql/pglite');
let db=new PGlite('memory://'),app;
const deliveries=[],recoveries=[];
const tmp=await mkdtemp(path.join(os.tmpdir(),'lex-vps-storage-'));
let storageRoot=path.join(tmp,'storage');
await mkdir(storageRoot,{mode:0o700});
const start=async()=>{app=await startNativeVpsRehearsal({db,storageRoot,deliverFixture:item=>deliveries.push(item),deliverRecoveryFixture:item=>recoveries.push(item)});};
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
  for(const name of (await readdir(migrations)).filter(file=>/^\d{4}_.+\.sql$/.test(file)).sort()){
    await db.exec(await readFile(new URL(name,migrations),'utf8'));
  }
  assert.deepEqual(await call('/health',200),{status:'rehearsal_ready',productionReady:false});
  await call('/admin.html',404);
  await call('/api/coach',404);
  await db.query("INSERT INTO lex_catalog.readings(slug,publication,title,body) VALUES ('fictional-text','published','Fixture','A synthetic paragraph')");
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
  console.log('Native VPS HTTP rehearsal PASS: schema readiness, registration, recovery, trial, protected reading/download, logout and PGlite restore. No cloud services.');
}finally{
  await app?.close();
  await db.close();
  await rm(tmp,{recursive:true,force:true});
}
