GL.boot(()=>{
  const form=document.getElementById('loginForm'),msg=document.getElementById('message'),notice=document.getElementById('demoNotice');
  const requested=GL.qs('next');
  const routes=new Set(['profile.html','admin.html','article-studio.html','author-request.html']);
  const next=routes.has(requested)?requested:'profile.html';
  const staffPage=next==='admin.html'||next==='article-studio.html';
  if(GL.qs('confirmation')==='1'){
    notice.classList.remove('hidden');
    notice.textContent='اگر لینک تأیید معتبر بود، با ایمیل و رمز حساب وارد شو.';
  }
  if(staffPage)document.querySelector('main h1').textContent='ورود به فضای کاری';
  if(!GLBackend.configured()){
    notice.classList.remove('hidden');
    notice.textContent=GLBackend.demoAllowed()?'ورود واقعی در پیش‌نمایش تنظیم نشده است.':'سرویس ورود هنوز پیکربندی نشده است.';
    form.querySelectorAll('input,button').forEach(el=>el.disabled=true);
  }
  form.addEventListener('submit',async e=>{
    e.preventDefault();
    const button=form.querySelector('button[type=submit]');
    if(button.disabled)return;
    button.disabled=true;msg.textContent='در حال ورود…';
    try{
      const {user,role}=await GLBackend.signIn(form.email.value.trim(),form.password.value);
      if(!user)throw new Error('Missing session');
      if(staffPage&&!['admin','editor','author'].includes(role)){location.replace('profile.html?notice=workspace');return;}
      if(next==='admin.html'&&role==='author'){location.replace('article-studio.html');return;}
      location.replace(next);
    }catch{msg.textContent='ورود انجام نشد. ایمیل، رمز عبور یا وضعیت اتصال را بررسی کن.';}
    finally{button.disabled=false;}
  });
});
