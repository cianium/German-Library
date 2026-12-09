import {fetchPublicData} from '../server/public-data.js';
import {allowReadOnly,end,logServerError,prepareRequest} from '../server/http-security.js';

export default async function handler(req,res){
  const requestId=prepareRequest(req,res);
  if(!allowReadOnly(req,res))return;
  try{
    await fetchPublicData('published_articles?select=id&limit=1',{timeoutMs:5000});
    return end(req,res,200,JSON.stringify({ok:true}),{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
  }catch(error){
    logServerError('api/health',requestId,error);
    return end(req,res,503,JSON.stringify({ok:false}),{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
  }
}
