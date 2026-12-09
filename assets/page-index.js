GL.boot(()=>{
 const format=new Intl.NumberFormat('fa-IR',{useGrouping:false}).format;
 const catalog=GL.getContent(),slot=document.getElementById('levelGrid');
 slot.innerHTML=GL.LEVELS.filter(code=>code!=='C2').map(code=>{
  const courses=GL.getLevelCourses(catalog,code).length,skills=GL.activeSkills(catalog,code).length;
  return `<a class="level-card" href="level.html?level=${code}" aria-label="دیدن کتاب‌ها و مسیر سطح ${code}"><span class="level-code">${code}</span><span class="level-card-copy"><strong>${GL.esc(catalog.levels[code].titleFa)}</strong><small>${courses?format(courses)+' کتاب':'مسیر و منابع'}${skills?' · '+format(skills)+' مهارت':''}</small></span><span class="level-card-arrow" aria-hidden="true">↗</span></a>`;
 }).join('');
 const landing=document.getElementById('publicLanding'),home=document.getElementById('learnerHome');
 const status=document.getElementById('learnerHomeStatus'),initial=status.textContent;
 const nextTitle=document.getElementById('next-title'),nextText=document.getElementById('learnerNextText'),nextLink=document.getElementById('learnerNextLink');
 const fallbackTitle=nextTitle.textContent,fallbackText=nextText.textContent;
 function update(){
  const signedIn=Boolean(window.GLBackend?.currentUser?.());
  landing.hidden=signedIn; home.hidden=!signedIn;
  // Reader files are not retained, and local history is not account-scoped.
  // Never claim we can resume a personal file or reveal it to another account.
  const progress=signedIn?window.LexPractice?.load():null;
  const byId=progress?.enabled?new Map(GL.getMedia(GL.getContent()).map(r=>[r.id,r])):new Map();
  const completed=new Set(progress?.completed.map(row=>row.id)||[]);
  const next=progress?.saved.map(id=>completed.has(id)?null:byId.get(id)).find(Boolean);
  nextTitle.textContent=next?'منبع ذخیره‌شده برای بعد':fallbackTitle;
  nextText.textContent=next?.title||fallbackText;
  nextLink.href=next?GL.resourceHref(next):'books.html';
  nextLink.textContent=next?'باز کردن منبع':'رفتن به کتابخانه';
  status.textContent=progress?.enabled?`هدف این هفته: ${format(LexPractice.weekProgress(progress))} از ${format(progress.goal)} منبع · روی همین دستگاه`:initial;
 }
 update();
 document.addEventListener('gl:auth-changed',update);
 document.addEventListener('lex:practice-changed',update);
 window.addEventListener('pageshow',update);
 window.addEventListener('storage',e=>{if(e.key?.startsWith('lexipfad-practice-v1:'))update();});
});
