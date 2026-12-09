(()=>{
const T=(fa,de)=>window.LexLocale?.t(fa,de)??fa;
GL.boot(()=>{const c=GL.getContent();document.getElementById('levelsPageGrid').innerHTML=GL.LEVELS.map(code=>{const l=c.levels[code];const n=GL.getLevelCourses(c,code).length+GL.getSupplementary(c,code).length+GL.getMedia(c).filter(r=>r.level===code).length;return `<a class="neo-card level-card" href="level.html?level=${code}"><span class="level-code">${code}</span><span class="level-card-copy"><strong>${GL.esc(GL.levelLabel(code,l.titleFa))}</strong><small>${n?n+" "+T("محتوای مرتبط","passende Inhalte"):T("هنوز منابع ثبت نشده","Noch kein Material")}</small></span><span aria-hidden="true">←</span></a>`}).join('')});
})();
