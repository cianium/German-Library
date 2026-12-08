GL.boot(()=>{
 const form=document.getElementById('signupForm'),notice=document.getElementById('signupNotice');
 const next=GL.qs('next')==='author-request.html'?'author-request.html':'profile.html';
 const login=document.querySelector('[data-signup-login]');
 if(login)login.href='login.html?next='+encodeURIComponent(next);
 form.addEventListener('submit',async e=>{
   e.preventDefault();
   const button=form.querySelector('button[type=submit]');
   button.disabled=true;notice.classList.remove('hidden');notice.textContent='در حال ساخت حساب…';
   try{
     if(!GLBackend.configured()){notice.textContent='سرویس ثبت‌نام هنوز پیکربندی نشده است.';return;}
     const name=form.displayName.value.trim();
     const data=await GLBackend.signUp(form.email.value.trim(),form.password.value,name);
     if(data.session&&data.user){
       if(name){try{await GLBackend.getClient().from('profiles').update({display_name:name}).eq('id',data.user.id);}catch{/* profile can use the auth display-name metadata */}}
       location.replace(next);return;
     }
     notice.textContent='اگر این ایمیل برای ثبت‌نام قابل استفاده است، لینک تأیید را در ایمیل بررسی کن و بعد وارد شو.';
     form.reset();
   }catch{notice.textContent='ثبت‌نام انجام نشد. اطلاعات و اتصال را بررسی کن و دوباره تلاش کن.';}
   finally{button.disabled=false;}
 });
});
