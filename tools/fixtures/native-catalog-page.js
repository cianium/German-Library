(()=>{
 'use strict';
 const $=id=>document.getElementById(id);
 const {t}=window.LexLocale,list=$('catalog-list'),status=$('catalog-status'),more=$('catalog-next');
 const reading=$('catalog-reading'),heading=$('reading-title'),body=$('reading-body');
 const category=$('catalog-category');
 let cursor=null, version=0, feedVersion=0, opened=null, pending=false, loadFailed=false, leaving=false;
 const slugPattern=/^[a-z0-9][a-z0-9-]{0,79}$/;
 const filePattern=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
 async function get(url){
   const response=await fetch(url,{cache:'no-store',credentials:'same-origin',redirect:'error',signal:AbortSignal.timeout(10000)});
   if(!response.ok)throw Error('Catalog request unavailable.');
   return response.json();
 }
 function close(restore=false){
   version+=1;
   heading.textContent='';body.textContent='';reading.hidden=true;
   if(restore&&opened?.isConnected)opened.focus();
   opened=null;
 }
 function make(tag,text,className){
   const element=document.createElement(tag);element.textContent=text;
   if(className)element.className=className;
   return element;
 }
 function card(item){
   if(!slugPattern.test(item.slug))throw Error('Unexpected catalog item.');
   const li=make('li','','neo-card page-card'),title=make('h3',item.title);
   title.dir='auto';li.append(title);
   const group=[...category.options].find(option=>option.value===item.category);
   if(group&&group.value!=='uncategorized')li.append(make('p',group.textContent,'muted'));

   li.append(make('p',item.visibility==='public'?t('نمونهٔ عمومی','Freie Probe'):
     item.visibility==='free'?t('حساب رایگان','Kostenloses Konto'):t('هدیه یا اشتراک','Geschenk oder Abo')));
   if(!item.accessible){
     li.append(make('p',t('فعلاً به این متن دسترسی نداری.','Dieser Text ist noch gesperrt.')));
     return li;
   }
   const actions=make('div','','native-library-actions'),button=make('button',t('خواندن','Lesen'),'primary-btn');
   button.type='button';
   button.setAttribute('aria-label',t('خواندن: ','Lesen: ')+item.title);
   button.onclick=async()=>{
     close();
     const requestVersion=version;
     opened=button;
     status.textContent=t('در حال باز کردن متن…','Text lädt …');
     try{
       const result=await get('/api/native/readings/'+item.slug);
       if(requestVersion!==version)return;
       heading.textContent=result.reading.title;body.textContent=result.reading.body;reading.hidden=false;
       status.textContent='';heading.focus();
     }catch{
       if(requestVersion===version)status.textContent=t('متن باز نشد. اگر دسترسی تغییر کرده، صفحه را تازه کن.','Text nicht verfügbar. Lade die Seite neu, wenn sich dein Zugang geändert hat.');
     }
   };
   actions.append(button);
   for(const {format,id} of item.downloads){
     if(!['pdf','epub'].includes(format)||!filePattern.test(id))continue;
     const link=make('a',format.toUpperCase(),'soft-btn');
     link.href='/api/native/downloads/'+id;
     link.setAttribute('aria-label',t('دانلود ','Laden: ')+format.toUpperCase()+' · '+item.title);
     actions.append(link);
   }
   li.append(actions);
   return li;
 }
 async function load(){
   if(pending||leaving)return;
   pending=true;more.disabled=true;
   status.textContent=t('در حال دریافت فهرست…','Liste lädt …');
   const previousCount=list.children.length,requestVersion=++feedVersion;
   try{
     const selection=category.value?'/category/'+encodeURIComponent(category.value):'';
     const result=await get('/api/native/catalog'+selection+(cursor?'/'+cursor:''));
     if(leaving||requestVersion!==feedVersion)return;
     if(result.next!==null&&!slugPattern.test(result.next))throw Error('Unexpected page.');
     list.append(...result.items.map(card));cursor=result.next;loadFailed=false;
     status.textContent=list.children.length?t(list.children.length+' متن در فهرست',list.children.length+' Texte in der Liste'):t('هنوز متنی منتشر نشده.','Noch keine Texte.');
     if(previousCount&&list.children[previousCount]){
       const title=list.children[previousCount].querySelector('h3');title.tabIndex=-1;title.focus();
     }
   }catch{
     if(requestVersion!==feedVersion||leaving)return;
     loadFailed=true;status.textContent=t('فهرست دریافت نشد. دوباره امتحان کن.','Liste nicht verfügbar. Versuche es noch einmal.');
   }finally{
     if(requestVersion===feedVersion&&!leaving){
       more.textContent=loadFailed?t('تلاش دوباره','Erneut versuchen'):t('نمایش بیشتر','Mehr zeigen');
       more.hidden=!cursor&&!loadFailed;more.disabled=false;pending=false;
     }
   }
 }
 category.onchange=()=>{feedVersion+=1;close();list.replaceChildren();more.hidden=true;cursor=null;pending=false;void load();};
 more.onclick=load;$('reading-close').onclick=()=>close(true);
 reading.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();close(true);}});
 window.addEventListener('pagehide',()=>{leaving=true;close();list.replaceChildren();});
 window.addEventListener('pageshow',event=>{if(event.persisted)location.reload();});
 void load();
})();
