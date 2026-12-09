import http from 'node:http';
import fs from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import coach from '../api/coach.js';
import vocabulary from '../api/vocabulary.js';
import {vocabularyMaxBody} from './vocabulary.js';
import {coachMaxBody} from './coach.js';
import article from '../api/article.js';
import articles from '../api/articles.js';
import health from '../api/health.js';
import placement from '../api/placement.js';
import sitemap from '../api/sitemap.js';
const projectRoot=fileURLToPath(new URL('../',import.meta.url));
const policy=JSON.parse(await fs.readFile(new URL('../vercel.json',import.meta.url),'utf8'));
const media={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8',
 '.json':'application/json; charset=utf-8','.txt':'text/plain; charset=utf-8','.webmanifest':'application/manifest+json',
 '.woff2':'font/woff2','.woff':'font/woff','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.jpeg':'image/jpeg',
 '.svg':'image/svg+xml','.ico':'image/x-icon','.mp3':'audio/mpeg','.wav':'audio/wav','.ogg':'audio/ogg','.m4a':'audio/mp4','.vtt':'text/vtt; charset=utf-8'};
const routes=new Map(Object.entries({'/health':health,'/api/health':health,'/articles':articles,'/api/articles':articles,'/api/article':article,'/sitemap.xml':sitemap,'/api/sitemap':sitemap,'/api/placement':placement,'/api/coach':coach,'/api/vocabulary':vocabulary}));
const sslHeaders=Object.fromEntries(policy.headers[0].headers.map(h=>[h.key,h.value]));
const permission=rule=>policy.headers.find(row=>rule(row.source)).headers.find(x=>x.key==='Permissions-Policy').value;
const microphone=permission(s=>s==='/practice.html'),withoutMicrophone=permission(s=>s.startsWith('/(('));
const placementMaxBody=8192;
const send=(req,res,status,value,extra={})=>{
 res.statusCode=status;
 for(const [k,v] of Object.entries({'Cache-Control':'no-store','Content-Type':'text/plain; charset=utf-8',...extra}))res.setHeader(k,v);
 res.end(req.method==='HEAD'?'':value);
};
async function readJsonBody(req,limit){
 const chunks=[];let size=0;
 for await(const chunk of req.iterator({destroyOnReturn:false})){
  size+=chunk.length;
  if(size>limit){req.resume();return null;}
  chunks.push(chunk);
 }
 return Buffer.concat(chunks).toString('utf8');
}
export async function makeLexipfadServer({directory=path.join(projectRoot,'dist')}={}){
 const root=await fs.realpath(directory);
 await fs.access(path.join(root,'index.html'));
 return http.createServer({maxHeaderSize:16384,requestTimeout:12000,headersTimeout:8000},async(req,res)=>{
  try{
   for(const [key,value] of Object.entries(sslHeaders))res.setHeader(key,value);
   const target=String(req.url||'');
   if(!target.startsWith('/')||target.startsWith('//')||target.length>4096)return send(req,res,400,'Bad request');
   const url=new URL(target,'http://127.0.0.1');
   const pathname=decodeURIComponent(url.pathname);
   if(pathname.includes('\\')||/[\u0000-\u0020\u007f]/.test(pathname))return send(req,res,400,'Bad request');
   res.setHeader('Permissions-Policy',pathname==='/practice.html'?microphone:withoutMicrophone);
   const match=pathname.match(/^\/articles\/([^/]{1,160})$/);
   const handler=match?article:routes.get(pathname);
   if(handler){
    res.status=code=>{res.statusCode=code;return res;};res.send=body=>res.end(body);
    if(match){url.searchParams.set('slug',match[1]);req.url='/api/article'+url.search;}
    if((handler===placement||handler===coach||handler===vocabulary)&&req.method==='POST'){
      const limit=handler===coach?coachMaxBody:handler===vocabulary?vocabularyMaxBody:placementMaxBody;
      if(Number(req.headers['content-length']||0)>limit){req.resume();return send(req,res,413,'Payload too large');}
      req.body=await readJsonBody(req,limit);
      if(req.body===null)return send(req,res,413,'Payload too large');
    }
    await handler(req,res);return;
   }
   if(!['GET','HEAD'].includes(req.method))return send(req,res,405,'Method not allowed',{Allow:'GET, HEAD'});
   const file=pathname==='/'?'/index.html':pathname;
   if(!/^\/(?:[A-Za-z0-9_-]+\.(?:html|txt|webmanifest)|(?:assets|data)\/[A-Za-z0-9_/.+-]+)$/.test(file))return send(req,res,404,'Not found',{'X-Robots-Tag':'noindex'});
   if(file.split('/').some(part=>part.startsWith('.')))return send(req,res,404,'Not found',{'X-Robots-Tag':'noindex'});
   const type=media[path.extname(file).toLowerCase()];
   if(!type)return send(req,res,404,'Not found',{'X-Robots-Tag':'noindex'});
   const joined=path.resolve(root,'.'+file);
   const actual=await fs.realpath(joined).catch(()=>null);
   if(!actual||!actual.startsWith(root+path.sep))return send(req,res,404,'Not found',{'X-Robots-Tag':'noindex'});
   const info=await fs.stat(actual);
   if(!info.isFile())return send(req,res,404,'Not found',{'X-Robots-Tag':'noindex'});
   const cache=file==='/assets/runtime-config.js'?'no-store, max-age=0':file.startsWith('/assets/vendor/')?'public, max-age=31536000, immutable':'public, max-age=0, must-revalidate';
   const etag=`W/"${info.size}-${Math.trunc(info.mtimeMs)}"`;
   res.setHeader('Content-Type',type);res.setHeader('Cache-Control',cache);res.setHeader('ETag',etag);
   if(cache!=='no-store, max-age=0'&&req.headers['if-none-match']===etag){res.statusCode=304;res.end();return;}
   res.setHeader('Content-Length',info.size);
   if(req.method==='HEAD'){res.end();return;}
   createReadStream(actual).on('error',()=>res.destroy()).pipe(res);
  }catch(error){
   if(res.headersSent){res.destroy();return;}
   if(error instanceof URIError)return send(req,res,400,'Bad request');
   console.error(JSON.stringify({scope:'vps',name:error?.name||'Error'}));
   send(req,res,500,'Server error');
  }
 });
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
 const port=Number(process.env.PORT||8080);
 if(!Number.isInteger(port)||port<1024||port>65535)throw new Error('PORT must be 1024–65535');
 const server=await makeLexipfadServer();
 server.listen(port,'127.0.0.1',()=>console.log(`Lexipfad listening on 127.0.0.1:${port}`));
 for(const sig of ['SIGINT','SIGTERM'])process.once(sig,()=>server.close(()=>process.exit(0)));
}
