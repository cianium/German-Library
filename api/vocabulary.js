import {end,prepareRequest,logServerError} from '../server/http-security.js';
import {vocabularyConfig,vocabularyMaxBody,normalizeVocabularyInput,learnerId,vocabularyOperation} from '../server/vocabulary.js';
const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow'};
export default async function handler(req,res){
 const requestId=prepareRequest(req,res);
 const send=(status,value,more={})=>end(req,res,status,JSON.stringify(value),{...headers,...more});
 const method=req.method||'GET',config=vocabularyConfig();
 if(!['GET','HEAD','POST'].includes(method))return send(405,{error:'method'},{Allow:'GET, HEAD, POST'});
 if(method==='GET'||method==='HEAD')return send(200,{available:!!config});
 if(req.headers?.['sec-fetch-site']&&!['same-origin','none'].includes(String(req.headers['sec-fetch-site'])))return send(403,{error:'origin'});
 if(!/^application\/json(?:;|$)/i.test(String(req.headers?.['content-type']||'')))return send(415,{error:'content-type'});
 if(!config)return send(503,{error:'not-configured'});
 if(Number(req.headers?.['content-length']||0)>vocabularyMaxBody)return send(413,{error:'size'});
 let input;
 try{
  const raw=typeof req.body==='string'||Buffer.isBuffer(req.body)?req.body:JSON.stringify(req.body??null);
  if(Buffer.byteLength(raw)>vocabularyMaxBody)return send(413,{error:'size'});
  input=normalizeVocabularyInput(JSON.parse(String(raw)));
 }catch{return send(400,{error:'invalid'});}
 if(!input)return send(400,{error:'invalid'});
 const work=new AbortController(),cancel=()=>{if(!res.writableEnded)work.abort();};
 req.once?.('aborted',cancel);res.once?.('close',cancel);
 try{
  const id=await learnerId(fetch,config,req.headers?.authorization,work.signal);
  if(!id)return send(401,{error:'sign-in-required'});
  const data=await vocabularyOperation(fetch,config,id,input,work.signal);
  if(data===null||typeof data!=='object')throw new Error('Unexpected database result');
  if(data.error){
   const code={'not-found':404,conflict:409,invalid:400,limit:409,forbidden:403}[data.error];
   if(!code)throw new Error('Unexpected database error');
   return send(code,{error:data.error});
  }
  return send(200,{data});
 }catch(error){
  if(work.signal.aborted)return;
  logServerError('api/vocabulary',requestId,error);
  return send(503,{error:'unavailable'});
 }finally{req.off?.('aborted',cancel);res.off?.('close',cancel);}
}
