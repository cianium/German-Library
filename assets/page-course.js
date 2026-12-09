(()=>{
const T=(fa,de)=>window.LexLocale?.t(fa,de)??fa;
GL.boot(async()=>{const c=GL.getContent(),course=GL.getCourse(c,GL.qs('id')),header=document.getElementById('courseHeader'),grid=document.getElementById('assetGrid'),preview=GL.qs('preview')==='1';let staffPreview=false;if(course&&course.status!=='published'&&preview){const access=await GLBackend.requireStaff();staffPreview=access.allowed}if(!course||(course.status!=='published'&&!staffPreview)){header.innerHTML=T("<div class=\"empty-state\"><h1>کتاب پیدا نشد</h1><p>ممکن است منتشر نشده باشد یا آدرس اشتباه باشد.</p><a class=\"soft-btn\" href=\"books.html\">بازگشت به کتابخانه</a></div>","<div class=\"empty-state\"><h1>Buch nicht gefunden</h1><p>Das Buch ist vielleicht noch nicht veröffentlicht. Prüfe auch die Adresse.</p><a class=\"soft-btn\" href=\"books.html\">Zur Bibliothek</a></div>");return}document.title=`${course.title} · Lexipfad`;const special=course.collection==='special',contextHref=course.level?`level.html?level=${course.level}`:'books.html',contextText=course.level?T(`سطح ${course.level}`,`Niveau ${course.level}`):T("کتابخانه","Bibliothek");['contextLink','mobileContextLink','bottomContext'].forEach(id=>{const a=document.getElementById(id);if(a){a.href=contextHref;a.textContent=contextText}});document.getElementById('crumbs').innerHTML=`<a href="index.html">${T("خانه","Start")}</a><span>←</span><a href="${contextHref}">${contextText}</a><span>←</span><span class="ltr">${GL.esc(course.title)}</span>`;const assets=staffPreview?GL.getCourseResources(c,course.id,{publishedOnly:false}):GL.getCourseResources(c,course.id);const label=c.levels[course.level]?.coreCourseId===course.id?T("کتاب اصلی","Hauptbuch"):T("کتاب کتابخانه","Buch aus der Bibliothek");header.innerHTML=`<div class="eyebrow"><span class="eyebrow-dot"></span> ${staffPreview?'PREVIEW · '+course.status.toUpperCase()+' · ':''}${label}${course.level?` · ${course.level}`:''}</div><h1 dir="auto">${GL.esc(course.title)}</h1><p class="hero-desc" dir="auto">${GL.esc(course.description)}</p><div class="meta-row"><span class="meta-pill">${assets.length} ${T("فایل یا منبع کتاب","Dateien oder Materialien")}</span><span class="meta-pill">${course.level||T("بدون سطح مشخص","Ohne Niveau")}</span></div>`;const external=GL.safeExternalUrl(course.url);const bookFile=course.storagePath;const bookActions=[];
if(external)bookActions.push(`<a class="primary-btn" href="${GL.esc(external)}" target="_blank" rel="noopener noreferrer">${T("دریافت کتاب از منبع خارجی ↗","Buch auf einer anderen Website öffnen ↗")}</a>`);
if(bookFile)bookActions.push(`<button type="button" class="soft-btn" id="downloadBookFile">${T("باز کردن فایل کتاب","Buchdatei öffnen")}</button>`);
if(/\.epub$/i.test(bookFile||'')||(external&&/\.epub$/i.test(new URL(external).pathname)))bookActions.push(T("<a class=\"soft-btn\" href=\"reader.html\">خواندن EPUB دانلودشده در ریدر</a>","<a class=\"soft-btn\" href=\"reader.html\">EPUB im Reader öffnen</a>"));
if(bookActions.length)header.insertAdjacentHTML('beforeend',`<div class="hero-actions">${bookActions.join('')}</div>`);
if(bookFile){
 const button=document.getElementById('downloadBookFile'),status=document.createElement('p');
 status.setAttribute('role','status');button.parentNode.after(status);
 button.addEventListener('click',async ()=>{
  if(button.disabled)return;button.disabled=true;status.textContent=T("در حال آماده‌کردن فایل…","Datei wird vorbereitet …");
  try{const u=GL.safeExternalUrl(await GLBackend.signedUrl(bookFile));if(u){status.textContent=T("در حال باز کردن فایل…","Datei wird geöffnet …");window.location.assign(u);}else{status.textContent=T("لینک آماده نشد؛ اتصال یا دسترسی حساب را بررسی کن و دوباره تلاش کن.","Der Link ist nicht verfügbar. Prüfe deine Verbindung oder dein Konto und versuche es noch einmal.");}}
  catch{status.textContent=T("باز کردن فایل ناموفق بود. دوباره تلاش کن.","Die Datei konnte nicht geöffnet werden. Versuche es noch einmal.");}
  finally{button.disabled=false;}
 });
}
if(course.coverUrl||course.coverStoragePath){header.insertAdjacentHTML('afterbegin',GL.coverMarkup(course));GL.hydrateCovers(header)}
const groups=[
  {title:T("کتاب درس · Kursbuch","Kursbuch"),types:['Kursbuch']},
  {title:T("کتاب کار · Arbeitsbuch","Arbeitsbuch"),types:['Arbeitsbuch']},
  {title:T("فایل‌های صوتی و پادکست","Audio und Podcasts"),types:['Audio','Podcast']},
  {title:T("ویدیوهای کتاب","Videos zum Buch"),types:['Video']},
  {title:T("متن فایل‌های صوتی · Audio Transcripts","Texte zu Audios"),types:['Audio Transcript']},
  {title:T("متن پادکست‌ها · Podcast Transcripts","Texte zu Podcasts"),types:['Podcast Transcript']},
  {title:T("متن ویدیوها · Video Transcripts","Texte zu Videos"),types:['Video Transcript']},
  {title:T("سایر متن‌ها · Transcripts","Weitere Texte"),types:['Transcript']},
  {title:T("فایل‌ها و لینک‌های دیگر","Weitere Dateien und Links"),types:['Book','Website','Link']}
];
const used=new Set();
const sections=groups.map(group=>{
  const rows=assets.filter(r=>group.types.includes(r.type));rows.forEach(r=>used.add(r.id));
  return rows.length?`<section class="course-asset-section"><div class="section-head"><h3 class="course-asset-title">${group.title}</h3><span class="asset-group-count">${rows.length} ${T("مورد","Einträge")}</span></div><div class="resource-grid">${rows.map(r=>GL.resourceCard(r,{preview:staffPreview,content:c})).join('')}</div></section>`:'';
}).filter(Boolean);
const other=assets.filter(r=>!used.has(r.id));
if(other.length)sections.push(`<section class="course-asset-section"><h3 class="course-asset-title">${T("سایر فایل‌های کتاب","Weitere Dateien zum Buch")}</h3><div class="resource-grid">${other.map(r=>GL.resourceCard(r,{preview:staffPreview,content:c})).join('')}</div></section>`);
grid.innerHTML=sections.length?sections.join(''):T("<div class=\"neo-card empty-state full-width\"><h3>هنوز فایلی ثبت نشده</h3><p>برای این کتاب در حال حاضر فایل قابل دسترسی ثبت نشده است.</p></div>","<div class=\"neo-card empty-state full-width\"><h3>Noch keine Dateien</h3><p>Für dieses Buch sind noch keine Dateien verfügbar.</p></div>")});
})();
