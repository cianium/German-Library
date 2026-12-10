import {nativeSessionDigest} from './native-sessions.mjs';
const slugPattern=/^[a-z0-9][a-z0-9-]{0,79}$/;
const reply=(status,data,extra={})=>new Response(JSON.stringify(data),{status,headers:{
  'Content-Type':'application/json; charset=utf-8',
  'Cache-Control':'private, no-store',
  'Vary':'Cookie',
  'X-Content-Type-Options':'nosniff',
  ...extra
}});
const notFound=()=>reply(404,{status:'not_found'});
const tokenFrom=request=>{
  const prefix='__Host-lexipfad_session=';
  const matches=(request.headers.get('cookie')||'').split(';').map(part=>part.trim()).filter(part=>part.startsWith(prefix));
  return matches.length===1 ? matches[0].slice(prefix.length):null;
};

// Isolated self-hosted read transport. Other content types and the legacy
// public site are NOT wired to this table yet. No signed/public file URL is returned.
export function nativeProtectedReadings(db){
  return async request=>{
    if(request.method!=='GET')return reply(405,{status:'method_not_allowed'},{Allow:'GET'});
    const url=new URL(request.url);
    const slug=url.pathname.slice('/api/native/readings/'.length);
    if(!url.pathname.startsWith('/api/native/readings/')||!slugPattern.test(slug))return notFound();
    try{
      const {rows}=await db.query(
        `SELECT item.slug,item.title,item.body
         FROM lex_catalog.readings item
         WHERE item.slug=$1 AND item.publication='published'
         AND (item.visibility='public' OR EXISTS (
           SELECT 1 FROM lex_identity.sessions s
           JOIN lex_identity.accounts a ON a.id=s.account_id AND a.session_epoch=s.account_epoch
           LEFT JOIN lex_billing.access grants ON grants.account_id=a.id
           WHERE s.token_digest=$2::bytea AND s.expires_at>statement_timestamp()
             AND a.role='learner' AND a.enabled
             AND (item.visibility='free' OR (item.visibility='premium'
               AND greatest(grants.expires_at,grants.trial_expires_at)>statement_timestamp()))
         ))`,[slug,nativeSessionDigest(tokenFrom(request))]
      );
      return rows[0] ? reply(200,{reading:rows[0]}) : notFound();
    }catch{
      return reply(503,{status:'temporarily_unavailable'});
    }
  };
}
