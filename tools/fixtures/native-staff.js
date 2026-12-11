(() => {
  const $=id=>document.getElementById(id);
  const fields=['slug','title','body','visibility','category'];
  const route=()=>'/api/native/admin/readings/'+$('slug').value.trim();
  const tell=(text='')=>{$('notice').textContent=text;};
  let row=null,busy=false,dirty=false;
  const intake=document.body.hasAttribute('data-book-intake'),maxPdf=8*1024*1024;
  async function request(url,body){
    const res=await fetch(url,{cache:'no-store',credentials:'same-origin',signal:AbortSignal.timeout(10000),...(body===undefined?{}:{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
    })});
    return {ok:res.ok,status:res.status,value:await res.json()};
  }
  function draw(){
    const fixed=Boolean(row),locked=fixed&&row.publication!=='draft';
    $('slug').readOnly=fixed;
    for(const id of ['title','body','visibility','category'])$(id).disabled=locked;
    $('save').hidden=locked;$('publish').hidden=!fixed||locked;$('publish').disabled=dirty;
    $('archive').hidden=row?.publication!=='published';
    $('book-upload').hidden=!intake||!fixed||locked||row?.has_pdf;
    $('book-attached').hidden=!intake||!row?.has_pdf;
    $('book-attach').disabled=dirty||!$('book-pdf').files.length;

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
    row={...next,has_pdf:next.has_pdf??(row?.slug===next.slug&&row.has_pdf)};
    $('book-pdf').value='';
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
      const body={operation:row?'edit':'draft',title:$('title').value.trim(),body:$('body').value,visibility:$('visibility').value,category:$('category').value};
      if(row)body.revision=row.revision;
      const answer=await request(route(),body);
      if(!answer.ok){await showError(answer);return;}
      read(answer.value.reading);tell('پیش‌نویس ذخیره شد.');
    });
  };
  $('book-pdf').onchange=draw;
  $('book-attach').onclick=()=>{
    if(!intake||!row||dirty||row.has_pdf||row.publication!=='draft')return;
    const file=$('book-pdf').files[0];
    if(!file||file.size<1||file.size>maxPdf){tell('یک فایل PDF حداکثر ۸ مگابایتی انتخاب کن.');return;}
    void run($('desk'),async()=>{
      const res=await fetch('/api/native/admin/book-files/'+row.slug+'/'+row.revision,{
        method:'POST',headers:{'Content-Type':'application/pdf'},body:file,
        cache:'no-store',credentials:'same-origin',redirect:'error',signal:AbortSignal.timeout(20000)
      });
      const value=await res.json();
      if(res.status===413||res.status===415||res.status===422){tell('فایل پذیرفته نشد. یک PDF معتبرِ حداکثر ۸ مگابایتی انتخاب کن.');return;}
      if(!res.ok){await showError({status:res.status});return;}
      read({...row,revision:value.revision,has_pdf:true});
      tell('فایل در پیش‌نویس ثبت شد. هنوز منتشر نشده است.');
      requestAnimationFrame(()=>$('publish').focus());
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
