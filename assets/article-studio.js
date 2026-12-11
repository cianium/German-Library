GL.boot(async()=>{
 const notice=document.getElementById('studioNotice'),listPanel=document.getElementById('articleListPanel'),editPanel=document.getElementById('articleEditorPanel'),form=document.getElementById('articleForm'),list=document.getElementById('studioArticles'),$=id=>document.getElementById(id);let client,role='learner',user,rows=[],current=null,baseRevision=0,dirty=false,saving=false,timer=0,seoTimer=0,linkCandidates=[],articlesLoaded=false;
 const say=(message,error=false)=>{notice.hidden=!message;notice.textContent=message;notice.classList.toggle('error',error)};
 const escape=s=>String(s||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 try{const auth=await GLBackend.refreshAuth();user=auth.user;role=auth.role;const gate=await GLBackend.requireStaff();if(!gate.allowed||!user||!['author','editor','admin'].includes(role))throw Error(gate.reason==='login'?'برای ورود به استودیو وارد حساب شو.':'این حساب به استودیوی مقاله دسترسی ندارد.');client=GLBackend.getClient();const [books,resources]=await Promise.all([client.from('courses').select('id,title,level_code,status').eq('status','published').order('title'),client.from('resources').select('id,title,level_code,status').eq('status','published').order('title')]);if(!books.error&&!resources.error){linkCandidates=[...books.data.map(x=>({type:'کتاب',title:x.title,url:new URL(`course.html?id=${encodeURIComponent(x.id)}`,location.origin).href})),...resources.data.map(x=>({type:'منبع',title:x.title,url:new URL(`resource.html?id=${encodeURIComponent(x.id)}`,location.origin).href}))];$('articleRelations').innerHTML='<optgroup label="کتاب‌ها">'+books.data.map(x=>`<option value="course:${escape(x.id)}">${escape(x.title)}${x.level_code?` · ${escape(x.level_code)}`:''}</option>`).join('')+'</optgroup><optgroup label="منابع">'+resources.data.map(x=>`<option value="resource:${escape(x.id)}">${escape(x.title)}${x.level_code?` · ${escape(x.level_code)}`:''}</option>`).join('')+'</optgroup>'}}catch(e){say(e.message||'دسترسی بررسی نشد؛ اتصال یا ورود را بررسی کن.',true);$('newArticle').disabled=true;return}
 const reviewer=['admin','editor'].includes(role);
 const studioRoleGuide=$('studioRoleGuide');
 if(studioRoleGuide)studioRoleGuide.textContent=role==='author'
   ?'نقش نویسنده: پیش‌نویس خودت را بنویس و برای بررسی بفرست. تصمیم انتشار با ویراستار یا مدیر است.'
   :role==='editor'
     ?'نقش ویراستار: نوشته‌های ارسالی را بررسی کن و در صورت نیاز برای اصلاح برگردان.'
     :'نقش مدیر: گردش بررسی و انتشار مقاله‌ها را مدیریت کن.';

 const sameStudioAccount=()=> (typeof GLBackend.currentUser!=='function'||GLBackend.currentUser()?.id===user.id)&&(typeof GLBackend.currentRole!=='function'||GLBackend.currentRole()===role);
 const studioNav=$('studioMobileNav');$('studioAdminLink').hidden=!reviewer;$('newArticle').disabled=false;listPanel.hidden=false;
 let view='dashboard',statsEpoch=0;
 function clearWriterStats(){statsEpoch++;$('studioAnalyticsStatus').textContent='';$('studioAnalyticsList').replaceChildren();}
 async function loadWriterStats(){const e=++statsEpoch,target=$('studioAnalyticsList'),status=$('studioAnalyticsStatus');target.replaceChildren();status.textContent='در حال بارگیری آمار…';try{const session=await client.auth.getSession();if(e!==statsEpoch)return;if(session.data?.session?.user?.id!==user.id||!session.data?.session?.access_token)throw Error('session');const r=await fetch('/api/vocabulary',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.data.session.access_token},body:JSON.stringify({action:'writer-stats'}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)});const result=await r.json();if(e!==statsEpoch||view!=='performance')return;if(!r.ok||!Array.isArray(result.data?.articles))throw Error('stats');for(const row of result.data.articles){const li=document.createElement('li'),title=document.createElement('strong'),meta=document.createElement('span');title.textContent=row.title;title.dir='auto';meta.textContent='رأی مفید: '+Number(row.helpful_count||0)+' · اعلام مطالعه: '+Number(row.read_count||0);li.append(title,meta);target.append(li);}status.textContent=target.children.length?'':'هنوز مقاله منتشرشده‌ای در این حساب وجود ندارد.';}catch{if(e===statsEpoch)status.textContent='آمار تعامل در دسترس نیست. فعال‌سازی سرویس یا نشست حساب را بررسی کن.';}}
 $('studioStatsRefresh').addEventListener('click',()=>void loadWriterStats());
 document.addEventListener('gl:auth-changed',()=>{clearWriterStats();if(sameStudioAccount())return;window.LexQuizEditor?.setArticle(null);clearTimeout(timer);if(dirty)keepRecovery();dirty=false;listPanel.hidden=true;editPanel.classList.add('hidden');studioNav.hidden=true;$('newArticle').disabled=true;location.reload();});
 const coverPreviews=[...document.querySelectorAll('[data-cover-for]')].map(card=>{
   const input=$(card.dataset.coverFor),button=card.querySelector('button'),note=card.querySelector('[role=status]'),frame=card.querySelector('.studio-cover-photo');
   let active=null,expiry=null;
   function url(){
     try{const parsed=new URL(input.value.trim());return parsed.protocol==='https:'&&!parsed.username&&!parsed.password?parsed.href:null;}
     catch{return null;}
   }
   function reset(){
     clearTimeout(expiry);active?.removeAttribute('src');active=null;frame.replaceChildren();frame.hidden=true;
     button.disabled=!url();note.textContent=input.value.trim()&&!url()?'برای پیش‌نمایش، نشانی HTTPS معتبر لازم است.':'';
   }
   function show(){
     const address=url();reset();if(!address)return;
     const img=document.createElement('img');active=img;button.disabled=true;
     img.alt='';img.referrerPolicy='no-referrer';img.decoding='async';
     note.textContent='در حال بارگیری تصویر…';
     const finish=ok=>{
       if(active!==img)return;clearTimeout(expiry);button.disabled=false;
       if(ok){frame.hidden=false;note.textContent='پیش‌نمایش آماده است.';}
       else{active=null;img.removeAttribute('src');frame.replaceChildren();frame.hidden=true;note.textContent='تصویر باز نشد. نشانی را بررسی یا دوباره امتحان کن.';}
     };
     img.addEventListener('load',()=>finish(true),{once:true});
     img.addEventListener('error',()=>finish(false),{once:true});
     expiry=setTimeout(()=>finish(false),8000);frame.append(img);img.src=address;
   }
   input.addEventListener('input',reset);button.addEventListener('click',show);return reset;
 });
 const clearCoverPreviews=()=>coverPreviews.forEach(reset=>reset());
 const reviewControls=[$('submitForReview'),$('submitFromWriting')];
 function syncReviewActions(){
   const visible=(reviewer||!current||current.author_id===user.id)&&!['in_review','archived'].includes(current?.status);
   for(const action of reviewControls){action.hidden=!visible;action.disabled=saving;}
   $('submitFromWriting').closest('.studio-review-shortcut').hidden=!visible;
 }
 function studioView(next){view=next;for(const b of document.querySelectorAll('[data-studio-view]'))b.setAttribute('aria-pressed',String(b.dataset.studioView===view));$('studioPerformance').hidden=view!=='performance';$('studioWorkSummary').hidden=view!=='dashboard'||!articlesLoaded;list.hidden=view==='performance';document.querySelector('.studio-filters').hidden=view==='performance';if(view==='performance')void loadWriterStats();else clearWriterStats();}
 document.querySelectorAll('[data-studio-view]').forEach(b=>b.addEventListener('click',()=>studioView(b.dataset.studioView)));
 studioView(view);
 const focusToggle=$('studioFocusMode');
 function setWritingFocus(on){
   document.body.classList.toggle('studio-focus-mode',on);
   focusToggle.setAttribute('aria-pressed',String(on));
 }
 focusToggle.onclick=()=>setWritingFocus(focusToggle.getAttribute('aria-pressed')!=='true');
 document.addEventListener('keydown',event=>{
   if(event.key!=='Escape'||event.defaultPrevented||!document.body.classList.contains('studio-focus-mode')||document.querySelector('dialog[open]'))return;
   event.preventDefault();setWritingFocus(false);focusToggle.focus({preventScroll:true});
 });
 function setEditorMode(open){setWritingFocus(false);document.body.classList.toggle('studio-editor-open',open);studioNav.hidden=open}
 function syncWritingLanguage(){
   const value=$('articleLocale').value,lang=['de','fa','en'].includes(value)?value:'de';
   $('articleBody').lang=lang;$('articleBody').dir=lang==='fa'?'rtl':'ltr';
   for(const id of ['articleTitle','articleExcerpt'])$(id).lang=lang;
 }
 $('articleLocale').addEventListener('change',syncWritingLanguage);
 function resetRevisionPanel(){
   const panel=$('revisionPanel');
   panel.classList.add('hidden');
   panel.textContent='';
 }
 function showList(){resetRevisionPanel();clearCoverPreviews();window.LexQuizEditor?.setArticle(null);clearTimeout(timer);setEditorMode(false);editPanel.classList.add('hidden');listPanel.classList.remove('hidden');loadList().catch(e=>say(e.message,true));scrollTo({top:0,behavior:'smooth'})}
 // Keep the full editorial workflow on desktop, but expose one meaningful section per mobile view.
 function setStudioTab(name,focus=false){
   if(name!=='write')setWritingFocus(false);
   for(const button of document.querySelectorAll('[data-studio-tab]')){
     const selected=button.dataset.studioTab===name;
     button.setAttribute('aria-selected',String(selected));button.tabIndex=selected?0:-1;
     if(focus&&selected)button.focus();
   }
   for(const section of document.querySelectorAll('[data-studio-section]'))section.classList.toggle('is-active',section.dataset.studioSection===name);
 }
 document.querySelectorAll('[data-studio-tab]').forEach((button,index,buttons)=>{
   button.addEventListener('click',()=>setStudioTab(button.dataset.studioTab));
   button.addEventListener('keydown',e=>{
     if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
     e.preventDefault();let next=index;
     if(e.key==='ArrowLeft')next=(index+1)%buttons.length;
     if(e.key==='ArrowRight')next=(index+buttons.length-1)%buttons.length;
     if(e.key==='Home')next=0;
     if(e.key==='End')next=buttons.length-1;
     setStudioTab(buttons[next].dataset.studioTab,true);
   });
 });function values(){const f=new FormData(form);return{id:f.get('id')||undefined,revision:Number(f.get('revision'))||baseRevision,slug:String(f.get('slug')||'').trim(),title:String(f.get('title')||'').trim(),excerpt:String(f.get('excerpt')||'').trim(),body_html:sanitize($('articleBody').innerHTML),category:String(f.get('category')||'General').trim()||'General',tags:String(f.get('tags')||'').split(',').map(x=>x.trim()).filter(Boolean).slice(0,5),locale:String(f.get('locale')||'de'),levels:[...$('articleLevels').selectedOptions].map(x=>x.value),skills:String(f.get('skills')||'').split(',').map(x=>x.trim()).filter(Boolean).slice(0,8),related_resource_ids:[...$('articleRelations').selectedOptions].map(x=>x.value).slice(0,8),author_name:String(f.get('author_name')||'').trim(),seo_title:String(f.get('seo_title')||'').trim(),focus_query:String(f.get('focus_query')||'').trim(),meta_description:String(f.get('meta_description')||'').trim(),canonical_url:String(f.get('canonical_url')||'').trim(),og_image_url:String(f.get('og_image_url')||'').trim(),cover_url:String(f.get('cover_url')||'').trim(),mobile_cover_url:String(f.get('mobile_cover_url')||'').trim(),cover_alt:String(f.get('cover_alt')||'').trim(),reviewer_feedback:String(f.get('reviewer_feedback')||''),status:current?.status||'draft',featured:Boolean($('articleFeatured').checked),author_id:current?.author_id||user.id}}
 function sanitize(source){const doc=new DOMParser().parseFromString(`<body>${source}</body>`,'text/html'),allowed=new Set(['P','H2','H3','H4','STRONG','B','EM','I','U','UL','OL','LI','BLOCKQUOTE','A','BR','HR','FIGURE','FIGCAPTION','IMG','TABLE','THEAD','TBODY','TR','TH','TD','CODE','PRE','DETAILS','SUMMARY']);function clean(node){let out='';for(const child of node.childNodes){if(child.nodeType===Node.TEXT_NODE){out+=child.textContent.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');continue}if(child.nodeType!==Node.ELEMENT_NODE)continue;const el=child;if(!allowed.has(el.tagName)){out+=clean(el);continue}const tag=el.tagName.toLowerCase();if(tag==='img'){const src=safeUrl(el.getAttribute('src'));if(src)out+=`<img src="${escape(src)}" alt="${escape(el.getAttribute('alt')||'')}" loading="lazy">`;continue}let attrs='';if(tag==='a'){const href=safeUrl(el.getAttribute('href'));if(href)attrs=` href="${escape(href)}" rel="noopener noreferrer"`}if(tag==='td'||tag==='th'){const span=Number(el.getAttribute('colspan'));if(span>1&&span<=8)attrs=` colspan="${span}"`}out+=`<${tag}${attrs}>${['BR','HR'].includes(el.tagName)?'':clean(el)+`</${tag}>`}` }return out}return clean(doc.body)}
 function safeUrl(v){try{const u=new URL(String(v).trim());return ['https:'].includes(u.protocol)?u.href:''}catch{return''}}
 const fa=n=>n.toLocaleString('fa-IR');
 const tidy=value=>value.trim().replace(/\s+/gu,' ');
 const normalized=value=>tidy(value).normalize('NFKC').toLowerCase().replace(/ي/g,'ی').replace(/ك/g,'ک').replace(/\u200c/g,' ');
 const tone=row=>row?.status==='archived'?'این مقاله در بایگانی است.':row?.published_at?'نسخهٔ عمومی قبلی تا تأیید انتشار به‌روزرسانی نمی‌شود.':row?.status==='in_review'?'مقاله برای بررسی فرستاده شده است.':'این نوشته هنوز منتشر نشده است.';
 let manualSlug=false,outlineSignature='';
 function wordCount(text,locale){
   if(typeof Intl.Segmenter==='function')return [...new Intl.Segmenter(locale,{granularity:'word'}).segment(text)].filter(x=>x.isWordLike).length;
   return (text.match(/[\p{L}\p{N}]+/gu)||[]).length;
 }
 function studioFocus(id){const target=$(id);if(!target)return;const section=target.closest('[data-studio-section]');if(section)setStudioTab(section.dataset.studioSection);target.focus()}
 function updateOutline(){
   const headings=[...$('articleBody').querySelectorAll('h2,h3,h4')];
   const signature=JSON.stringify(headings.map(h=>[h.tagName,tidy(h.textContent)]));
   if(outlineSignature===signature)return;
   outlineSignature=signature;
   $('studioOutlineCount').textContent=fa(headings.length);
   $('studioOutlineEmpty').hidden=Boolean(headings.length);
   $('studioOutlineItems').replaceChildren(...headings.map((heading,i)=>{
     const item=document.createElement('li'),button=document.createElement('button');
     item.dataset.depth=heading.tagName.slice(1);
     button.type='button';button.className='soft-btn';button.dir='auto';
     button.textContent=tidy(heading.textContent)||'عنوان‌بخش خالی';
     button.addEventListener('click',()=>{
       const target=$('articleBody').querySelectorAll('h2,h3,h4')[i];
       if(!target)return;
       const editable=$('articleBody').contentEditable==='true';
       if(editable){$('articleBody').focus({preventScroll:true});const range=document.createRange();range.selectNodeContents(target);range.collapse(true);const selection=getSelection();selection.removeAllRanges();selection.addRange(range);rememberSelection();}
       else {target.tabIndex=-1;target.focus({preventScroll:true});}
       target.scrollIntoView({block:'center'});
     });
     item.append(button);return item;
   }));
 }
 const seoPatches=[['useArticleTitle','articleTitle','seoTitle'],['useArticleExcerpt','articleExcerpt','metaDescription']];
 seoPatches.forEach(([button,source,target])=>{
   $(button).addEventListener('click',()=>{
     const field=$(target),suggestion=tidy($(source).value);
     // A short deliberate source can be copied; nothing is generated or overwritten.
     if(field.disabled||field.value.trim()||!suggestion||suggestion.length>field.maxLength)return;
     field.value=suggestion;field.dispatchEvent(new Event('input',{bubbles:true}));field.focus();
   });
 });
 function seo(){
   clearTimeout(seoTimer);
   seoTimer=setTimeout(()=>{
     const v=values(),doc=new DOMParser().parseFromString(v.body_html,'text/html'),checks=[];
     const add=(group,text,ok,field)=>checks.push({group,text,ok,field});
     const needed='ضروری برای انتشار',tips='پیشنهاد تحریریه';
     const count=wordCount(articleText(v.body_html),v.locale);
     const lastTitle=v.seo_title||v.title;
     const headingLevels=[...doc.querySelectorAll('h2,h3,h4')];
     const issue=validationIssue(v,'published');
     const validSlug=/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(v.slug);
     add(needed,'عنوان مقاله دست‌کم ۸ نویسه',v.title.length>=8,'articleTitle');
     add(needed,'ساختار نشانی با حروف لاتین کوچک، عدد و خط تیره',validSlug,'articleSlug');
     add(needed,'نام نمایشی دست‌کم ۲ نویسه',v.author_name.length>=2,'authorName');
     add(needed,'خلاصهٔ مقاله ثبت شده است',Boolean(v.excerpt),'articleExcerpt');
     add(needed,'متن مقاله دست‌کم ۲۰ نویسه',articleText(v.body_html).length>=20,'articleBody');
     add(needed,'توضیح متا ثبت شده است',Boolean(v.meta_description),'metaDescription');
     if(v.meta_description)add(tips,'توضیح متا دربارهٔ موضوع مقاله جزئیات کافی دارد (پیشنهاد: ۷۰ نویسه یا بیشتر)',v.meta_description.length>=70,'metaDescription');
     if(v.focus_query)add(tips,'عبارت هدف در عنوان یا متن پیدا شد؛ نیازی به تکرار آن نیست',normalized(v.title+' '+doc.body.textContent).includes(normalized(v.focus_query)),'focusQuery');
     if(count){
       if(headingLevels.length||count>=160)add(tips,'عنوان‌بخش‌ها خالی نیستند و سطح آن‌ها پله‌ای است',headingLevels.length>0&&headingLevels.every((h,i)=>h.textContent.trim()&&Number(h.tagName[1])<=(i?Number(headingLevels[i-1].tagName[1])+1:2)),'articleBody');
       if(doc.querySelector('img'))add(tips,'تصاویر متن توضیح جایگزین دارند',[...doc.querySelectorAll('img')].every(i=>i.alt.trim()),'articleBody');
     }
     if(v.cover_url)add(tips,'کاور نشانی HTTPS و توضیح جایگزین دارد',Boolean(safeUrl(v.cover_url)&&v.cover_alt),safeUrl(v.cover_url)?'coverAlt':'coverUrl');
     if(v.canonical_url){let same=false;try{same=new URL(v.canonical_url).origin===location.origin}catch{}add(tips,'نشانی canonical در همین دامنه است',same,'canonicalUrl');}
     $('writingInsights').textContent=fa(count)+' واژه · حدود '+fa(Math.ceil(count/200))+' دقیقه مطالعه';
     $('seoTitleCount').textContent=fa(v.seo_title.length)+' / ۷۰ نویسه';
     $('metaDescriptionCount').textContent=fa(v.meta_description.length)+' / ۱۸۰ نویسه';
     seoPatches.forEach(([button,source,target])=>{$(button).disabled=$(target).disabled||Boolean($(target).value.trim())||!tidy($(source).value)||tidy($(source).value).length>$(target).maxLength});
     $('seoSnippetTitle').textContent=lastTitle||'عنوان مقاله';
     $('seoSnippetUrl').textContent=location.origin+'/articles/'+(validSlug?v.slug:'article-slug');
     $('seoSnippetDescription').textContent=v.meta_description||v.excerpt||'توضیح متا هنوز ثبت نشده است.';
     $('seoOverview').textContent=issue?'مورد بعدی: '+issue[0]:'فیلدهای لازم تکمیل شده‌اند. این بررسی جایگزین بازبینی مقاله یا بررسی یکتایی نشانی نیست.';
     const oldFocus=$('seoChecks').contains(document.activeElement)?document.activeElement.dataset.checkKey:null;
     $('seoChecks').innerHTML=[needed,tips].map(group=>{const items=checks.filter(x=>x.group===group);return '<section class="seo-check-group"><h3>'+group+'</h3>'+(items.length?items.map((x,i)=>'<button class="seo-check '+(x.ok?'is-ok':'is-pending')+'" type="button" data-focus="'+x.field+'" data-check-key="'+(group===needed?'needed':'tip')+i+'"><span aria-hidden="true">'+(x.ok?'✓':'○')+'</span><span class="sr-only">'+(x.ok?'تکمیل: ':'بررسی شود: ')+'</span><span>'+escape(x.text)+'</span></button>').join(''):'<p>با کامل شدن نوشته، پیشنهادها اینجا دیده می‌شوند.</p>')+'</section>'}).join('');
     $('seoChecks').querySelectorAll('[data-focus]').forEach(button=>{button.addEventListener('click',()=>studioFocus(button.dataset.focus));if(button.dataset.checkKey===oldFocus)button.focus()});
     updateOutline();
     $('studioPublicationState').textContent=tone(current);
   },180);
 }
 const watched=[...form.querySelectorAll('input,textarea,select')].filter(el=>el.id!=='scheduleAt');
 watched.forEach(el=>el.addEventListener('input',()=>{
   dirty=true;$('saveState').textContent='تغییرات ذخیره‌نشده';
   if(el.id==='articleSlug')manualSlug=true;
   if(el.id==='articleTitle'&&!current&&!manualSlug)$('articleSlug').value=slugify(el.value);
   seo();scheduleAutosave();
 }));
 $('articleBody').addEventListener('input',()=>{dirty=true;$('saveState').textContent='تغییرات ذخیره‌نشده';seo();scheduleAutosave()});
 function slugify(x){return x.toLowerCase().replace(/ß/g,'ss').normalize('NFKD').replace(/\p{M}/gu,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,80).replace(/-$/,'')}
 // Session-only: no uploads or reviewer notes are kept here, only the user's editable draft.
 const recoveryFields={title:'articleTitle',excerpt:'articleExcerpt',slug:'articleSlug',category:'articleCategory',
   locale:'articleLocale',author_name:'authorName',seo_title:'seoTitle',focus_query:'focusQuery',
   meta_description:'metaDescription',canonical_url:'canonicalUrl',og_image_url:'ogImageUrl',
   cover_url:'coverUrl',mobile_cover_url:'mobileCoverUrl',cover_alt:'coverAlt'};
 let recovery=null, pauseAutosave=false;
 function recoveryKey(article=current){return 'lexipfad:studio-draft:'+user.id+':'+(article?.id||'new')}
 function removeRecovery(key){try{sessionStorage.removeItem(key)}catch {}}
 function readRecovery(){
   try{
     const entry=JSON.parse(sessionStorage.getItem(recoveryKey())||'null');
     if(!entry||!entry.values||typeof entry.time!=='number'||Date.now()-entry.time>43_200_000){removeRecovery(recoveryKey());return null}
     return entry;
   }catch{return null}
 }
 function keepRecovery(){
   if(recovery||!dirty||editPanel.classList.contains('hidden')||$('articleBody').contentEditable!=='true')return false;
   const source=values(),draft={};
   for(const key of [...Object.keys(recoveryFields),'tags','levels','skills','related_resource_ids','body_html','featured'])draft[key]=source[key];
   try{sessionStorage.setItem(recoveryKey(),JSON.stringify({time:Date.now(),revision:baseRevision,values:draft}));return true}catch{return false}
 }
 function updateRecovery(panelAllowed){
   pauseAutosave=false;
   recovery=panelAllowed?readRecovery():null;
   $('draftRecoveryPanel').hidden=!recovery;
   if(recovery)$('draftRecoveryMessage').textContent=recovery.revision===baseRevision
     ?'این پنجره یک نسخهٔ موقت از نوشتهٔ ذخیره‌نشده دارد.'
     :'پس از ثبت نسخهٔ موقت، نسخهٔ سرور تغییر کرده است. پس از بازگردانی، پیش از ذخیره نوشته را بررسی کن.';
 }
 $('restoreDraftCopy').onclick=()=>{
   if(!recovery||saving||$('articleBody').contentEditable!=='true')return;
   if(dirty&&!confirm('متن فعلی فرم جای خود را به نسخهٔ موقت می‌دهد. ادامه می‌دهی؟'))return;
   clearTimeout(timer);
   const v=recovery.values;pauseAutosave=true;
   for(const [key,id] of Object.entries(recoveryFields)){
     if(key==='slug'&&current?.published_at)continue;
     if(typeof v[key]==='string')$(id).value=v[key];
   }
   for(const [key,id] of [['tags','articleTags'],['skills','articleSkills']])if(Array.isArray(v[key]))$(id).value=v[key].join(', ');
   for(const [key,id] of [['levels','articleLevels'],['related_resource_ids','articleRelations']]){
     if(Array.isArray(v[key]))for(const option of $(id).options)option.selected=v[key].includes(option.value);
   }
   if(reviewer)$('articleFeatured').checked=v.featured===true;
   $('articleBody').innerHTML=sanitize(typeof v.body_html==='string'?v.body_html:'');clearCoverPreviews();syncWritingLanguage();
   recovery=null;manualSlug=Boolean($('articleSlug').value);$('draftRecoveryPanel').hidden=true;dirty=true;keepRecovery();
   $('saveState').textContent='نوشته بازگردانی شد؛ پس از بازبینی، دستی ذخیره کن.';
   setStudioTab('write');$('articleTitle').focus();seo();
 };
 $('discardDraftCopy').onclick=()=>{removeRecovery(recoveryKey());recovery=null;$('draftRecoveryPanel').hidden=true;$('articleTitle').focus()};
 function scheduleAutosave(){
   if(!dirty)return;
   keepRecovery();clearTimeout(timer);
   if(recovery||pauseAutosave)return;
   timer=setTimeout(()=>{if(dirty&&!editPanel.classList.contains('hidden')&&(current||values().title.length>=8))save(current?.status||'draft',true)},1800)
 }
 function focusIssue(id){
   studioFocus(id);
 }
 function articleText(markup){const doc=new DOMParser().parseFromString(markup,'text/html');for(const end of doc.querySelectorAll('p,h2,h3,h4,li,blockquote,br,hr,td,th,figcaption,pre'))end.after(' ');return tidy(doc.body.textContent||'')}
 function validationIssue(v,status){
   if(v.title.length<8)return ['عنوان مقاله باید حداقل ۸ نویسه داشته باشد.','articleTitle'];
   if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(v.slug))return ['نشانی را به شکل خوانا و با خط تیره بنویس.','articleSlug'];
   if(v.author_name.length<2)return ['نام نمایشی نویسنده را وارد کن.','authorName'];
   if(['in_review','published'].includes(status)){
     if(!v.excerpt)return ['خلاصه را پیش از ارسال مقاله کامل کن.','articleExcerpt'];
     if(articleText(v.body_html).length<20)return ['پیش از ارسال، متن مقاله را کامل کن.','articleBody'];
   }
   if(status==='published'&&!v.meta_description)return ['توضیح متا را پیش از انتشار وارد کن.','metaDescription'];
   return null;
 }
 async function save(status,automatic=false){if(saving||!sameStudioAccount())return false;if(recovery){if(!automatic){say('اول نسخهٔ موقت را بازگردانی یا حذف کن.',true);$('restoreDraftCopy').focus()}return false}const v=values(),savedVersion=JSON.stringify(v);const issue=validationIssue(v,status);if(issue){if(!automatic){say(issue[0],true);focusIssue(issue[1])}return false}const priorKey=recoveryKey();clearTimeout(timer);saving=true;syncReviewActions();$('saveState').textContent=automatic?'در حال ذخیرهٔ خودکار…':'در حال ذخیره…';const payload={slug:v.slug,title:v.title,excerpt:v.excerpt,body_html:v.body_html,category:v.category,tags:v.tags,locale:v.locale,levels:v.levels,skills:v.skills,related_resource_ids:v.related_resource_ids,author_name:v.author_name,seo_title:v.seo_title,focus_query:v.focus_query,meta_description:v.meta_description,canonical_url:v.canonical_url,og_image_url:v.og_image_url,cover_url:v.cover_url,mobile_cover_url:v.mobile_cover_url,cover_alt:v.cover_alt,reviewer_feedback:v.reviewer_feedback,status,author_id:v.author_id};if(reviewer)payload.featured=v.featured;try{let result;if(current){let q=client.from('articles').update(payload).eq('id',current.id).eq('revision',baseRevision).select('*').maybeSingle();const {data,error}=await q;if(error)throw error;if(!data)throw Error('این مقاله در دستگاه دیگری تغییر کرده است. نسخهٔ تازه را بارگیری کن تا نوشته‌ای بازنویسی نشود.');result=data}else{const {data,error}=await client.from('articles').insert({...payload,featured:false}).select('*').single();if(error)throw error;result=data;current=result}baseRevision=result.revision;$('articleForm').elements.id.value=result.id;$('articleForm').elements.revision.value=result.revision;$('revisionHistory').disabled=false;$('previewArticle').disabled=false;current={...result};syncQuiz();scheduleControls();seo();const afterSave=values();afterSave.status=v.status;afterSave.revision=v.revision;afterSave.id=v.id;dirty=JSON.stringify(afterSave)!==savedVersion;syncReviewActions();$('saveState').textContent=dirty?`نسخهٔ ${result.revision} ذخیره شد؛ تغییرات تازه مانده‌اند`:`ذخیره شد · نسخهٔ ${result.revision}`;removeRecovery(priorKey);pauseAutosave=false;if(dirty)scheduleAutosave();else removeRecovery(recoveryKey());say(status==='in_review'?'مقاله برای بررسی ارسال شد.':status==='published'?'مقاله منتشر شد.':'پیش‌نویس ذخیره شد.');loadList().catch(()=>{});return true}catch(e){$('saveState').textContent=keepRecovery()?'ذخیره ناموفق؛ نوشته در همین نشست حفظ می‌شود':'ذخیره ناموفق؛ پیش از خروج متنت را کپی کن';say(e.message||'ذخیره انجام نشد؛ اتصال و مجوز را بررسی کن.',true);return false}finally{saving=false;syncReviewActions()}}
 function openEditor(row){if(saving||!sameStudioAccount()||(!reviewer&&row&&row.author_id!==user.id))return;clearTimeout(timer);resetRevisionPanel();current=row?{...row}:null;manualSlug=Boolean(row);outlineSignature='';baseRevision=row?.revision||0;form.reset();form.elements.id.value=row?.id||'';form.elements.revision.value=row?.revision||'';for(const [key,id] of Object.entries({title:'articleTitle',excerpt:'articleExcerpt',slug:'articleSlug',category:'articleCategory',tags:'articleTags',locale:'articleLocale',skills:'articleSkills',author_name:'authorName',seo_title:'seoTitle',focus_query:'focusQuery',meta_description:'metaDescription',canonical_url:'canonicalUrl',og_image_url:'ogImageUrl',cover_url:'coverUrl',mobile_cover_url:'mobileCoverUrl',cover_alt:'coverAlt',reviewer_feedback:'reviewerFeedback'}))$(id).value=row?.[key]|| (key==='author_name'?(user.user_metadata?.full_name||user.email?.split('@')[0]||''):key==='category'?'Grammatik':'');for(const o of $('articleLevels').options)o.selected=(row?.levels||[]).includes(o.value);for(const o of $('articleRelations').options)o.selected=(row?.related_resource_ids||[]).includes(o.value);$('articleBody').innerHTML=sanitize(row?.body_html||'');selectionRange=null;activeImage=null;activeLink=null;$('editArticleImage').hidden=true;$('articleFeatured').checked=Boolean(row?.featured);$('featuredControl').classList.toggle('hidden',!reviewer);const canEdit=reviewer||!row||row?.author_id===user.id;form.querySelectorAll('input,textarea,select,[contenteditable]').forEach(x=>{if(x.id!=='reviewerFeedback')x.disabled=!canEdit});$('articleBody').contentEditable=String(canEdit);document.querySelectorAll('.rich-toolbar button').forEach(b=>b.disabled=!canEdit);setStudioTab('write');$('publishArticle').classList.toggle('hidden',!reviewer);$('requestChanges').classList.toggle('hidden',!reviewer||!row);$('archiveArticle').classList.toggle('hidden',!reviewer||!row);syncReviewActions();clearCoverPreviews();syncWritingLanguage();$('saveArticle').disabled=!canEdit;$('revisionHistory').disabled=!row;$('previewArticle').disabled=!row;listPanel.classList.add('hidden');editPanel.classList.remove('hidden');setEditorMode(true);dirty=false;updateRecovery(canEdit);syncQuiz();scheduleControls();$('saveState').textContent=row?`وضعیت: ${row.status} · نسخهٔ ${row.revision}`:'مقالهٔ جدید';seo();scrollTo({top:0,behavior:'smooth'})}
 function syncQuiz(){window.LexQuizEditor?.setArticle(current,{client,reviewer,allowed:sameStudioAccount,readyToApprove:()=>!dirty&&!saving&&!recovery});}
 function isScheduled(row){return Boolean(row?.scheduled_publish_at&&Date.parse(row.scheduled_publish_at)>Date.now()&&row.status!=='archived');}
 function visibleStatus(row){return isScheduled(row)?'scheduled':row.status;}
 function scheduleControls(){const pending=isScheduled(current),eligible=reviewer&&current?.status==='in_review'&&!current.published_at;$('studioSchedule').hidden=!(pending||eligible);$('scheduleAt').hidden=!eligible;$('scheduleAt').disabled=!eligible;$('scheduleAtLabel').hidden=!eligible;$('scheduleConfirm').hidden=!eligible;$('scheduleCancel').hidden=!(reviewer&&pending);$('scheduleInfo').textContent=pending?'تأییدشده برای انتشار در '+new Date(current.scheduled_publish_at).toLocaleString('fa-IR')+' (زمان محلی)':'ابتدا نسخه را برای بررسی ذخیره کن؛ سپس تاریخ نخستین انتشار را تعیین کن.';$('publishArticle').classList.toggle('hidden',!reviewer||pending);}
 function statusFa(s){return({scheduled:'تأییدشده · زمان‌بندی‌شده',draft:'پیش‌نویس',needs_changes:'نیازمند اصلاح',in_review:'در حال بررسی',published:'منتشرشده',archived:'بایگانی'})[s]||s}
 async function loadList(){let query=client.from('articles').select('id,slug,title,excerpt,author_id,author_name,status,revision,updated_at,published_at,scheduled_publish_at,reviewer_feedback,featured,levels,skills,locale,category,tags,related_resource_ids,body_html,seo_title,focus_query,meta_description,canonical_url,og_image_url,cover_url,mobile_cover_url,cover_alt');if(!reviewer)query=query.eq('author_id',user.id);const {data,error}=await query.order('updated_at',{ascending:false}).limit(100);if(error)throw error;if(!sameStudioAccount())return;rows=(data||[]).filter(row=>reviewer||row.author_id===user.id);articlesLoaded=true;renderList()}
 function renderSummary(){
  const target=$('studioWorkSummary');target.replaceChildren();target.hidden=!articlesLoaded||view!=='dashboard';
  if(!articlesLoaded)return;
  const counts=[['','همه'],['draft','پیش‌نویس'],['in_review','در انتظار بررسی'],['scheduled','زمان‌بندی‌شده'],['needs_changes','نیازمند اصلاح'],['published','منتشرشده'],['archived','بایگانی']];
  const heading=document.createElement('p');heading.className='muted';heading.textContent='خلاصه '+(reviewer?'مقالات قابل مدیریت':'مقالات من')+' · '+rows.length+' مورد بارگیری‌شده (حداکثر ۱۰۰)';target.append(heading);
  const items=document.createElement('div');items.className='studio-summary-items';
  for(const [state,label] of counts){const b=document.createElement('button');b.type='button';b.className='soft-btn';b.dataset.summaryStatus=state;b.setAttribute('aria-pressed',String($('studioStatus').value===state));b.textContent=label+' · '+rows.filter(row=>!state||visibleStatus(row)===state).length;b.addEventListener('click',()=>{$('studioStatus').value=state;renderList();target.querySelectorAll('button')[counts.findIndex(pair=>pair[0]===state)]?.focus();});items.append(b);}
  target.append(items);
  const published=rows.filter(row=>visibleStatus(row)==='published').length,review=rows.filter(row=>row.status==='in_review').length;
  $('studioPerformanceText').textContent='از '+rows.length+' مقاله بارگیری‌شده: '+published+' منتشرشده، '+review+' در انتظار بررسی.';
 }
 function renderList(){renderSummary();const q=$('studioSearch').value.trim().toLowerCase(),st=$('studioStatus').value;const items=rows.filter(a=>(!st||visibleStatus(a)===st)&&(!q||`${a.title} ${a.status} ${a.author_name}`.toLowerCase().includes(q)));list.innerHTML=items.length?items.map(a=>`<article class="neo-card studio-article-row"><div><p class="article-card-meta">${escape(statusFa(visibleStatus(a)))} · نسخه ${a.revision} · ${escape(a.author_name)}</p><h2>${escape(a.title)}</h2><p>${escape(a.excerpt)}</p><small>${escape(new Date(a.updated_at).toLocaleString())}</small></div><div class="admin-actions"><button class="small-btn" data-edit-id="${escape(a.id)}">${a.author_id===user.id||reviewer?'باز کردن':'مشاهده'}</button>${a.status==='published'&&a.published_at&&!isScheduled(a)?`<a class="small-btn" href="/articles/${encodeURIComponent(a.slug)}" target="_blank" rel="noopener">صفحهٔ عمومی</a>`:''}</div>${a.reviewer_feedback?`<p class="review-feedback">بازخورد: ${escape(a.reviewer_feedback)}</p>`:''}</article>`).join(''):'<div class="neo-card empty-state"><h2>مقاله‌ای نیست</h2><p>یک پیش‌نویس تازه بساز یا فیلترها را تغییر بده.</p></div>';list.querySelectorAll('[data-edit-id]').forEach(b=>b.onclick=()=>openEditor(rows.find(r=>r.id===b.dataset.editId)))}
 async function scheduleAction(cancel=false){
  if(!reviewer||!current||saving||!sameStudioAccount())return;
  if(dirty||recovery){say('ابتدا تغییرات را ذخیره یا نسخه بازیابی را تعیین تکلیف کن.',true);return;}
  if(cancel&&!confirm('زمان‌بندی لغو و مقاله برای اصلاح بازگردد؟'))return;
  const at=new Date($('scheduleAt').value);
  if(!cancel&&(!Number.isFinite(+at)||+at<Date.now()+60000||+at>Date.now()+365*86400000)){say('زمان انتشار باید حداقل یک دقیقه و حداکثر یک سال در آینده باشد.',true);return;}
  if(!cancel){const issue=validationIssue(values(),'published');if(issue){say(issue[0],true);focusIssue(issue[1]);return;}}
  const id=current.id,revision=current.revision;clearTimeout(timer);saving=true;$('scheduleConfirm').disabled=true;$('scheduleCancel').disabled=true;
  try{
   const {data,error}=await client.rpc(cancel?'lex_cancel_article_schedule':'lex_schedule_article',{p_article:id,p_revision:revision,...(cancel?{}:{p_at:at.toISOString()})});
   if(!sameStudioAccount())return;
   if(error||data?.ok!==true)throw Error('زمان‌بندی انجام نشد؛ وضعیت نسخه و مجوز را بررسی کن.');
   await loadList();const row=rows.find(x=>x.id===id);saving=false;if(row)openEditor(row);else showList();
   say(cancel?'زمان‌بندی لغو شد.':'نسخه تأیید شد و در زمان تعیین‌شده عمومی می‌شود.');
  }catch(e){say(e.message||'عملیات انجام نشد.',true);}
  finally{saving=false;$('scheduleConfirm').disabled=false;$('scheduleCancel').disabled=false;}
 }
 $('scheduleConfirm').onclick=()=>void scheduleAction();$('scheduleCancel').onclick=()=>void scheduleAction(true);
 function canLeaveEditor(){
   if(saving||window.LexQuizEditor?.busy())return false;
   if(window.LexQuizEditor?.dirty()&&!confirm('تغییرات ذخیره‌نشده آزمون کنار گذاشته شود؟'))return false;
   if(!dirty)return true;
   return confirm(keepRecovery()
     ? 'تغییرات ذخیره‌نشده در همین پنجره برای بازگردانی نگه داشته می‌شود. از این نوشته خارج شویم؟'
     : 'ذخیرهٔ موقت در این مرورگر در دسترس نیست. بدون ذخیره از نوشته خارج شویم؟');
 }
 const startArticle=()=>{if(canLeaveEditor())openEditor(null)};
 $('newArticle').onclick=startArticle;document.querySelector('[data-studio-new]').onclick=startArticle;
 const leaveEditor=()=>{if(canLeaveEditor()){dirty=false;showList()}};document.querySelector('[data-studio-list]').onclick=leaveEditor;$('backToList').onclick=leaveEditor;$('studioSearch').addEventListener('input',renderList);$('studioStatus').addEventListener('change',renderList);form.addEventListener('submit',e=>{e.preventDefault();save(current?.status||'draft')});for(const action of reviewControls)action.onclick=async()=>{if(action.hidden||action.disabled)return;if(await save('in_review')&&[action,document.body].includes(document.activeElement))$('saveState').focus({preventScroll:true});};$('publishArticle').onclick=async()=>{const feedback=prompt('یادداشت ویراستار (اختیاری):',current?.reviewer_feedback||'');if(feedback===null)return;const issue=validationIssue(values(),'published');if(issue){say(issue[0],true);focusIssue(issue[1]);return}form.elements.reviewer_feedback.value=feedback;if(current?.status==='published'){if(!await save('in_review'))return}await save('published')};$('archiveArticle').onclick=async()=>{if(!current||window.LexQuizEditor?.busy()||!confirm('این مقاله بایگانی شود؟'))return;if(window.LexQuizEditor?.dirty()&&!confirm('تغییرات ذخیره‌نشده آزمون کنار گذاشته شود؟'))return;if(await save('archived'))showList()};
 // Mobile-first article interactions; all inserted content passes through the existing allow-list on save.
 let selectionRange=null,mediaMode='link',activeImage=null,activeLink=null,linkMode='external';
 const editor=$('articleBody'),toolbar=document.querySelector('.rich-toolbar'),dialog=$('editorMediaDialog'),tableDialog=$('editorTableDialog'),studyDialog=$('studyBlockDialog');
 const tools=[...toolbar.querySelectorAll('button')],availableTools=()=>tools.filter(button=>!button.disabled&&!button.hidden);
 function toolbarFocus(preferred){
   const available=availableTools(),target=available.includes(preferred)?preferred:available[0];
   for(const button of tools)button.tabIndex=button===target?0:-1;
 }
 toolbarFocus();
 toolbar.addEventListener('focusin',event=>toolbarFocus(event.target));
 toolbar.addEventListener('keydown',event=>{
   if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
   const available=availableTools(),index=available.indexOf(event.target);
   if(index<0)return;
   event.preventDefault();
   const rtl=getComputedStyle(toolbar).direction==='rtl';
   const step=(event.key==='ArrowLeft'?1:-1)*(rtl?1:-1);
   const target=event.key==='Home'?available[0]:event.key==='End'?available.at(-1):available[(index+step+available.length)%available.length];
   target.focus();
 });
 const buttonsChanged=new MutationObserver(()=>toolbarFocus(tools.find(button=>button.tabIndex===0)));
 for(const button of tools)buttonsChanged.observe(button,{attributes:true,attributeFilter:['hidden','disabled']});
 const rememberSelection=()=>{
   const selection=window.getSelection();
   if(selection?.rangeCount&&editor.contains(selection.anchorNode))selectionRange=selection.getRangeAt(0).cloneRange();
 };
 document.addEventListener('selectionchange',rememberSelection);
 toolbar.addEventListener('mousedown',e=>{if(e.target.closest('button'))e.preventDefault()});
 function restoreSelection(){
   editor.focus();
   if(selectionRange&&document.contains(selectionRange.startContainer)&&editor.contains(selectionRange.startContainer)){
     const selection=window.getSelection();selection.removeAllRanges();selection.addRange(selectionRange);
   }
 }
 function markEdited(){dirty=true;$('saveState').textContent='تغییرات ذخیره‌نشده';rememberSelection();seo();scheduleAutosave()}
 toolbar.addEventListener('click',e=>{
   const b=e.target.closest('button');if(!b||b.disabled||(!b.dataset.command&&!b.dataset.block))return;
   restoreSelection();
   if(b.dataset.block)document.execCommand('formatBlock',false,b.dataset.block);
   else document.execCommand(b.dataset.command,false,b.dataset.value||null);
   markEdited();
 });
 $('insertDivider').onclick=()=>{restoreSelection();document.execCommand('insertHTML',false,'<hr>');markEdited()};
 // The publishing renderer already accepts semantic tables; keep input bounds modest for mobile.
 $('addArticleTable').onclick=()=>{if(editor.contentEditable!=='true')return;rememberSelection();tableDialog.showModal()};
 $('tableCancel').onclick=()=>tableDialog.close();
 $('editorTableForm').addEventListener('submit',e=>{
   e.preventDefault();const cols=Math.min(4,Math.max(2,Number($('tableColumns').value)||2)),rows=Math.min(6,Math.max(2,Number($('tableRows').value)||2));
   const head='<thead><tr>'+Array(cols).fill('<th>عنوان ستون</th>').join('')+'</tr></thead>';
   const body='<tbody>'+Array(rows).fill('<tr>'+Array(cols).fill('<td>متن</td>').join('')+'</tr>').join('')+'</tbody>';
   tableDialog.close();restoreSelection();document.execCommand('insertHTML',false,`<table>${head}${body}</table><p><br></p>`);markEdited();
 });
 // A semantic disclosure survives existing revision storage and the server allow-list.
 $('addStudyBlock').onclick=()=>{if(editor.contentEditable!=='true')return;rememberSelection();$('studyBlockForm').reset();$('studyBlockError').textContent='';studyDialog.showModal();$('studyBlockQuestion').focus();};
 $('studyBlockCancel').onclick=()=>studyDialog.close();
 $('studyBlockForm').addEventListener('submit',e=>{
   e.preventDefault();if(editor.contentEditable!=='true')return;
   const question=$('studyBlockQuestion').value.trim(),answer=$('studyBlockAnswer').value.trim(),type=$('studyBlockType').value;
   if(!question||!answer||question.length>600||answer.length>1200||!['exercise','glossary','practice'].includes(type)){$('studyBlockError').textContent='پرسش و پاسخ معتبر وارد کن.';return;}
   const q=escape(question).replace(/\r?\n/g,'<br>'),a=escape(answer).replace(/\r?\n/g,'<br>');
   // Insert at the end of the selected top-level block to avoid malformed nested paragraphs.
   const before=selectionRange?.startContainer;let block=before?.nodeType===Node.ELEMENT_NODE?before:before?.parentElement;
   while(block&&block!==editor&&block.parentElement!==editor)block=block.parentElement;
   const fragment=document.createRange().createContextualFragment(type==='glossary'?'<p><strong>'+q+'</strong> — '+a+'</p>':'<details><summary>'+q+'</summary><p>'+a+'</p></details>');
   const tail=document.createElement('p');tail.append(document.createElement('br'));fragment.append(tail);
   studyDialog.close();if(block&&block!==editor&&block.parentElement===editor)block.after(fragment);else editor.append(fragment);
   editor.focus();const range=document.createRange();range.selectNodeContents(tail);range.collapse(true);const selection=getSelection();selection.removeAllRanges();selection.addRange(range);markEdited();
 });
 // Explicitly clean pasted HTML before it enters the live editable DOM.
 editor.addEventListener('paste',e=>{
   const html=e.clipboardData?.getData('text/html');if(!html)return;
   e.preventDefault();document.execCommand('insertHTML',false,sanitize(html));markEdited();
 });
 editor.addEventListener('click',e=>{
   const node=e.target.closest('img,a');
   activeImage=node?.tagName==='IMG'?node:null;
   activeLink=node?.tagName==='A'?node:null;
   $('editArticleImage').hidden=!activeImage;
   rememberSelection();
 });
 function chooseLinkMode(value){
   linkMode=value;
   $('linkInternal').setAttribute('aria-pressed',String(value==='internal'));
   $('linkExternal').setAttribute('aria-pressed',String(value==='external'));
   $('internalSearchWrap').hidden=value!=='internal';$('internalResults').hidden=value!=='internal';
   if(value==='internal')renderLinkChoices();
 }
 function renderLinkChoices(){
   const query=$('internalSearch').value.trim().toLocaleLowerCase(),container=$('internalResults');
   const items=linkCandidates.filter(x=>!query||x.title.toLocaleLowerCase().includes(query)).slice(0,15);
   container.replaceChildren();
   if(!items.length){const p=document.createElement('p');p.className='muted';p.textContent='مورد منتشرشده‌ای با این عنوان پیدا نشد.';container.append(p);return}
   for(const item of items){const b=document.createElement('button');b.type='button';b.setAttribute('role','option');b.className='link-search-option';
     const name=document.createElement('strong');name.textContent=item.title;
     const type=document.createElement('small');type.textContent=item.type;b.append(name,type);
     b.addEventListener('click',()=>{$('mediaUrl').value=item.url;if(!$('mediaText').value.trim())$('mediaText').value=item.title;container.querySelectorAll('button').forEach(x=>x.setAttribute('aria-selected','false'));b.setAttribute('aria-selected','true')});
     container.append(b);
   }
 }
 async function loadPublishedLinkChoices(){
   if(articlesLoaded)return;articlesLoaded=true;
   const {data,error}=await client.from('published_articles').select('slug,title').limit(100);
   if(error){articlesLoaded=false;return}
   linkCandidates.push(...(data||[]).filter(a=>a.slug&&a.title).map(a=>({type:'مقاله',title:a.title,url:new URL(`/articles/${encodeURIComponent(a.slug)}`,location.origin).href})));
   if(dialog.open&&mediaMode==='link')renderLinkChoices();
 }
 $('linkInternal').addEventListener('click',()=>chooseLinkMode('internal'));
 $('linkExternal').addEventListener('click',()=>chooseLinkMode('external'));
 $('internalSearch').addEventListener('input',renderLinkChoices);
 function openMedia(mode,editImage=false){
   if(editor.contentEditable!=='true')return;
   rememberSelection();mediaMode=mode;
   if(!editImage&&mode==='image')activeImage=null;
   const editing=mode==='image'?Boolean(activeImage):Boolean(activeLink);
   $('mediaDialogTitle').textContent=mode==='image'?(editing?'ویرایش تصویر':'افزودن تصویر'):(editing?'ویرایش پیوند':'افزودن پیوند');
   $('mediaUrlLabel').textContent=mode==='image'?'آدرس عمومی تصویر (HTTPS)':'نشانی HTTPS';
   $('mediaTextLabel').textContent=mode==='image'?'توضیح تصویر (Alt Text)':'متن پیوند';
   $('mediaUrl').value=(mode==='image'&&activeImage?activeImage.getAttribute('src'):mode==='link'&&activeLink?activeLink.getAttribute('href'):'')||'';
   $('mediaText').value=(mode==='image'&&activeImage?activeImage.getAttribute('alt'):mode==='link'&&activeLink?activeLink.textContent:window.getSelection()?.toString().slice(0,240))||'';
   $('mediaText').required=mode==='image';
   $('imageCaptionWrap').hidden=mode!=='image';
   $('imageCaption').value=activeImage?.closest('figure')?.querySelector('figcaption')?.textContent||'';
   $('linkPicker').hidden=mode!=='link';$('mediaRemoveLink').hidden=mode!=='link'||!activeLink;
   $('mediaDialogHelp').textContent=mode==='image'?'برای تصویر آموزشی Alt معنی‌دار بنویس. تصویر باید در نشانی عمومی پایدار HTTPS قرار داشته باشد.':'متن پیوند توصیفی باشد. برای محتوای داخل کتابخانه از جست‌وجوی داخلی استفاده کن.';
   $('mediaApply').textContent=editing?'ثبت تغییرات':'درج در متن';
   $('internalSearch').value='';chooseLinkMode('external');
   dialog.showModal();$('mediaUrl').focus();
   if(mode==='link')loadPublishedLinkChoices().catch(()=>{});
 }
 $('addArticleLink').onclick=()=>openMedia('link');
 $('addArticleImage').onclick=()=>openMedia('image');
 $('editArticleImage').onclick=()=>openMedia('image',true);
 $('mediaCancel').onclick=()=>dialog.close();
 $('mediaRemoveLink').onclick=()=>{
   if(!activeLink)return;const node=activeLink;
   node.replaceWith(document.createTextNode(node.textContent||''));activeLink=null;dialog.close();markEdited();
 };
 $('editorMediaForm').addEventListener('submit',e=>{
   e.preventDefault();const url=safeUrl($('mediaUrl').value.trim()),label=$('mediaText').value.trim();
   if(!url){$('mediaUrl').setCustomValidity('آدرس HTTPS معتبر لازم است');$('mediaUrl').reportValidity();return}
   $('mediaUrl').setCustomValidity('');if(mediaMode==='image'&&!label){$('mediaText').setCustomValidity('Alt Text لازم است');$('mediaText').reportValidity();return}
   $('mediaText').setCustomValidity('');dialog.close();
   if(mediaMode==='image'){
     const caption=$('imageCaption').value.trim();
     if(activeImage){activeImage.src=url;activeImage.alt=label;
       let fig=activeImage.closest('figure'),fc=fig?.querySelector('figcaption');
       if(!fig){fig=document.createElement('figure');activeImage.replaceWith(fig);fig.append(activeImage)}
       if(caption){if(!fc){fc=document.createElement('figcaption');fig.append(fc)}fc.textContent=caption}else fc?.remove();
     }else{restoreSelection();const markup=`<figure><img src="${escape(url)}" alt="${escape(label)}" loading="lazy">${caption?`<figcaption>${escape(caption)}</figcaption>`:''}</figure><p><br></p>`;
       document.execCommand('insertHTML',false,markup)}
   }else if(activeLink){activeLink.href=url;activeLink.textContent=label||activeLink.textContent||url;
   }else{restoreSelection();const selected=window.getSelection()?.toString().trim();document.execCommand('insertHTML',false,`<a href="${escape(url)}" rel="noopener noreferrer">${escape(label||selected||url)}</a>`)}
   markEdited();
 });
 $('mediaUrl').addEventListener('input',()=>{$('mediaUrl').setCustomValidity('')});
 $('mediaText').addEventListener('input',()=>{$('mediaText').setCustomValidity('')});
 $('requestChanges').onclick=async()=>{const feedback=prompt('اصلاحات لازم را مشخص کن:');if(feedback===null||!feedback.trim())return;form.elements.reviewer_feedback.value=feedback.trim();await save('needs_changes')};$('previewArticle').onclick=async()=>{if(!current)return;const preview=window.open('about:blank','_blank');if(!preview)return;preview.opener=null;if(dirty&&!await save(current.status||'draft')){preview.close();return}preview.location.href=`article-preview.html?id=${encodeURIComponent(current.id)}`};$('revisionHistory').onclick=async()=>{if(!current)return;const opened=current,panel=$('revisionPanel');panel.classList.remove('hidden');panel.innerHTML='<p>در حال بارگیری نسخه‌ها…</p>';const {data,error}=await client.from('article_revisions').select('revision,edited_by,created_at,snapshot').eq('article_id',opened.id).order('revision',{ascending:false}).limit(20);if(current?.id!==opened.id||panel.classList.contains('hidden')||!sameStudioAccount())return;if(error){panel.innerHTML=`<p>${escape(error.message)}</p>`;return}panel.innerHTML=data?.length?data.map(r=>`<div class="revision-row"><span>نسخهٔ ${r.revision} · ${escape(new Date(r.created_at).toLocaleString())}</span><button type="button" class="small-btn" data-restore-revision="${r.revision}">بازیابی</button></div>`).join(''):'<p>نسخه‌ای ثبت نشده است.</p>';panel.querySelectorAll('[data-restore-revision]').forEach(b=>b.onclick=()=>{const snap=data.find(x=>x.revision===Number(b.dataset.restoreRevision))?.snapshot;if(!snap)return;for(const [k,id] of Object.entries({title:'articleTitle',excerpt:'articleExcerpt',slug:'articleSlug',category:'articleCategory',tags:'articleTags',locale:'articleLocale',author_name:'authorName',seo_title:'seoTitle',focus_query:'focusQuery',meta_description:'metaDescription',canonical_url:'canonicalUrl',og_image_url:'ogImageUrl',cover_url:'coverUrl',mobile_cover_url:'mobileCoverUrl',cover_alt:'coverAlt'}))if(snap[k]!=null)$(id).value=snap[k];$('articleSkills').value=(snap.skills||[]).join(', ');$('articleTags').value=(snap.tags||[]).join(', ');for(const o of $('articleLevels').options)o.selected=(snap.levels||[]).includes(o.value);for(const o of $('articleRelations').options)o.selected=(snap.related_resource_ids||[]).includes(o.value);$('articleBody').innerHTML=sanitize(snap.body_html||'');manualSlug=true;dirty=true;$('saveState').textContent=`نسخهٔ ${snap.revision||b.dataset.restoreRevision} بازیابی شد؛ ذخیره لازم است.`;seo()})};
 if(window.visualViewport){const syncViewport=()=>{const inset=Math.max(0,window.innerHeight-window.visualViewport.height-window.visualViewport.offsetTop);document.documentElement.style.setProperty('--studio-keyboard-inset',`${Math.round(inset)}px`);document.body.classList.toggle('studio-keyboard-open',inset>120)};window.visualViewport.addEventListener('resize',syncViewport);window.visualViewport.addEventListener('scroll',syncViewport);syncViewport()}
 setEditorMode(false);window.addEventListener('pagehide',keepRecovery);window.addEventListener('beforeunload',e=>{if(dirty||window.LexQuizEditor?.dirty()){if(dirty)keepRecovery();e.preventDefault();e.returnValue=''}});try{await loadList()}catch(e){say(e.message||'فهرست بارگیری نشد.',true)}
});
