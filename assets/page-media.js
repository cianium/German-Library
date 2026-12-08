GL.boot(()=>{
  const c=GL.getContent(),type=document.getElementById('mediaType'),lev=document.getElementById('mediaLevel'),q=document.getElementById('mediaSearch'),shelves=document.getElementById('mediaShelves'),count=document.getElementById('mediaCount');
  const savedBox=document.getElementById('mediaSaved'),savedOption=document.getElementById('mediaSavedOption'),practiceLink=document.getElementById('mediaPracticeLink');
  const groups=[['Film','فیلم‌ها'],['Series','سریال‌ها'],['Cartoon','کارتون‌ها'],['Podcast','پادکست‌ها'],['Music','آهنگ‌ها'],['Article','مقاله‌های منتخب']];
  const modes={watch:['Film','Series','Cartoon'],listen:['Podcast','Music']};
  const mode=GL.qs('mode'), allowed=Object.hasOwn(modes,mode)?modes[mode]:GL.MEDIA_TYPES;
  document.querySelectorAll('[data-media-type]').forEach(b=>b.hidden=Boolean(b.dataset.mediaType)&&!allowed.includes(b.dataset.mediaType));
  [...type.options].filter(o=>o.value&&!allowed.includes(o.value)).forEach(o=>o.remove());
  for(const a of document.querySelectorAll('nav.media-tabs a')){
    const target=new URLSearchParams((a.getAttribute('href')||'').split('?')[1]||'').get('mode');
    if(target===(Object.hasOwn(modes,mode)?mode:null))a.setAttribute('aria-current','page');
  }
  if(mode==='watch'||mode==='listen')document.querySelector('main h1').textContent=mode==='watch'?'تماشا به آلمانی':'شنیدن به آلمانی';
  function loadUrl(){
    type.value=allowed.includes(GL.qs('kind'))?GL.qs('kind'):'';
    lev.value=GL.LEVELS.includes(GL.qs('level'))?GL.qs('level'):'';
  }
  function saveUrl(){
    const url=new URL(location.href);
    for(const [key,value] of [['kind',type.value],['level',lev.value]]){if(value)url.searchParams.set(key,value);else url.searchParams.delete(key);}
    history.replaceState(null,'',url);
  }
  function syncTabs(){document.querySelectorAll('[data-media-type]').forEach(x=>{const active=x.dataset.mediaType===type.value;x.classList.toggle('active',active);x.setAttribute('aria-pressed',String(active));});}
  const actions=(r,state)=>{
    if(!state.enabled||(!r.storagePath&&!GL.safeExternalUrl(r.url)))return '';
    const saved=state.saved.includes(r.id),done=state.completed.some(v=>v.id===r.id),id=GL.esc(r.id);
    return `<div class="media-action-box" role="group" aria-label="پیشرفت منبع"><button type="button" class="soft-btn" aria-pressed="${saved}" data-practice-key="saved" data-media-id="${id}">${saved?'در فهرست برای بعد':'ذخیره برای بعد'}</button><button type="button" class="soft-btn" aria-pressed="${done}" data-practice-key="completed" data-media-id="${id}">${done?'تکمیل شده':'تکمیل کردم'}</button></div>`;
  };
  function render(){
    const state=LexPractice.load(LexPractice.scope());
    savedOption.hidden=!state.enabled;
    if(!state.enabled)savedBox.checked=false;
    practiceLink.textContent=state.enabled?'مرکز تمرین و پیشرفت':'تنظیم پیشرفت و ذخیرهٔ منابع';
    const term=q.value.trim().toLocaleLowerCase('fa');
    const rows=GL.getMedia(c).filter(r=>allowed.includes(r.type)&&(!type.value||r.type===type.value)&&(!lev.value||r.level===lev.value)&&(!term||`${r.title} ${r.description} ${r.provider}`.toLocaleLowerCase('fa').includes(term))&&(!savedBox.checked||state.saved.includes(r.id)));
    count.textContent=`${rows.length} مورد`;
    const visible=groups.map(([key,label])=>[key,label,rows.filter(r=>r.type===key)]).filter(([, ,items])=>items.length);
    shelves.innerHTML=visible.length?visible.map(([key,label,items])=>`<section class="media-shelf" aria-labelledby="media-${key}"><div class="section-head"><div><h2 class="section-title" id="media-${key}">${label}</h2><p class="section-subtitle">${items.length} انتخاب</p></div></div><div class="media-horizontal-grid">${items.map(r=>`<div class="media-track-slot">${GL.resourceCard(r,{content:c})}${actions(r,state)}</div>`).join('')}</div></section>` ).join(''):'<div class="neo-card empty-state full-width"><h3>محتوایی برای این فیلتر ثبت نشده</h3><p>برای دیدن منابع دیگر، فیلتر یا حالت «فقط برای بعد» را تغییر بده.</p></div>';
  }
  shelves.addEventListener('click',event=>{
    const button=event.target.closest('button[data-practice-key]');
    if(!button)return;
    const {practiceKey,mediaId}=button.dataset;
    const list=button.closest('.media-horizontal-grid'),scroll=list?.scrollLeft??0;
    const shelf=button.closest('.media-shelf')?.querySelector('h2')?.id;
    const changed=LexPractice.toggle(practiceKey,mediaId);
    if(!changed){GL.toast('وضعیت این منبع ذخیره نشد.');return;}
    document.getElementById(shelf)?.closest('.media-shelf')?.querySelector('.media-horizontal-grid')?.scrollTo({left:scroll,behavior:'instant'});
    const focus=[...shelves.querySelectorAll('[data-practice-key]')].find(x=>x.dataset.practiceKey===practiceKey&&x.dataset.mediaId===mediaId);
    (focus||savedBox).focus({preventScroll:true});
  });
  document.querySelectorAll('[data-media-type]').forEach(b=>b.addEventListener('click',()=>{type.value=b.dataset.mediaType;saveUrl();syncTabs();render();}));
  type.addEventListener('change',()=>{saveUrl();syncTabs();render();});
  lev.addEventListener('change',()=>{saveUrl();render();});q.addEventListener('input',render);savedBox.addEventListener('change',render);
  document.addEventListener('lex:practice-changed',render);
  document.addEventListener('gl:auth-changed',()=>{savedBox.checked=false;render();});
  window.addEventListener('storage',e=>{if(e.key?.startsWith('lexipfad-practice-v1:'))render();});
  window.addEventListener('popstate',()=>{loadUrl();syncTabs();render();});
  loadUrl();syncTabs();render();
});
