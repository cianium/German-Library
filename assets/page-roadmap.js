(()=>{
const T=(fa,de)=>window.LexLocale?.t(fa,de)??fa;
GL.boot(()=>{
  const KEY='gl_roadmap_v1',c=GL.getContent(),$=id=>document.getElementById(id);
  const LABELS={'Kursbuch':['کتاب درسی','Kursbuch'],'Audio / Video':['صوت و ویدیوی کتاب','Audio / Video'],'Arbeitsbuch':['کتاب کار','Arbeitsbuch'],'Wortschatz / Grammatik':['واژگان و دستور','Wortschatz / Grammatik'],'تمرین مهارت':['تمرین مهارت‌ها','Weitere Übungen'],'Prüfung':['آمادگی آزمون','Prüfung']};
  const visibleLevels=GL.LEVELS.filter(code=>code!=='C2');
  const scope=()=>{
    if(!window.GLBackend?.currentUser?.())return KEY+':guest';
    const id=window.GLBackend.currentUser().id;
    return typeof id==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)?KEY+':user:'+id.toLowerCase():null;
  };
  const read=(key=scope())=>{try{
    if(!key)return {};
    const v=JSON.parse(localStorage.getItem(key)||'{}');
    if(!v||typeof v!=='object'||Array.isArray(v))return {};
    return Object.fromEntries(visibleLevels.filter(code=>Array.isArray(v[code])).map(code=>[code,v[code].filter(s=>typeof s==='string'&&Object.hasOwn(LABELS,s)).slice(0,20)]));
  }catch{return {}}};
  const write=(v,key)=>{try{
    if(!key||key!==scope())return false;
    localStorage.setItem(key,JSON.stringify(v));return true;
  }catch{GL.toast(T("ذخیرهٔ پیشرفت در این مرورگر ممکن نیست.","Der Fortschritt kann in diesem Browser nicht gespeichert werden."));return false;}};
  let level=GL.safeLevel(GL.qs('level')||'A1'),activeScope=scope();
  if(!visibleLevels.includes(level))level='C1';
  function render(){
    document.title=T(`مسیر ${level} · Lexipfad`,`Lernweg ${level} · Lexipfad`);
    $('levelSwitcher').innerHTML=visibleLevels.map(code=>`<a class="level-chip ${code===level?'active':''}" href="roadmap.html?level=${code}" data-level="${code}" ${code===level?'aria-current="page"':''}>${code}</a>`).join('');
    $('pathLevel').textContent=level;
    const steps=GL.getRoadmap(c,level),done=new Set((read()[level]||[]).map(String));
    $('rmEmpty').classList.toggle('hidden',steps.length>0);$('rmPath').hidden=!steps.length;$('resetProgress').hidden=!steps.length;document.querySelector('.rm-progress').hidden=!steps.length;
    const first=steps.findIndex(s=>!done.has(s.label));
    $('rmPath').innerHTML=steps.map((s,i)=>{const [fa,de]=LABELS[s.label]||[s.label,''],isDone=done.has(s.label),next=i===first;
      return `<li class="rm-step${isDone?' is-done':''}${next?' is-next':''}"><span class="rm-dot" aria-hidden="true">${isDone?'✓':i+1}</span><div class="rm-card"><div class="rm-head"><strong>${GL.esc(T(fa,de||s.label))}</strong>${!window.LexLocale?.isGerman&&de?`<small class="ltr">${GL.esc(de)}</small>`:''}${next?T("<span class=\"priority-badge\">قدم بعدی</span>","<span class=\"priority-badge\">Nächster Schritt</span>"):''}</div><a class="rm-link ltr" href="${GL.esc(s.href)}">${GL.esc(s.title)}</a><label class="rm-check"><input type="checkbox" data-step="${GL.esc(s.label)}" ${isDone?'checked':''}><span${T(">انجام شد</span>",">Fertig</span>")}</label></div></li>`}).join('');
    const pct=steps.length?Math.round(100*steps.filter(s=>done.has(s.label)).length/steps.length):0;
    $('rmBar').value=pct;$('rmLabel').textContent=steps.length?T(`${pct}٪ از مسیر ${level} (${steps.filter(s=>done.has(s.label)).length} از ${steps.length} قدم)`,`${pct} % von ${level} (${steps.filter(s=>done.has(s.label)).length} von ${steps.length} Schritten)`):'';
    $('pathSummary').textContent=steps.length?(first<0?T("همهٔ قدم‌ها را رفته‌ای. به سطح بعد برو یا مرور کن.","Alle Schritte sind fertig. Wiederhole sie oder gehe zum nächsten Niveau."):T("قدم‌ها به ترتیب پیشنهادی‌اند؛ راهنما هستند، نه قفل.","Du kannst die Schritte in dieser Reihenfolge machen oder selbst wählen.")):'';
  }
  $('rmPath').addEventListener('change',e=>{const b=e.target.closest('[data-step]');if(!b)return;const key=activeScope,all=read(key),set=new Set(all[level]||[]);if(Object.hasOwn(LABELS,b.dataset.step)){b.checked?set.add(b.dataset.step):set.delete(b.dataset.step);all[level]=[...set];write(all,key);}render();$('rmPath').querySelector(`[data-step="${CSS.escape(b.dataset.step)}"]`)?.focus()});
  $('resetProgress').addEventListener('click',()=>{if(!confirm(T("پیشرفت این سطح پاک شود؟","Fortschritt für dieses Niveau löschen?")))return;const key=activeScope,all=read(key);delete all[level];write(all,key);render()});
  $('levelSwitcher').addEventListener('click',e=>{const a=e.target.closest('[data-level]');if(!a)return;e.preventDefault();level=a.dataset.level;history.replaceState(null,'',`roadmap.html?level=${level}`);render()});
  document.addEventListener('gl:auth-changed',()=>{const key=scope();if(key!==activeScope){activeScope=key;render();}});
  render();
});
})();
