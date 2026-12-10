import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {nativeMigrationManifest} from '../server/native-migration-preflight.mjs';
import {planNativeReadingTransfer} from '../server/native-reading-transfer-plan.mjs';
import {nativeProtectedReadings} from '../server/native-protected-readings.mjs';
const require=createRequire(import.meta.url);
const {PGlite}=require(process.env.LEX_FIXTURE_PGLITE_MODULE||'@electric-sql/pglite');
const db=new PGlite('memory://');
const text={revision:1,format:'plain',title:'Titel für Test',body:'Ein geschützter Text, nur für diese Probe.'};
const published={...text,title:'Publizierte Fassung A',body:'Freigegebene Testfassung A.'};
function row(slug,extra={}){
  return {slug,state:'draft',visibility:'premium',working:{...text},publicSnapshot:null,scheduledAt:null,oldSlugs:[],metadata:{},...extra};
}
const input={format:'lexipfad-neutral-v1',items:[
  row('simple-draft'),
  row('simple-public',{state:'published',visibility:'public',working:published,publicSnapshot:published}),
  row('split-revision',{state:'published',working:{...text,revision:2,body:'Privater Testentwurf B.'},publicSnapshot:published}),
  row('future-first',{state:'published',visibility:'public',working:published,publicSnapshot:published,scheduledAt:'2099-12-10T10:00:00Z'}),
  row('archived',{state:'archived',oldSlugs:['old-identifier']}),
  row('long-persian',{working:{...text,body:'آلمانی '.repeat(350)}}),
  row('html-format',{working:{...text,format:'html',body:'<p>Text</p>'}}),
  row('ownership-and-metadata',{metadata:{sourceId:'old-id',ownerId:'opaque-owner',createdAt:'2030-01-01',publishedAt:'2030-01-02',category:'Grammatik',locale:'de',cover:'opaque-cover',seo:{title:'test'},history:[1]}}),
  row('unknown-visibility',{visibility:'inherit'}),
  row('duplicate'),row('duplicate'),
  row('collision')
]};
const readOnly={query:(sql,values)=>{
  assert.match(sql,/^SELECT slug,title,body,publication,visibility,revision .*WHERE slug=ANY/);
  assert.doesNotMatch(sql,/\b(INSERT|UPDATE|DELETE|TRUNCATE|DROP)\b/i);
  return db.query(sql,values);
}};
try{
  for(const entry of await nativeMigrationManifest())await db.exec(await readFile(new URL('../backend/native/'+entry.filename,import.meta.url),'utf8'));
  await db.query("INSERT INTO lex_catalog.readings(slug,title,body,visibility,publication) VALUES ('collision','Other','Do not overwrite','premium','draft')");
  const result=await planNativeReadingTransfer(readOnly,input);
  assert.equal(result.productionReady,false);
  assert.deepEqual(await planNativeReadingTransfer(readOnly,input),result);
  const idx=slug=>result.rows.find(row=>row.slug===slug);
  const blocked=(slug,...reasons)=>{
    assert.equal(idx(slug).decision,'hold');
    for(const reason of reasons)assert.ok(idx(slug).reasons.includes(reason),slug+' '+reason);
  };
  assert.deepEqual(result.rows.filter(x=>x.decision==='text_candidate_only').map(x=>x.slug),['simple-draft','simple-public']);
  blocked('split-revision','public_and_private_revisions_differ','revision_unmapped');
  blocked('future-first','schedule_unmapped');
  blocked('archived','archive_unmapped','redirects_unmapped');
  blocked('long-persian','editor_size_limit');
  blocked('html-format','body_format_unmapped');
  blocked('ownership-and-metadata','unmapped_sourceId','unmapped_ownerId','unmapped_createdAt','unmapped_publishedAt','unmapped_category','unmapped_locale','unmapped_cover','unmapped_seo','unmapped_history');
  blocked('unknown-visibility','visibility_unknown');
  assert.equal(result.rows.filter(row=>row.reasons.includes('duplicate_source_identifier')).length,2);
  blocked('collision','target_conflict');
  assert.doesNotMatch(JSON.stringify(result),/Privater Testentwurf|opaque-owner|Do not overwrite/);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM lex_catalog.readings')).rows[0].n,1);
  // Seed the two validated samples as test setup only. The planner did not import.
  for(const item of input.items.slice(0,2))await db.query(
    'INSERT INTO lex_catalog.readings(slug,title,body,visibility,publication) VALUES ($1,$2,$3,$4,$5)',
    [item.slug,item.working.title,item.working.body,item.visibility,item.state]);
  const repeat=await planNativeReadingTransfer(readOnly,input);
  assert.deepEqual(repeat.rows.filter(x=>x.decision==='already_matches').map(x=>x.slug),['simple-draft','simple-public']);
  assert.deepEqual(await planNativeReadingTransfer(readOnly,input),repeat);
  const serve=nativeProtectedReadings(db);
  for(const slug of ['simple-draft','future-first','split-revision','archived','old-identifier']){
    assert.equal((await serve(new Request('https://fixture.invalid/api/native/readings/'+slug))).status,404);
  }
  const publicResult=await serve(new Request('https://fixture.invalid/api/native/readings/simple-public'));
  assert.equal(publicResult.status,200);
  assert.equal((await publicResult.json()).reading.body,published.body);
  const denied=await planNativeReadingTransfer({query(){throw Error('not available');}},input);
  assert.ok(denied.rows.every(row=>row.decision==='hold'));
  await assert.rejects(planNativeReadingTransfer(readOnly,{items:input.items}),/Unrecognized neutral/);
  console.log('Read-only native text transfer PASS: split snapshots, schedules, archives, redirects, byte limits, metadata, duplicates and repeat checks.');
}finally{await db.close();}
