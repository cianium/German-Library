import http from 'node:http';
import assert from 'node:assert/strict';
import {gunzipSync} from 'node:zlib';
import {makeLexipfadServer} from '../server/vps.mjs';
const server=await makeLexipfadServer();
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const address='http://127.0.0.1:'+server.address().port;
function request(path,headers={},method='GET'){
 return new Promise((resolve,reject)=>{
  const req=http.request(address+path,{method,headers},res=>{
   const chunks=[];res.on('data',chunk=>chunks.push(chunk));
   res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,bytes:Buffer.concat(chunks)}));
   res.on('error',reject);
  });
  req.on('error',reject);req.end();
 });
}
try{
 let rawTotal=0,gzipTotal=0;
 for(const url of ['/','/assets/styles.css','/assets/vendor/supabase-js-2.117.2.js','/assets/app.js']){
   const raw=await request(url),gzip=await request(url,{'Accept-Encoding':'br, gzip;q=1'});
   assert.equal(raw.status,200);assert.equal(gzip.status,200);
   assert.equal(gzip.headers['content-encoding'],'gzip');
   assert.equal(raw.headers.vary,'Accept-Encoding');
   assert.equal(gzip.headers.vary,'Accept-Encoding');
   assert.equal(gzip.headers['content-type'],raw.headers['content-type']);
   assert.equal(Number(gzip.headers['content-length']),gzip.bytes.length);
   assert.deepEqual(gunzipSync(gzip.bytes),raw.bytes);
   assert.notEqual(raw.headers.etag,gzip.headers.etag);
   assert.equal((await request(url,{'Accept-Encoding':'gzip, br','If-None-Match':gzip.headers.etag})).status,304);
   assert.equal((await request(url,{'If-None-Match':gzip.headers.etag})).status,200);
   const head=await request(url,{'Accept-Encoding':'gzip'},'HEAD');
   assert.equal(head.bytes.length,0);assert.equal(head.headers['content-length'],gzip.headers['content-length']);
   assert.equal((await request(url,{'Accept-Encoding':'gzip;q=0,*;q=1'})).headers['content-encoding'],undefined);
   rawTotal+=raw.bytes.length;gzipTotal+=gzip.bytes.length;
 }
 assert.equal((await request('/assets/styles.css.gz')).status,404);
 assert.equal((await request('/assets/runtime-config.js',{'Accept-Encoding':'gzip'})).headers['cache-control'],'no-store, max-age=0');
 assert.equal((await request('/assets/runtime-config.js',{'Accept-Encoding':'gzip'})).headers['content-encoding'],undefined);
 const icon=await request('/assets/brand/icon-192.png',{'Accept-Encoding':'gzip'});
 assert.equal(icon.headers['content-encoding'],undefined);assert.equal(icon.headers.vary,undefined);
 console.log('VPS static compression PASS:',rawTotal,'->',gzipTotal,'bytes for home + CSS + SDK + app JS (local HTTP fixture).');
}finally{await new Promise(resolve=>server.close(resolve));}
