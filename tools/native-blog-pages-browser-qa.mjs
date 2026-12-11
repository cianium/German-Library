import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {createRequire} from 'node:module';
import path from 'node:path';
import os from 'node:os';
import {nativeTestDatabase} from './lib/native-test-database.mjs';
import {nativeMigrationManifest} from '../server/native-migration-preflight.mjs';
import {startNativeVpsRehearsal} from '../server/native-vps-rehearsal.mjs';
import {buildNativeAccountRehearsal} from '../scripts/build-native-account-rehearsal.mjs';

const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_DIR||'playwright');
const root=await mkdtemp(path.join(os.tmpdir(),'lex-blog-pages-'));
const staged=path.join(root,'staged');
let fixture,db,app,browser,without;
try{
 await buildNativeAccountRehearsal(staged,{blog:true,home:true});
 fixture=await nativeTestDatabase();db=await fixture.open();
 for(const entry of await nativeMigrationManifest())await db.exec(await readFile(new URL('../backend/native/'+entry.filename,import.meta.url),'utf8'));
 const {rows:[owner,reviewer]}=await db.query("INSERT INTO lex_identity.accounts(role) VALUES ('author'),('admin') RETURNING id");
 const add=async(...slugs)=>{
   const {rows:[r]}=await db.query('INSERT INTO lex_blog.articles(author_id) VALUES ($1) RETURNING id',[owner.id]);
   for(const slug of slugs)await db.query('INSERT INTO lex_blog.routes(slug,article_id) VALUES ($1,$2)',[slug,r.id]);
   return r.id;
 };
 const save=async(id,revision,slug,body,visibility='public',locale='de')=>db.query(
   `INSERT INTO lex_blog.revisions(article_id,revision,slug,title,body_text,locale,category,author_name,visibility,editorial_metadata)
     VALUES ($1,$2,$3,$3,$4,$6,'Test','Native Writer',$5,'{"reviewNote":"Private editor marker"}')`,
   [id,revision,slug,body,visibility,locale]);
 const due=(id,revision,when)=>db.query(
   'INSERT INTO lex_blog.publications(article_id,revision,reviewed_by,visible_from) VALUES ($1,$2,$3,statement_timestamp()+$4::interval)',
   [id,revision,reviewer.id,when]);
 const id=await add('first-slug','private-draft','current-article','future-edit');
 await save(id,1,'first-slug','Old public text');
 await save(id,2,'private-draft','Secret working text','private');
 await save(id,3,'current-article','Das Haus.\n\nSome <em>literal markup</em>');
 await save(id,4,'future-edit','Future public text');
 await db.query('UPDATE lex_blog.articles SET working_revision=2 WHERE id=$1',[id]);
 await due(id,1,'-30 days');await due(id,3,'-1 day');await due(id,4,'7 days');
 const protectedId=await add('former-public','paid-now');
 await save(protectedId,1,'former-public','Retired public text');
 await save(protectedId,2,'paid-now','Paid content','premium');
 await due(protectedId,1,'-30 days');await due(protectedId,2,'-1 day');
 const faId=await add('persian-sample');
 await save(faId,1,'persian-sample','نمونهٔ متن پارسی','public','fa');
 await due(faId,1,'-2 days');
 app=await startNativeVpsRehearsal({db,accountWebRoot:staged,publicBlog:true,publicHome:true,deliverFixture:()=>{}});
 without=await startNativeVpsRehearsal({db,deliverFixture:()=>{}});
 assert.equal((await fetch(without.url+'/articles')).status,404);
 const get=(route,options={})=>fetch(app.url+route,{redirect:'manual',...options});
 const list=await get('/articles');
 assert.equal(list.status,200);assert.match(list.headers.get('x-robots-tag'),/noindex/);
 assert.equal(list.headers.get('cache-control'),'private, no-store');
 assert.match(await list.text(),/current-article/);
 for(const slug of ['private-draft','future-edit','paid-now','former-public']){
   assert.equal((await get('/articles/'+slug)).status,404);
   const filtered=await get('/articles?q='+slug);
   assert.doesNotMatch(await filtered.text(),new RegExp('/articles/'+slug));
 }
 const found=await get('/articles/first-slug');
 assert.equal(found.status,301);assert.equal(found.headers.get('location'),'/articles/current-article');
 assert.equal(found.headers.get('cache-control'),'private, no-store');
 const head=await get('/articles/current-article',{method:'HEAD'});
 assert.equal(head.status,200);assert.equal(await head.text(),'');
 assert.equal((await get('/articles/current-article',{method:'POST'})).status,405);
 const feed=await (await get('/api/articles?format=feed')).json();
 assert.deepEqual(feed.articles.map(a=>a.slug),['persian-sample','current-article']);
 assert.deepEqual(await (await get('/api/articles?format=popular')).json(),{articles:[]});

 browser=await chromium.launch({executablePath:process.env.LEXIPFAD_TEST_CHROMIUM||undefined,args:['--no-sandbox']});
 for(const width of [320,390,768,1440])for(const locale of ['de','fa']){
   const context=await browser.newContext({viewport:{width,height:850},reducedMotion:'reduce'});
   const blocked=[];
   await context.route('**/*',route=>{
     if(route.request().url().startsWith(app.url+'/'))return route.continue();
     blocked.push(route.request().url());return route.abort();
   });
   await context.addCookies([{name:'lexipfad_language',value:locale,url:app.url}]);
   const page=await context.newPage();
   const unexpected=[];
   page.on('pageerror',error=>unexpected.push(error.message));
   page.on('response',resp=>{if(resp.status()>=400)unexpected.push(resp.url());});
   await page.goto(app.url+'/');
   await page.locator('#homeArticleFeed a[href="/articles/current-article"]').waitFor();
   assert.equal(await page.locator('#homeArticleFeed a').count(),2);
   assert.ok(await page.locator('#homePopularArticles').isHidden());
   assert.equal(await page.locator('#learnerHome').isHidden(),true);
   assert.equal(await page.locator('a[href="books.html"]').count()>0,true);
   assert.equal(await page.locator('link[rel="manifest"]').count(),0);
   await page.locator('#homeArticleFeed a[href="/articles/current-article"]').click();
   await page.waitForURL('**/articles/current-article');
   await page.goto(app.url+'/articles');
   assert.equal(await page.locator('html').getAttribute('dir'),locale==='fa'?'rtl':'ltr');
   await page.keyboard.press('Tab');
   assert.equal(await page.locator(':focus').getAttribute('href'),'#main');
   const search=page.locator('input[name=q]');
   await search.fill('current-article');await search.press('Enter');
   await page.waitForURL(url=>url.pathname==='/articles'&&url.searchParams.get('q')==='current-article');
   await page.locator('.article-card').first().waitFor();
   assert.equal(await page.locator('.article-card').count(),1);
   const title=page.locator('.article-card h2 a');
   await title.focus();await page.keyboard.press('Enter');
   await page.waitForURL('**/articles/current-article');
   assert.equal(await page.locator('main article h1').getAttribute('lang'),'de');
   assert.equal(await page.locator('.article-header time').count(),2);
   assert.match(await page.locator('main article footer').textContent(),/Native Writer/);
   assert.match(await page.locator('.article-content').textContent(),/<em>literal markup<\/em>/);
   assert.equal(await page.locator('.article-content em').count(),0);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),locale+' overflow at '+width);
   assert.deepEqual(unexpected,[]);
   assert.deepEqual(blocked,[]);
   await context.close();
 }
 await db.query('UPDATE lex_blog.articles SET archived_at=statement_timestamp() WHERE id=$1',[id]);
 assert.equal((await get('/articles/current-article')).status,404);
 assert.equal((await get('/articles/first-slug')).status,404);
 assert.doesNotMatch(await (await get('/articles')).text(),/current-article/);
 console.log('Native public article PASS: index/feed/detail, visibility/withdrawal, keyboard & DE/FA at 320/390/768/1440, '+fixture.engine+', no cloud traffic.');
}finally{
 await browser?.close();await app?.close();await without?.close();await db?.close();await fixture?.dispose();await rm(root,{force:true,recursive:true});
}
