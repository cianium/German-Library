(()=>{
 'use strict';
 const $=id=>document.getElementById(id);
 const t=(fa,de)=>window.LexLocale.t(fa,de);
 const status=message=>{$('native-account-status').textContent=message;};
 const token=new URLSearchParams(location.hash.slice(1)).get('confirm');
 if($('native-confirm')){
   history.replaceState(null,'',location.pathname);
   const form=$('native-confirm'),button=form.querySelector('button[type=submit]');
   if(!/^[A-Za-z0-9_-]{43}$/.test(token||'')){
     form.hidden=true;status(t('لینک تأیید در دسترس نیست. از ثبت‌نام لینک تازه بگیر.','Der Link fehlt. Hole bei der Anmeldung einen neuen Link.'));
   }
   form.onsubmit=async event=>{
     event.preventDefault();
     if(button.disabled)return;
     const password=form.elements.password.value;
     if([...password].length<15||new TextEncoder().encode(password).length>512){
       status(t('گذرواژه دست‌کم ۱۵ نویسه لازم دارد.','Nutze mindestens 15 Zeichen.'));form.elements.password.focus();return;
     }
     button.disabled=true;
     try{
       await GLBackend.confirmAccount(token,password,form.elements.displayName.value);
       form.reset();location.replace('/login.html?confirmation=1');
     }catch{status(t('حساب تأیید نشد. اگر لینک منقضی شده، لینک تازه بگیر.','Der Link geht nicht. Hole bei Bedarf einen neuen Link.'));}
     finally{button.disabled=false;}
   };
 }else{
   const output=$('native-account-name'),logout=$('native-account-logout');
   const trial=$('native-trial'),summary=$('native-membership');
   function membershipText(result){
     trial.hidden=result.canStartTrial!==true;
     if(result.tier==='trial'){
       const date=new Intl.DateTimeFormat(t('fa-IR','de-DE'),{dateStyle:'medium',timeStyle:'short'}).format(new Date(result.expiresAt));
       summary.textContent=t('هدیه فعال تا '+date,'Geschenk aktiv bis '+date);
     }else summary.textContent=result.tier==='paid'?t('اشتراک فعال است','Dein Abo ist aktiv'):t('دسترسی رایگان','Kostenloser Zugang');
   }
   async function membership(activate=false){
     const result=await fetch('/api/native/membership'+(activate?'/trial':''),{cache:'no-store',credentials:'same-origin',redirect:'error',signal:AbortSignal.timeout(10000),...(activate?{method:'POST'}:{})});
     if(!result.ok)throw Error('Membership unavailable.');
     membershipText(await result.json());
   }
   function failed(){summary.textContent=t('وضعیت دسترسی فعلاً قابل دریافت نیست.','Dein Zugang ist gerade nicht sichtbar.');}
   trial.onclick=async()=>{
     if(trial.disabled)return;
     trial.disabled=true;
     try{await membership(true);if([trial,document.body].includes(document.activeElement))summary.focus();}catch{failed();}
     finally{trial.disabled=false;}
   };
   GLBackend.refreshAuth().then(({user})=>{
     if(!user){location.replace('/login.html');return;}
     output.textContent=user.user_metadata.full_name||'';
     logout.hidden=false;void membership().catch(failed);
   });
   logout.onclick=async()=>{
     if(logout.disabled)return;
     logout.disabled=true;
     try{await GLBackend.signOut();output.textContent='';location.replace('/login.html');}
     catch{status(t('خروج تأیید نشد. دوباره تلاش کن.','Abmelden ging nicht. Versuche es noch einmal.'));logout.disabled=false;}
   };
 }
})();
