import {readFile,lstat,realpath} from 'node:fs/promises';
import path from 'node:path';

// Separate staging asset manifest only. A production dist or a symlink is rejected.
export async function nativeAccountPages(directory,{phoneEnabled=false,staffEnabled=false,blogEnabled=false,homeEnabled=false}={}){
 const root=await realpath(directory);
 const manifest=JSON.parse(await readFile(path.join(root,'native-account-profile.json'),'utf8'));
 if(manifest.profile!=='native-account-rehearsal'||manifest.productionReady!==false||!Array.isArray(manifest.paths))throw Error('Expected the staged account bundle.');
 const allowed=/^(?:(?:index|login|signup|reset-password|confirm-account|profile|books|phone|link-phone|staff)\.html|assets\/(?:brand\/)?[-A-Za-z0-9]+\.(?:js|css|png|ico|webp))$/;
 const types={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.ico':'image/x-icon','.webp':'image/webp'};
 const files=new Map();
 for(const entry of manifest.paths){
   if(typeof entry!=='string'||!allowed.test(entry)||files.has('/'+entry))throw Error('Invalid staged account asset.');
   const file=path.join(root,entry),resolved=await realpath(file);
   if(!resolved.startsWith(root+path.sep)||resolved!==file||!(await lstat(file)).isFile())throw Error('Invalid staged account file.');
   files.set('/'+entry,{body:await readFile(file),type:types[path.extname(entry)]});
 }
 if((files.has('/phone.html')||files.has('/link-phone.html'))&&(!phoneEnabled||!files.has('/assets/native-phone-page.js')))throw Error('Phone preview requires a fixture delivery adapter.');
 if(files.has('/staff.html')&&(!staffEnabled||!files.has('/assets/native-staff.js')||!files.has('/assets/native-staff.css')))throw Error('Book intake preview requires private storage and staff MFA.');
 if(Boolean(manifest.publicBlog)!==blogEnabled||(blogEnabled&&(!files.has('/assets/word-assist.js')||!files.has('/assets/word-assist.css'))))throw Error('Blog rehearsal requires its matching asset bundle.');
 if(Boolean(manifest.publicHome)!==homeEnabled||files.has('/index.html')!==homeEnabled||(homeEnabled&&!blogEnabled))throw Error('Public home rehearsal requires its matching bundle and the native feed.');
 const controls={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow',
   'Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"};
 return target=>{
   if(target.length>512||!target.startsWith('/')||target.startsWith('//'))return null;
   const name=target.split('?')[0];
   if(!homeEnabled&&(name==='/'||name==='/index.html'))return new Response(null,{status:303,headers:{Location:'/login.html',...controls}});
   const file=files.get(name==='/'?'/index.html':name);
   return file?new Response(file.body,{headers:{...controls,'Content-Type':file.type}}):null;
 };
}
