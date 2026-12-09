(()=>{
 const t=(fa,de)=>globalThis.LexLocale?.t(fa,de)??fa;
 for(const field of document.querySelectorAll('.auth-card input[type=password]')){
   const wrapper=document.createElement('div');wrapper.className='auth-password-row';
   field.before(wrapper);wrapper.append(field);
   const button=document.createElement('button');button.type='button';button.className='soft-btn auth-password-switch';
   button.setAttribute('aria-controls',field.id);
   button.setAttribute('aria-label',field.name==='confirmPassword'?t('نمایش تکرار رمز','Passwort im zweiten Feld anzeigen'):t('نمایش رمز عبور','Passwort anzeigen'));
   const state=visible=>{
     field.type=visible?'text':'password';
     button.textContent=visible?t('پنهان','Verbergen'):t('نمایش','Anzeigen');
     button.setAttribute('aria-pressed',String(visible));
   };
   state(false);
   button.addEventListener('click',()=>state(field.type==='password'));
   field.form?.addEventListener('submit',()=>state(false),{capture:true});
   window.addEventListener('pagehide',()=>state(false));
   wrapper.append(button);
 }
})();
