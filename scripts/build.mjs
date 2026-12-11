import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {gzipSync} from 'node:zlib';

const root=path.resolve(import.meta.dirname,'..');
const out=path.join(root,'dist');
const required=['SUPABASE_URL','SUPABASE_PUBLISHABLE_KEY'];
for(const name of required){
  if(!String(process.env[name]||'').trim()){
    console.error(`Missing required production environment variable: ${name}`);
    process.exit(1);
  }
}
const supabaseUrl=String(process.env.SUPABASE_URL).trim().replace(/\/+$/,'');
const publishableKey=String(process.env.SUPABASE_PUBLISHABLE_KEY).trim();
if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(supabaseUrl)){
  console.error('SUPABASE_URL must be an https://<project-ref>.supabase.co URL.');
  process.exit(1);
}
if(!publishableKey.startsWith('sb_publishable_')){
  console.error('SUPABASE_PUBLISHABLE_KEY must use a modern sb_publishable_ key for production.');
  process.exit(1);
}
const rawSite=String(process.env.SITE_URL||process.env.VERCEL_PROJECT_PRODUCTION_URL||process.env.VERCEL_URL||'').trim();
const normalizeSiteUrl=value=>{
  if(!value)return '';
  const candidate=/^https?:\/\//i.test(value)?value:`https://${value}`;
  try{const u=new URL(candidate);return `${u.protocol}//${u.host}`;}catch{return ''}
};
const siteUrl=normalizeSiteUrl(rawSite);
const normalizeSocialUrl=(raw,allowedHosts,name)=>{
  const value=String(raw||'').trim();
  if(!value)return '';
  try{
    const url=new URL(value);
    if(url.protocol!=='https:'||url.username||url.password||url.port||!allowedHosts.has(url.hostname.toLowerCase())||url.pathname==='/'||!url.pathname)throw new Error();
    return url.href;
  }catch{
    console.error(`${name} must be an official HTTPS profile URL.`);
    process.exit(1);
  }
};
const instagramUrl=normalizeSocialUrl(process.env.INSTAGRAM_URL,new Set(['instagram.com','www.instagram.com']),'INSTAGRAM_URL');
const telegramUrl=normalizeSocialUrl(process.env.TELEGRAM_URL,new Set(['t.me','www.t.me','telegram.me']),'TELEGRAM_URL');

fs.rmSync(out,{recursive:true,force:true});
fs.mkdirSync(out,{recursive:true});
for(const file of ['index.html','level.html','course.html','resource.html','resources.html','books.html','levels.html','roadmap.html','media.html','special.html','admin.html','login.html','reset-password.html','signup.html','profile.html','practice.html','learn.html','placement.html','reader.html','author-request.html','article-studio.html','article-preview.html','404.html','about.html','privacy.html','terms.html','pwa-worker.js','site.webmanifest','robots.txt','_headers']){
  fs.copyFileSync(path.join(root,file),path.join(out,file));
}
for(const dir of ['assets','data']) fs.cpSync(path.join(root,dir),path.join(out,dir),{recursive:true});

// Ship only published catalog entries. Draft metadata must not enter public fallback JS.
const sandbox={window:{}};
vm.runInNewContext(fs.readFileSync(path.join(root,'data/content.js'),'utf8'),sandbox);
const catalog=sandbox.window.GERMAN_LIBRARY_CONTENT;
catalog.courses=catalog.courses.filter(c=>c.status==='published');
const publishedCourseIds=new Set(catalog.courses.map(c=>c.id));
catalog.resources=catalog.resources.filter(r=>r.status==='published'&&(!r.courseId||publishedCourseIds.has(r.courseId)));
for(const level of Object.values(catalog.levels))if(!publishedCourseIds.has(level.coreCourseId))level.coreCourseId=null;
fs.writeFileSync(path.join(out,'data/content.js'),'window.GERMAN_LIBRARY_CONTENT='+JSON.stringify(catalog)+';\n');

const config=`/* Generated production runtime config. Never place a Supabase secret/service_role key here. */\nwindow.GL_CONFIG={\n  allowDemoAdmin:false,\n  supabaseUrl:${JSON.stringify(supabaseUrl)},\n  supabasePublishableKey:${JSON.stringify(publishableKey)},\n  supabaseAnonKey:"",\n  instagramUrl:${JSON.stringify(instagramUrl)},\n  telegramUrl:${JSON.stringify(telegramUrl)},\n  syncDebounceMs:350,\n  maxUploadBytes:262144000\n};\n`;
fs.writeFileSync(path.join(out,'assets/runtime-config.js'),config);

if(siteUrl){
  for(const name of ['index.html','about.html','learn.html','books.html','levels.html','roadmap.html','media.html','resources.html','special.html']){
    const file=path.join(out,name),url=new URL(name==='index.html'?'/':'/'+name,siteUrl).href;
    const canonical=url.replace(/&/g,'&amp;').replace(/"/g,'&quot;');
    fs.writeFileSync(file,fs.readFileSync(file,'utf8').replace('</head>','<link rel="canonical" href="'+canonical+'"></head>'));
  }
  const robots=`User-agent: *\nAllow: /\nDisallow: /admin.html\nDisallow: /login.html
Disallow: /profile.html\nDisallow: /practice.html\nDisallow: /placement.html\nDisallow: /reset-password.html\nDisallow: /article-studio.html\nDisallow: /article-preview.html\nDisallow: /api/\n\nSitemap: ${siteUrl}/sitemap.xml\n`;
  fs.writeFileSync(path.join(out,'robots.txt'),robots);
}else{
  console.warn('SITE_URL/VERCEL_URL is unavailable; sitemap.xml was not generated for this build.');
}
// Precompress large static text once per deployment, not once per request.
function gzipStatic(directory){
  for(const entry of fs.readdirSync(directory,{withFileTypes:true})){
    const file=path.join(directory,entry.name);
    if(entry.isDirectory()){gzipStatic(file);continue;}
    if(!entry.isFile()||entry.name==='runtime-config.js'||!/[.](?:html|css|js|json|txt|svg|webmanifest)$/i.test(entry.name))continue;
    const raw=fs.readFileSync(file);
    if(raw.length<1024)continue;
    const compressed=gzipSync(raw,{level:9});
    if(compressed.length+64<raw.length)fs.writeFileSync(file+'.gz',compressed);
  }
}
gzipStatic(out);
console.log(`Production bundle created: ${out}`);
console.log(siteUrl?`Canonical site base for sitemap: ${siteUrl}`:'Sitemap skipped (site URL unknown).');
