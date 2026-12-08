GL.boot(()=>{
 const displayCount=new Intl.NumberFormat('fa-IR',{useGrouping:false}).format;
 const c=GL.getContent(),slot=document.getElementById('levelGrid');
 slot.innerHTML=GL.LEVELS.map(code=>{
  const courses=GL.getLevelCourses(c,code).length,skills=GL.activeSkills(c,code).length;
  return `<a class="level-card" href="level.html?level=${code}" aria-label="دیدن کتاب‌ها و مسیر سطح ${code}"><span class="level-code">${code}</span><span class="level-card-copy"><strong>${GL.esc(c.levels[code].titleFa)}</strong><small>${courses?displayCount(courses)+' کتاب':'مسیر و منابع'}${skills?' · '+displayCount(skills)+' مهارت':''}</small></span><span class="level-card-arrow" aria-hidden="true">↗</span></a>`;
 }).join('');
 const status=document.getElementById('learnerHomeStatus');
 const initial=status.textContent;
 function update(){
  const progress=window.LexPractice?.load();
  status.textContent=progress?.enabled?`هدف این هفته: ${displayCount(LexPractice.weekProgress(progress))} از ${displayCount(progress.goal)} منبع. این پیشرفت روی همین دستگاه است.`:initial;
 }
 update();
 document.addEventListener('gl:auth-changed',update);
 document.addEventListener('lex:practice-changed',update);
 window.addEventListener('pageshow',update);
 window.addEventListener('storage',e=>{if(e.key?.startsWith('lexipfad-practice-v1:'))update();});
});
