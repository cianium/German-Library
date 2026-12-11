GL.boot(()=>{
 const t=(fa,de)=>globalThis.LexLocale?.t(fa,de)??fa;
  const form=document.getElementById('loginForm'),msg=document.getElementById('message'),notice=document.getElementById('demoNotice');
  const rawNext=GL.qs('next');
  const requested=rawNext==='super-admin.html'?'admin.html':rawNext;
  const routes=new Set(['profile.html','admin.html','article-studio.html','author-request.html']);
  const next=!GLBackend.nativeAccountRehearsal&&routes.has(requested)?requested:'profile.html';
  const staffPage=next==='admin.html'||next==='article-studio.html';
  if(GL.qs('confirmation')==='1'){
    notice.classList.remove('hidden');
    notice.textContent=t('اگر لینک تأیید معتبر بود، با ایمیل و رمز حساب وارد شو.',"War der Link richtig? Dann kannst du dich jetzt anmelden.");
  }
  if(staffPage){
    const heading=document.querySelector('main h1');heading.removeAttribute('data-de');
    heading.textContent='ورود به فضای کاری';
    document.querySelectorAll('[data-learner-signup]').forEach(node=>{node.hidden=true;});
    const text=document.querySelector('main .hero-desc');
    text.removeAttribute('data-de');
    text.textContent='با حسابی که دسترسی کاری دارد وارد شو. ثبت‌نام عمومی، دسترسی مدیریت نمی‌دهد.';
  }
  if(next==='author-request.html'){
    const signup=document.querySelector('[data-login-signup]');
    if(signup)signup.href='signup.html?next=author-request.html';
  }
  if(!GLBackend.configured()){
    notice.classList.remove('hidden');
    notice.textContent=GLBackend.demoAllowed()?t('ورود واقعی در پیش‌نمایش تنظیم نشده است.',"In dieser Vorschau kannst du dich nicht anmelden."):t('سرویس ورود هنوز پیکربندی نشده است.',"Du kannst dich hier noch nicht anmelden.");
    form.querySelectorAll('input,button').forEach(el=>el.disabled=true);
  }
  form.addEventListener('submit',async e=>{
    e.preventDefault();
    const button=form.querySelector('button[type=submit]');
    if(button.disabled)return;
    button.disabled=true;msg.textContent=t('در حال ورود…',"Anmeldung läuft …");
    try{
      const {user,role}=await GLBackend.signIn(form.email.value.trim(),form.password.value);
      if(!user)throw new Error('Missing session');
      if(staffPage&&(!['admin','editor','author'].includes(role)||(next==='admin.html'&&role==='author'))){
        await GLBackend.signOut();
        msg.textContent='این حساب به مقصد انتخابی دسترسی ندارد. با حساب کاری مناسب وارد شو.';
        return;
      }
      location.replace(next);
    }catch{msg.textContent=t('ورود انجام نشد. ایمیل، رمز عبور یا وضعیت اتصال را بررسی کن.',"Anmelden geht nicht. Prüfe deine E-Mail, dein Passwort und das Internet.");}
    finally{button.disabled=false;}
  });
});
