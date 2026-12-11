'use strict';
// The only stored response is this generic, non-account offline shell.
const key='lexipfad-offline-shell-v1';
const offline='/assets/pwa-offline.html';
const publicPages=new Set(['/','/index.html','/about.html','/books.html','/learn.html','/roadmap.html','/levels.html','/media.html','/resources.html','/special.html']);
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const response=await fetch(offline,{cache:'reload',credentials:'omit',redirect:'error'});
 if(!response.ok||!response.headers.get('content-type')?.startsWith('text/html'))throw Error('Missing offline shell.');
 await (await caches.open(key)).put(offline,response);
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 for(const old of await caches.keys())if(old.startsWith('lexipfad-offline-shell-')&&old!==key)await caches.delete(old);
 await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
 const request=event.request,u=new URL(request.url);
 if(request.mode!=='navigate'||request.method!=='GET'||u.origin!==self.location.origin||!publicPages.has(u.pathname)||u.search)return;
 event.respondWith(fetch(request).catch(async()=>await (await caches.open(key)).match(offline)||Response.error()));
});
