import {end,prepareRequest,logServerError} from '../server/http-security.js';
import {coachConfig,coachMaxBody,normalizeCoachInput,learnerId,reserveCoachQuota,runCoach} from '../server/coach.js';
const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow'};
export default async function handler(req,res){
 const requestId=prepareRequest(req,res);
 const send=(status,value,more={})=>end(req,res,status,JSON.stringify(value),{...headers,...more});
 const method=req.method||'GET';
 if(!['GET','HEAD','POST'].includes(method))return send(405,{error:'method'},{Allow:'GET, HEAD, POST'});
 const config=coachConfig();
 if(method==='GET'||method==='HEAD')return send(200,{available:!!config,voice:Boolean(config?.voice),...(config?{provider:config.provider}:{})});
 if(req.headers?.['sec-fetch-site']&&!['same-origin','none'].includes(String(req.headers['sec-fetch-site'])))return send(403,{error:'origin'});
 if(!/^application\/json(?:;|$)/i.test(String(req.headers?.['content-type']||'')))return send(415,{error:'content-type'});
 if(!config)return send(503,{error:'not-configured'});
 // The selected provider must match the consent displayed by the client. Legacy clients are OpenAI-only.
 if(String(req.headers?.['x-lexipfad-coach-provider']||'openai')!==config.provider)return send(409,{error:'provider-changed'});
 if(Number(req.headers?.['content-length']||0)>coachMaxBody)return send(413,{error:'size'});
 let body;
 try{
  const raw=typeof req.body==='string'||Buffer.isBuffer(req.body)?req.body:JSON.stringify(req.body??null);
  if(Buffer.byteLength(raw)>coachMaxBody)return send(413,{error:'size'});
  body=normalizeCoachInput(JSON.parse(String(raw)));
 }catch{return send(400,{error:'invalid'});}
 if(!body)return send(400,{error:'invalid'});
 if(body.mode==='voice'&&!config.voice)return send(503,{error:'voice-unavailable'});
 const work=new AbortController();
 const cancel=()=>{if(!res.writableEnded)work.abort();};
 req.once?.('aborted',cancel);res.once?.('close',cancel);
 try{
  const id=await learnerId(fetch,config,req.headers?.authorization,work.signal);
  if(!id)return send(401,{error:'sign-in-required'});
  if(!await reserveCoachQuota(fetch,config,id,body.mode==='voice'?2:1,work.signal))return send(429,{error:'quota'});
  return send(200,await runCoach(fetch,config,body,work.signal));
 }catch(e){
  if(work.signal.aborted)return;
  logServerError('api/coach',requestId,e);
  return send(503,{error:'unavailable'});
 } finally{req.off?.('aborted',cancel);res.off?.('close',cancel);}
}
