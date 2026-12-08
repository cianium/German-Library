GL.boot(async ()=>{
  const requestForm=document.getElementById('resetRequestForm'),passwordForm=document.getElementById('newPasswordForm'),message=document.getElementById('resetMessage');
  const requestButton=requestForm.querySelector('button'),passwordButton=passwordForm.querySelector('button');
  const callback=GLBackend.hadRecoveryCallback?.()===true;
  const unavailable='بازیابی آنلاین هنوز پیکربندی نشده است.';
  if(!GLBackend.configured()){
    requestForm.querySelectorAll('input,button').forEach(el=>{el.disabled=true;});
    message.textContent=unavailable;return;
  }
  let canReset=false;
  if(callback){
    requestButton.disabled=true;message.textContent='در حال بررسی لینک بازیابی…';
    try{canReset=await GLBackend.hasRecoverySession({wait:true});}catch{/* expired or invalid link */}
    finally{requestButton.disabled=false;history.replaceState(null,'',location.pathname);}
    if(canReset){
      requestForm.classList.add('hidden');passwordForm.classList.remove('hidden');
      message.textContent='';passwordForm.elements.password.focus();
    }else{
      message.textContent='این لینک بازیابی معتبر نیست یا منقضی شده. لینک تازه درخواست کن.';
    }
  }
  requestForm.onsubmit=async event=>{
    event.preventDefault();if(requestButton.disabled||canReset)return;
    requestButton.disabled=true;message.textContent='در حال ارسال…';
    try{
      const redirectTo=new URL('reset-password.html',location.href).href;
      await GLBackend.requestPasswordReset(requestForm.elements.email.value.trim(),redirectTo);
      message.textContent='اگر این حساب وجود داشته باشد، ایمیل بازیابی ارسال شد.';requestForm.reset();
    }catch{message.textContent='ارسال لینک اکنون ممکن نیست. کمی بعد دوباره تلاش کن.';}
    finally{requestButton.disabled=false;}
  };
  passwordForm.onsubmit=async event=>{
    event.preventDefault();if(!canReset||passwordButton.disabled)return;
    const password=passwordForm.elements.password.value;
    if(password.length<8||password!==passwordForm.elements.confirmPassword.value){
      message.textContent='رمز جدید باید دست‌کم ۸ نویسه باشد و با تکرار آن یکسان باشد.';
      passwordForm.elements.confirmPassword.focus();return;
    }
    passwordButton.disabled=true;message.textContent='در حال ذخیره…';
    try{
      await GLBackend.updatePassword(password);canReset=false;
      passwordForm.reset();passwordForm.classList.add('hidden');
      const login=document.createElement('a');login.href='login.html';login.textContent='بازگشت به صفحهٔ ورود';
      message.replaceChildren('رمز عبور تغییر کرد. ',login);
    }catch{message.textContent='تغییر رمز انجام نشد. اگر لینک منقضی شده، لینک تازه بگیر.';}
    finally{passwordButton.disabled=false;}
  };
});
