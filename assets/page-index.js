(()=>{
const T=(fa,de)=>window.LexLocale?.t(fa,de)??fa;
GL.boot(()=>{
 const format=new Intl.NumberFormat(T('fa-IR','de-DE'),{useGrouping:false}).format;
 const catalog=GL.getContent(),slot=document.getElementById('levelGrid');
 slot.innerHTML=GL.LEVELS.map(code=>{
  const courses=GL.getLevelCourses(catalog,code).length,skills=GL.activeSkills(catalog,code).length,hasMedia=GL.getMedia(catalog).some(row=>row.level===code);
  return `<a class="level-card" href="level.html?level=${code}" aria-label="${T("دیدن کتاب‌ها و مسیر سطح ","Bücher und Lernweg für ")}${code}"><span class="level-code">${code}</span><span class="level-card-copy"><strong>${GL.esc(GL.levelLabel(code,catalog.levels[code].titleFa))}</strong><small>${courses||skills||hasMedia?(courses?format(courses)+(courses===1?T(" کتاب"," Buch"):T(" کتاب"," Bücher")):T("مسیر و منابع","Lernweg und Material"))+(skills?" · "+format(skills)+(skills===1?T(" مهارت"," Fertigkeit"):T(" مهارت"," Fertigkeiten")):''):T("هنوز منابع کتابخانه ثبت نشده","Noch kein Material")}</small></span><span class="level-card-arrow" aria-hidden="true">↗</span></a>`;
 }).join('');
 const landing=document.getElementById('publicLanding'),home=document.getElementById('learnerHome');
 const status=document.getElementById('learnerHomeStatus'),initial=T('از کتابخانه شروع کن یا واژه‌هایی را که روی همین دستگاه ذخیره کرده‌ای مرور کن.','Öffne die Bibliothek oder wiederhole deine Wörter auf diesem Gerät.');
 const nextTitle=document.getElementById('next-title'),nextText=document.getElementById('learnerNextText'),nextLink=document.getElementById('learnerNextLink');
 const fallbackTitle=T('کتاب بعدی‌ات را پیدا کن','Finde dein nächstes Buch'),fallbackText=T('کتابخانه را بر اساس سطح و نوع کتاب مرور کن.','Suche Bücher nach Niveau und Buchart.');
 function update(){
  const signedIn=Boolean(window.GLBackend?.currentUser?.());
  landing.hidden=signedIn; home.hidden=!signedIn;
  // Reader files are not retained, and local history is not account-scoped.
  // Never claim we can resume a personal file or reveal it to another account.
  const progress=signedIn?window.LexPractice?.load():null;
  const byId=progress?.enabled?new Map(GL.getMedia(GL.getContent()).map(r=>[r.id,r])):new Map();
  const completed=new Set(progress?.completed.map(row=>row.id)||[]);
  const next=progress?.saved.map(id=>completed.has(id)?null:byId.get(id)).find(Boolean);
  nextTitle.textContent=next?T("منبع ذخیره‌شده برای بعد","Für später gespeichertes Material"):fallbackTitle;
  nextText.textContent=next?.title||fallbackText;nextText.dir=next?'auto':'';
  nextLink.href=next?GL.resourceHref(next):'books.html';
  nextLink.textContent=next?T("باز کردن منبع","Material öffnen"):T("رفتن به کتابخانه","Zur Bibliothek");
  status.textContent=progress?.enabled?T(`هدف این هفته: ${format(LexPractice.weekProgress(progress))} از ${format(progress.goal)} منبع · روی همین دستگاه`,`Wochenziel: ${format(LexPractice.weekProgress(progress))} von ${format(progress.goal)} · auf diesem Gerät`):initial;
 }
 update();
 const feed=document.getElementById('homeArticleFeed'),feedStatus=document.getElementById('homeArticleStatus');
 if(feed&&feedStatus){feedStatus.removeAttribute('data-de');
  (async()=>{try{
   const r=await fetch('/api/articles?format=feed',{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(6000)});
   if(!r.ok)throw Error('feed');
   const data=await r.json();if(!Array.isArray(data.articles))throw Error('feed');
   const make=(tag,text)=>{const n=document.createElement(tag);if(text)n.textContent=text;return n;};
   for(const a of data.articles.slice(0,6)){
    if(typeof a.slug!=='string'||!(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).test(a.slug)||typeof a.title!=='string')continue;
    const card=make('a');card.className='neo-card lex-home-article';card.href='/articles/'+encodeURIComponent(a.slug);
    const heading=make('strong',a.title);heading.dir='auto';if(['de','fa','en'].includes(a.locale))heading.lang=a.locale;
    const desc=make('span',typeof a.excerpt==='string'?a.excerpt:'');desc.dir='auto';
    const meta=make('small',Array.isArray(a.levels)?a.levels.filter(v=>['A1','A2','B1','B1+','B2','C1','C2'].includes(v)).join(' · '):'');
    card.append(heading,desc,meta);feed.append(card);
   }
   feedStatus.textContent=feed.children.length?'':T('هنوز مقاله‌ای منتشر نشده است.','Noch keine Artikel veröffentlicht.');
  }catch{feedStatus.textContent=T('مقالات از صفحهٔ مقالات در دسترس‌اند.','Öffne die Artikelseite.');}})();
 }
 const popular=document.getElementById('homePopularArticles'),popularFeed=document.getElementById('homePopularFeed');
 if(popular&&popularFeed)void(async()=>{try{
  const res=await fetch('/api/articles?format=popular',{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(6000)});if(!res.ok)return;const data=await res.json();
  for(const a of Array.isArray(data.articles)?data.articles.slice(0,3):[]){if(typeof a.slug!=='string'||!(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).test(a.slug)||typeof a.title!=='string'||!Number.isSafeInteger(a.helpful_count)||a.helpful_count<=0)continue;
   const link=document.createElement('a');link.className='neo-card lex-home-article';link.href='/articles/'+encodeURIComponent(a.slug);
   const title=document.createElement('strong');title.dir='auto';title.textContent=a.title;
   const count=document.createElement('small');count.textContent=format(a.helpful_count)+T(' رأی مفید',' hilfreich');link.append(title,count);popularFeed.append(link);
  }popular.hidden=!popularFeed.children.length;
 }catch{popular.hidden=true;}})();
 document.addEventListener('gl:auth-changed',update);
 document.addEventListener('lex:practice-changed',update);
 window.addEventListener('pageshow',update);
 window.addEventListener('storage',e=>{if(e.key?.startsWith('lexipfad-practice-v1:'))update();});
});
})();
