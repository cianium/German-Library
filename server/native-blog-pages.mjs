import {articleIndex} from '../api/articles.js';
import {articleDetail} from '../api/article.js';

const slugPattern=/^[a-z0-9][a-z0-9-]{0,79}$/;
const time=value=>new Date(value).toISOString();
const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const excerpt=value=>Array.from(String(value).replace(/\s+/gu,' ').trim()).slice(0,200).join('');
const visible=`
  SELECT a.id AS article_id,p.revision,p.visible_from,r.slug,r.title,r.locale,r.category,
         r.author_name,r.visibility,r.body_text
  FROM lex_blog.articles a JOIN lex_blog.publications p ON p.article_id=a.id
  JOIN lex_blog.revisions r ON r.article_id=p.article_id AND r.revision=p.revision
  WHERE a.archived_at IS NULL AND p.cancelled_at IS NULL AND p.visible_from<=statement_timestamp()`;
const latest=`SELECT DISTINCT ON (article_id) * FROM visible ORDER BY article_id,revision DESC,visible_from DESC`;
const summary=`SELECT slug,title,locale,category,author_name,visible_from AS updated_at,
  (SELECT min(v.visible_from) FROM visible v WHERE v.article_id=l.article_id AND v.visibility='public') AS published_at`;
function map(row,detail=false){
  return {...row,updated_at:time(row.updated_at),published_at:time(row.published_at),excerpt:excerpt(row.preview??row.body_text),
    // Native editorial content currently stores plain text only. Never pass it through as authored HTML.
    ...(detail?{body_html:row.body_text.split(/\r?\n\s*\r?\n/u).map(value=>`<p>${escape(value).replace(/\r?\n/g,'<br>')}</p>`).join('')}:{}),
    levels:[],skills:[]};
}

export function nativeBlogPages(db,site){
  const loadRows=async(limit=100)=>(await db.query(`WITH visible AS (${visible}), latest AS (${latest})
    ${summary}, left(body_text,800) AS preview FROM latest l WHERE visibility='public'
    ORDER BY published_at DESC,slug ASC LIMIT $1`,[limit])).rows.map(r=>({...map(r),id:r.slug}));
  const find=async slug=>{
    if(!slugPattern.test(slug))return null;
    return (await db.query(`WITH visible AS (
      ${visible} AND a.id=(SELECT route.article_id FROM lex_blog.routes route WHERE route.slug=$1)
    ), latest AS (${latest})
    ${summary},body_text FROM latest l WHERE visibility='public' AND (slug=$1 OR EXISTS(
      SELECT 1 FROM visible v WHERE v.slug=$1 AND v.visibility='public'
    ))`,[slug])).rows[0]??null;
  };
  const index=articleIndex({site,loadRows,loadFeed:popular=>popular?[]:loadRows(6)});
  return async(req,res,url,decodedSlug)=>{
    // The loopback rehearsal is never indexable. Avoid caching a former public revision after withdrawal.
    res.setHeader('X-Robots-Tag','noindex, nofollow');
    res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; font-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
    const setHeader=res.setHeader.bind(res);
    res.setHeader=(key,value)=>setHeader(key,key.toLowerCase()==='cache-control'?'private, no-store':value);
    res.setHeader('Cache-Control','private, no-store');
    res.status=code=>{res.statusCode=code;return res;};
    res.send=value=>res.end(value);
    if(decodedSlug){
      let pending; const row=()=>pending??=find(decodedSlug);
      const detail=articleDetail({site,wordAuth:false,redirectOrigin:'',loadRelated:()=>[],
        loadArticle:async slug=>{const found=await row();return found?.slug===slug?map(found,true):null;},
        loadRedirect:async slug=>{const found=await row();return found?.slug===slug?null:found?.slug;}
      });
      url.searchParams.set('slug',decodedSlug);
      req.url='/api/article'+url.search;
      return await detail(req,res);
    }
    await index(req,res);
  };
}
