const prefix='/api/native/blog/';
const slugPattern=/^[a-z0-9][a-z0-9-]{0,79}$/;
const reply=(status,result,headers={})=>new Response(JSON.stringify(result),{status,headers:{
  'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store',
  'X-Content-Type-Options':'nosniff',...headers
}});
const missing=()=>reply(404,{status:'not_found'});

// Standalone guest read model. It never follows the private working pointer,
// never promotes a revision and never returns raw editorial metadata.
export function nativeBlogPublic(db){
  return async request=>{
    const url=new URL(request.url),slug=url.pathname.slice(prefix.length);
    if(!url.pathname.startsWith(prefix)||url.search||!slugPattern.test(slug))return missing();
    if(request.method!=='GET')return reply(405,{status:'method_not_allowed'},{Allow:'GET'});
    try{
      const {rows:[row]}=await db.query(
        `WITH visible AS (
          SELECT p.article_id,p.revision,p.visible_from,r.slug,r.title,r.body_text,r.locale,
                 r.category,r.author_name,r.visibility
          FROM lex_blog.routes route JOIN lex_blog.articles a ON a.id=route.article_id
          JOIN lex_blog.publications p ON p.article_id=a.id
          JOIN lex_blog.revisions r ON r.article_id=p.article_id AND r.revision=p.revision
          WHERE route.slug=$1 AND a.archived_at IS NULL AND p.cancelled_at IS NULL
            AND p.visible_from<=statement_timestamp()
        ), latest AS (
          SELECT * FROM visible ORDER BY revision DESC,visible_from DESC LIMIT 1
        )
        SELECT slug,title,body_text,locale,category,author_name,revision,
               (SELECT min(visible_from) FROM visible WHERE visibility='public') AS first_published_at
        FROM latest WHERE visibility='public' AND (slug=$1 OR EXISTS(
          SELECT 1 FROM visible WHERE slug=$1 AND visibility='public'
        ))`,[slug]);
      if(!row)return missing();
      if(row.slug!==slug)return slugPattern.test(row.slug)
        ?reply(308,{status:'moved'},{Location:prefix+row.slug}):missing();
      return reply(200,{article:row});
    }catch{
      return reply(503,{status:'temporarily_unavailable'});
    }
  };
}
