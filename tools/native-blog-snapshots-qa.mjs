import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {nativeMigrationManifest} from '../server/native-migration-preflight.mjs';
import {startNativeVpsRehearsal} from '../server/native-vps-rehearsal.mjs';
const require=createRequire(import.meta.url);
const {PGlite}=require(process.env.LEX_FIXTURE_PGLITE_MODULE||'@electric-sql/pglite');
let db=new PGlite('memory://'),app;
const start=async()=>{app=await startNativeVpsRehearsal({db,deliverFixture:()=>{}});};
const prefix='/api/native/blog/';
async function read(slug,code){
  const res=await fetch(app.url+prefix+slug,{redirect:'manual'});
  assert.equal(res.status,code,slug);
  assert.match(res.headers.get('cache-control'),/no-store/);
  if(code===308)return res.headers.get('location');
  return res.json();
}
try{
  for(const entry of await nativeMigrationManifest())await db.exec(await readFile(new URL('../backend/native/'+entry.filename,import.meta.url),'utf8'));
  const {rows:[owner,reviewer]}=await db.query("INSERT INTO lex_identity.accounts(role) VALUES ('author'),('admin') RETURNING id");
  const allocate=async(...slugs)=>{
    const {rows:[article]}=await db.query('INSERT INTO lex_blog.articles(author_id) VALUES ($1) RETURNING id',[owner.id]);
    for(const slug of slugs)await db.query('INSERT INTO lex_blog.routes(slug,article_id) VALUES ($1,$2)',[slug,article.id]);
    return article.id;
  };
  const save=async(id,revision,slug,body,visibility='public')=>db.query(
    `INSERT INTO lex_blog.revisions(article_id,revision,slug,title,body_text,locale,category,author_name,visibility,editorial_metadata)
     VALUES ($1,$2,$3,'نسخهٔ نمونه',$4,'fa','خواندن','نویسندهٔ آزمایشی',$5,'{"reviewNote":"Private editorial note"}')`,
    [id,revision,slug,body,visibility]);
  const approve=async(id,revision,offset)=>db.query(
    'INSERT INTO lex_blog.publications(article_id,revision,reviewed_by,visible_from) VALUES ($1,$2,$3,statement_timestamp()+$4::interval)',
    [id,revision,reviewer.id,offset]);
  await start();
  const id=await allocate('released-original','reserved-edit','published-replacement');
  await save(id,1,'released-original','Public revision A');
  const long='نوشتهٔ خصوصی نویسنده '.repeat(350);
  assert.ok(Buffer.byteLength(long)>3000);
  await save(id,2,'reserved-edit',long,'private');
  await db.query('UPDATE lex_blog.articles SET working_revision=2 WHERE id=$1',[id]);
  await approve(id,1,'-30 days');
  const first=(await read('released-original',200)).article;
  assert.equal(first.body_text,'Public revision A');
  assert.equal(first.revision,1);
  assert.equal(first.author_name,'نویسندهٔ آزمایشی');
  assert.equal(first.locale,'fa');
  assert.doesNotMatch(JSON.stringify(first),/author_id|editorial_metadata|Private editorial/);
  assert.deepEqual(await read('reserved-edit',404),{status:'not_found'});
  await assert.rejects(db.query("UPDATE lex_blog.revisions SET body_text='overwrite' WHERE article_id=$1 AND revision=1",[id]),/immutable/);
  const future=await allocate('first-future');
  await save(future,1,'first-future','First future edition');
  await approve(future,1,'30 days');
  await read('first-future',404);
  await save(id,3,'published-replacement','Public revision C');
  await approve(id,3,'7 days');
  assert.equal((await read('released-original',200)).article.revision,1);
  await read('published-replacement',404);
  // Simulate release becoming due in the isolated database, not in production.
  await db.query("UPDATE lex_blog.publications SET visible_from=statement_timestamp()-interval '1 second' WHERE article_id=$1 AND revision=3",[id]);
  const replacement=(await read('published-replacement',200)).article;
  assert.equal(replacement.body_text,'Public revision C');
  assert.equal(replacement.first_published_at,first.first_published_at);
  assert.equal(await read('released-original',308),prefix+'published-replacement');
  await read('reserved-edit',404);
  const staff=(await db.query(`SELECT r.body_text,r.editorial_metadata FROM lex_blog.articles a JOIN lex_blog.revisions r
    ON r.article_id=a.id AND r.revision=a.working_revision WHERE a.id=$1 AND a.author_id=$2`,[id,owner.id])).rows[0];
  assert.equal(staff.body_text,long);
  assert.deepEqual(staff.editorial_metadata,{reviewNote:'Private editorial note'});
  const backup=await db.dumpDataDir('gzip');
  await app.close();app=null;await db.close();
  db=new PGlite({loadDataDir:backup});await start();
  assert.equal(await read('released-original',308),prefix+'published-replacement');
  assert.deepEqual((await read('published-replacement',200)).article,replacement);
  await read('first-future',404);
  await db.query('UPDATE lex_blog.articles SET archived_at=statement_timestamp() WHERE id=$1',[id]);
  await read('published-replacement',404);
  await read('released-original',404);
  await read('reserved-edit',404);
  const restricted=await allocate('former-public','restricted-revision');
  await save(restricted,1,'former-public','Former public material');
  await approve(restricted,1,'-30 days');
  await save(restricted,2,'restricted-revision','Premium material','premium');
  await approve(restricted,2,'-1 day');
  await read('former-public',404);
  await read('restricted-revision',404);
  console.log('Native blog snapshot HTTP PASS: public and private versions, future release, old slug, archive, metadata and restore.');
}finally{await app?.close();await db.close();}
