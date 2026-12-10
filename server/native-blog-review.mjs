import {contentSessionDigest} from './native-content-access.mjs';

const root='/api/native/admin/blog-review/';
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const reply=(status,data,extra={})=>new Response(JSON.stringify(data),{status,headers:{
  'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store',
  'X-Content-Type-Options':'nosniff','Vary':'Cookie',...extra
}});
const missing=()=>reply(404,{status:'not_found'});
const invalid=()=>reply(400,{status:'invalid'});
const actor=`SELECT u.id FROM lex_identity.sessions s JOIN lex_identity.accounts u
 ON u.id=s.account_id AND u.session_epoch=s.account_epoch
 WHERE s.token_digest=$1::bytea AND s.expires_at>statement_timestamp()
   AND s.staff_mfa_at IS NOT NULL AND u.enabled AND u.role='admin'`;

function timestamp(value){
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value))return false;
  const parsed=new Date(value);
  return Number.isFinite(+parsed)&&parsed.toISOString()===value;
}

// Only the separate rehearsal listener mounts this handler. Read-only preview
// selects the current submitted version; POST never edits a draft in place.
export function nativeBlogReview(db,origin){
  return async request=>{
    const url=new URL(request.url),id=url.pathname.slice(root.length);
    if(url.origin!==origin||!url.pathname.startsWith(root)||url.search||!uuid.test(id))return missing();
    const digest=contentSessionDigest(request);
    if(!digest)return missing();
    try{
      if(request.method==='GET'){
        const {rows:[row]}=await db.query(
          `SELECT r.revision,r.slug,r.title,r.body_text,r.locale,r.visibility,q.submitted_at
            FROM lex_blog.articles a JOIN lex_blog.review_requests q
              ON q.article_id=a.id AND q.revision=a.working_revision AND q.submitted_by=a.author_id
            JOIN lex_blog.revisions r ON r.article_id=q.article_id AND r.revision=q.revision
            WHERE a.id=$2 AND a.archived_at IS NULL AND EXISTS(${actor})
             AND NOT EXISTS (SELECT 1 FROM lex_blog.publications p WHERE p.article_id=a.id AND p.revision=r.revision)`,[digest,id]);
        return row?reply(200,{review:row}):missing();
      }
      if(request.method!=='POST')return reply(405,{status:'method_not_allowed'},{Allow:'GET, POST'});
      if(request.headers.get('origin')!==origin)return missing();
      if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')||''))return invalid();
      let body;
      try{body=await request.json();}catch{return invalid();}
      if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length!==2||
         !Object.hasOwn(body,'revision')||!Object.hasOwn(body,'visibleAt')||!Number.isInteger(body.revision)||
         body.revision<1||body.revision>2147483647||(body.visibleAt!==null&&!timestamp(body.visibleAt)))return invalid();
      // A conditional row lock ties approval to the still-current working pointer.
      // Publication and audit rows are written or rolled back together.
      const {rows:[result]}=await db.query(
        `WITH actor AS (${actor} FOR SHARE OF s,u),
         candidate AS (
           SELECT a.id, r.revision, actor.id AS reviewed_by
           FROM lex_blog.articles a JOIN lex_blog.review_requests q
              ON q.article_id=a.id AND q.revision=a.working_revision AND q.submitted_by=a.author_id
           JOIN lex_blog.revisions r ON r.article_id=q.article_id AND r.revision=q.revision
           CROSS JOIN actor
           WHERE a.id=$2 AND a.working_revision=$3 AND a.archived_at IS NULL AND r.visibility='public'
             AND ($4::timestamptz IS NULL OR ($4>statement_timestamp() AND $4<=statement_timestamp()+interval '365 days'))
           FOR UPDATE OF a
         ), released AS (
           INSERT INTO lex_blog.publications(article_id,revision,reviewed_by,visible_from)
           SELECT id,revision,reviewed_by,COALESCE($4::timestamptz,statement_timestamp()) FROM candidate
           ON CONFLICT (article_id,revision) DO NOTHING
           RETURNING article_id,revision,reviewed_by,reviewed_at,visible_from
         ), audited AS (
           INSERT INTO lex_blog.review_audit(article_id,revision,reviewer_id,approved_at,visible_from)
           SELECT article_id,revision,reviewed_by,reviewed_at,visible_from FROM released
           RETURNING revision,visible_from
         )
         SELECT EXISTS(SELECT 1 FROM actor) AS authorized,(SELECT row_to_json(audited) FROM audited) AS approval`,
        [digest,id,body.revision,body.visibleAt]);
      if(!result.authorized)return missing();
      return result.approval?reply(201,{approval:result.approval}):reply(409,{status:'state_conflict'});
    }catch{
      return reply(503,{status:'temporarily_unavailable'});
    }
  };
}
