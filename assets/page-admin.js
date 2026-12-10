GL.boot(async()=>{
  const access=await GLBackend.requireStaff().catch(()=>({allowed:false,reason:'network'})),app=document.getElementById('adminApp'),accessSlot=document.getElementById('accessSlot');
  if(!access.allowed){app.classList.add('hidden');accessSlot.innerHTML=`<section class="neo-card empty-state"><h3>دسترسی مدیریت لازم است</h3><p>${access.reason==='login'?'برای ورود به مدیریت، با حساب مدیر یا ویراستار وارد شو. نویسندگان پنل جدا دارند.':access.reason==='network'?'بررسی دسترسی ممکن نشد؛ اتصال را بررسی و صفحه را تازه کن.':access.reason==='config'?'سرویس لازم برای ورود به پنل مدیریت تنظیم نشده است.':'این حساب دسترسی مدیریتی ندارد.'}</p><a class="primary-btn" href="login.html?next=admin.html">ورود مدیریت</a></section>`;return}
  if(access.role==='author'){app.classList.add('hidden');accessSlot.innerHTML='<section class="neo-card empty-state"><h3>فضای نویسندگی</h3><p>برای نوشتن مقاله از پنل اختصاصی نویسنده استفاده کن.</p><a class="primary-btn" href="article-studio.html">ورود به استودیوی نویسنده</a></section>';return;}
  const authorOnly=access.role==='author',myId=GLBackend.currentUser()?.id||'';
  const finance=window.GLLexFinance?.mount({enabled:access.role==='admin'&&!access.demo,accountId:myId});
  document.querySelector('.admin-mobile-nav').hidden=false;
  const authors=window.GLLexAdminAuthors?.mount({enabled:access.role==='admin'&&!access.demo,accountId:myId});
  let content=GL.getContent(),editorDirty=false,importPreview=false,returnFocus=null,uploadBusy=false,selectedResources=new Set(),visibleResourceIds=[];const $=id=>document.getElementById(id),backdrop=$('editorBackdrop'),slot=$('editorSlot');
  $('modeBadge').textContent=access.demo?'پیش‌نمایش':'متصل';if(!access.demo)$('modeBadge').classList.add('ok');$('syncBadge').textContent=access.demo?'فقط محلی':'آماده';$('cloudText').textContent=access.demo?'سرویس داده تنظیم نشده؛ همگام‌سازی غیرفعال است.':'تغییرات خودکار همگام می‌شوند؛ از این دکمه برای همگام‌سازی دستی استفاده کن.';$('syncBtn').disabled=access.demo;$('resetBtn').disabled=!access.demo;if(!access.demo){$('signOutBtn').classList.remove('hidden');$('signOutBtn').onclick=async()=>{try{await GLBackend.signOut();location.href='login.html'}catch(e){GL.toast(e.message||'خروج ناموفق بود.')}}}
  const words={draft:'پیش‌نویس',published:'منتشرشده',archived:'آرشیوشده',Kursbuch:'کتاب درسی',Arbeitsbuch:'کتاب تمرین',Book:'کتاب',Audio:'صوت',Podcast:'پادکست',Video:'ویدیو',Film:'فیلم',Series:'سریال',Cartoon:'کارتون',Music:'موسیقی',Article:'مقاله','Audio Transcript':'متن صوت','Video Transcript':'متن ویدیو','Podcast Transcript':'متن پادکست',Transcript:'متن همراه',Website:'وب‌سایت',Link:'پیوند',Course:'دوره',Lesen:'خواندن','Hören':'شنیدن',Schreiben:'نوشتن',Sprechen:'گفتار',Grammatik:'دستور زبان',Wortschatz:'واژگان','Extra Practice':'تمرین تکمیلی'};
  const word=x=>words[x]||x;
  const levelOptions=(s,allowEmpty=false)=>(allowEmpty?'<option value="">بدون سطح</option>':'')+GL.LEVELS.map(x=>`<option value="${x}" ${x===s?'selected':''}>${x}</option>`).join('');
  const courseOptions=(collection,level,selected='')=>'<option value="">بدون بستهٔ کتاب</option>'+content.courses.filter(c=>c.status!=='archived'&&c.collection===collection&&(!level||c.level===level)).sort(GL.byOrder).map(c=>`<option value="${GL.esc(c.id)}" ${c.id===selected?'selected':''}>${GL.esc(c.title)}</option>`).join('');
  function save(msg,sync=true){content=GL.normalizeContent(content);GL.saveContent(content,{sync:sync&&!importPreview});GL.toast(msg);renderAll()}
  const desktopTabs=[...document.querySelectorAll('.admin-tabs [role=tab]')];
  desktopTabs.forEach(tab=>{
    tab.tabIndex=tab.getAttribute('aria-selected')==='true'?0:-1;
    const panel=document.getElementById(tab.getAttribute('aria-controls'));
    if(panel){tab.id='admin-tab-'+tab.dataset.tab;panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby',tab.id);}
    tab.addEventListener('keydown',e=>{
      const available=desktopTabs.filter(b=>!b.hidden&&!b.disabled);
      const dir=getComputedStyle(tab).direction==='rtl'?-1:1, index=available.indexOf(tab);
      const target=e.key==='Home'?available.at(0):e.key==='End'?available.at(-1):e.key==='ArrowRight'?available[(index+dir+available.length)%available.length]:e.key==='ArrowLeft'?available[(index-dir+available.length)%available.length]:null;
      if(target){e.preventDefault();switchTab(target.dataset.tab,{scroll:false});target.focus();}
    });
  });
  function switchTab(name,{scroll=true}={}){
    if(name==='finance'&&!finance?.allowed())return;
    const panel=$(name+'Panel');
    if(!panel?.classList.contains('admin-tab'))return;
    document.querySelectorAll('[data-tab]').forEach(b=>{
      const active=b.dataset.tab===name;
      b.classList.toggle('active',active);
      const isTab=b.getAttribute('role')==='tab';
      b.setAttribute(isTab?'aria-selected':'aria-pressed',String(active));
      if(isTab)b.tabIndex=active?0:-1;
    });
    document.querySelectorAll('.admin-tab').forEach(p=>p.classList.add('hidden'));
    panel.classList.remove('hidden');
    if(name==='finance'){finance.open();$('financeTitle')?.focus({preventScroll:true});}
    if(name==='data')authors?.load();
    if(scroll)window.scrollTo({top:0,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  }
  document.querySelectorAll('[data-tab]').forEach(b=>b.addEventListener('click',()=>switchTab(b.dataset.tab)));$('roleSummary').textContent=access.demo?'حالت محلی پیش‌نمایش . تغییرات فقط در مرورگر ذخیره می‌شوند.':`نقش فعال: ${{admin:'مدیر',editor:'ویراستار',author:'نویسنده'}[access.role]||'زبان‌آموز'}. مجوز هر عملیات در پایگاه داده بررسی می‌شود.`;
  const dialogTitle=$('editorTitle'),dialogPanel=backdrop.querySelector('.admin-editor');
  let dialogBackground=[],previousOverflow='';
  function openEditor(title,html){
    returnFocus=document.activeElement;editorDirty=false;
    dialogTitle.textContent=title;slot.innerHTML=html;
    slot.querySelectorAll('.field').forEach((field,i)=>{
      const label=field.querySelector('label'),input=field.querySelector('input:not([type=hidden]),select,textarea');
      if(label&&input){input.id=input.id||`editor-field-${i}`;label.htmlFor=input.id}
    });
    dialogBackground=[...document.querySelectorAll('main,header,.admin-mobile-nav')].filter(el=>!el.inert);
    dialogBackground.forEach(el=>el.inert=true);
    previousOverflow=document.body.style.overflow;
    document.body.style.overflow='hidden';
    backdrop.classList.remove('hidden');
    dialogPanel.scrollTop=0;
    // Focus the heading without opening the phone keyboard or scrolling away from context.
    dialogTitle.focus({preventScroll:true});
  }
  slot.addEventListener('input',()=>{if(!backdrop.classList.contains('hidden'))editorDirty=true});
  slot.addEventListener('change',()=>{if(!backdrop.classList.contains('hidden'))editorDirty=true});
  function closeEditor(force=false){
    if(uploadBusy){GL.toast('ابتدا منتظر پایان بارگذاری بمان.');return}
    if(!force&&editorDirty&&!confirm('تغییرات ذخیره نشده‌اند. پنجره بسته شود؟'))return;
    editorDirty=false;backdrop.classList.add('hidden');slot.innerHTML='';
    document.body.style.overflow=previousOverflow;
    dialogBackground.forEach(el=>el.inert=false);dialogBackground=[];
    returnFocus?.focus({preventScroll:true});returnFocus=null;
  }
  $('editorClose').onclick=()=>closeEditor();
  backdrop.addEventListener('click',e=>{if(e.target===backdrop)closeEditor()});
  document.addEventListener('keydown',e=>{
    if(backdrop.classList.contains('hidden')||e.defaultPrevented)return;
    if(e.key==='Escape'){e.preventDefault();closeEditor();return}
    if(e.key!=='Tab')return;
    const items=[...backdrop.querySelectorAll('button,input,select,textarea,summary,a[href]')]
      .filter(el=>!el.matches(':disabled')&&el.tabIndex>=0&&el.getClientRects().length&&getComputedStyle(el).visibility==='visible');
    if(!items.length){e.preventDefault();dialogTitle.focus();return}
    const first=items[0],last=items.at(-1),active=document.activeElement;
    if((e.shiftKey&&active===first)||(!e.shiftKey&&active===last)||!items.includes(active)){
      e.preventDefault();(e.shiftKey?last:first).focus();
    }
  });

  const episodeCount=r=>r.collection==='media'&&!r.courseId&&['Series','Cartoon','Podcast'].includes(r.type)?(GL.normalizeMediaDetails?.(r.type,r.mediaDetails)?.episodes?.length||0):0;
  function renderOverview(){const v=GL.validateContent(content),published=content.resources.filter(r=>r.status==='published').length,drafts=content.resources.filter(r=>r.status==='draft').length,special=content.courses.filter(c=>c.collection==='special'&&c.status!=='archived').length,missing=content.resources.filter(r=>r.status==='published'&&!r.storagePath&&!GL.safeExternalUrl(r.url)&&!episodeCount(r)).length;$('stats').innerHTML=`<article class="neo-card stat-card"><strong>${content.courses.filter(c=>c.status!=='archived').length}</strong><span>کتاب فعال</span></article><article class="neo-card stat-card"><strong>${special}</strong><span>ویژه</span></article><article class="neo-card stat-card"><strong>${published}</strong><span>منتشرشده</span></article><article class="neo-card stat-card"><strong>${drafts}</strong><span>پیش‌نویس</span></article>`;const items=[...v.errors.map(x=>['خطا',x,'broken']),...v.warnings.map(x=>['هشدار',x,''])];if(missing)items.unshift(['هشدار',`${missing} منبع منتشرشده بدون دسترسی وجود دارد.`,'']);$('health').innerHTML=items.length?items.slice(0,30).map(([a,b,cls])=>`<div class="health-item"><span>${GL.esc(b)}</span><strong class="status-badge ${cls}">${a}</strong></div>`).join(''):'<div class="health-item"><span>مشکل ساختاری مهمی پیدا نشد.</span><strong class="status-badge ok">سالم</strong></div>'}

  function readiness(){
    const v=GL.validateContent(content);const published=content.resources.filter(r=>r.status==='published');
    const badLinks=published.filter(r=>!r.storagePath&&!GL.safeExternalUrl(r.url)&&!episodeCount(r));
    const unverified=published.filter(r=>r.url&&!r.storagePath&&r.linkStatus!=='ok');
    const bookless=content.resources.filter(r=>r.status!=='archived'&&['Kursbuch','Arbeitsbuch','Audio Transcript','Video Transcript','Podcast Transcript'].includes(r.type)&&!r.courseId);
    const steps=[...v.errors.map(t=>['خطا',t]),...v.warnings.map(t=>['هشدار',t])];
    if(badLinks.length)steps.push(['خطا',`${badLinks.length} منبع منتشرشده بدون پیوند یا فایل هستند.`]);
    if(bookless.length)steps.push(['هشدار',`${bookless.length} فایل وابسته به کتاب بدون بستهٔ کتاب هستند.`]);
    if(unverified.length)steps.push(['نیاز به بررسی',`${unverified.length} لینک خارجی هنوز واقعاً تأیید نشده است؛ این ابزار پیوندها را باز نمی‌کند.`]);
    if(!steps.length)steps.push(['سالم','در اعتبارسنجی ساختاری مشکل ثبت نشده؛ آزمون پیوندها و سرویس داده جداست.']);
    $('readinessResults').innerHTML=steps.slice(0,24).map(([kind,detail])=>`<li><strong>${GL.esc(kind)}:</strong> ${GL.esc(detail)}</li>`).join('');
    return steps;
  }
  function updateSelection(){
    $('selectedCount').textContent=`${selectedResources.size} انتخاب`;
    $('bulkDraft').disabled=$('bulkArchive').disabled=!selectedResources.size;
    const all=visibleResourceIds.length>0&&visibleResourceIds.every(id=>selectedResources.has(id));
    $('selectVisibleResources').checked=all;
    $('selectVisibleResources').indeterminate=!all&&visibleResourceIds.some(id=>selectedResources.has(id));
  }
  $('runReadiness').onclick=()=>{readiness();GL.toast('بررسی ساختاری دوباره اجرا شد.')};
  document.querySelectorAll('[data-quick]').forEach(b=>b.addEventListener('click',()=>{
    if(b.dataset.quick==='finance')switchTab('finance');
    if(b.dataset.quick==='authors'&&authors?.allowed()){switchTab('data');requestAnimationFrame(()=>{$('authorManagerTitle')?.focus();$('authorManagerTitle')?.scrollIntoView({block:'start'});});}
    if(b.dataset.quick==='course'){switchTab('courses');$('addCourse').click()}
    if(b.dataset.quick==='resource'){switchTab('resources');$('addResource').click()}
    if(b.dataset.quick==='tools')switchTab('data');if(b.dataset.quick==='levels')switchTab('levels');if(b.dataset.quick==='media')switchTab('media');
    if(b.dataset.quick==='check'){switchTab('data');readiness()}
  }));
  function renderResources(){
    const term=$('adminSearch').value.trim().toLowerCase(),coll='',lev=$('adminLevel').value,st=$('adminStatus').value;
    const rows=content.resources.slice().sort((a,b)=>String(a.level||'').localeCompare(String(b.level||''))||GL.byOrder(a,b))
      .filter(r=>(authorOnly?r.createdBy===myId:!r.courseId&&r.collection==='level')&&(!coll||r.collection===coll)&&(!lev||r.level===lev)&&(!st||r.status===st)&&(!term||`${r.title} ${r.provider} ${r.type} ${r.skill}`.toLowerCase().includes(term)));
    visibleResourceIds=rows.map(r=>r.id);
    selectedResources.forEach(id=>{if(!content.resources.some(r=>r.id===id&&!r.courseId&&r.collection==='level'))selectedResources.delete(id)});
    $('resourceList').innerHTML=rows.length?rows.map(r=>`<article class="neo-card admin-card"><div class="admin-card-head"><label class="admin-select-row"><input type="checkbox" class="resource-selector" value="${GL.esc(r.id)}" ${selectedResources.has(r.id)?'checked':''} aria-label="انتخاب ${GL.esc(r.title)}"></label><span class="resource-icon">${GL.typeIcon(r.type)}</span><div class="admin-card-copy"><h3 class="ltr">${GL.esc(r.title)}</h3><p>${GL.esc(r.level)} · ${GL.esc(word(r.type))} · ${GL.esc(word(r.skill))} · ${GL.esc(word(r.status))}</p><div class="resource-tags"><span class="priority-badge">${GL.priorityLabel(r.priority)}</span>${!r.storagePath&&!GL.safeExternalUrl(r.url)?'<span class="status-badge broken">بدون دسترسی</span>':''}</div></div></div><div class="admin-actions">${authorOnly&&r.status==='published'?'':`<button class="small-btn" data-action="edit-resource" data-id="${GL.esc(r.id)}">ویرایش</button>`}<a class="small-btn" href="resource.html?id=${encodeURIComponent(r.id)}&preview=1" target="_blank" rel="noopener">پیش‌نمایش</a></div><details class="admin-card-menu"><summary>گزینه‌های بیشتر ⋯</summary><div class="admin-actions"><button class="small-btn" data-action="duplicate-resource" data-id="${GL.esc(r.id)}">کپی به پیش‌نویس</button>${r.status!=='archived'&&!(authorOnly&&r.status==='published')?`<button class="small-btn danger" data-action="archive-resource" data-id="${GL.esc(r.id)}">آرشیو</button>`:''}</div></details></article>`).join(''):'<div class="neo-card empty-state"><h3>منبع مستقلی پیدا نشد</h3><p>فیلترها را تغییر بده یا یک منبع جدید ثبت کن.</p></div>';
    updateSelection();
  }

  function renderCourses(){
    const coll=$('courseCollectionFilter').value,lev=$('courseLevelFilter').value;
    const rows=content.courses.slice().sort((a,b)=>String(a.collection).localeCompare(String(b.collection))||String(a.level||'').localeCompare(String(b.level||''))||GL.byOrder(a,b)).filter(c=>(!coll||c.collection===coll)&&(!lev||c.level===lev));
    $('courseList').innerHTML=rows.length?rows.map(c=>{
      const assets=content.resources.filter(r=>r.courseId===c.id&&r.status!=='archived').sort(GL.byOrder),core=content.levels[c.level]?.coreCourseId===c.id;
      const grouped={};assets.forEach(r=>{(grouped[r.type]??=[]).push(r)});
      const entries=Object.entries(grouped).map(([type,items])=>`<li><div><strong>${GL.esc(word(type))}</strong><span class="muted"> · ${items.length}</span></div></li>${items.map(r=>`<li><span class="asset-title">${GL.esc(r.title)} <small class="muted">· ${GL.esc(word(r.status))}</small></span><button class="small-btn" data-action="edit-resource" data-id="${GL.esc(r.id)}">ویرایش</button></li>`).join('')}`).join('');
      return `<article class="neo-card admin-card"><div class="admin-card-head"><span class="resource-icon">${GL.typeIcon('Book')}</span><div class="admin-card-copy"><h3 class="ltr">${GL.esc(c.title)}</h3><p>${GL.esc(c.level||'بدون سطح')} · ${GL.esc(GL.BOOK_CATEGORY_LABELS[c.bookType]||'کتاب')} · ${assets.length} فایل · ${GL.esc(word(c.status))}</p><div class="resource-tags">${core?'<span class="priority-badge">کتاب اصلی</span>':''}${c.featured?'<span class="meta-pill">★ ویژه</span>':''}</div></div></div><div class="admin-actions"><button class="primary-btn" data-action="add-asset" data-id="${GL.esc(c.id)}">+ فایل این کتاب</button><button class="small-btn" data-action="edit-course" data-id="${GL.esc(c.id)}">ویرایش کتاب</button></div><details class="admin-card-menu"><summary>نمایش فایل‌ها (${assets.length})</summary><ul class="admin-book-assets">${entries||'<li>هنوز فایلی برای این کتاب ثبت نشده است.</li>'}</ul><div class="admin-actions"><a class="small-btn" href="course.html?id=${encodeURIComponent(c.id)}&preview=1" target="_blank" rel="noopener">پیش‌نمایش بسته</a>${c.status!=='archived'?`<button class="small-btn danger" data-action="archive-course" data-id="${GL.esc(c.id)}">آرشیو کتاب</button>`:''}</div></details></article>`;
    }).join(''):'<div class="neo-card empty-state"><h3>کتابی پیدا نشد</h3></div>';
  }

  const mediaSearch=$('mediaSearch'),mediaTypeFilter=$('mediaTypeFilter'),
    mediaStatusFilter=$('mediaStatusFilter'),mediaResultCount=$('mediaResultCount'),
    clearMediaFilters=$('clearMediaFilters');
  const mediaSearchKey=value=>String(value??'').normalize('NFKD').toLowerCase()
    .replace(/ی|ى/g,'ي').replace(/ک/g,'ك').replace(/ß/g,'ss').replace(/\p{M}/gu,'')
    .replace(/[\s\u200c\u200d]+/g,' ').trim();
  const faCount=new Intl.NumberFormat('fa-IR');
  function renderMedia(){
    const list=$('mediaAdminList'),type=mediaTypeFilter.value,status=mediaStatusFilter.value;
    const search=mediaSearchKey(mediaSearch.value),tokens=search?search.split(' '):[];
    const media=content.resources.filter(r=>r.collection==='media'&&!r.courseId);
    const rows=media.filter(r=>{
      if(type&&r.type!==type||status&&r.status!==status)return false;
      const key=mediaSearchKey([r.title,r.id,r.provider,r.mediaDetails?.creator,word(r.type),r.level].join(' '));
      return tokens.every(token=>key.includes(token));
    }).sort(GL.byOrder);
    const filtered=Boolean(type||status||search);
    const summary=filtered?`${faCount.format(rows.length)} از ${faCount.format(media.length)} رسانه`:`${faCount.format(rows.length)} رسانه`;
    if(mediaResultCount.textContent!==summary)mediaResultCount.textContent=summary;
    clearMediaFilters.disabled=!filtered&&mediaSearch.value==='';
    const previous=list.contains(document.activeElement)?document.activeElement:null;
    const previousId=previous?.dataset.id||previous?.closest('.admin-card')?.querySelector('[data-id]')?.dataset.id;
    list.innerHTML=rows.length?rows.map(r=>`<article class="neo-card admin-card"><h3 dir="auto">${GL.esc(r.title)}</h3><p>${GL.esc(word(r.type))} · ${GL.esc(r.level||'بدون سطح')} · ${GL.esc(word(r.status))} ${r.featured?'· ★ ویژه':''}</p>${episodeCount(r)?`<p>${new Intl.NumberFormat('fa-IR').format(episodeCount(r))} قسمت</p>`:''}<div class="admin-actions"><button class="small-btn" data-action="edit-resource" data-id="${GL.esc(r.id)}">ویرایش</button><a class="small-btn" href="resource.html?id=${encodeURIComponent(r.id)}&preview=1" target="_blank" rel="noopener">پیش‌نمایش</a></div></article>`).join(''):'<div class="neo-card empty-state"><h3>رسانه‌ای پیدا نشد</h3><p>'+ (filtered?'عنوان دیگری وارد کن یا فیلترها را پاک کن.':'هنوز رسانهٔ مستقلی اضافه نشده است.') +'</p></div>';
    // Edits and data synchronization replace list nodes; keep the keyboard
    // on the same action, or stop at the result count if the row no longer matches.
    if(previous){
      const matches=[...list.querySelectorAll('button[data-action]')].find(button=>button.dataset.id===previousId);
      const target=previous.matches('a')?matches?.closest('.admin-card')?.querySelector('a[href]'):matches;
      (target||mediaResultCount).focus({preventScroll:true});
    }
  }
  mediaTypeFilter.append(...GL.MEDIA_TYPES.map(type=>new Option(word(type),type)));
  mediaSearch.addEventListener('input',renderMedia);
  for(const filter of [mediaTypeFilter,mediaStatusFilter])filter.addEventListener('change',renderMedia);
  clearMediaFilters.addEventListener('click',()=>{
    mediaSearch.value=mediaTypeFilter.value=mediaStatusFilter.value='';
    renderMedia();mediaSearch.focus();
  });
  function renderLevels(){$('levelsAdminList').innerHTML=GL.LEVELS.map(code=>{const l=content.levels[code];const core=l.coreCourseId?GL.getCourse(content,l.coreCourseId):null;return `<article class="neo-card admin-card"><h3>${code} · ${GL.esc(l.titleFa)}</h3><p>${GL.esc(l.description||'')}</p><p>کتاب اصلی: ${GL.esc(core?.title||'تعیین نشده')}</p><div class="admin-actions"><button class="small-btn" data-action="edit-level" data-id="${code}">ویرایش سطح</button><button class="small-btn" data-action="add-level-book" data-id="${code}">+ کتاب</button><button class="small-btn" data-action="add-level-resource" data-id="${code}">+ تمرین مهارت</button><button class="small-btn" data-action="add-level-media" data-id="${code}">+ رسانه</button></div></article>`}).join('')}
  function levelForm(code){const l=content.levels[code],core=content.courses.filter(c=>c.level===code&&c.status==='published');openEditor(`ویرایش سطح ${code}`,`<form id="levelForm"><div class="form-grid"><div class="field"><label>سطح</label><input class="input" value="${code}" readonly></div><div class="field"><label>عنوان فارسی</label><input class="input" name="titleFa" value="${GL.esc(l.titleFa)}" required></div><div class="field"><label>عنوان انگلیسی</label><input class="input" name="titleEn" value="${GL.esc(l.titleEn)}" required></div><div class="field span-2"><label>توضیح سطح</label><textarea class="textarea" name="description">${GL.esc(l.description||'')}</textarea></div><div class="field span-2"><label>کتاب اصلی</label><select class="select" name="coreCourseId"><option value="">هنوز انتخاب نشده</option>${core.map(b=>`<option value="${GL.esc(b.id)}" ${b.id===l.coreCourseId?'selected':''}>${GL.esc(b.title)}</option>`).join('')}</select></div></div><div class="editor-actions"><button class="primary-btn" type="submit">ذخیره سطح</button><button class="soft-btn" type="button" id="cancelEdit">انصراف</button></div></form>`);$('cancelEdit').onclick=()=>closeEditor();$('levelForm').onsubmit=e=>{e.preventDefault();const fd=new FormData(e.currentTarget);l.titleFa=String(fd.get('titleFa')).trim();l.titleEn=String(fd.get('titleEn')).trim();l.description=String(fd.get('description')).trim();l.coreCourseId=String(fd.get('coreCourseId'))||null;if(!l.titleFa||!l.titleEn){GL.toast('عنوان سطح الزامی است.');return}closeEditor(true);save('سطح به‌روز شد.')}}

  function renderAll(){renderOverview();renderResources();renderCourses();renderMedia();renderLevels();readiness()}

  function resourceForm(r={}){
    if(authorOnly&&r.id&&(r.createdBy!==myId||r.status==='published'))return;
    const edit=Boolean(r.id),initialCollection=r.collection||'level',initialLevel=r.level||'';
    openEditor(edit?'ویرایش منبع':'منبع جدید',`<form id="resourceForm"><div class="form-grid"><div class="field"><label>شناسه</label><input class="input ltr" name="id" placeholder="اختیاری: شناسه خودکار" value="${GL.esc(r.id||'')}" ${edit?'readonly':''}></div><div class="field"><label>عنوان</label><input class="input ltr" name="title" value="${GL.esc(r.title||'')}" required></div><div class="field"><label>گروه</label><select class="select" name="collection" id="resCollection"><option value="level" ${initialCollection==='level'?'selected':''}>منابع سطح</option><option value="special" ${initialCollection==='special'?'selected':''}>فایل کتاب چندسطحی قدیمی</option><option value="library" ${initialCollection==='library'?'selected':''}>فایل کتاب آزاد</option><option value="media" ${initialCollection==='media'?'selected':''}>رسانه و مطالعه</option></select></div><div class="field" id="resLevelField"><label>سطح</label><select class="select" name="level" id="resLevel">${levelOptions(initialLevel||(initialCollection==='level'?'A2':''),true)}</select></div><div class="field span-2"><label>بستهٔ کتاب</label><select class="select" name="courseId" id="resCourse">${courseOptions(initialCollection,initialLevel,r.courseId||'')}</select><small class="field-help">برای فایل‌های آموزش، تمرین، صوت، ویدیو و متن همراه کتاب، حتماً بستهٔ مناسب کتاب را انتخاب کن. فیلد کتاب فقط برای منابع مستقل و تکمیلی خالی بماند. منبع ویژه باید به یک کتاب ویژه وصل باشد.</small></div><div class="field"><label>نوع</label><select class="select" name="type">${['Kursbuch','Arbeitsbuch','Book','Audio','Podcast','Video','Film','Series','Cartoon','Music','Article','Audio Transcript','Video Transcript','Podcast Transcript','Transcript','Website','Link'].map(x=>`<option value="${GL.esc(x)}" ${x===(r.type||'Website')?'selected':''}>${GL.esc(word(x))}</option>`).join('')}</select></div><div class="field"><label>مهارت</label><select class="select" name="skill">${['Course',...GL.SKILLS].map(x=>`<option value="${GL.esc(x)}" ${x===(r.skill||'Extra Practice')?'selected':''}>${GL.esc(word(x))}</option>`).join('')}</select></div><div class="field"><label>اولویت</label><select class="select" name="priority"><option value="essential" ${r.priority==='essential'?'selected':''}>ضروری</option><option value="recommended" ${!r.priority||r.priority==='recommended'?'selected':''}>پیشنهادی</option><option value="extra" ${r.priority==='extra'?'selected':''}>تکمیلی</option></select></div><div class="field"><label>دسترسی</label><select class="select" name="pricing"><option value="free" ${r.pricing==='free'?'selected':''}>رایگان</option><option value="paid" ${r.pricing==='paid'?'selected':''}>پولی</option><option value="unknown" ${!r.pricing||r.pricing==='unknown'?'selected':''}>نامشخص</option></select></div><div class="field span-2"><label>ارائه‌دهنده</label><input class="input" name="provider" value="${GL.esc(r.provider||'')}"></div><div class="field span-2"><label>پیوند بیرونی</label><input class="input ltr" inputmode="url" name="url" value="${GL.esc(r.url||'')}" placeholder="https://..."></div><div class="field span-2"><label>بارگذاری فایل روی سرور</label><div class="upload-row"><input class="input" id="fileUpload" type="file"><button class="soft-btn" id="uploadBtn" type="button">بارگذاری</button></div><input type="hidden" name="storagePath" value="${GL.esc(r.storagePath||'')}"><div class="filter-summary" id="uploadState">${r.storagePath?'فایل فعلی: '+GL.esc(r.storagePath):''}</div></div><div class="field span-2"><label>توضیحات</label><textarea class="textarea" name="description">${GL.esc(r.description||'')}</textarea></div><div class="field"><label>وضعیت</label><select class="select" name="status"><option value="draft" ${!r.status||r.status==='draft'?'selected':''}>پیش‌نویس</option><option value="published" ${r.status==='published'?'selected':''}>منتشرشده</option><option value="archived" ${r.status==='archived'?'selected':''}>آرشیو</option></select></div><div class="field"><label>نمایش در ویژه؟</label><select class="select" name="featured"><option value="false" ${!r.featured?'selected':''}>خیر</option><option value="true" ${r.featured?'selected':''}>بله</option></select></div></div><fieldset class="media-details-editor" id="independentMediaDetails" hidden><legend>جزئیات رسانه</legend><p class="field-help" id="mediaParentLinkHelp"></p><p class="field-help" id="mediaDetailsNote" role="status"></p><div class="media-meta-fields" id="mediaDetailsFields"></div><div id="mediaDurationSlot"></div><section class="media-episode-editor" id="mediaEpisodeEditor" aria-labelledby="mediaEpisodeTitle"><div class="media-episode-header"><h3 id="mediaEpisodeTitle">قسمت‌ها</h3><button class="soft-btn" id="addMediaEpisode" type="button">افزودن قسمت</button></div><p class="field-help" id="mediaEpisodeCount" aria-live="polite"></p><p id="mediaEpisodesEmpty">هنوز قسمتی ثبت نشده است.</p><div class="media-episode-fields" id="mediaEpisodeFields"></div></section><p id="mediaDetailsError" class="notice" role="alert" tabindex="-1" hidden></p></fieldset><details class="advanced-box"><summary>تنظیمات پیشرفته</summary><div class="form-grid"><div class="field"><label>ترتیب</label><input class="input" type="number" min="0" name="order" value="${GL.num(r.order,1)}"></div><div id="advancedDurationSlot"><div class="field" id="mediaParentDuration"><label>مدت رسانه (دقیقه)</label><input class="input" type="number" min="0" step="any" name="durationMinutes" value="${GL.num(r.durationMinutes,0)}"></div></div><div class="field"><label>وضعیت پیوند</label><select class="select" name="linkStatus"><option value="unknown" ${!r.linkStatus||r.linkStatus==='unknown'?'selected':''}>نامشخص</option><option value="ok" ${r.linkStatus==='ok'?'selected':''}>سالم</option><option value="broken" ${r.linkStatus==='broken'?'selected':''}>خراب</option></select></div><div class="field"><label>تاریخ بررسی</label><input class="input ltr" type="date" name="verifiedAt" value="${GL.esc((r.verifiedAt||'').slice(0,10))}"></div></div></details><div class="editor-actions"><button class="primary-btn" type="submit">ذخیره</button><button class="soft-btn" type="button" id="cancelEdit">انصراف</button></div></form>`);
    const form=$('resourceForm');if(authorOnly)form.elements.status.querySelector('option[value=published]')?.remove();const collectionSel=$('resCollection'),levelSel=$('resLevel'),levelField=$('resLevelField'),courseSel=$('resCourse');
    const mediaEditor=window.GLLexAdminMedia?.mount(form,r,()=>{editorDirty=true});
    const updateContext=()=>{const coll=collectionSel.value;levelField.classList.toggle('hidden',coll==='special');if(coll==='special')levelSel.value='';courseSel.closest('.field').classList.toggle('hidden',coll==='media');courseSel.innerHTML=coll==='media'?'<option value="">رسانهٔ مستقل</option>':courseOptions(coll,levelSel.value,courseSel.value);const t=form.elements.type;[...t.options].forEach(o=>{o.hidden=coll==='media'&&!GL.MEDIA_TYPES.includes(o.value)});if(coll==='media'&&!GL.MEDIA_TYPES.includes(t.value))t.value='Film';mediaEditor?.update(coll,t.value)};collectionSel.onchange=updateContext;form.elements.type.addEventListener('change',()=>mediaEditor?.update(collectionSel.value,form.elements.type.value));levelSel.onchange=()=>{courseSel.innerHTML=collectionSel.value==='media'?'<option value="">رسانهٔ مستقل</option>':courseOptions(collectionSel.value,levelSel.value,'')};updateContext();$('cancelEdit').onclick=()=>closeEditor();
    $('uploadBtn').onclick=async()=>{const f=$('fileUpload').files[0];if(!f){GL.toast('فایل را انتخاب کن.');return}if(!GLBackend.isCloudMode()){GL.toast('بارگذاری فقط در حالت متصل فعال است.');return}const rid=GL.slug(form.elements.id.value.trim()||form.elements.title.value.trim());if(!form.elements.title.value.trim()){GL.toast('ابتدا عنوان را ثبت کن.');return}form.elements.id.value=rid;try{uploadBusy=true;$('uploadBtn').disabled=true;form.querySelector('[type=submit]').disabled=true;$('uploadState').textContent='در حال بارگذاری…';const path=await GLBackend.uploadResourceFile(rid,f);form.elements.storagePath.value=path;editorDirty=true;$('uploadState').textContent='بارگذاری کامل شد ✓ — حالا منبع را ذخیره کن.'}catch(e){$('uploadState').textContent='بارگذاری ناموفق';GL.toast(e.message||'خطای بارگذاری')}finally{uploadBusy=false;$('uploadBtn').disabled=false;form.querySelector('[type=submit]').disabled=false}};
    form.onsubmit=e=>{e.preventDefault();if(authorOnly&&form.elements.status.value==='published'){GL.toast('نویسنده نمی‌تواند منبع را مستقیم منتشر کند.');return}if(!form.elements.title.value.trim()){GL.toast('عنوان نمی‌تواند خالی باشد.');return}const fd=new FormData(form),id=edit?r.id:GL.slug(fd.get('id')||fd.get('title')),collection=String(fd.get('collection')),level=collection==='special'?'':String(fd.get('level')),courseId=String(fd.get('courseId')),course=courseId?GL.getCourse(content,courseId):null,url=String(fd.get('url')).trim();if(url&&!GL.safeExternalUrl(url)){GL.toast('نشانی معتبر وب وارد کن.');return}if(!courseId&&['Kursbuch','Arbeitsbuch','Book','Audio Transcript','Video Transcript','Podcast Transcript'].includes(String(fd.get('type')))){GL.toast('این نوع فایل باید داخل یک Book Package قرار بگیرد.');return}if(['special','library'].includes(collection)&&!course){GL.toast('فایل کتاب باید به یک کتاب مرتبط شود.');return}if(collection==='media'&&(courseId||!GL.MEDIA_TYPES.includes(String(fd.get('type'))))){GL.toast('نوع رسانه یا وابستگی به کتاب درست نیست.');return}if(collection==='level'&&!GL.LEVELS.includes(level)){GL.toast('برای تمرین سطح را انتخاب کن.');return}if(course&&(course.collection!==collection||(course.level!==level))){GL.toast('گروه و سطح منبع باید با کتاب یکسان باشد.');return}let mediaDetails={};if(collection==='media'&&!courseId){mediaDetails=mediaEditor?mediaEditor.read():r.mediaDetails||{};if(mediaDetails===null)return}const storagePath=String(fd.get('storagePath')||''),status=String(fd.get('status'));if(status==='published'&&!storagePath&&!GL.safeExternalUrl(url)&&!mediaDetails.episodes?.length){GL.toast('برای انتشار ابتدا پیوند، فایل یا قسمت معتبر ثبت کن.');return}if(status==='published'&&course&&course.status!=='published'){GL.toast('برای انتشار این منبع، ابتدا خود کتاب را منتشر کن.');return}const obj={id,title:String(fd.get('title')).trim(),description:String(fd.get('description')).trim(),collection,level,courseId,type:String(fd.get('type')),skill:String(fd.get('skill')),priority:String(fd.get('priority')),provider:String(fd.get('provider')).trim(),url,storagePath,pricing:String(fd.get('pricing')),featured:String(fd.get('featured'))==='true',status,order:GL.num(fd.get('order'),1),durationMinutes:GL.num(fd.get('durationMinutes'),0),linkStatus:String(fd.get('linkStatus')),verifiedAt:String(fd.get('verifiedAt')||''),createdBy:r.createdBy||(authorOnly?myId:''),mediaDetails};const idx=content.resources.findIndex(x=>x.id===r.id);if(idx>=0)content.resources[idx]=obj;else{if(content.resources.some(x=>x.id===id)){GL.toast('این ID قبلاً وجود دارد.');return}content.resources.push(obj)}closeEditor(true);save('منبع ذخیره شد.')}
  }

  function courseForm(c={}){
    if(authorOnly)return;
    const edit=Boolean(c.id),initialCollection=c.collection||'library',oldCollection=initialCollection,oldLevel=c.level||'';
    const categoryOptions=GL.BOOK_CATEGORIES.map(t=>`<option value="${t}" ${t===(c.bookType||'Sonstige')?'selected':''}>${GL.BOOK_CATEGORY_LABELS[t]}</option>`).join('');
    const skillOptions=GL.SKILLS.filter(t=>t!=='Extra Practice').map(t=>`<label class="skill-check"><input type="checkbox" name="skills" value="${GL.esc(t)}" ${(c.skills||[]).includes(t)?'checked':''}><span>${GL.esc(word(t))}</span></label>`).join('');
    openEditor(edit?'ویرایش مشخصات کتاب':'کتاب جدید',`<form id="courseForm"><div class="form-grid">
      <div class="field"><label>شناسهٔ یکتای کتاب</label><input class="input ltr" name="id" value="${GL.esc(c.id||'')}" ${edit?'readonly':''} placeholder="در صورت خالی بودن خودکار ساخته می‌شود"><small class="field-help">پس از ساخت قابل تغییر نیست.</small></div>
      <div class="field"><label>عنوان کتاب</label><input class="input" name="title" value="${GL.esc(c.title||'')}" required></div>
      <div class="field"><label>نوع کتاب</label><select class="select" name="bookType">${categoryOptions}</select></div>
      <div class="field"><label>سطح CEFR (اختیاری)</label><select class="select" name="level">${levelOptions(c.level||'',true)}</select></div>
      <div class="field span-2"><label>مهارت‌های مرتبط (اختیاری)</label><div class="skill-picker">${skillOptions}</div></div>
      <div class="field span-2"><label>توضیحات</label><textarea class="textarea" name="description">${GL.esc(c.description||'')}</textarea></div>
      <div class="field"><label>کتاب اصلی این سطح؟</label><select class="select" name="core"><option value="false">خیر</option><option value="true" ${c.level&&content.levels[c.level]?.coreCourseId===c.id?'selected':''}>بله</option></select></div>
      <div class="field"><label>ویترین ویژه</label><select class="select" name="featured"><option value="false" ${!c.featured?'selected':''}>خیر</option><option value="true" ${c.featured?'selected':''}>بله</option></select></div>
      <div class="field span-2"><label>عکس جلد (لینک HTTPS)</label><input class="input ltr" name="coverUrl" inputmode="url" placeholder="https://..." value="${GL.esc(c.coverUrl||'')}"></div>
      <div class="field span-2"><label>یا بارگذاری کاور در سرور</label><div class="upload-row"><input class="input" id="bookCoverUpload" type="file" accept="image/png,image/jpeg,image/webp"><button class="soft-btn" id="bookCoverBtn" type="button">بارگذاری جلد</button></div><input name="coverStoragePath" type="hidden" value="${GL.esc(c.coverStoragePath||'')}"><small class="field-help" id="bookCoverState">${c.coverStoragePath?'کاور ذخیره شده است.':'برای نمایش کاور باید لینک معتبر یا فایل بارگذاری شود.'}</small></div>
      <div class="field span-2"><label>لینک خارجی کتاب (باز کردن / دانلود)</label><input class="input ltr" name="url" inputmode="url" placeholder="https://..." value="${GL.esc(c.url||'')}"></div>
      <div class="field span-2"><label>یا فایل کتاب در سرور</label><div class="upload-row"><input class="input" id="bookDocumentUpload" type="file" accept=".pdf,.epub,application/pdf,application/epub+zip"><button class="soft-btn" id="bookDocumentBtn" type="button">بارگذاری کتاب</button></div><input name="storagePath" type="hidden" value="${GL.esc(c.storagePath||'')}"><small class="field-help" id="bookDocumentState">${c.storagePath?'فایل کتاب ثبت شده است.':'فایل یا لینک دانلود اختیاری است؛ انتشار بدون هیچ مسیر دسترسی هشدار می‌گیرد.'}</small></div>
      <div class="field"><label>ناشر / ارائه‌دهنده</label><input class="input" name="provider" value="${GL.esc(c.provider||'')}"></div>
      <div class="field"><label>وضعیت</label><select class="select" name="status"><option value="draft" ${!c.status||c.status==='draft'?'selected':''}>پیش‌نویس</option><option value="published" ${c.status==='published'?'selected':''}>منتشرشده</option><option value="archived" ${c.status==='archived'?'selected':''}>آرشیو</option></select></div>
      <div class="field"><label>ترتیب نمایش</label><input class="input" type="number" min="0" name="order" value="${GL.num(c.order,1)}"></div>
      </div><div class="editor-actions"><button class="primary-btn" type="submit">ذخیره کتاب</button><button class="soft-btn" type="button" id="cancelEdit">انصراف</button></div></form>`);
    const form=$('courseForm');$('cancelEdit').onclick=()=>closeEditor();
    async function uploadBook(which){
      const cover=which==='cover',f=$(cover?'bookCoverUpload':'bookDocumentUpload').files[0],button=$(cover?'bookCoverBtn':'bookDocumentBtn'),out=$(cover?'bookCoverState':'bookDocumentState');
      if(!f){GL.toast('یک فایل انتخاب کن.');return}
      if(!GLBackend.isCloudMode()){GL.toast('بارگذاری فقط با Supabase فعال است؛ برای تست محلی لینک خارجی قرار بده.');return}
      if(cover&&!['image/jpeg','image/png','image/webp'].includes(f.type)){GL.toast('کاور باید PNG، JPG یا WebP باشد.');return}
      if(!cover&&!['application/pdf','application/epub+zip'].includes(f.type)&&!/.+(pdf|epub)$/i.test(f.name)){GL.toast('کتاب باید PDF یا EPUB باشد.');return}
      const rid=GL.slug(form.elements.id.value||form.elements.title.value);if(!form.elements.title.value.trim()){GL.toast('اول عنوان کتاب را وارد کن.');return}
      if(!edit)form.elements.id.value=rid;
      uploadBusy=true;button.disabled=true;form.querySelector('[type=submit]').disabled=true;out.textContent='در حال بارگذاری…';
      try{const path=await GLBackend.uploadResourceFile(rid+(cover?'-cover':'-document'),f);form.elements[cover?'coverStoragePath':'storagePath'].value=path;out.textContent='بارگذاری انجام شد ✓ — کتاب را ذخیره کن.';editorDirty=true}
      catch(err){out.textContent='بارگذاری ناموفق بود';GL.toast(err.message||'خطای بارگذاری')}
      finally{uploadBusy=false;button.disabled=false;form.querySelector('[type=submit]').disabled=false}
    }
    $('bookCoverBtn').onclick=()=>uploadBook('cover');$('bookDocumentBtn').onclick=()=>uploadBook('document');
    form.onsubmit=e=>{
      e.preventDefault();const fd=new FormData(form),id=edit?c.id:GL.slug(fd.get('id')||fd.get('title')),level=String(fd.get('level')||''),collection=level?'level':'library',oldCore=content.levels[oldLevel]?.coreCourseId===c.id;
      if(!String(fd.get('title')).trim()){GL.toast('عنوان کتاب الزامی است.');return}
      // Existing v7.4 book packages retain their collection until child assets can be migrated safely.
      const chosenCollection=edit&&content.resources.some(r=>r.courseId===c.id)?oldCollection:collection;
      if(edit&&(oldLevel!==level||oldCollection!==chosenCollection)&&content.resources.some(r=>r.courseId===c.id)){
        GL.toast('این کتاب فایل وابسته دارد؛ قبل از تغییر سطح، فایل‌های مرتبط باید منتقل شوند.');return;
      }
      if(level&&!GL.LEVELS.includes(level)){GL.toast('سطح معتبر انتخاب کن.');return}
      const wantsCore=String(fd.get('core'))==='true';if(wantsCore&&!level){GL.toast('کتاب اصلی باید سطح داشته باشد.');return}
      const status=String(fd.get('status'));if(wantsCore&&status!=='published'){GL.toast('کتاب اصلی باید منتشرشده باشد.');return}
      const coverUrl=String(fd.get('coverUrl')).trim(),url=String(fd.get('url')).trim();if((coverUrl&&!GL.safeExternalUrl(coverUrl))||(url&&!GL.safeExternalUrl(url))){GL.toast('لینک جلد/کتاب باید http یا https معتبر باشد.');return}
      const publishedRelated=content.resources.filter(r=>r.courseId===c.id&&r.status==='published');if(edit&&status!=='published'&&publishedRelated.length){GL.toast('ابتدا فایل‌های منتشرشده کتاب را به پیش‌نویس یا آرشیو تبدیل کن.');return}
      const obj={id,title:String(fd.get('title')).trim(),collection:chosenCollection,level,description:String(fd.get('description')).trim(),order:GL.num(fd.get('order'),1),status,featured:String(fd.get('featured'))==='true',bookType:String(fd.get('bookType')),skills:fd.getAll('skills').map(String),coverUrl,coverStoragePath:String(fd.get('coverStoragePath')||''),url,storagePath:String(fd.get('storagePath')||''),provider:String(fd.get('provider')||'').trim()};
      const idx=content.courses.findIndex(x=>x.id===c.id);if(idx>=0){if(oldCore&&(!wantsCore||oldLevel!==level))content.levels[oldLevel].coreCourseId=null;content.courses[idx]=obj}else{if(content.courses.some(x=>x.id===id)){GL.toast('شناسه کتاب تکراری است.');return}content.courses.push(obj)}
      if(wantsCore)content.levels[level].coreCourseId=id;closeEditor(true);save('کتاب ذخیره شد.');
    };
  }

  $('addResource').onclick=()=>resourceForm({collection:'level',level:'A1',type:'Website',skill:'Extra Practice',priority:'recommended',pricing:'unknown',status:'draft',order:1});$('addCourse').onclick=()=>courseForm({collection:'library',level:'',bookType:'Lehrwerk',status:'draft',order:1});
  $('addMedia').onclick=()=>{switchTab('media');resourceForm({collection:'media',type:GL.MEDIA_TYPES.includes($('newMediaType').value)?$('newMediaType').value:'Film',skill:'Hören',priority:'recommended',pricing:'unknown',status:'draft',order:1})};
  ['adminSearch','adminLevel','adminStatus'].forEach(id=>$(id).addEventListener(id==='adminSearch'?'input':'change',renderResources));['courseCollectionFilter','courseLevelFilter'].forEach(id=>$(id).addEventListener('change',renderCourses));
  document.addEventListener('click',e=>{const b=e.target.closest('[data-action]');if(!b)return;const id=b.dataset.id,action=b.dataset.action;if(authorOnly){const row=GL.getResource(content,id);if(!['edit-resource','duplicate-resource','archive-resource'].includes(action)||!row||row.createdBy!==myId||row.status==='published'&&action!=='duplicate-resource')return}if(action==='edit-resource')resourceForm(GL.getResource(content,id)||{});if(action==='add-asset'){const course=GL.getCourse(content,id);if(course)resourceForm({collection:course.collection,level:course.level,courseId:course.id,type:'Kursbuch',skill:'Course',priority:'essential',pricing:'unknown',status:'draft',order:content.resources.filter(r=>r.courseId===id).length+1})}if(action==='edit-level')levelForm(id);if(action==='add-level-book')courseForm({collection:'level',level:id,bookType:'Lehrwerk',status:'draft',order:1});if(action==='add-level-resource')resourceForm({collection:'level',level:id,skill:'Extra Practice',type:'Website',priority:'recommended',status:'draft'});if(action==='add-level-media')resourceForm({collection:'media',level:id,skill:'Hören',type:'Film',priority:'recommended',status:'draft'});if(action==='duplicate-resource'){const r=GL.getResource(content,id);if(r){const copy=GL.clone(r);copy.id='';copy.title=r.title+' — نسخهٔ کپی';copy.status='draft';copy.storagePath='';resourceForm(copy)}}if(action==='archive-resource'){const r=GL.getResource(content,id);if(!r||!confirm('این منبع آرشیو شود؟'))return;r.status='archived';save('منبع آرشیو شد.')}if(action==='edit-course')courseForm(GL.getCourse(content,id)||{});if(action==='archive-course'){const c=GL.getCourse(content,id);if(!c)return;const related=content.resources.filter(r=>r.courseId===id&&r.status!=='archived');if(!confirm(related.length?`این کتاب و ${related.length} منبع مرتبط آرشیو شوند؟`:'این کتاب آرشیو شود؟'))return;c.status='archived';related.forEach(r=>r.status='archived');if(content.levels[c.level]?.coreCourseId===id)content.levels[c.level].coreCourseId=null;save('کتاب آرشیو شد.')}});
  $('resourceList').addEventListener('change',e=>{if(!e.target.matches('.resource-selector'))return;const id=e.target.value;if(e.target.checked)selectedResources.add(id);else selectedResources.delete(id);updateSelection()});
  $('selectVisibleResources').addEventListener('change',e=>{visibleResourceIds.forEach(id=>e.target.checked?selectedResources.add(id):selectedResources.delete(id));renderResources()});
  function runBulk(status){
    if(authorOnly)return;
    const targets=content.resources.filter(r=>selectedResources.has(r.id)&&!r.courseId&&r.collection==='level'&&r.status!==status);
    if(!targets.length){GL.toast('موردی برای تغییر وجود ندارد.');return}
    if(!confirm(`${targets.length} منبع مستقل به ${word(status)} تغییر کنند؟`))return;
    targets.forEach(r=>r.status=status);selectedResources.clear();save(`${targets.length} منبع تغییر وضعیت داد.`);
  }
  $('bulkDraft').onclick=()=>runBulk('draft');$('bulkArchive').onclick=()=>runBulk('archived');
  $('exportBtn').onclick=()=>{const blob=new Blob([JSON.stringify(content,null,2)],{type:'application/json'}),a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='german-library-content-v3.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)};
  $('importInput').addEventListener('change',async e=>{const file=e.target.files[0];if(!file)return;if(GLBackend.getStatus().pending){GL.toast('ابتدا تغییرات قبلی را همگام کن، سپس فایل را وارد کن.');e.target.value='';return}try{const parsed=JSON.parse(await file.text()),normalized=GL.normalizeContent(parsed),v=GL.validateContent(normalized);if(!parsed||!Array.isArray(parsed.courses)||!Array.isArray(parsed.resources)||!parsed.levels)throw new Error('Invalid content shape');if(v.errors.length){GL.toast('فایل پذیرفته نشد: '+v.errors[0]);return}content=normalized;importPreview=!access.demo;GL.saveContent(content,{sync:false});renderAll();GL.toast('فایل در پیش‌نمایش محلی است؛ پیش از همگام‌سازی بررسی کن.')}catch(err){GL.toast('JSON معتبر نیست.')}finally{e.target.value=''}});
  $('syncBtn').onclick=async()=>{try{$('syncBtn').disabled=true;await GLBackend.forceSync();importPreview=false;GL.toast('همگام‌سازی کامل شد.')}catch(e){GL.toast(e.message||'همگام‌سازی ناموفق بود')}finally{$('syncBtn').disabled=access.demo}};
  $('resetBtn').onclick=()=>{if(!access.demo)return;if(!confirm('دادهٔ محلی به حالت اولیه برگردد؟'))return;GL.resetContent();location.reload()};
  let pendingCloudSync=false;
  function applyBackendStatus(d){pendingCloudSync=!access.demo&&Boolean(d.pending||['dirty','syncing','error'].includes(d.status));$('syncBadge').textContent=d.status==='dirty'?'همگام‌نشده…':d.status==='syncing'?'در حال همگام‌سازی…':d.status==='error'?(d.pending?'خطای همگام‌سازی؛ نسخهٔ محلی محفوظ است':'خطای همگام‌سازی'):d.status==='synced'?'همگام‌شده':access.demo?'محلی':'آماده';$('syncBadge').className='status-badge '+(d.status==='error'?'broken':d.status==='synced'?'ok':'')}
  document.addEventListener('gl:backend-status',e=>applyBackendStatus(e.detail));applyBackendStatus(GLBackend.getStatus());
  window.addEventListener('beforeunload',e=>{if(editorDirty||pendingCloudSync||importPreview){e.preventDefault();e.returnValue=''}});
  window.addEventListener('online',()=>GL.toast('اتصال اینترنت برقرار شد.'));
  window.addEventListener('offline',()=>GL.toast('آفلاین شدی؛ تغییرات تا اتصال دوباره همگام نمی‌شوند.'));
  document.addEventListener('gl:content-synced',()=>{if(!importPreview){content=GL.getContent();renderAll()}});
  document.addEventListener('gl:auth-changed',()=>{
    if(!access.demo&&(!GLBackend.isStaff()||GLBackend.currentUser()?.id!==myId||GLBackend.currentRole()==='author')){
      app.hidden=true;document.querySelector('.admin-mobile-nav').hidden=true;location.replace(GLBackend.isStaff()?'admin.html':'login.html?next=admin.html');return;
    }
    if(finance&&!finance.allowed()&&!$('financePanel').classList.contains('hidden'))switchTab('overview');
  });
  renderAll();app.hidden=false;
});
