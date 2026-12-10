import path from 'node:path';
import {constants} from 'node:fs';
import {open,realpath,stat} from 'node:fs/promises';
import {Readable} from 'node:stream';
import {contentAccessSql,contentSessionDigest} from './native-content-access.mjs';

const rootPath='/api/native/downloads/';
const idPattern=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const headers={'Cache-Control':'private, no-store','Vary':'Cookie','X-Content-Type-Options':'nosniff'};
const status=(code,value,extra={})=>new Response(JSON.stringify({status:value}),{
  status:code,headers:{...headers,'Content-Type':'application/json; charset=utf-8',...extra}
});
const missing=()=>status(404,'not_found');

export async function nativePrivateDownloads(db,storageRoot){
  const root=await realpath(storageRoot);
  const info=await stat(root);
  if(!info.isDirectory()||(info.mode&0o077)!==0||info.uid!==process.getuid()||
     !Number.isInteger(constants.O_NOFOLLOW)||!Number.isInteger(constants.O_NONBLOCK))
    throw new Error('Expected a private download directory on this server.');
  // The trusted application owns this directory. No part is served as static
  // content or writable by website visitors. Registration is internal only.
  return async request=>{
    if(request.method!=='GET')return status(405,'method_not_allowed',{Allow:'GET'});
    const url=new URL(request.url),id=url.pathname.slice(rootPath.length);
    if(!url.pathname.startsWith(rootPath)||url.search||!idPattern.test(id))return missing();
    let file;
    try{
      const {rows}=await db.query(
        `SELECT d.id,d.format,d.byte_size::text FROM lex_catalog.downloads d
         JOIN lex_catalog.readings item ON item.slug=d.reading_slug
         WHERE d.id=$1::uuid AND ${contentAccessSql}`,
        [id,contentSessionDigest(request)]);
      if(!rows.length)return missing();
      const entry=rows[0];
      if(entry.id!==id||!['pdf','epub'].includes(entry.format))return missing();
      file=await open(path.join(root,id),constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
      const meta=await file.stat();
      if(!meta.isFile()||meta.nlink!==1||meta.uid!==process.getuid()||(meta.mode&0o077)!==0||
         meta.size<1||meta.size>268435456||String(meta.size)!==entry.byte_size)return missing();
      const stream=Readable.toWeb(file.createReadStream({start:0,end:meta.size-1,autoClose:true}));
      file=null; // ownership passes to the stream; cancellation closes it
      return new Response(stream,{headers:{
        ...headers,'Content-Type':'application/octet-stream',
        'Content-Disposition':`attachment; filename="lexipfad-${id}.${entry.format}"`,
        'Content-Length':String(meta.size)
      }});
    }catch(error){
      if(['ENOENT','ELOOP','ENOTDIR','EACCES'].includes(error?.code))return missing();
      return status(503,'temporarily_unavailable');
    }finally{
      if(file)await file.close();
    }
  };
}
