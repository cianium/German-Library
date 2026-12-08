import {end,prepareRequest} from '../server/http-security.js';
import {getPlacementConfig,startPlacement,scorePlacement} from '../server/placement.js';

const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow'};
export default async function handler(req,res){
 prepareRequest(req,res);
 const send=(status,body,more={})=>end(req,res,status,JSON.stringify(body),{...headers,...more});
 const method=req.method||'GET';
 if(!['GET','HEAD','POST'].includes(method))return send(405,{error:'method'},{Allow:'GET, HEAD, POST'});
 const config=getPlacementConfig();
 if(method==='GET'||method==='HEAD')return send(200,{enabled:!!config,levels:config?.levels??[]});
 if(String(req.headers?.['sec-fetch-site']||'')==='cross-site')return send(403,{error:'origin'});
 if(!/^application\/json(?:;|$)/i.test(String(req.headers?.['content-type']||'')))return send(415,{error:'content-type'});
 if(!config)return send(503,{error:'not-configured'});
 let body=req.body;
 try{
   if(typeof body==='string'||Buffer.isBuffer(body)){if(Buffer.byteLength(body)>8192)return send(413,{error:'size'});body=JSON.parse(body.toString());}
   if(!body||typeof body!=='object'||Array.isArray(body)||Buffer.byteLength(JSON.stringify(body))>8192)return send(400,{error:'invalid'});
 }catch{return send(400,{error:'invalid'});}
 if(body.action==='start'){
   const attempt=startPlacement(config,body.level);
   return attempt?send(200,attempt):send(400,{error:'level'});
 }
 if(body.action==='score'){
   const result=scorePlacement(config,body.attempt,body.answers);
   return result?send(200,result):send(400,{error:'invalid-or-expired'});
 }
 return send(400,{error:'action'});
}
