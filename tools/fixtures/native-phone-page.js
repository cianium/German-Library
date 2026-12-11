(()=>{
 'use strict';
 const t=window.LexLocale.t,$=id=>document.getElementById(id);
 const start=$('phone-start'),verification=$('phone-code'),profile=$('phone-profile'),restart=$('phone-restart'),status=$('phone-status');
 const linkMode=location.pathname==='/link-phone.html';
 let challenge=null,pending=false;
 function toggle(node,on){node.hidden=!on;node.classList.toggle('hidden',!on);}
 function step(form,message=''){
   for(const node of [start,verification,profile])toggle(node,node===form);
   toggle(restart,form!==start);status.textContent=message;
   form.querySelector('input').focus();
 }
 async function request(action,data){
   const response=await fetch('/api/native-phone/'+action,{method:'POST',
     headers:{'content-type':'application/json'},body:JSON.stringify(data),credentials:'same-origin',
     cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)});
   if(!response.ok)throw Error('Phone request unavailable.');
   return response.json();
 }
 function submit(form,operation,error){
   form.addEventListener('submit',async event=>{
     event.preventDefault();if(pending)return;
     pending=true;
     const button=form.querySelector('button[type=submit]');button.disabled=true;restart.disabled=true;
     status.textContent=t('در حال بررسی…','Bitte warte …');
     try{await operation();}catch{status.textContent=error;}
     finally{button.disabled=false;restart.disabled=false;pending=false;}
   });
 }
 submit(start,async()=>{
   const result=await request(linkMode?'link-request':'request',{phone:$('phone').value});
   if(result.status!=='pending'||!/^[a-f0-9-]{36}$/.test(result.challenge||''))throw Error('Unexpected phone response.');
   challenge=result.challenge;
   step(verification,linkMode?t('اگر کد نرسید، شماره را بررسی کن یا دوباره به حساب فعلی وارد شو.','Kein Code? Prüfe die Nummer oder melde dich erneut an.'):
     t('اگر شماره پذیرفته شده باشد، پیامک کد را بررسی کن.','Wenn die Nummer gültig ist, prüfe deine SMS.'));
 },linkMode?t('برای اتصال شماره ابتدا دوباره با حساب فعلی وارد شو.','Melde dich zuerst wieder in deinem Konto an.'):
    t('درخواست کد انجام نشد. دوباره تلاش کن.','Der Code konnte nicht angefragt werden. Versuche es noch einmal.'));
 submit(verification,async()=>{
   if(!challenge)throw Error('Missing phone challenge.');
   const result=await request(linkMode?'link-verify':'verify',{challenge,code:$('otp').value});
   verification.reset();
   if(result.status==='signed_in'){location.replace('/profile.html');return;}
   if(linkMode||result.status!=='profile_required')throw Error('Unexpected phone response.');
   challenge=null;
   step(profile,t('شماره تأیید شد. اگر از قبل حساب داری، از مسیر ورود با ایمیل وارد شو.','Die Nummer ist bestätigt. Hast du schon ein Konto? Melde dich mit E-Mail an.'));
 },t('کد تأیید نشد. کد را بررسی کن یا دوباره درخواست بده.','Der Code stimmt nicht. Prüfe ihn oder frage einen neuen an.'));
 submit(profile,async()=>{
   const result=await request('profile',{firstName:$('given').value,lastName:$('family').value});
   if(result.status!=='signed_in')throw Error('Unexpected phone response.');
   profile.reset();location.replace('/profile.html');
 },t('حساب ساخته نشد. نام‌ها را بررسی کن یا دوباره کد بگیر.','Das Konto wurde nicht erstellt. Prüfe die Namen oder frage einen neuen Code an.'));
 restart.onclick=()=>{challenge=null;verification.reset();profile.reset();step(start);};
})();
