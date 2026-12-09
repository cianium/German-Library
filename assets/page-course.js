(()=>{
'use strict';
const t=(fa,de)=>window.LexLocale?.t(fa,de)??fa;
const byId=id=>document.getElementById(id);
GL.boot(async()=>{
 const c=GL.getContent(),course=GL.getCourse(c,GL.qs('id')),header=byId('courseHeader');
 const crumbs=byId('crumbs'),section=byId('assets'),grid=byId('assetGrid'),links=byId('materialLinks');
 const esc=GL.esc, shelves=window.LexCatalogShelves;
 const prose=(text,isPublic)=>window.LexDetailWordSurfaces?.attrs(text,isPublic)??' dir="auto"';
 const library='books.html',libraryName=t('کتابخانه','Bibliothek');
 const separator=`<span aria-hidden="true">${t('←','→')}</span>`;
 const link=(href,label)=>`<a href="${esc(href)}">${esc(label)}</a>`;
 let staffPreview=false;
 if(course&&GL.qs('preview')==='1'){
   try{staffPreview=(await GLBackend.requireStaff()).allowed===true;}catch{/* Fail closed. */}
 }
 if(!course||(course.status!=='published'&&!staffPreview)){
   crumbs.innerHTML=link('index.html',t('خانه','Start'))+separator+link(library,libraryName);
   header.innerHTML=`<div class="empty-state"><h1>${t('کتاب یا بسته پیدا نشد','Buch oder Paket nicht gefunden')}</h1><p>${t('ممکن است منتشر نشده باشد یا نشانی تغییر کرده باشد.','Der Titel ist vielleicht noch nicht veröffentlicht. Prüfe auch die Adresse.')}</p><a class="soft-btn" href="${library}">${t('بازگشت به کتابخانه','Zur Bibliothek')}</a></div>`;
   return;
 }
 const files=GL.getCourseResources(c,course.id,{publishedOnly:!staffPreview});
 const kind=shelves.courseKind(course,files),kindUrl=library+'?kind='+kind;
 const fileType=shelves.fileType(course),count=new Intl.NumberFormat(t('fa-IR','de-DE')).format;
 document.title=`${course.title} · Lexipfad`;
 crumbs.innerHTML=link('index.html',t('خانه','Start'))+separator+link(library,libraryName)+separator+
   link(kindUrl,shelves.kindLabel(kind))+separator+`<span dir="auto" aria-current="page">${esc(course.title)}</span>`;
 const external=GL.safeExternalUrl(course.url);
 const cover=course.coverUrl||course.coverStoragePath?GL.coverMarkup(course):'';
 header.innerHTML=`<div class="course-catalog-header">${cover}<div>
  <div class="eyebrow"><span class="eyebrow-dot"></span> ${shelves.kindLabel(kind)}${staffPreview?` · ${t('پیش‌نمایش مدیریت','Verwaltungsvorschau')}`:''}</div>
  <h1 dir="auto">${esc(course.title)}</h1>${course.description?`<p class="hero-desc"${prose(course.description,!staffPreview)}>${esc(course.description)}</p>`:''}
  <div class="meta-row"><span class="meta-pill">${esc(course.level||t('بدون سطح مشخص','Ohne Niveau'))}</span>
   <span class="meta-pill">${GL.bookCategoryLabel(course.bookType)}</span>
   ${fileType?`<span class="meta-pill" dir="ltr">${fileType}</span>`:''}
   ${files.length?`<span class="meta-pill">${count(files.length)} ${t('مورد همراه',files.length===1?'Datei oder Link':'Dateien oder Links')}</span>`:''}</div>
  </div></div>`;
 const actions=[];
 // A stored file is preferred when present; its URL is resolved only on explicit request.
 if(course.storagePath)actions.push(`<button type="button" class="primary-btn" id="downloadBookFile">${fileType?t(`باز کردن ${fileType}`,`${fileType} öffnen`):t('باز کردن فایل کتاب','Buchdatei öffnen')}</button>`);
 if(external)actions.push(`<a class="${course.storagePath?'soft-btn':'primary-btn'}" href="${esc(external)}" target="_blank" rel="noopener noreferrer">${t('دیدن در سایت ناشر یا منبع بیرونی ↗','Auf der externen Website öffnen ↗')}</a>`);
 if(fileType==='EPUB')actions.push(`<a class="soft-btn" href="reader.html">${t('خواندن EPUB دانلودشده در کتابخوان','Heruntergeladenes EPUB im Reader öffnen')}</a>`);
 if(actions.length)header.insertAdjacentHTML('beforeend',`<div class="hero-actions">${actions.join('')}</div>`);
 if(course.storagePath){
   const button=byId('downloadBookFile'),status=document.createElement('p');
   status.setAttribute('role','status');button.parentNode.after(status);
   button.addEventListener('click',async ()=>{
    if(button.disabled)return;button.disabled=true;status.textContent=t('در حال آماده‌کردن فایل…','Datei wird vorbereitet …');
    try{
     const u=GL.safeExternalUrl(await GLBackend.signedUrl(course.storagePath));
     if(u){status.textContent=t('در حال باز کردن فایل…','Datei wird geöffnet …');window.location.assign(u);}
     else status.textContent=t('لینک آماده نشد؛ اتصال یا دسترسی حساب را بررسی کن و دوباره تلاش کن.','Der Link ist nicht verfügbar. Prüfe deine Verbindung oder dein Konto und versuche es noch einmal.');
    }catch{status.textContent=t('باز کردن فایل ناموفق بود. دوباره تلاش کن.','Die Datei konnte nicht geöffnet werden. Versuche es noch einmal.');}
    finally{button.disabled=false;}
   });
 }
 GL.hydrateCovers(header);
 byId('courseMaterialTitle').textContent=kind==='package'?t('محتوای بستهٔ آموزشی','Inhalt des Lernpakets'):t('منابع همراه کتاب','Material zum Buch');
 const groups=['books','handouts','media','other'].map(id=>({id,rows:files.filter(row=>shelves.groupOf(row)===id)})).filter(group=>group.rows.length);
 function fileMarkup(row){
   const type=shelves.fileType(row),destination=GL.resourceHref(row)+(staffPreview?'&preview=1':'');
   const label=row.status==='published'?t('دیدن جزئیات و دسترسی','Details und Zugang'):t('پیش‌نمایش فایل','Dateivorschau');
   return `<li class="neo-card course-file"><div class="meta-row"><span class="meta-pill">${esc(GL.resourceTypeLabel(row.type))}</span>${type?`<span class="meta-pill" dir="ltr">${type}</span>`:''}</div>
    <h4 dir="auto">${esc(row.title)}</h4>${row.description?`<p${prose(row.description,!staffPreview&&row.status==='published')}>${esc(row.description)}</p>`:''}
    <a class="soft-btn" href="${esc(destination)}" aria-label="${esc(label+': '+row.title)}">${label}</a></li>`;
 }
 grid.innerHTML=groups.length?groups.map(group=>`<section class="course-asset-section" id="course-files-${group.id}" aria-labelledby="course-files-${group.id}-title">
   <div class="section-head"><h3 class="course-asset-title" id="course-files-${group.id}-title">${shelves.groupLabel(group.id)}</h3><span class="asset-group-count">${count(group.rows.length)}</span></div>
   <ul class="course-files">${group.rows.map(fileMarkup).join('')}</ul></section>`).join(''):
   `<div class="neo-card empty-state"><h3>${t('هنوز فایل جداگانه‌ای ثبت نشده','Noch keine Begleitdateien')}</h3><p>${t('برای این عنوان فعلاً فایل یا پیوند همراه منتشر نشده است.','Für diesen Titel gibt es noch keine zugehörigen Dateien oder Links.')}</p></div>`;
 links.innerHTML=groups.map(group=>`<a class="soft-btn" href="#course-files-${group.id}">${shelves.groupLabel(group.id)}</a>`).join('');
 links.hidden=groups.length<2;section.hidden=false;
});
})();
