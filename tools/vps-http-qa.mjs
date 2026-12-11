import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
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
 assert.equal((await direct(base+'/articles/')).status,200);
 const fa=await direct(base+'/articles',{headers:{cookie:'lexipfad_language=fa'}});
 assert.match(await fa.text(),/<html lang="fa" dir="rtl"/);
 const detail=await direct(base+'/articles/safe-fixture');
 assert.equal(detail.status,404);
 const missing=await direct(base+'/folder/unknown');
 assert.equal(missing.status,404);
 assert.match(missing.headers.get('content-type'),/text\/html/);
 assert.equal(missing.headers.get('cache-control'),'no-store');
 const missingPage=await missing.text();
 assert.match(missingPage,/href="\/assets\/styles\.css"/);
 assert.match(missingPage,/class="skip-link" href="#main"/);
 const missingHead=await direct(base+'/folder/unknown',{method:'HEAD'});
 assert.equal(missingHead.status,404);assert.equal(await missingHead.text(),'');
 assert.equal(await (await direct(base+'/assets/unknown.js')).text(),'Not found');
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

 const fixture=await fs.mkdtemp(path.join(os.tmpdir(),'lex-vps-range-'));
 let mediaServer;
 try{
  await fs.mkdir(path.join(fixture,'assets'));
  await fs.writeFile(path.join(fixture,'index.html'),'public fixture');
  await fs.writeFile(path.join(fixture,'assets','sample.mp4'),'0123456789');
  await fs.writeFile(path.join(fixture,'assets','sample.mp3'),'abcdefghij');
  mediaServer=await makeLexipfadServer({directory:fixture});
  await new Promise(resolve=>mediaServer.listen(0,'127.0.0.1',resolve));
  const mediaBase='http://127.0.0.1:'+mediaServer.address().port;
  const url=mediaBase+'/assets/sample.mp4';
  const whole=await direct(url);assert.equal(whole.status,200);assert.equal(whole.headers.get('content-type'),'video/mp4');assert.equal(whole.headers.get('accept-ranges'),'bytes');assert.equal(await whole.text(),'0123456789');
  for(const [header,content,range] of [['bytes=0-3','0123','bytes 0-3/10'],['bytes=6-','6789','bytes 6-9/10'],['bytes=-3','789','bytes 7-9/10'],['bytes=8-99','89','bytes 8-9/10']]){
   const response=await direct(url,{headers:{range:header}});assert.equal(response.status,206);assert.equal(response.headers.get('content-range'),range);assert.equal(Number(response.headers.get('content-length')),content.length);assert.equal(await response.text(),content);
  }
  for(const header of ['bytes=10-','bytes=6-2','bytes=-0']){
   const response=await direct(url,{headers:{range:header}});assert.equal(response.status,416);assert.equal(response.headers.get('content-range'),'bytes */10');assert.equal(await response.text(),'');
  }
  const multiple=await direct(url,{headers:{range:'bytes=0-1,4-5'}});assert.equal(multiple.status,200);assert.equal(await multiple.text(),'0123456789');
  const stale=await direct(url,{headers:{range:'bytes=0-1','if-range':'"stale"'}});assert.equal(stale.status,200);assert.equal(await stale.text(),'0123456789');
  const head=await direct(url,{method:'HEAD',headers:{range:'bytes=0-1'}});assert.equal(head.status,200);assert.equal(head.headers.get('content-length'),'10');assert.equal(await head.text(),'');
  const audio=await direct(mediaBase+'/assets/sample.mp3',{headers:{range:'bytes=1-2'}});assert.equal(audio.status,206);assert.equal(await audio.text(),'bc');
  const page=await direct(mediaBase+'/',{headers:{range:'bytes=0-1'}});assert.equal(page.status,200);assert.equal(await page.text(),'public fixture');
  console.log('VPS public media byte-range QA PASS');
 }finally{if(mediaServer)await new Promise(resolve=>mediaServer.close(resolve));await fs.rm(fixture,{recursive:true,force:true});}
 console.log('VPS HTTP QA: static, localized SSR, API routing, permissions, cache, health split and body bounds passed with fixture.');
}finally{
 globalThis.fetch=direct;
 await new Promise(resolve=>server.close(resolve));
}
