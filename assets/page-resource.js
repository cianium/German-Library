(()=>{
const T=(fa,de)=>window.LexLocale?.t(fa,de)??fa;
GL.boot(async()=>{
 const count=new Intl.NumberFormat(T('fa-IR','de-DE'),{useGrouping:false}).format;
 const $=id=>document.getElementById(id);
 const c=GL.getContent(),r=GL.getResource(c,GL.qs('id')),slot=$('resourceSlot');
 const prose=(text,isPublic)=>window.LexDetailWordSurfaces?.attrs(text,isPublic)??' dir="auto"';
 const preview=GL.qs('preview')==='1',isPublic=!!r&&GL.isPublicResource(c,r);let staffPreview=false;
 if(r&&!isPublic&&preview){
  try{staffPreview=(await GLBackend.requireStaff()).allowed===true;}catch{}
 }
 if(!r||(!isPublic&&!staffPreview)){
  slot.innerHTML=T("<section class=\"neo-card page-card empty-state\"><h1>منبع در دسترس نیست</h1><p>ممکن است هنوز منتشر نشده باشد یا نشانی تغییر کرده باشد.</p><div class=\"practice-actions\"><a class=\"soft-btn\" href=\"resources.html\">دیدن تمرین‌ها</a><a class=\"soft-btn\" href=\"books.html\">دیدن کتابخانه</a></div></section>","<section class=\"neo-card page-card empty-state\"><h1>Material nicht verfügbar</h1><p>Es ist vielleicht noch nicht veröffentlicht oder die Adresse hat sich geändert.</p><div class=\"practice-actions\"><a class=\"soft-btn\" href=\"resources.html\">Übungen öffnen</a><a class=\"soft-btn\" href=\"books.html\">Bibliothek öffnen</a></div></section>");
  return;
 }
 // This title is owned by resource metadata, not by the static locale fallback.
 document.querySelector('title')?.removeAttribute('data-de');
 document.title=`${r.title} · Lexipfad`;
 const course=r.courseId?GL.getCourse(c,r.courseId):null;
 const series=['Series','Cartoon'].includes(r.type),watch=series||['Film','Video'].includes(r.type),podcast=r.type==='Podcast',music=['Audio','Music'].includes(r.type),listen=podcast||music;
 window.LexNav?.setSection(course?"library":watch?"media":listen?"audio":"");
 const isPdf=window.LexCatalogShelves?.fileType(r)==='PDF';
 const handout=isPdf||/^(article|pdf|document|handout|worksheet|arbeitsblatt|text|transcript|audio transcript|video transcript|podcast transcript|book|kursbuch|arbeitsbuch)$/i.test(r.type||'');
 const theme=watch?'watch':listen?'listen':handout?'read':'general';
 const typeFilter=GL.MEDIA_TYPES.includes(r.type)?'&kind='+encodeURIComponent(r.type):'';
 const context=course?{href:GL.courseHref(course)+(staffPreview?'&preview=1':''),label:T("بستهٔ کتاب","Buchpaket")}:
   r.collection==='media'?{href:watch?'media.html?mode=watch'+typeFilter:listen?'media.html?mode=listen'+typeFilter:'media.html',label:watch?T("تماشا","Videos"):listen?T("شنیدن","Audio"):T("رسانه","Medien")}:
   r.collection==='special'?{href:'special.html',label:T("منتخب‌های ویژه","Auswahl")}:
   isPdf?{href:'resources.html?format=pdf'+(r.level?'&level='+encodeURIComponent(r.level):''),label:T('منابع PDF','PDF-Materialien')}:
   r.level?{href:'resources.html?level='+encodeURIComponent(r.level)+'&skill='+encodeURIComponent(r.skill),label:T("تمرین‌های همین سطح","Übungen für dieses Niveau")}:
   {href:'resources.html',label:T("تمرین‌ها","Übungen")};
 const crumbArrow=T('←','→');
 $('crumbs').innerHTML=`<a href="index.html">${T("خانه","Start")}</a><span aria-hidden="true">${crumbArrow}</span><a href="${GL.esc(context.href)}">${GL.esc(context.label)}</a><span aria-hidden="true">${crumbArrow}</span><span dir="auto" aria-current="page">${GL.esc(r.title)}</span>`;

 const labelType=GL.resourceTypeLabel(r.type);
 const metadata=r.mediaDetails&&typeof r.mediaDetails==='object'&&!Array.isArray(r.mediaDetails)?r.mediaDetails:{};
 const safeEpisodeUrl=(value)=>{
  if(typeof GL.episodeUrl==='function')return GL.episodeUrl(value);
  if(typeof value!=='string'||value.length>2048)return '';
  const safe=GL.safeExternalUrl(value);
  if(!safe||!safe.startsWith('https://'))return '';
  const url=new URL(safe);
  return url.username||url.password?'':url.href;
 };
 const bounded=(value,max)=>typeof value==='string'?value.trim().slice(0,max):'';
 const safeStudy=value=>{
  if(!isPublic||staffPreview||!value||typeof value.text!=='string'||value.text.length>12000||!value.text.trim()||!['owned','licensed','public-domain'].includes(value.rights)||typeof value.source!=='string'||!value.source.trim()||value.source.length>500)return null;
  return value;
 };
 const studyHtml=(value)=>{const study=safeStudy(value);if(!study)return '';
  const rights={owned:T('اثر خودمان','Eigener Text'),licensed:T('دارای مجوز','Mit Lizenz'),'public-domain':T('مالکیت عمومی','Gemeinfrei')};
  const lines=study.text.split(/\r?\n/).filter(line=>line.trim());
  const text=(lines.length>240?[study.text]:lines).map(line=>'<p lang="de" dir="ltr" data-lex-word-prose>'+GL.esc(line)+'</p>').join('');
  return '<details class="resource-study"><summary>'+T('متن آموزشی','Text zum Lernen')+'</summary><div class="resource-study-text" lang="de" dir="ltr" data-lex-word-surface>'+text+'</div><p class="resource-study-source" dir="auto">'+GL.esc(rights[study.rights])+' · '+GL.esc(study.source)+'</p></details>';
 };
 const seasons=new Map(),seen=new Set();
 if(isPublic&&(series||podcast)&&Array.isArray(metadata.episodes)){
  for(const entry of metadata.episodes.slice(0,80)){
   if(!entry||!Number.isSafeInteger(entry.number)||entry.number<1||entry.number>1000)continue;
   if(!Number.isSafeInteger(entry.season)||entry.season<1||entry.season>100||(podcast&&entry.season!==1))continue;
   const title=bounded(entry.title,160),url=safeEpisodeUrl(entry.url),key=entry.season+':'+entry.number;
   if(!title||!url||seen.has(key))continue;
   seen.add(key);
   const item={number:entry.number,title,url,description:bounded(entry.description,500),study:safeStudy(entry.study),durationMinutes:Number.isFinite(entry.durationMinutes)&&entry.durationMinutes>0&&entry.durationMinutes<=1440?entry.durationMinutes:null};
   if(!seasons.has(entry.season))seasons.set(entry.season,[]);
   seasons.get(entry.season).push(item);
  }
 }
 const countLabel=n=>T(`${count(n)} قسمت`,n===1?'1 Folge':`${count(n)} Folgen`);
 const action=podcast?T('شنیدن قسمت','Folge hören'):T('دیدن قسمت','Folge ansehen');
 const renderEpisodes=entries=>`<ol class="resource-episode-list" role="list">${entries.sort((a,b)=>a.number-b.number).map(entry=>`
  <li class="resource-episode">
    <div><p class="resource-episode-kicker">${T('قسمت','Folge')} ${count(entry.number)}${entry.durationMinutes?' · '+count(entry.durationMinutes)+T(' دقیقه',' Min.'):''}</p>
    <h3 dir="auto">${GL.esc(entry.title)}</h3>${entry.description?`<p class="resource-episode-description"${prose(entry.description,isPublic&&!staffPreview)}>${GL.esc(entry.description)}</p>`:''}${studyHtml(entry.study)}</div>
    <a class="soft-btn" href="${GL.esc(entry.url)}" target="_blank" rel="noopener noreferrer" aria-label="${GL.esc(action+': '+entry.title+' ('+T('زبانهٔ جدید','neuer Tab')+')')}">${action}<span aria-hidden="true">↗</span></a>
  </li>`).join('')}</ol>`;
 const episodesTitle=series?T('فصل‌ها و قسمت‌ها','Staffeln und Folgen'):T('قسمت‌های پادکست','Podcast-Folgen');
 const episodeList=seen.size?`<section class="neo-card resource-episodes" id="mediaEpisodes" aria-labelledby="episodesTitle">
   <div class="resource-episodes-head"><h2 id="episodesTitle" tabindex="-1">${episodesTitle}</h2><span>${countLabel(seen.size)}</span></div>
   <p class="resource-episodes-note">${T('لینک هر قسمت منبع اصلی را در زبانهٔ جدید باز می‌کند.','Jede Folge öffnet die Originalquelle in einem neuen Tab.')}</p>
   ${series?[...seasons.keys()].sort((a,b)=>a-b).map((season,i)=>`<details class="resource-season"${i===0?' open':''}><summary><span>${T('فصل','Staffel')} ${count(season)}</span><small>${countLabel(seasons.get(season).length)}</small></summary>${renderEpisodes(seasons.get(season))}</details>`).join(''):renderEpisodes(seasons.get(1))}
 </section>`:'';

 const detailLine=(label,value)=>`<div class="detail-line"><dt>${label}</dt><dd dir="auto">${GL.esc(value)}</dd></div>`;
 const creator=(watch||listen)&&bounded(metadata.creator,120);
 const album=music&&bounded(metadata.album,120);
 const year=(watch||listen)&&Number.isSafeInteger(metadata.year)&&metadata.year>=1888&&metadata.year<=2100?metadata.year:null;
 const safeStatus=GL.esc(String(r.status||'').toUpperCase());
 const intro=watch?T('تماشا','Ansehen'):listen?T('شنیدن','Anhören'):handout?T('خواندن و مطالعه','Lesen und lernen'):T('منبع یادگیری','Lernmaterial');
 // Keep the legacy accessible label stable for sources; the document subtype adds separate guidance.
 const sourceAccess=T("باز کردن منبع (زبانهٔ جدید)","Material öffnen (neuer Tab)");
 const sourceNote=handout?T('برای خواندن یا دانلود، فایل در زبانهٔ جدید باز می‌شود.','Öffne die Datei in einem neuen Tab zum Lesen oder Herunterladen.'):'';
 slot.innerHTML=`<section class="detail-grid resource-detail-grid" data-resource-kind="${theme}"><article class="neo-card detail-main resource-detail-main">
  <div class="resource-detail-tag"><span class="resource-detail-icon" aria-hidden="true">${GL.typeIcon(r.type)}</span><span>${intro} · ${GL.esc(labelType)}</span></div>
  ${staffPreview?`<p class="eyebrow">${T('پیش‌نمایش مدیریت','Verwaltungsvorschau')} · ${safeStatus}</p>`:''}
  <h1 dir="auto">${GL.esc(r.title)}</h1>${r.description?`<p class="hero-desc"${prose(r.description,isPublic&&!staffPreview)}>${GL.esc(r.description)}</p>`:''}${studyHtml(metadata.study)}
  <div class="hero-actions"><a id="openResourceLink" class="primary-btn" target="_blank" rel="noopener noreferrer" hidden>${sourceAccess}</a><button type="button" class="primary-btn" id="retryResource" hidden>${T("تلاش دوباره","Erneut versuchen")}</button>${seen.size?`<a class="soft-btn" id="jumpToEpisodes" href="#episodesTitle">${episodesTitle}</a>`:''}<a class="soft-btn" href="${GL.esc(context.href)}">${T("بازگشت به ","Zurück: ")}${GL.esc(context.label)}</a></div>
  ${sourceNote?`<p class="resource-source-note" id="resourceSourceNote" hidden>${sourceNote}</p>`:''}
  <p id="resourceLinkStatus" role="status"></p></article>
  <aside class="neo-card detail-side resource-detail-info" aria-labelledby="resourceInfo"><h2 id="resourceInfo">${T("شناسنامهٔ منبع","Details")}</h2><dl class="detail-list">${detailLine(T("دسته","Kategorie"),GL.collectionLabel(r.collection))}${r.level?detailLine(T("سطح","Niveau"),r.level):''}
  ${detailLine(T("نوع","Art"),labelType)}${detailLine(T("مهارت","Fertigkeit"),GL.skillLabel(r.skill))}${detailLine(T("اولویت","Priorität"),GL.priorityLabel(r.priority))}
  ${creator?detailLine(watch?T('سازنده','Produktion'):T('خالق یا اجراکننده','Urheber oder Interpret'),creator):''}${album?detailLine(T('آلبوم','Album'),album):''}${year?detailLine(T('سال','Jahr'),count(year)):''}
  ${detailLine(T("ارائه‌دهنده","Anbieter"),r.provider||T("ثبت نشده","Nicht angegeben"))}${detailLine(T("هزینه","Kosten"),GL.pricingLabel(r.pricing))}
  ${r.durationMinutes?detailLine(T("مدت","Dauer"),count(r.durationMinutes)+T(" دقیقه"," Min.")):''}${r.verifiedAt?detailLine(T("آخرین بررسی","Zuletzt geprüft"),String(r.verifiedAt).slice(0,10)):''}</dl></aside>
  ${episodeList}
 </section>`;

 const link=$('openResourceLink'),status=$('resourceLinkStatus'),retry=$('retryResource'),note=$('resourceSourceNote');
 let busy=false;
 function show(url,restore=false){
  link.hidden=!url;
  if(note)note.hidden=!url;
  if(url){link.href=url;status.textContent='';if(restore)link.focus();}
  else link.removeAttribute('href');
 }
 async function load(restore=false){
  if(busy)return;busy=true;retry.disabled=true;status.textContent=T("در حال آماده‌کردن لینک فایل…","Link wird vorbereitet …");
  let url='';
  try{url=GL.safeExternalUrl(await GLBackend.resolveResourceUrl(r));}catch{}
  busy=false;retry.disabled=false;retry.hidden=Boolean(url);
  show(url,restore);
  if(!url)status.textContent=T("لینک فایل آماده نشد. اگر فایل محدود است، از حساب درست وارد شو و دوباره تلاش کن.","Der Link ist nicht verfügbar. Melde dich bei Bedarf mit dem richtigen Konto an und versuche es noch einmal.");
 }
 retry.addEventListener('click',()=>void load(true));
 if(r.storagePath){await load();return;}
 const direct=GL.safeExternalUrl(r.url);
 if(direct)show(direct);else if(!seen.size)status.textContent=T("برای این منبع هنوز لینک دسترسی ثبت نشده.","Für dieses Material gibt es noch keinen Link.");
});
})();
