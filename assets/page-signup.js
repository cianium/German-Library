GL.boot(()=>{
 const t=(fa,de)=>globalThis.LexLocale?.t(fa,de)??fa;
 const form=document.getElementById('signupForm'),notice=document.getElementById('signupNotice'),resend=document.getElementById('resendSignup');
 const standalone=GLBackend.nativeAccountRehearsal===true;
 const staffTarget=GL.qs('next');
 if(!standalone&&['admin.html','super-admin.html','article-studio.html'].includes(staffTarget)){
   const loginTarget=staffTarget==='super-admin.html'?'admin.html':staffTarget;
   form.hidden=true;form.querySelectorAll('input,button').forEach(el=>{el.disabled=true;});
   resend.hidden=true;
   const title=document.querySelector('main h1'),intro=document.querySelector('main .hero-desc');
   title.removeAttribute('data-de');title.textContent='ساخت حساب کاری';
   intro.removeAttribute('data-de');intro.textContent='ثبت‌نام عمومی برای حساب مدیریت فعال نیست. دسترسی باید از طرف مسئول سامانه فعال شود.';
   notice.hidden=true;
   document.querySelectorAll('[data-signup-login]').forEach(link=>{
     link.href='login.html?next='+encodeURIComponent(loginTarget);
     link.removeAttribute('data-de');link.textContent='رفتن به ورود کاری';
   });
   return;
 }
 const next=!standalone&&GL.qs('next')==='author-request.html'?'author-request.html':'profile.html';
 const loginLinks=document.querySelectorAll('[data-signup-login]');
 const loginPath='login.html?next='+encodeURIComponent(next);
 const redirect=new URL(loginPath,location.href);redirect.searchParams.set('confirmation','1');
 loginLinks.forEach(link=>{link.href=loginPath;});
 if(standalone){
   for(const name of ['displayName','password']){
     const field=form.elements[name];field.disabled=true;field.required=false;field.closest('.field').classList.add('hidden');
   }
   const intro=document.querySelector('main .hero-desc');
   intro.removeAttribute('data-de');
   intro.textContent=t('ایمیل را وارد کن. پس از تأیید ایمیل، نام و گذرواژه را انتخاب می‌کنی.','Gib deine E-Mail ein. Mit dem Link wählst du deinen Namen und dein Passwort.');
 }
 const generic=t('اگر این ایمیل برای ثبت‌نام قابل استفاده است، لینک تأیید را در ایمیل بررسی کن و بعد وارد شو.',"Wenn du diese E-Mail nutzen kannst, bekommst du einen Link. Öffne den Link. Melde dich dann an.");
 const show=text=>{notice.classList.remove('hidden');notice.textContent=text;};
 let pendingEmail='',resendTimer=0,resendBusy=false;
 const cooldown=()=>{
   clearTimeout(resendTimer);resend.disabled=true;
   resendTimer=setTimeout(()=>{resend.disabled=false;},30000);
 };
 if(!GLBackend.configured()){
   show(t('سرویس ثبت‌نام هنوز پیکربندی نشده است.',"Du kannst hier noch kein Konto erstellen."));
   form.querySelectorAll('input,button').forEach(el=>{el.disabled=true;});
 }
 form.addEventListener('submit',async e=>{
   e.preventDefault();
   const button=form.querySelector('button[type=submit]');
   if(button.disabled||resendBusy||!GLBackend.configured())return;
   const name=form.elements.displayName.value.trim();
   const email=form.elements.email.value.trim();
   if(!standalone&&!name){show(t('نام نمایشی را وارد کن.',"Gib bitte deinen Namen ein."));form.elements.displayName.focus();return;}
   button.disabled=true;resend.disabled=true;show(t('در حال ساخت حساب…',"Dein Konto wird erstellt …"));
   let navigating=false;
   try{
     const data=await GLBackend.signUp(email,form.elements.password.value,name,redirect.href);
     if(data.session&&data.user){
       if(name){try{await GLBackend.getClient().from('profiles').update({display_name:name}).eq('id',data.user.id);}catch{/* fallback is auth display-name metadata */}}
       navigating=true;location.replace(next);return;
     }
     pendingEmail=email;show(generic);form.elements.password.value='';
     resend.classList.remove('hidden');cooldown();
   }catch{pendingEmail='';resend.classList.add('hidden');show(t('ثبت‌نام انجام نشد. اطلاعات و اتصال را بررسی کن و دوباره تلاش کن.',"Wir konnten kein Konto erstellen. Prüfe deine Daten und versuche es noch einmal."));}
   finally{if(!navigating)button.disabled=false;}
 });
 resend.addEventListener('click',async ()=>{
   if(resend.disabled||resendBusy||!pendingEmail||!GLBackend.configured())return;
   resendBusy=true;resend.disabled=true;show(t('در حال درخواست دوبارهٔ لینک…',"Wir senden den Link noch einmal …"));
   try{await GLBackend.resendSignup(pendingEmail,redirect.href);show(generic);}
   catch{show(t('ارسال دوباره اکنون ممکن نیست. کمی بعد دوباره تلاش کن یا پوشهٔ هرزنامه را بررسی کن.',"Wir können den Link jetzt nicht senden. Warte kurz oder schau in den Spam-Ordner."));}
   finally{resendBusy=false;cooldown();}
 });
});
