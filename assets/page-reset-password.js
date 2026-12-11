GL.boot(async ()=>{
 const t=(fa,de)=>globalThis.LexLocale?.t(fa,de)??fa;
  const requestForm=document.getElementById('resetRequestForm'),passwordForm=document.getElementById('newPasswordForm'),message=document.getElementById('resetMessage');
  const requestButton=requestForm.querySelector('button[type=submit]'),passwordButton=passwordForm.querySelector('button[type=submit]');
  const standalone=GLBackend.nativeAccountRehearsal===true,minimum=standalone?15:8;
  if(standalone){
    for(const input of [passwordForm.elements.password,passwordForm.elements.confirmPassword])input.minLength=minimum;
    const label=passwordForm.querySelector('label[for=newPassword]');
    label.removeAttribute('data-de');label.textContent=t('رمز جدید (حداقل ۱۵ نویسه)','Neues Passwort (mind. 15 Zeichen)');
  }
  const callback=GLBackend.hadRecoveryCallback?.()===true;
  const unavailable=t('بازیابی آنلاین هنوز پیکربندی نشده است.',"Du kannst hier noch kein neues Passwort wählen.");
  if(!GLBackend.configured()){
    requestForm.querySelectorAll('input,button').forEach(el=>{el.disabled=true;});
    message.textContent=unavailable;return;
  }
  let canReset=false;
  if(callback){
    requestButton.disabled=true;message.textContent=t('در حال بررسی لینک بازیابی…',"Wir prüfen den Link …");
    try{canReset=await GLBackend.hasRecoverySession({wait:true});}catch{/* expired or invalid link */}
    finally{requestButton.disabled=false;history.replaceState(null,'',location.pathname);}
    if(canReset){
      requestForm.classList.add('hidden');passwordForm.classList.remove('hidden');
      message.textContent='';passwordForm.elements.password.focus();
    }else{
      message.textContent=t('این لینک بازیابی معتبر نیست یا منقضی شده. لینک تازه درخواست کن.',"Der Link geht nicht mehr. Bitte hole einen neuen Link.");
    }
  }
  requestForm.onsubmit=async event=>{
    event.preventDefault();if(requestButton.disabled||canReset)return;
    requestButton.disabled=true;message.textContent=t('در حال ارسال…',"Wir senden den Link …");
    try{
      const redirectTo=new URL('reset-password.html',location.href).href;
      await GLBackend.requestPasswordReset(requestForm.elements.email.value.trim(),redirectTo);
      message.textContent=t('اگر این حساب وجود داشته باشد، ایمیل بازیابی ارسال شد.',"Wenn du ein Konto hast, ist jetzt eine E-Mail mit dem Link unterwegs.");requestForm.reset();
    }catch{message.textContent=t('ارسال لینک اکنون ممکن نیست. کمی بعد دوباره تلاش کن.',"Wir können den Link jetzt nicht senden. Versuche es später noch einmal.");}
    finally{requestButton.disabled=false;}
  };
  passwordForm.onsubmit=async event=>{
    event.preventDefault();if(!canReset||passwordButton.disabled)return;
    const password=passwordForm.elements.password.value;
    if((standalone?[...password].length:password.length)<minimum||(standalone&&new TextEncoder().encode(password).length>512)||password!==passwordForm.elements.confirmPassword.value){
      message.textContent=(standalone?t('رمز باید دست‌کم ۱۵ نویسه باشد و با تکرار یکسان باشد.','Nutze mindestens 15 Zeichen und gib das Passwort zweimal gleich ein.'):t('رمز جدید باید دست‌کم ۸ نویسه باشد و با تکرار آن یکسان باشد.',"Das Passwort braucht mindestens 8 Zeichen. Gib es zweimal gleich ein."));
      passwordForm.elements.confirmPassword.focus();return;
    }
    passwordButton.disabled=true;message.textContent=t('در حال ذخیره…',"Wir speichern das Passwort …");
    try{
      await GLBackend.updatePassword(password);canReset=false;
      passwordForm.reset();passwordForm.classList.add('hidden');
      const login=document.createElement('a');login.href='login.html';login.textContent=t('بازگشت به صفحهٔ ورود',"Zur Anmeldung");
      message.replaceChildren(t('رمز عبور تغییر کرد. ',"Dein Passwort ist jetzt neu. "),login);
    }catch{message.textContent=t('تغییر رمز انجام نشد. اگر لینک منقضی شده، لینک تازه بگیر.',"Wir konnten das Passwort nicht ändern. Hole bei Bedarf einen neuen Link.");}
    finally{passwordButton.disabled=false;}
  };
});
