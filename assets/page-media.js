GL.boot(()=>{
  const content=GL.getContent();
  const byId=id=>document.getElementById(id);
  const type=byId('mediaType'), level=byId('mediaLevel'), search=byId('mediaSearch');
  const shelves=byId('mediaShelves'), count=byId('mediaCount'), reset=byId('mediaReset');
  const savedBox=byId('mediaSaved'), completedBox=byId('mediaCompleted'), views=byId('mediaViews');
  const practiceLink=byId('mediaPracticeLink');
  const tabs=[...document.querySelectorAll('[data-media-type]')];
  const modeLinks=[...document.querySelectorAll('nav.media-mode a')];
  const groups=[['Film','فیلم‌ها'],['Series','سریال‌ها'],['Cartoon','کارتون‌ها'],['Podcast','پادکست‌ها'],['Music','آهنگ‌ها'],['Article','مقاله‌های منتخب']];
  const modes={watch:['Film','Series','Cartoon'],listen:['Podcast','Music']};
  const normalize=text=>String(text??'').normalize('NFC').toLocaleLowerCase('fa').replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/‌/g,' ').replace(/\s+/g,' ').trim();
  const number=new Intl.NumberFormat('fa-IR');
  const intro=byId('mediaIntro'),allIntro=intro?.textContent||'';
  const availableLevels=new Set([...level.options].map(option=>option.value).filter(Boolean));
  const queue=byId('mediaQueue'), queueList=byId('mediaQueueList'), openSaved=byId('mediaOpenSaved');
  let mode=null, allowed=GL.MEDIA_TYPES;
  const shelfScrollPositions=()=>new Map([...shelves.querySelectorAll('.media-horizontal-grid')].map(list=>[list.id,list.scrollLeft]));

  function readUrl(){
    const url=new URL(location.href), params=url.searchParams;
    const candidate=params.get('mode');
    mode=Object.hasOwn(modes,candidate)?candidate:null;
    allowed=mode?modes[mode]:GL.MEDIA_TYPES;
    type.value=allowed.includes(params.get('kind'))?params.get('kind'):'';
    level.value=availableLevels.has(params.get('level'))?params.get('level'):'';
    search.value=(params.get('q')||'').slice(0,160);
    savedBox.checked=params.get('view')==='saved';
    completedBox.checked=params.get('view')==='completed';
    document.querySelector('main h1').textContent=mode==='watch'?'تماشا به آلمانی':mode==='listen'?'شنیدن به آلمانی':'رسانه و مطالعه';
    if(intro)intro.textContent=mode==='watch'?'فیلم، سریال و کارتون را بر اساس سطح و دسته پیدا کن.':mode==='listen'?'پادکست و آهنگ را بر اساس سطح و دسته پیدا کن.':allIntro;
  }
  function applyParams(url,{includeKind=true, includeView=true}={}){
    const filters={kind:includeKind?type.value:'',level:level.value,q:search.value.trim(),
      view:includeView?(savedBox.checked?'saved':completedBox.checked?'completed':''):''};
    for(const [key,value] of Object.entries(filters)){
      if(value)url.searchParams.set(key,value);
      else url.searchParams.delete(key);
    }
    return url;
  }
  function saveUrl(method){
    const url=applyParams(new URL(location.href));
    if(url.href!==location.href)history[method](null,'',url);
  }
  function syncControls(){
    for(const tab of tabs){
      const active=tab.dataset.mediaType===type.value;
      tab.hidden=Boolean(tab.dataset.mediaType)&&!allowed.includes(tab.dataset.mediaType);
      tab.classList.toggle('active',active);
      tab.setAttribute('aria-pressed',String(active));
    }
    for(const link of modeLinks){
      const base=link.dataset.modeHref;
      const url=new URL(base,location.href);
      const target=url.searchParams.get('mode');
      if(target===mode)link.setAttribute('aria-current','page');
      else link.removeAttribute('aria-current');
      link.href=applyParams(url,{includeKind:target===mode}).href;
    }
  }
  for(const link of modeLinks)link.dataset.modeHref=link.getAttribute('href');
  function renderActions(row,state){
    if(!state.enabled||(!row.storagePath&&!GL.safeExternalUrl(row.url)))return '';
    const saved=state.saved.includes(row.id), done=state.completed.some(v=>v.id===row.id), id=GL.esc(row.id);
    return `<div class="media-action-box" role="group" aria-label="پیشرفت منبع: ${GL.esc(row.title)}"><button type="button" class="soft-btn" aria-pressed="${saved}" data-practice-key="saved" data-media-id="${id}">${saved?'در فهرست برای بعد':'ذخیره برای بعد'}</button><button type="button" class="soft-btn" aria-pressed="${done}" data-practice-key="completed" data-media-id="${id}">${done?'تکمیل شده':'تکمیل کردم'}</button></div>`;
  }
  function syncShelf(list){
    const controls=list.closest('.media-shelf').querySelector('.media-shelf-controls');
    const extent=Math.max(0,list.scrollWidth-list.clientWidth);
    const offset=Math.max(0,-list.scrollLeft);
    controls.hidden=extent<2;
    if(extent>=2)list.tabIndex=0;
    else list.removeAttribute('tabindex');
    controls.querySelector('[data-shelf-step="-1"]').setAttribute('aria-disabled',String(offset<2));
    controls.querySelector('[data-shelf-step="1"]').setAttribute('aria-disabled',String(offset>=extent-2));
  }
  function render({positions=new Map()}={}){
    const state=LexPractice.load(LexPractice.scope());
    views.hidden=!state.enabled;
    if(!state.enabled&&(savedBox.checked||completedBox.checked)){
      savedBox.checked=false;
      completedBox.checked=false;
      saveUrl('replaceState');
    }
    practiceLink.textContent=state.enabled?'مرکز تمرین و پیشرفت':'تنظیم پیشرفت و ذخیرهٔ منابع';
    const term=normalize(search.value), completion=new Map(state.completed.map(row=>[row.id,row.at]));
    const all=GL.getMedia(content).filter(r=>allowed.includes(r.type)&&(!r.level||availableLevels.has(r.level)));
    const byResourceId=new Map(all.map(row=>[row.id,row]));
    const queued=state.enabled&&!term&&!type.value&&!level.value&&!savedBox.checked&&!completedBox.checked
      ?state.saved.filter(id=>!completion.has(id)).map(id=>byResourceId.get(id)).filter(Boolean).slice(0,4)
      :[];
    queue.hidden=!queued.length;
    queueList.innerHTML=queued.map(row=>`<li><a href="${GL.esc(GL.resourceHref(row))}"><span class="media-queue-icon" aria-hidden="true">${GL.typeIcon(row.type)}</span><strong dir="auto">${GL.esc(row.title)}</strong><small>${GL.esc(groups.find(group=>group[0]===row.type)?.[1]||'رسانه')}${row.level?' · '+GL.esc(row.level):''}</small></a></li>`).join('');
    const activeFilters=Boolean(term||type.value||level.value||savedBox.checked||completedBox.checked);
    const rows=all.filter(r=>(!type.value||r.type===type.value)&&(!level.value||r.level===level.value)&&(!term||normalize(`${r.title} ${r.description} ${r.provider}`).includes(term))&&(!savedBox.checked||state.saved.includes(r.id))&&(!completedBox.checked||completion.has(r.id)));
    if(completedBox.checked)rows.sort((a,b)=>completion.get(b.id)-completion.get(a.id));
    const summary=`${number.format(rows.length)} منبع`;
    if(count.textContent!==summary)count.textContent=summary;
    reset.hidden=!activeFilters;
    const visible=groups.map(([key,label])=>[key,label,rows.filter(r=>r.type===key)]).filter(([, ,items])=>items.length);
    shelves.innerHTML=visible.length?visible.map(([key,label,items])=>`
      <section class="media-shelf" aria-labelledby="media-${key}">
        <div class="section-head"><div><h2 class="section-title" id="media-${key}">${label}</h2><p class="section-subtitle">${number.format(items.length)} منبع</p></div>
          <div class="media-shelf-controls" role="group" aria-label="پیمایش ${label}" hidden>
            <button type="button" class="soft-btn" data-shelf-step="-1" aria-controls="media-list-${key}" aria-label="قبلی در ${label}"><span aria-hidden="true">→</span></button>
            <button type="button" class="soft-btn" data-shelf-step="1" aria-controls="media-list-${key}" aria-label="بعدی در ${label}"><span aria-hidden="true">←</span></button>
          </div>
        </div>
        <ul class="media-horizontal-grid" id="media-list-${key}" aria-labelledby="media-${key}" role="list">
          ${items.map(r=>`<li class="media-track-slot">${GL.resourceCard(r,{content})}${renderActions(r,state)}</li>`).join('')}
        </ul>
      </section>`
    ).join(''):`<div class="neo-card empty-state full-width"><h3>${savedBox.checked?'منبع ذخیره‌شده‌ای برای نمایش نیست':completedBox.checked?'منبع تکمیل‌شده‌ای برای نمایش نیست':activeFilters?'نتیجه‌ای برای این فیلترها پیدا نشد':'هنوز منبعی در این بخش منتشر نشده'}</h3><p>${activeFilters?'برای دیدن منابع دیگر جست‌وجو یا فیلترها را تغییر بده.':'از بخش دیگری دیدن کن یا بعداً دوباره سر بزن.'}</p></div>`;
    for(const list of shelves.querySelectorAll('.media-horizontal-grid')){
      if(positions.has(list.id))list.scrollLeft=positions.get(list.id);
      syncShelf(list);
      list.addEventListener('scroll',()=>syncShelf(list),{passive:true});
    }
    syncControls();
  }
  function update(method='pushState'){
    saveUrl(method);
    render();
  }
  shelves.addEventListener('click',event=>{
    const step=event.target.closest('button[data-shelf-step]');
    if(step){
      if(step.getAttribute('aria-disabled')==='true')return;
      const list=byId(step.getAttribute('aria-controls'));
      const card=list.firstElementChild;
      const increment=card.offsetWidth+(parseFloat(getComputedStyle(list).columnGap)||0);
      list.scrollBy({left:-Number(step.dataset.shelfStep)*increment});
      return;
    }
    const button=event.target.closest('button[data-practice-key]');
    if(!button)return;
    const {practiceKey,mediaId}=button.dataset;
    if(!LexPractice.toggle(practiceKey,mediaId)){GL.toast('وضعیت این منبع ذخیره نشد.');return;}
    const focus=[...shelves.querySelectorAll('[data-practice-key]')].find(x=>x.dataset.practiceKey===practiceKey&&x.dataset.mediaId===mediaId);
    if(focus)focus.focus({preventScroll:true});
    else (savedBox.checked?savedBox:completedBox.checked?completedBox:practiceLink).focus();
  });
  tabs.forEach(b=>b.addEventListener('click',()=>{
    if(type.value===b.dataset.mediaType)return;
    type.value=b.dataset.mediaType;
    update();
  }));
  openSaved.addEventListener('click',()=>{
    savedBox.checked=true;
    completedBox.checked=false;
    update();
    savedBox.focus();
  });
  level.addEventListener('change',()=>update());
  search.addEventListener('input',()=>update('replaceState'));
  for(const [box,other] of [[savedBox,completedBox],[completedBox,savedBox]]){
    box.addEventListener('change',()=>{if(box.checked)other.checked=false;update();});
  }
  reset.addEventListener('click',()=>{
    type.value=level.value=search.value='';
    savedBox.checked=completedBox.checked=false;
    update();
    search.focus();
  });
  const refresh=()=>render({positions:shelfScrollPositions()});
  document.addEventListener('lex:practice-changed',refresh);
  document.addEventListener('gl:auth-changed',()=>{
    savedBox.checked=completedBox.checked=false;
    saveUrl('replaceState');
    render();
  });
  window.addEventListener('storage',e=>{if(e.key===null||e.key.startsWith('lexipfad-practice-v1:'))refresh();});
  window.addEventListener('resize',()=>shelves.querySelectorAll('.media-horizontal-grid').forEach(syncShelf));
  window.addEventListener('popstate',()=>{readUrl();render();});
  readUrl();render();
});
