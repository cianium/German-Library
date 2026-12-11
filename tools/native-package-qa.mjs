import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {access,mkdtemp,readFile,readdir,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {buildNativeRehearsal} from '../scripts/build-native-rehearsal.mjs';
const tmp=await mkdtemp(path.join(os.tmpdir(),'lex-native-rehearsal-'));
const env=Object.fromEntries(Object.entries(process.env)
  .filter(([key])=>!/^(SUPABASE_|VERCEL_|SITE_URL$|LEXIPFAD_)/.test(key)));
try{
  const a=path.join(tmp,'native-a'),b=path.join(tmp,'native-b');
  const script=path.join(import.meta.dirname,'../scripts/build-native-rehearsal.mjs');
  execFileSync(process.execPath,[script,a],{cwd:tmp,env});
  const manifest=await buildNativeRehearsal(b);
  assert.deepEqual(JSON.parse(await readFile(path.join(a,'native-release.json'),'utf8')),manifest);
  assert.equal(manifest.productionReady,false);
  assert.ok(manifest.migrations.length>=10);
  for(const {filename,sha256} of manifest.migrations){
    assert.equal(manifest.files.find(record=>record.path==='backend/native/'+filename)?.sha256,sha256);
  }
  await assert.rejects(buildNativeRehearsal(a),{code:'EEXIST'});
  assert.deepEqual((await readdir(a)).sort(),['backend','docs','native-release.json','server','tools']);
  for(const item of manifest.files){
    const data=await readFile(path.join(a,item.path));
    assert.equal(createHash('sha256').update(data).digest('hex'),item.sha256,item.path);
    assert.deepEqual(data,await readFile(path.join(b,item.path)),item.path);
  }
  for(const absent of ['dist','index.html','admin.html','assets','data','.env','vercel.json','backend/migrations','server/vps.mjs','server/native-zarinpal.mjs']){
    await assert.rejects(access(path.join(a,absent)),{code:'ENOENT'});
  }
  const qa=execFileSync(process.execPath,['tools/native-vps-rehearsal-qa.mjs'],{cwd:a,env,encoding:'utf8'});
  assert.match(qa,/(?:PGlite|PostgreSQL 17\.[0-9]+[^\n]*?) restore\. No cloud services/);
  const transfer=execFileSync(process.execPath,['tools/native-reading-transfer-qa.mjs'],{cwd:a,env,encoding:'utf8'});
  assert.match(transfer,/Read-only native text transfer PASS/);
  const blog=execFileSync(process.execPath,['tools/native-blog-snapshots-qa.mjs'],{cwd:a,env,encoding:'utf8'});
  assert.match(blog,/Native blog snapshot HTTP PASS/);
  const coach=execFileSync(process.execPath,['tools/native-coach-allowance-qa.mjs'],{cwd:a,env,encoding:'utf8'});
  assert.match(coach,/Native coach allowance PASS/);
  const review=execFileSync(process.execPath,['tools/native-blog-review-qa.mjs'],{cwd:a,env,encoding:'utf8'});
  assert.match(review,/Native blog review HTTP PASS/);
  console.log('Independent native package PASS: deterministic manifest, no overwrite or legacy artifacts, isolated startup and restore.');
}finally{
  await rm(tmp,{recursive:true,force:true});
}
