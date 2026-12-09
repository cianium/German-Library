import assert from 'node:assert/strict';
import {makeLexipfadServer} from '../server/vps.mjs';
const direct=globalThis.fetch;
const server=await makeLexipfadServer();
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+server.address().port;
const requests=[];
globalThis.fetch=async (url,options)=>{
 const u=new URL(String(url));assert.equal(u.hostname,'lexipfad-synthetic.supabase.co');
 assert.equal(options.redirect,'error');requests.push(u.pathname);
 return {ok:true,json:async()=>[]};
};
try{
 const index=await direct(base+'/');
 assert.equal(index.status,200);
 assert.match(await index.text(),/learner-i18n\.js/);
 assert.match(index.headers.get('content-security-policy'),/script-src 'self'/);
 assert.match(index.headers.get('permissions-policy'),/microphone=\(\)/);
 const same=await direct(base+'/',{headers:{'if-none-match':index.headers.get('etag')}});assert.equal(same.status,304);
 const head=await direct(base+'/practice.html',{method:'HEAD'});
 assert.equal(head.status,200);assert.equal(await head.text(),'');
 assert.match(head.headers.get('permissions-policy'),/microphone=\(self\)/);
 const runtime=await direct(base+'/assets/runtime-config.js');
 assert.match(runtime.headers.get('cache-control'),/no-store/);
 const alive=await direct(base+'/health?probe=live');
 assert.equal(alive.status,200);assert.equal(requests.length,0);
 const ready=await direct(base+'/health');assert.equal(ready.status,200);
 const listing=await direct(base+'/articles');
 assert.equal(listing.status,200);assert.match(await listing.text(),/<html lang="de" dir="ltr"/);
 assert.match(listing.headers.get('cache-control'),/no-store/);
 const fa=await direct(base+'/articles',{headers:{cookie:'lexipfad_language=fa'}});
 assert.match(await fa.text(),/<html lang="fa" dir="rtl"/);
 const detail=await direct(base+'/articles/safe-fixture');
 assert.equal(detail.status,404);
 assert.equal((await direct(base+'/package.json')).status,404);
 assert.equal((await direct(base+'/api/placement',{method:'POST',headers:{'content-type':'application/json'},body:'{'+ 'a'.repeat(8500)})).status,413);
 assert.equal((await direct(base+'/api/placement',{method:'POST',headers:{'content-type':'application/json','sec-fetch-site':'cross-site'},body:'{}'})).status,403);
 assert.equal((await direct(base+'/sitemap.xml')).status,200);
 const articleFeed=await direct(base+'/api/articles?format=feed');
 assert.equal(articleFeed.status,200);assert.deepEqual(await articleFeed.json(),{articles:[]});
 const popular=await direct(base+'/api/articles?format=popular');assert.equal(popular.status,200);assert.deepEqual(await popular.json(),{articles:[]});
 const vocabulary=await direct(base+'/api/vocabulary');assert.equal(vocabulary.status,200);assert.deepEqual(await vocabulary.json(),{available:false});
 assert.match(vocabulary.headers.get('cache-control'),/no-store/);
 const coach=await direct(base+'/api/coach');
 assert.equal(coach.status,200);assert.deepEqual(await coach.json(),{available:false,voice:false});
 assert.match(coach.headers.get('cache-control'),/no-store/);

 console.log('VPS HTTP QA: static, localized SSR, API routing, permissions, cache, health split and body bounds passed with fixture.');
}finally{
 globalThis.fetch=direct;
 await new Promise(resolve=>server.close(resolve));
}
