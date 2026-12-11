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
import {securityHeaders,permissionsPolicy} from './http-policy.mjs';
import sitemap from '../api/sitemap.js';
const projectRoot=fileURLToPath(new URL('../',import.meta.url));
const media={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8',
 '.json':'application/json; charset=utf-8','.txt':'text/plain; charset=utf-8','.webmanifest':'application/manifest+json',
 '.woff2':'font/woff2','.woff':'font/woff','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.jpeg':'image/jpeg',
 '.svg':'image/svg+xml','.ico':'image/x-icon','.mp3':'audio/mpeg','.wav':'audio/wav','.ogg':'audio/ogg','.m4a':'audio/mp4','.aac':'audio/aac','.flac':'audio/flac','.oga':'audio/ogg','.opus':'audio/ogg','.mp4':'video/mp4','.webm':'video/webm','.ogv':'video/ogg','.vtt':'text/vtt; charset=utf-8'};
const routes=new Map(Object.entries({'/health':health,'/api/health':health,'/articles':articles,'/api/articles':articles,'/api/article':article,'/sitemap.xml':sitemap,'/api/sitemap':sitemap,'/api/placement':placement,'/api/coach':coach,'/api/vocabulary':vocabulary}));
function acceptsGzip(header){
 const encodings=new Map();
 for(const entry of String(header||'').split(',')){
  const [name,...params]=entry.trim().toLowerCase().split(';');
  if(name!=='gzip'&&name!=='*')continue;
  const q=params.find(param=>/^q\s*=/.test(param.trim()));
  const raw=q?.split('=')[1]?.trim();
  const quality=q===undefined ? 1 : /^(?:0(?:[.]\d{0,3})?|1(?:[.]0{0,3})?)$/.test(raw)?Number(raw):0;
  encodings.set(name,quality);
 }
 return (encodings.get('gzip')??encodings.get('*')??0)>0;
}
const placementMaxBody=8192;
const send=(req,res,status,value,extra={})=>{
 res.statusCode=status;
 for(const [k,v] of Object.entries({'Cache-Control':'no-store','Content-Type':'text/plain; charset=utf-8',...extra}))res.setHeader(k,v);
 res.end(req.method==='HEAD'?'':value);
};
// Public static media only. Ignore unsupported multi-range requests rather than
// manufacturing multipart responses. Never expose a private upload directory.
function mediaRange(header,size){
 if(typeof header!=='string')return null;
 const match=/^bytes=(\d*)-(\d*)$/.exec(header.trim());
 if(!match||(!match[1]&&!match[2]))return null;
 const first=match[1]?Number(match[1]):null,last=match[2]?Number(match[2]):null;
 if((first!==null&&!Number.isSafeInteger(first))||(last!==null&&!Number.isSafeInteger(last))||size===0)return false;
 if(first===null){if(last===0)return false;return {start:Math.max(0,size-last),end:size-1};}
 if(first>=size||(last!==null&&last<first))return false;
 return {start:first,end:last===null?size-1:Math.min(last,size-1)};
}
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
 const errorFile=path.join(root,'404.html');
 const errorPage=await fs.realpath(errorFile)
   .then(actual=>actual===errorFile?fs.readFile(actual,'utf8'):null)
   .catch(error=>{if(error.code==='ENOENT')return null;throw error;});
 function notFound(req,res,pathname){
  const document=!/^\/(?:api|assets|data)(?:\/|$)/.test(pathname);
  return send(req,res,404,document&&errorPage?errorPage:'Not found',{
   'X-Robots-Tag':'noindex',
   ...(document&&errorPage?{'Content-Type':'text/html; charset=utf-8'}:{})
  });
 }
 return http.createServer({maxHeaderSize:16384,requestTimeout:12000,headersTimeout:8000},async(req,res)=>{
  try{
   for(const [key,value] of Object.entries(securityHeaders))res.setHeader(key,value);
   const target=String(req.url||'');
   if(!target.startsWith('/')||target.startsWith('//')||target.length>4096)return send(req,res,400,'Bad request');
   const url=new URL(target,'http://127.0.0.1');
   const pathname=decodeURIComponent(url.pathname).replace(/^(\/articles(?:\/[^/]+)?)\/$/,'$1');
   if(pathname.includes('\\')||/[\u0000-\u0020\u007f]/.test(pathname))return send(req,res,400,'Bad request');
   res.setHeader('Permissions-Policy',permissionsPolicy(pathname));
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
   if(pathname==='/404.html')return notFound(req,res,pathname);
   const file=pathname==='/'?'/index.html':pathname;
   if(file!=='/pwa-worker.js'&&!/^\/(?:[A-Za-z0-9_-]+\.(?:html|txt|webmanifest)|(?:assets|data)\/[A-Za-z0-9_/.+-]+)$/.test(file))return notFound(req,res,pathname);
   if(file.split('/').some(part=>part.startsWith('.')))return notFound(req,res,pathname);
   const type=media[path.extname(file).toLowerCase()];
   if(!type)return notFound(req,res,pathname);
   const joined=path.resolve(root,'.'+file);
   const actual=await fs.realpath(joined).catch(()=>null);
   if(!actual||!actual.startsWith(root+path.sep))return notFound(req,res,pathname);
   const info=await fs.stat(actual);
   if(!info.isFile())return notFound(req,res,pathname);
   const cache=file==='/assets/runtime-config.js'?'no-store, max-age=0':file.startsWith('/assets/vendor/')?'public, max-age=31536000, immutable':'public, max-age=0, must-revalidate';
   // Sidecars are not public URLs; only negotiate well-known text formats.
   let selected=actual,representation=info,encoding='';
   if(file!=='/assets/runtime-config.js'&&/[.](?:html|css|js|json|txt|svg|webmanifest)$/i.test(file)){
    res.setHeader('Vary','Accept-Encoding');
    if(acceptsGzip(req.headers['accept-encoding'])){
     const sidecar=await fs.realpath(actual+'.gz').catch(()=>null);
     if(sidecar===actual+'.gz'){
      const stat=await fs.stat(sidecar).catch(()=>null);
      if(stat?.isFile()){selected=sidecar;representation=stat;encoding='gzip';}
     }
    }
   }
   if(encoding)res.setHeader('Content-Encoding',encoding);
   const etag=`W/"${representation.size}-${Math.trunc(representation.mtimeMs)}${encoding?'-gz':''}"`;
   res.setHeader('Content-Type',type);res.setHeader('Cache-Control',cache);res.setHeader('ETag',etag);
   if(cache!=='no-store, max-age=0'&&req.headers['if-none-match']===etag){res.statusCode=304;res.end();return;}
   const rangeable=/^(?:audio|video)\//.test(type);
   if(rangeable)res.setHeader('Accept-Ranges','bytes');
   // The existing ETag is weak; it cannot satisfy If-Range. Send the complete
   // representation when a validator was supplied, as required by HTTP.
   const range=rangeable&&req.method==='GET'&&!req.headers['if-range']?mediaRange(req.headers.range,info.size):null;
   if(range===false){res.statusCode=416;res.setHeader('Content-Range','bytes */'+info.size);res.setHeader('Content-Length',0);res.end();return;}
   if(range){res.statusCode=206;res.setHeader('Content-Range','bytes '+range.start+'-'+range.end+'/'+info.size);res.setHeader('Content-Length',range.end-range.start+1);createReadStream(actual,range).on('error',()=>res.destroy()).pipe(res);return;}
   res.setHeader('Content-Length',representation.size);
   if(req.method==='HEAD'){res.end();return;}
   createReadStream(selected).on('error',()=>res.destroy()).pipe(res);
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
