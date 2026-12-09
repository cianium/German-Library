(()=>{
const T=(fa,de)=>window.LexLocale?.t(fa,de)??fa;
GL.boot(async()=>{
 const displayCount=new Intl.NumberFormat(T('fa-IR','de-DE'),{useGrouping:false}).format;
 const $=id=>document.getElementById(id);
 const c=GL.getContent(),r=GL.getResource(c,GL.qs('id')),slot=$('resourceSlot');
 const preview=GL.qs('preview')==='1';let staffPreview=false;
 if(r&&!GL.isPublicResource(c,r)&&preview){
  try{staffPreview=(await GLBackend.requireStaff()).allowed===true;}catch{}
 }
 if(!r||(!GL.isPublicResource(c,r)&&!staffPreview)){
  slot.innerHTML=T("<section class=\"neo-card page-card empty-state\"><h1>منبع در دسترس نیست</h1><p>ممکن است هنوز منتشر نشده باشد یا نشانی تغییر کرده باشد.</p><div class=\"practice-actions\"><a class=\"soft-btn\" href=\"resources.html\">دیدن تمرین‌ها</a><a class=\"soft-btn\" href=\"books.html\">دیدن کتابخانه</a></div></section>","<section class=\"neo-card page-card empty-state\"><h1>Material nicht verfügbar</h1><p>Es ist vielleicht noch nicht veröffentlicht oder die Adresse hat sich geändert.</p><div class=\"practice-actions\"><a class=\"soft-btn\" href=\"resources.html\">Übungen öffnen</a><a class=\"soft-btn\" href=\"books.html\">Bibliothek öffnen</a></div></section>");
  return;
 }
 document.title=`${r.title} · Lexipfad`;
 const course=r.courseId?GL.getCourse(c,r.courseId):null;
 const watch=['Film','Series','Cartoon'].includes(r.type),listen=['Audio','Podcast','Music'].includes(r.type);
 const context=course?{href:GL.courseHref(course)+(staffPreview?'&preview=1':''),label:T("بستهٔ کتاب","Buchpaket")}:
   r.collection==='media'?{href:watch?'media.html?mode=watch':listen?'media.html?mode=listen':'media.html',label:watch?T("تماشا","Videos"):listen?T("شنیدن","Audio"):T("رسانه","Medien")}:
   r.collection==='special'?{href:'special.html',label:T("منتخب‌های ویژه","Auswahl")}:
   r.level?{href:'resources.html?level='+encodeURIComponent(r.level)+'&skill='+encodeURIComponent(r.skill),label:T("تمرین‌های همین سطح","Übungen für dieses Niveau")}:
   {href:'resources.html',label:T("تمرین‌ها","Übungen")};
 const contextText=context.label;
 $('crumbs').innerHTML=`<a href="index.html">${T("خانه","Start")}</a><span aria-hidden="true">←</span><a href="${GL.esc(context.href)}">${GL.esc(contextText)}</a><span aria-hidden="true">←</span><span class="ltr" aria-current="page">${GL.esc(r.title)}</span>`;
 const detailLine=(label,value)=>`<div class="detail-line"><dt>${label}</dt><dd>${GL.esc(value)}</dd></div>`;
 const safeStatus=GL.esc(String(r.status||'').toUpperCase());
 slot.innerHTML=`<section class="detail-grid"><article class="neo-card detail-main">
  <div class="eyebrow"><span class="eyebrow-dot"></span>${staffPreview?'PREVIEW · '+safeStatus+' · ':''}${GL.priorityLabel(r.priority)}${r.level?' · '+GL.esc(r.level):''}</div>
  <h1 dir="auto">${GL.esc(r.title)}</h1><p class="hero-desc" dir="auto">${GL.esc(r.description)}</p>
  <div class="hero-actions"><a id="openResourceLink" class="primary-btn" target="_blank" rel="noopener noreferrer" hidden>${T("باز کردن منبع (زبانهٔ جدید)","Material öffnen (neuer Tab)")}</a><button type="button" class="primary-btn" id="retryResource" hidden>${T("تلاش دوباره","Erneut versuchen")}</button><a class="soft-btn" href="${GL.esc(context.href)}">${T("بازگشت به ","Zurück: ")}${GL.esc(contextText)}</a></div>
  <p id="resourceLinkStatus" role="status"></p></article>
  <aside class="neo-card detail-side"><dl class="detail-list">${detailLine(T("دسته","Kategorie"),GL.collectionLabel(r.collection))}${r.level?detailLine(T("سطح","Niveau"),r.level):''}
  ${detailLine(T("نوع","Art"),GL.resourceTypeLabel(r.type))}${detailLine(T("مهارت","Fertigkeit"),GL.skillLabel(r.skill))}${detailLine(T("اولویت","Priorität"),GL.priorityLabel(r.priority))}
  ${detailLine(T("ارائه‌دهنده","Anbieter"),r.provider||T("ثبت نشده","Nicht angegeben"))}${detailLine(T("هزینه","Kosten"),GL.pricingLabel(r.pricing))}
  ${r.durationMinutes?detailLine(T("مدت","Dauer"),displayCount(r.durationMinutes)+T(" دقیقه"," Min.")):''}${r.verifiedAt?detailLine(T("آخرین بررسی","Zuletzt geprüft"),String(r.verifiedAt).slice(0,10)):''}</dl></aside></section>`;
 const link=$('openResourceLink'),status=$('resourceLinkStatus'),retry=$('retryResource');
 let busy=false;
 function show(url,restore=false){
  link.hidden=!url;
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
 if(direct)show(direct);else status.textContent=T("برای این منبع هنوز لینک دسترسی ثبت نشده.","Für dieses Material gibt es noch keinen Link.");
});
})();
