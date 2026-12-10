import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {nativeMigrationManifest} from '../server/native-migration-preflight.mjs';
import {nativeSessions} from '../server/native-sessions.mjs';
import {staffTotpAt,sealStaffTotp} from '../server/native-staff-auth.mjs';
import {learnerPasswordDigest} from '../server/native-learner-auth.mjs';
import {startNativeVpsRehearsal} from '../server/native-vps-rehearsal.mjs';
const require=createRequire(import.meta.url);
const {PGlite}=require(process.env.LEX_FIXTURE_PGLITE_MODULE||'@electric-sql/pglite');
const db=new PGlite('memory://'),staffMfaKey=randomBytes(32),seed=randomBytes(20),now=1_800_000_000_000;
const app=await startNativeVpsRehearsal({db,staffMfaKey,staffClock:()=>now,deliverFixture:()=>{}});
let adminCookie;
function call(path,{body,cookie,origin=app.origin}={}){
  return fetch(app.url+path,{method:body===undefined?'GET':'POST',redirect:'manual',headers:{
    ...(cookie?{cookie}:{}),...(body===undefined?{}:{origin,'content-type':'application/json'})
  },body:body===undefined?undefined:JSON.stringify(body)});
}
async function status(path,code,options){
  const res=await call(path,options);
  assert.equal(res.status,code,path);
  assert.match(res.headers.get('cache-control'),/no-store/);
  return res.json();
}
try{
  for(const entry of await nativeMigrationManifest())await db.exec(await readFile(new URL('../backend/native/'+entry.filename,import.meta.url),'utf8'));
  const {rows:[owner,other,admin]}=await db.query("INSERT INTO lex_identity.accounts(role) VALUES ('author'),('editor'),('admin') RETURNING id,session_epoch");
  const sessions=nativeSessions(db);
  const cookieFor=async(row)=>'__Host-lexipfad_session='+(await sessions.issueAfterVerification(row.id,row.session_epoch)).token;
  const [ownerCookie,editorCookie,plainAdmin]=await Promise.all([owner,other,admin].map(cookieFor));
  const password='local synthetic approval password',email='admin-approval@example.invalid';
  await db.query('INSERT INTO lex_identity.staff_credentials(account_id,email,password_digest,totp_ciphertext) VALUES ($1,$2,$3,$4)',
    [admin.id,email,await learnerPasswordDigest(password),sealStaffTotp(seed,staffMfaKey,admin.id)]);
  const signed=await call('/api/native-staff-auth/login',{body:{email,password,otp:staffTotpAt(seed,Math.floor(now/30000))}});
  assert.equal(signed.status,200);adminCookie=signed.headers.get('set-cookie').split(';')[0];await signed.json();

  async function allocate(slug){
    const {rows:[row]}=await db.query('INSERT INTO lex_blog.articles(author_id) VALUES ($1) RETURNING id',[owner.id]);
    await db.query('INSERT INTO lex_blog.routes(slug,article_id) VALUES ($1,$2)',[slug,row.id]);
    return {...row,slug};
  }
  async function advance(item,revision,text,{disposition='public',submitter=owner.id}={}){
    await db.query(`INSERT INTO lex_blog.revisions(article_id,revision,slug,title,body_text,locale,category,author_name,visibility,editorial_metadata)
      VALUES ($1,$2,$3,'Testtitel',$4,'de','Wortschatz','Testautor',$5,'{"editorPrivate":"do not disclose"}')`,
      [item.id,revision,item.slug,text,disposition]);
    await db.query('UPDATE lex_blog.articles SET working_revision=$1 WHERE id=$2',[revision,item.id]);
    if(submitter)await db.query('INSERT INTO lex_blog.review_requests (article_id,revision,submitted_by) VALUES ($1,$2,$3)',[item.id,revision,submitter]);
  }
  const endpoint=item=>'/api/native/admin/blog-review/'+item.id;
  const guest=item=>'/api/native/blog/'+item.slug;
  const approve=(item,revision,visibleAt=null,cookie=adminCookie)=>call(endpoint(item),{cookie,body:{revision,visibleAt}});

  const item=await allocate('review-snapshot');
  await advance(item,1,'Approved public version A.');
  assert.equal((await approve(item,1)).status,201);
  const first=(await status(guest(item),200)).article;
  await advance(item,2,'Old private working version B.');
  for(const cookie of [undefined,ownerCookie,editorCookie,plainAdmin]){
    await status(endpoint(item),404,{cookie});
    await status(endpoint(item),404,{cookie,body:{revision:2,visibleAt:null}});
  }
  await status(endpoint(item),403,{cookie:adminCookie,origin:'https://other.invalid',body:{revision:2,visibleAt:null}});
  const preview=await status(endpoint(item),200,{cookie:adminCookie});
  assert.equal(preview.review.revision,2);
  assert.equal(preview.review.body_text,'Old private working version B.');
  assert.doesNotMatch(JSON.stringify(preview),/editorPrivate/);
  await advance(item,3,'New submitted version C.');
  assert.equal((await approve(item,2)).status,409,'old preview is not an approval of the new draft');
  assert.deepEqual((await status(guest(item),200)).article,first);
  await status(endpoint(item),400,{cookie:adminCookie,body:{revision:3,visibleAt:'2040-02-31T12:00:00.000Z'}});
  const tomorrow=(await db.query("SELECT statement_timestamp()+interval '1 day' AS future")).rows[0].future.toISOString();
  const raced=await Promise.all([approve(item,3,tomorrow),approve(item,3,tomorrow)]);
  assert.deepEqual(raced.map(r=>r.status).sort(),[201,409]);
  for(const res of raced)await res.json();
  assert.deepEqual((await status(guest(item),200)).article,first,'scheduled update leaves the prior public copy visible');
  assert.deepEqual((await db.query('SELECT revision FROM lex_blog.review_audit WHERE article_id=$1 ORDER BY revision',[item.id])).rows,[{revision:1},{revision:3}]);
  await status(endpoint(item),404,{cookie:adminCookie});
  await db.query("UPDATE lex_blog.publications SET visible_from=statement_timestamp()-interval '1 millisecond' WHERE article_id=$1 AND revision=3",[item.id]);
  assert.equal((await status(guest(item),200)).article.body_text,'New submitted version C.');

  const firstFuture=await allocate('first-future-review');
  await advance(firstFuture,1,'Do not release ahead of schedule.');
  assert.equal((await approve(firstFuture,1,tomorrow)).status,201);
  await status(guest(firstFuture),404);
  await advance(firstFuture,2,'A newer approval supersedes an older scheduled release.');
  assert.equal((await approve(firstFuture,2)).status,201);
  await db.query("UPDATE lex_blog.publications SET visible_from=statement_timestamp() WHERE article_id=$1 AND revision=1",[firstFuture.id]);
  assert.equal((await status(guest(firstFuture),200)).article.revision,2);

  const privateItem=await allocate('private-review');
  await advance(privateItem,1,'Explicit private', {disposition:'private'});
  assert.equal((await approve(privateItem,1)).status,409);
  await status(guest(privateItem),404);
  const wrongOwner=await allocate('wrong-owner');
  await advance(wrongOwner,1,'Wrong submission owner',{submitter:other.id});
  assert.equal((await approve(wrongOwner,1)).status,409);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM lex_blog.review_audit')).rows[0].n,4);
  await db.query("UPDATE lex_identity.accounts SET role='learner' WHERE id=$1",[admin.id]);
  assert.equal((await approve(privateItem,1)).status,404);
  console.log('Native blog review HTTP PASS: MFA roles, exact submitted revision, duplicates, atomic audit, future and private access.');
}finally{await app.close();await db.close();}
