(()=>{
const T=(fa,de)=>window.LexLocale?.t(fa,de)??fa;
GL.boot(()=>{
 const format=new Intl.NumberFormat(T('fa-IR','de-DE'),{useGrouping:false}).format;
 const catalog=GL.getContent(),slot=document.getElementById('levelGrid');
 slot.innerHTML=GL.LEVELS.filter(code=>code!=='C2').map(code=>{
  const courses=GL.getLevelCourses(catalog,code).length,skills=GL.activeSkills(catalog,code).length;
  return `<a class="level-card" href="level.html?level=${code}" aria-label="${T("دیدن کتاب‌ها و مسیر سطح ","Bücher und Lernweg für ")}${code}"><span class="level-code">${code}</span><span class="level-card-copy"><strong>${GL.esc(GL.levelLabel(code,catalog.levels[code].titleFa))}</strong><small>${courses?format(courses)+(courses===1?T(" کتاب"," Buch"):T(" کتاب"," Bücher")):T("مسیر و منابع","Lernweg und Material")}${skills?" · "+format(skills)+(skills===1?T(" مهارت"," Fertigkeit"):T(" مهارت"," Fertigkeiten")):''}</small></span><span class="level-card-arrow" aria-hidden="true">↗</span></a>`;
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
 document.addEventListener('gl:auth-changed',update);
 document.addEventListener('lex:practice-changed',update);
 window.addEventListener('pageshow',update);
 window.addEventListener('storage',e=>{if(e.key?.startsWith('lexipfad-practice-v1:'))update();});
});
})();
