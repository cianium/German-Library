/* Locale preference is local to this browser. Stored values are only de or fa. */
(()=>{
 'use strict';
 const key='lexipfad_language';
 const cookie=()=>{try{return document.cookie.split(';').map(v=>v.trim()).find(v=>v.startsWith(key+'='))?.split('=')[1];}catch{return null;}};
 const saved=()=>{try{return localStorage.getItem(key);}catch{return null;}};
 const path=location.pathname.split('/').pop()||'index.html';
 const next=new URLSearchParams(location.search).get('next')||'';
 const staff=['admin.html','article-studio.html','article-preview.html'].includes(path)||
   (['login.html','signup.html'].includes(path)&&/^\/?(?:admin|super-admin|article-studio|article-preview)\.html(?:[?#]|$)/.test(next));
 const choice=cookie()||saved();
 const lang=staff?'fa':choice==='fa'?'fa':'de';
 const isGerman=lang==='de';
 const t=(fa,de)=>isGerman?de:fa;
 const root=document.documentElement;
 const setLanguage=value=>{
   if(staff||!['fa','de'].includes(value)||value===lang)return false;
   try{document.cookie=key+'='+value+'; Path=/; Max-Age=31536000; SameSite=Lax'+(location.protocol==='https:'?'; Secure':'');}catch{}
   try{localStorage.setItem(key,value);}catch{}
   location.reload();
   return true;
 };
 root.lang=lang;
 root.dir=t('rtl','ltr');
 root.dataset.lexLocale=lang;
 const attributes=['title','aria-label','placeholder','alt','content','aria-description','label','value'];
 function translate(scope=document){
   const key='data-'+lang;
   scope.querySelectorAll('['+key+']').forEach(node=>{
     // Translatable text is a leaf label; do not erase nested live controls.
     if(!node.children.length)node.textContent=node.getAttribute(key);
   });
   for(const name of attributes)scope.querySelectorAll('['+key+'-'+name+']').forEach(node=>node.setAttribute(name,node.getAttribute(key+'-'+name)));
 }
 function bind(button){
   if(staff||button.dataset.lexBound)return;
   button.dataset.lexBound='1';
   const label=button.querySelector('span')||document.createElement('span');
   button.replaceChildren(label);
   label.lang=t('de','fa');label.dir=t('ltr','rtl');label.textContent=t('Deutsch','پارسی');
   button.setAttribute('aria-label',t('تغییر زبان به آلمانی','Sprache: Persisch'));
   button.addEventListener('click',()=>{
     const sensitive=['login.html','signup.html','reset-password.html','author-request.html'].includes(path)&&[...document.querySelectorAll('form input:not([type=hidden]),form textarea')].some(input=>input.value);
     const bookOpen=path==='reader.html'&&document.body.dataset.readerLoaded==='true';
     if((sensitive||bookOpen)&&!window.confirm(t('با تغییر زبان، این صفحه دوباره باز می‌شود. ادامه می‌دهی؟','Die Seite lädt neu. Möchtest du wechseln?')))return;
     setLanguage(t('de','fa'));
   });
 }
 window.LexLocale=Object.freeze({lang,isGerman,staff,t,translate,setLanguage,bind});
 const init=()=>{
   translate();document.querySelectorAll('[data-lex-toggle]').forEach(bind);
   if(!document.body?.hasAttribute('data-lex-ssr'))return;
   document.querySelectorAll('details.mobile-menu').forEach(menu=>{
     const summary=menu.querySelector('summary');
     menu.addEventListener('toggle',()=>summary?.setAttribute('aria-label',menu.open?t('بستن منو','Menü schließen'):t('باز کردن منو','Menü öffnen')));
     menu.addEventListener('keydown',e=>{if(e.key==='Escape'&&menu.open){e.preventDefault();menu.open=false;summary?.focus();}});
     document.addEventListener('pointerdown',e=>{if(menu.open&&!menu.contains(e.target))menu.open=false;});
   });
 };
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});
 else init();
})();
