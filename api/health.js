import {fetchPublicData} from '../server/public-data.js';
import {allowReadOnly,end,logServerError,prepareRequest} from '../server/http-security.js';

export default async function handler(req,res){
  const requestId=prepareRequest(req,res);
  if(!allowReadOnly(req,res))return;
  const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'};
  // Preserve the established readiness contract; liveness must not call the datastore.
  const query = String(req.url||'').split('?').slice(1).join('?');
  const probes = new URLSearchParams(query).getAll('probe');
  if(probes.length===1&&probes[0]==='live')return end(req,res,200,JSON.stringify({ok:true}),headers);
  try{
    await fetchPublicData('published_articles?select=id&limit=1',{timeoutMs:5000});
    return end(req,res,200,JSON.stringify({ok:true}),headers);
  }catch(error){
    logServerError('api/health',requestId,error);
    return end(req,res,503,JSON.stringify({ok:false}),headers);
  }
}
