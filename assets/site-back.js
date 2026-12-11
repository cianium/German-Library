/* A site-owned Back action never sends the learner to another origin.
   It leaves Android/browser Back untouched on the first site entry. */
(()=>{
 'use strict';
 const home='/index.html';
 const fallbackKey='lex-back-fallback-v1';
 const returned=(()=>{
   try{
     if(sessionStorage.getItem(fallbackKey)!==location.pathname)return false;
     sessionStorage.removeItem(fallbackKey);return true;
   }catch{return false;}
 })();
 const paths=new Set(['/',home,'/about.html','/privacy.html','/terms.html','/books.html','/learn.html','/levels.html',
  '/level.html','/roadmap.html','/media.html','/resources.html','/resource.html','/course.html','/special.html',
  '/reader.html','/practice.html','/placement.html','/articles','/profile.html','/login.html','/signup.html',
  '/author-request.html','/admin.html','/article-studio.html']);
 const staff=new Set(['/admin.html','/article-studio.html','/article-preview.html']);
 function candidate(raw){
   try{
     if(!raw)return null;
     const u=new URL(raw,location.href);
     if(u.origin!==location.origin||u.username||u.password||u.href===location.href)return null;
     if(!paths.has(u.pathname)&&!/^\/articles\/[A-Za-z0-9_%.-]{1,160}$/.test(u.pathname))return null;
     // Keep transient sign-in, invitation and recovery URLs out of generic navigation.
     if(u.hash&&['/login.html','/signup.html','/author-request.html'].includes(u.pathname))return null;
     if(u.pathname===location.pathname&&u.search===location.search)return null;
     return u;
   }catch{return null;}
 }
 function ensureBack(){
   if(['/',home,'/404.html'].includes(location.pathname)||document.querySelector('[data-lex-back]'))return;
   const main=document.querySelector('main');
   if(!main||location.pathname==='/placement.html')return;
   const anchor=document.createElement('a');
   anchor.className='soft-btn lex-page-back';
   anchor.dataset.lexBack='';
   anchor.href=staff.has(location.pathname)?'/admin.html':home;
   if(location.pathname==='/admin.html')anchor.href=home;
   anchor.textContent=window.LexLocale?.t('بازگشت','Zurück')||'بازگشت';
   main.prepend(anchor);
 }
 document.addEventListener('click',event=>{
   const link=event.target.closest?.('a[data-lex-back]');
   if(!link||event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
   const nav=window.navigation;
   try{
     const index=nav?.currentEntry?.index;
     const entry=index>0?nav.entries()[index-1]:null;
     if(entry?.key&&candidate(entry.url)){
       event.preventDefault();nav.traverseTo(entry.key).finished.catch(()=>location.replace(link.href));return;
     }
   }catch{ /* progressive fallback for browsers without traversable entries */ }
   // An exact same-site referrer is useful on browsers without Navigation API.
   // Never call bare history.back() based on history.length or referrer alone.
   const from=!returned&&!nav?.entries?candidate(document.referrer):null;
   const target=from?.href||link.href;
   if(target){
     event.preventDefault();
     if(from){try{sessionStorage.setItem(fallbackKey,from.pathname);}catch{}}
     location.replace(target);
   }
 });
 ensureBack();
})();
