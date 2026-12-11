import {contentSessionDigest} from './native-content-access.mjs';

import {isNativeReadingCategory} from './native-reading-categories.mjs';

const route='/api/native/admin/readings/';
const slugPattern=/^[a-z0-9][a-z0-9-]{0,79}$/;
const modes=new Set(['public','free','premium']);
const send=(status,result,extra={})=>new Response(JSON.stringify(result),{status,headers:{
  'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store',
  'Vary':'Cookie','X-Content-Type-Options':'nosniff',...extra
}});
const missing=()=>send(404,{status:'not_found'});
const invalid=()=>send(400,{status:'invalid'});
const actorSql=`SELECT a.id FROM lex_identity.sessions s
 JOIN lex_identity.accounts a ON a.id=s.account_id AND a.session_epoch=s.account_epoch
 WHERE s.token_digest=$1::bytea AND s.expires_at>statement_timestamp() AND s.staff_mfa_at IS NOT NULL AND a.enabled AND a.role='admin'`;
const titleSafe=value=>typeof value==='string'&&value===value.trim()&&[...value].length>=1&&[...value].length<=160&&!/[\x00-\x1f\x7f]/.test(value);
const bodySafe=value=>typeof value==='string'&&Boolean(value.trim())&&Buffer.byteLength(value)<=3000&&!value.includes('\0');
const revisionSafe=value=>Number.isSafeInteger(value)&&value>=1&&value<=2147483646;
const publishOps={publish:['draft','published'],archive:['published','archived']};
const hasExactly=(object,keys)=>Object.keys(object).length===keys.length&&keys.every(key=>Object.hasOwn(object,key));

// Staff enrolment/MFA is NOT implemented here. Only a verified, existing
// admin session can change state; this transport is mounted in rehearsal only.
export function nativeReadingWorkflow(db,origin){
  return async request=>{
    const url=new URL(request.url);
    const slug=url.pathname.slice(route.length);
    if(url.origin!==origin||!url.pathname.startsWith(route)||url.search||!slugPattern.test(slug))return missing();
    const digest=contentSessionDigest(request);
    if(!digest)return missing();
    try{
      if(request.method==='GET'){
        const {rows}=await db.query(
          `SELECT item.slug,item.title,item.body,item.visibility,item.publication,item.revision,item.category,
             EXISTS(SELECT 1 FROM lex_catalog.downloads d WHERE d.reading_slug=item.slug AND d.format='pdf') AS has_pdf
           FROM lex_catalog.readings item WHERE item.slug=$2 AND EXISTS(${actorSql})`,[digest,slug]);
        return rows[0]?send(200,{reading:rows[0]}):missing();
      }
      if(request.method!=='POST')return send(405,{status:'method_not_allowed'},{Allow:'GET, POST'});
      if(request.headers.get('origin')!==origin)return missing();
      if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')||''))return invalid();
      let object;
      try{object=await request.json();}catch{return invalid();}
      if(!object||typeof object!=='object'||Array.isArray(object))return invalid();
      const {operation,title,body,visibility,revision,category}=object;
      const hasCategory=Object.hasOwn(object,'category');
      let change,params;
      if(operation==='draft'||operation==='edit'){
        const keys=['operation','title','body','visibility',...(hasCategory?['category']:[]),...(operation==='edit'?['revision']:[])];
        if(!hasExactly(object,keys)||!titleSafe(title)||!bodySafe(body)||!modes.has(visibility)||(hasCategory&&!isNativeReadingCategory(category))||
           (operation==='edit'&&!revisionSafe(revision)))return invalid();
        params=[digest,slug,operation,title,body,visibility,category??null,...(operation==='edit'?[revision]:[])];
        change=operation==='draft'?
          `INSERT INTO lex_catalog.readings(slug,title,body,visibility,category)
           SELECT $2,$4,$5,$6,COALESCE($7,'uncategorized') FROM actor ON CONFLICT (slug) DO NOTHING`:
          `UPDATE lex_catalog.readings SET title=$4,body=$5,visibility=$6,category=COALESCE($7,category),revision=revision+1
           WHERE slug=$2 AND publication='draft' AND revision=$8 AND EXISTS(SELECT 1 FROM actor)`;
      }else if(typeof operation==='string'&&Object.hasOwn(publishOps,operation)){
        if(!hasExactly(object,['operation','revision'])||!revisionSafe(revision))return invalid();
        const [from,to]=publishOps[operation];
        params=[digest,slug,operation,revision,from,to];
        change=`UPDATE lex_catalog.readings SET publication=$6,revision=revision+1
          WHERE slug=$2 AND revision=$4 AND publication=$5 AND EXISTS(SELECT 1 FROM actor)`;
      }else return invalid();
      const {rows:[result]}=await db.query(
        `WITH actor AS (${actorSql}),
         changed AS (${change} RETURNING slug,title,visibility,publication,revision,category),
         audit AS (
           INSERT INTO lex_catalog.reading_history(reading_slug,revision,operation,actor_id)
           SELECT changed.slug,changed.revision,$3,actor.id FROM changed CROSS JOIN actor
           RETURNING reading_slug
         )
         SELECT EXISTS(SELECT 1 FROM actor) AS authorized,
           (SELECT row_to_json(changed) FROM changed JOIN audit ON audit.reading_slug=changed.slug) AS reading`,params);
      if(!result.authorized)return missing();
      if(!result.reading)return send(409,{status:'state_conflict'});
      return send(operation==='draft'?201:200,{reading:result.reading});
    }catch{
      return send(503,{status:'temporarily_unavailable'});
    }
  };
}
