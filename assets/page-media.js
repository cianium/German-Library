GL.boot(()=>{
  const c=GL.getContent(),type=document.getElementById('mediaType'),lev=document.getElementById('mediaLevel'),q=document.getElementById('mediaSearch'),shelves=document.getElementById('mediaShelves'),count=document.getElementById('mediaCount');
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
  lev.value=GL.LEVELS.includes(GL.qs('level'))?GL.qs('level'):'';
  function syncTabs(){document.querySelectorAll('[data-media-type]').forEach(x=>{const active=x.dataset.mediaType===type.value;x.classList.toggle('active',active);x.setAttribute('aria-pressed',String(active))})}
  function render(){
    const term=q.value.trim().toLocaleLowerCase('fa');
    const rows=GL.getMedia(c).filter(r=>allowed.includes(r.type)&&(!type.value||r.type===type.value)&&(!lev.value||r.level===lev.value)&&(!term||`${r.title} ${r.description} ${r.provider}`.toLocaleLowerCase('fa').includes(term)));
    count.textContent=`${rows.length} مورد`;
    const visible=groups.map(([key,label])=>[key,label,rows.filter(r=>r.type===key)]).filter(([, ,items])=>items.length);
    shelves.innerHTML=visible.length?visible.map(([key,label,items])=>`<section class="media-shelf" aria-labelledby="media-${key}"><div class="section-head"><div><h2 class="section-title" id="media-${key}">${label}</h2><p class="section-subtitle">${items.length} انتخاب</p></div></div><div class="media-horizontal-grid">${items.map(r=>GL.resourceCard(r,{content:c})).join('')}</div></section>`).join(''):'<div class="neo-card empty-state full-width"><h3>محتوایی برای این فیلتر ثبت نشده</h3><p>هنوز رسانه‌ای با این دسته و فیلتر منتشر نشده است.</p></div>';
  }
  document.querySelectorAll('[data-media-type]').forEach(b=>b.addEventListener('click',()=>{type.value=b.dataset.mediaType;syncTabs();render()}));
  type.addEventListener('change',()=>{syncTabs();render()});lev.addEventListener('change',render);q.addEventListener('input',render);syncTabs();render();
});
