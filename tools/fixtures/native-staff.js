(() => {
  const $=id=>document.getElementById(id);
  const fields=['slug','title','body','visibility'];
  const route=()=>'/api/native/admin/readings/'+$('slug').value.trim();
  const tell=(text='')=>{$('notice').textContent=text;};
  let row=null,busy=false,dirty=false;
  async function request(url,body){
    const res=await fetch(url,{cache:'no-store',credentials:'same-origin',signal:AbortSignal.timeout(10000),...(body===undefined?{}:{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
    })});
    return {ok:res.ok,status:res.status,value:await res.json()};
  }
  function draw(){
    const fixed=Boolean(row),locked=fixed&&row.publication!=='draft';
    $('slug').readOnly=fixed;
    for(const id of ['title','body','visibility'])$(id).disabled=locked;
    $('save').hidden=locked;$('publish').hidden=!fixed||locked;$('publish').disabled=dirty;
    $('archive').hidden=row?.publication!=='published';
    $('state').textContent=fixed?({draft:'پیش‌نویس',published:'منتشر شده',archived:'آرشیو شده'}[row.publication]+' · نسخهٔ '+row.revision):'متن جدید';
  }
  function reset(){
    row=null;dirty=false;$('editor').reset();draw();
  }
  function swap(signedIn,focus=true){
    $('login-pane').hidden=signedIn;$('desk').hidden=!signedIn;
    $('login').reset();reset();if(focus)$(signedIn?'desk-title':'login-title').focus();
  }
  function read(next){
    row=next;
    for(const id of fields)if(typeof next[id]==='string')$(id).value=next[id];
    dirty=false;draw();
  }
  async function run(pane,action){
    if(busy)return;
    const items=[...pane.querySelectorAll('button')],previous=items.map(b=>b.disabled);
    const lockedFields=pane.id==='desk'?fields.map($):[];lockedFields.forEach(input=>input.inert=true);
    busy=true;items.forEach(b=>b.disabled=true);pane.setAttribute('aria-busy','true');
    try{await action();}
    catch{tell('ارتباط برقرار نشد. دوباره تلاش کن.');}
    finally{busy=false;lockedFields.forEach(input=>input.inert=false);items.forEach((b,i)=>b.disabled=previous[i]);pane.setAttribute('aria-busy','false');draw();}
  }
  async function checkSession(){
    try{return (await request('/api/native-staff-auth/session')).ok;}
    catch{return false;}
  }
  async function showError(answer){
    if(answer.status===409){tell('نسخهٔ متن تغییر کرده. نوشتهٔ فعلی نگه داشته شد؛ قبل از ادامه نسخهٔ سرور را بررسی کن.');return;}
    if(answer.status===404&&!(await checkSession())){swap(false);tell('نشست مدیریت پایان یافته؛ دوباره وارد شو.');return;}
    tell(answer.status===404?'متن پیدا نشد. شناسه را بررسی کن.':'عملیات انجام نشد. داده‌ها را بررسی کن.');
  }
  $('otp').addEventListener('input',()=>{
    $('otp').value=$('otp').value.replace(/[۰-۹٠-٩]/g,d=>String(d.charCodeAt(0)-(d.charCodeAt(0)>=0x6f0?0x6f0:0x660)));
  });
  $('login').onsubmit=event=>{
    event.preventDefault();
    void run($('login-pane'),async()=>{
      const answer=await request('/api/native-staff-auth/login',{email:$('email').value,password:$('password').value,otp:$('otp').value});
      if(!answer.ok){$('otp').value='';$('otp').focus();tell('ورود انجام نشد. رمز و کد را بررسی کن یا کمی بعد دوباره تلاش کن.');return;}
      tell('وارد شدی.');swap(true);
    });
  };
  $('signout').onclick=()=>void run($('desk'),async()=>{
    if(!(await request('/api/native-auth/logout',{})).ok){tell('خروج تأیید نشد. دوباره تلاش کن.');return;}
    swap(false);tell('از حساب خارج شدی.');
  });
  const discard=()=>!dirty||confirm('تغییرات ذخیره‌نشده کنار گذاشته شوند؟');
  $('new').onclick=()=>{if(!busy&&discard()){reset();$('slug').focus();tell();}};
  for(const id of fields)$(id).addEventListener('input',()=>{dirty=true;draw();});
  $('load').onclick=()=>{
    if(!$('slug').reportValidity()||!discard())return;
    void run($('desk'),async()=>{
      const answer=await request(route());
      if(!answer.ok){await showError(answer);return;}
      read(answer.value.reading);tell('متن از سرور بارگیری شد.');
    });
  };
  $('editor').onsubmit=event=>{
    event.preventDefault();
    void run($('desk'),async()=>{
      const body={operation:row?'edit':'draft',title:$('title').value.trim(),body:$('body').value,visibility:$('visibility').value};
      if(row)body.revision=row.revision;
      const answer=await request(route(),body);
      if(!answer.ok){await showError(answer);return;}
      read(answer.value.reading);tell('پیش‌نویس ذخیره شد.');
    });
  };
  for(const action of ['publish','archive'])$(action).onclick=()=>{
    if(!row||dirty||(action==='archive'&&!confirm('متن از دسترس عمومی خارج و آرشیو شود؟')))return;
    void run($('desk'),async()=>{
      const answer=await request(route(),{operation:action,revision:row.revision});
      if(!answer.ok){await showError(answer);return;}
      read(answer.value.reading);tell(action==='publish'?'متن منتشر شد.':'متن آرشیو شد.');$('desk-title').focus();
    });
  };
  void checkSession().then(ok=>swap(ok,false));
})();
