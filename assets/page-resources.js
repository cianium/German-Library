(()=>{
const T=(fa,de)=>window.LexLocale?.t(fa,de)??fa;
GL.boot(()=>{
 const displayCount=new Intl.NumberFormat(T('fa-IR','de-DE'),{useGrouping:false}).format;
 const c=GL.getContent(),handle=id=>document.getElementById(id);
 const q=handle('q'),level=handle('level'),skill=handle('skill'),priority=handle('priority'),format=handle('resourceFormat');
 const chips=handle('librarySkills'),advanced=handle('advancedResourceFilters'),grid=handle('resultGrid'),summary=handle('summary'),clear=handle('clearFilters');
 const rows=GL.getLibraryResources(c),shelves=window.LexCatalogShelves;
 const allowed=(select,value)=>Array.from(select.options).some(o=>o.value===value)?value:'';
 const cleanText=value=>String(value??'').normalize('NFKD').replace(/\p{M}/gu,'').replace(/\u064A|\u0649/g,'ی').replace(/\u0643/g,'ک').replace(/[\u200c\u200d]/g,'').replace(/\s+/gu,' ').trim().toLocaleLowerCase('fa');
 const index=new Map(rows.map(r=>[r.id,cleanText([r.title,r.description,r.provider,r.type,r.skill].join(' '))]));
 function restore(){
  q.value=String(GL.qs('q')||'').slice(0,120);level.value=allowed(level,GL.qs('level'));skill.value=allowed(skill,GL.qs('skill'));priority.value=allowed(priority,GL.qs('priority'));format.value=allowed(format,GL.qs('format'));
 }
 function write(){
  const url=new URL(location.href);
  for(const [key,value] of [['q',q.value.trim()],['level',level.value],['skill',skill.value],['priority',priority.value],['format',format.value]]){
   if(value)url.searchParams.set(key,value);else url.searchParams.delete(key);
  }
  if(url.href!==location.href)history.replaceState(null,'',url);
 }
 const available=GL.SKILLS.filter(sk=>rows.some(r=>r.skill===sk));
 const labels={'Hören':'شنیدن','Lesen':'خواندن','Grammatik':'دستور زبان','Wortschatz':'واژگان','Sprechen':'گفتار','Schreiben':'نوشتن','Aussprache':'تلفظ','Prüfung':'آزمون','Extra Practice':'تمرین بیشتر'};
 chips.innerHTML=T("<button type=\"button\" class=\"skill-filter-chip\" data-skill=\"\">همهٔ مهارت‌ها</button>","<button type=\"button\" class=\"skill-filter-chip\" data-skill=\"\">Alle Fertigkeiten</button>")+available.map(sk=>`<button type="button" class="skill-filter-chip" data-skill="${GL.esc(sk)}">${GL.esc(T(labels[sk]??sk,GL.skillLabel(sk)))}</button>`).join('');
 function render({sync=true}={}){
  const advancedCount=[level.value,skill.value,priority.value,format.value].filter(Boolean).length;
  handle('resourceFilterCount').textContent=advancedCount?displayCount(advancedCount)+T(" فعال"," aktiv"):'';
  chips.querySelectorAll('[data-skill]').forEach(b=>{const on=b.dataset.skill===skill.value;b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on));});
  if(sync)write();
  const term=cleanText(q.value).split(' ').filter(Boolean);
  clear.disabled=advancedCount===0&&term.length===0;
  const found=rows.filter(r=>(!format.value||shelves.fileType(r)==='PDF')&&(!level.value||r.level===level.value)&&(!skill.value||r.skill===skill.value)&&(!priority.value||r.priority===priority.value)&&term.every(word=>index.get(r.id)?.includes(word)));
  summary.textContent=found.length?T(`${displayCount(found.length)} منبع`,`${displayCount(found.length)} Einträge`):T("بدون نتیجه","Keine Treffer");
  const empty=rows.length?T("<h3>نتیجه‌ای با این فیلترها پیدا نشد</h3><p>عبارت کوتاه‌تری بنویس یا فیلترها را بردار.</p>","<h3>Keine Treffer mit diesen Filtern</h3><p>Versuche einen kürzeren Suchbegriff oder setze die Filter zurück.</p>"):T("<h3>هنوز منبع تمرین منتشر نشده</h3><p>می‌توانی کتابخانه یا رسانه‌ها را بررسی کنی.</p><a class=\"soft-btn\" href=\"books.html\">دیدن کتابخانه</a>","<h3>Noch keine Übungen verfügbar</h3><p>Sieh dich in der Bibliothek oder bei den Medien um.</p><a class=\"soft-btn\" href=\"books.html\">Bibliothek öffnen</a>");
  grid.innerHTML=found.length?found.map(r=>{
    const card=GL.resourceCard(r,{content:c});
    return shelves.fileType(r)==='PDF'?card.replace('<div class="resource-tags">','<div class="resource-tags"><span class="meta-pill" dir="ltr">PDF</span>'):card;
  }).join(''):`<div class="neo-card empty-state full-width">${empty}</div>`;
 }
 chips.addEventListener('click',e=>{const b=e.target.closest('[data-skill]');if(!b)return;skill.value=b.dataset.skill;render();});
 clear.addEventListener('click',()=>{q.value='';level.value='';skill.value='';priority.value='';format.value='';render();q.focus();});
 let debounce;
 q.addEventListener('input',e=>{if(e.isComposing)return;clearTimeout(debounce);debounce=setTimeout(render,125);});
 q.addEventListener('compositionend',()=>{clearTimeout(debounce);render();});
 [level,skill,priority,format].forEach(x=>x.addEventListener('change',()=>{clearTimeout(debounce);render();}));
 window.addEventListener('popstate',()=>{clearTimeout(debounce);restore();render({sync:false});});
 restore();
 if(matchMedia('(max-width:680px)').matches)advanced.open=Boolean(level.value||skill.value||priority.value||format.value);
 render();
});
})();
