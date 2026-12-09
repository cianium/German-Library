/** Public routes use the same low-privilege credential class as the frontend build.
 * No operator/admin credential, incoming session or cookies enter this transport.
 */
export async function fetchPublicData(path,{timeoutMs=8000,env=process.env,request=fetch}={}){
  const origin=String(env.SUPABASE_URL||'').trim().replace(/\/+$/,'');
  const key=String(env.SUPABASE_PUBLISHABLE_KEY||'').trim();
  if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(origin)||!/^sb_publishable_[a-z0-9_-]+$/i.test(key)){
    throw new Error('Public data service is not configured');
  }
  const url=new URL(`${origin}/rest/v1/${path}`);
  if(url.origin!==origin.toLowerCase()||!url.pathname.startsWith('/rest/v1/'))throw new Error('Invalid public data endpoint');
  const response=await request(url.href,{headers:{apikey:key},redirect:'error',signal:AbortSignal.timeout(timeoutMs)});
  if(!response.ok){
    const error=new Error('Public data service unavailable');
    error.status=response.status;
    throw error;
  }
  return response;
}
