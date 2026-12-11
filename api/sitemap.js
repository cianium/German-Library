import {fetchPublicData} from '../server/public-data.js';
import {allowReadOnly,end,logServerError,prepareRequest} from '../server/http-security.js';

const escape=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const pages=['/','/about.html','/articles','/learn.html','/roadmap.html','/levels.html','/books.html','/media.html','/resources.html','/special.html'];
const type='application/xml; charset=utf-8';
const slug=/^[\p{L}\p{M}\p{N}]+(?:-[\p{L}\p{M}\p{N}]+)*$/u;
function siteOrigin(){
 const value=process.env.SITE_URL;
 if(!value)return null;
 try{
   const u=new URL(/^https?:\/\//i.test(value)?value:'https://'+value);
   return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password&&u.pathname==='/'&&!u.search&&!u.hash?u.origin:null;
 }catch{return null;}
}
export default async function handler(req,res){
 const requestId=prepareRequest(req,res);
 if(!allowReadOnly(req,res))return;
 const site=siteOrigin();
 if(!site)return end(req,res,503,'<?xml version="1.0"?><error>sitemap origin is not configured</error>',{'Content-Type':type,'Cache-Control':'no-store'});
 const urls=pages.map(path=>'<url><loc>'+escape(site+path)+'</loc></url>');
 let complete=false;
 try{
   const response=await fetchPublicData('published_articles?select=slug,updated_at&order=published_at.desc&limit=500',{timeoutMs:1500});
   if(!response.ok)throw Error('Published article catalog unavailable.');
   const rows=await response.json();
   if(!Array.isArray(rows))throw Error('Invalid public article catalog.');
   const seen=new Set();
   for(const a of rows.slice(0,500)){
     if(typeof a?.slug!=='string'||a.slug.length>160||!slug.test(a.slug)||seen.has(a.slug))continue;
     seen.add(a.slug);
     const last=typeof a.updated_at==='string'?new Date(a.updated_at):null;
     const lastmod=last&&Number.isFinite(last.getTime())?'<lastmod>'+last.toISOString()+'</lastmod>':'';
     urls.push('<url><loc>'+escape(site+'/articles/'+encodeURIComponent(a.slug))+'</loc>'+lastmod+'</url>');
   }
   complete=true;
 }catch(error){logServerError('api/sitemap',requestId,error);}
 return end(req,res,200,'<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+urls.join('')+'</urlset>',
   {'Content-Type':type,'Cache-Control':complete?'public, s-maxage=300, stale-while-revalidate=3600':'no-store'});
}
