import {contentAccessSql,contentSessionDigest} from './native-content-access.mjs';

import {isNativeReadingCategory} from './native-reading-categories.mjs';

const route=/^\/api\/native\/catalog(?:\/([a-z0-9][a-z0-9-]{0,79}))?$/;
const categoryRoute=/^\/api\/native\/catalog\/category\/([a-z0-9-]+)(?:\/([a-z0-9][a-z0-9-]{0,79}))?$/;
const reply=(status,data,extra={})=>new Response(JSON.stringify(data),{status,headers:{
 'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store',
 'Vary':'Cookie','X-Content-Type-Options':'nosniff',...extra
}});
const pageSize=24;

export function nativeCatalog(db,{downloadsEnabled=false}={}){
 return async request=>{
   if(request.method!=='GET')return reply(405,{status:'method_not_allowed'},{Allow:'GET'});
   const url=new URL(request.url),filtered=categoryRoute.exec(url.pathname),match=route.exec(url.pathname);
   const category=filtered?.[1]??null,cursor=filtered?.[2]??match?.[1]??'';
   if((!match&&!filtered)||(category&&!isNativeReadingCategory(category))||url.search)return reply(404,{status:'not_found'});
   try{
     // Metadata only; bodies are never selected. The download endpoint
     // independently rechecks access at the time a file is requested.
     const {rows}=await db.query(
       `WITH shelf AS MATERIALIZED (
         SELECT item.slug,item.title,item.visibility,item.category,(${contentAccessSql}) AS accessible
         FROM lex_catalog.readings item
         WHERE item.publication='published' AND ($5::text IS NULL OR item.category=$5::text) AND item.slug COLLATE "C">$1::text
         ORDER BY item.slug COLLATE "C" LIMIT $4::integer
        )
        SELECT shelf.*, CASE WHEN shelf.accessible AND $3::boolean THEN
         (SELECT d.id::text FROM lex_catalog.downloads d
          WHERE d.reading_slug=shelf.slug AND d.format='pdf' ORDER BY d.id LIMIT 1) END AS pdf,
         CASE WHEN shelf.accessible AND $3::boolean THEN
         (SELECT d.id::text FROM lex_catalog.downloads d
          WHERE d.reading_slug=shelf.slug AND d.format='epub' ORDER BY d.id LIMIT 1) END AS epub
        FROM shelf ORDER BY slug COLLATE "C"`,
       [cursor,contentSessionDigest(request),downloadsEnabled,pageSize+1,category]);
     const items=rows.slice(0,pageSize).map(({slug,title,visibility,category,accessible,pdf,epub})=>({
       slug,title,visibility,category,accessible,downloads:accessible&&downloadsEnabled?
         [['pdf',pdf],['epub',epub]].filter(([,id])=>id).map(([format,id])=>({format,id})):[]
     }));
     return reply(200,{items,next:rows.length>pageSize?items.at(-1).slug:null});
   }catch{return reply(503,{status:'temporarily_unavailable'});}
 };
}
