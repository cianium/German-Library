(()=>{
 const $=id=>document.getElementById(id);
 const status=$('profileStatus'),guest=$('profileGuest'),panel=$('profileUser'),workspace=$('profileWorkspace'),email=$('profileEmail'),field=$('profileDisplayName');
 const form=$('profileName'),save=form.querySelector('button'),logout=$('profileLogout');
 let generation=0,activeUser=null;
 async function render(isRefresh=false){
   const rev=++generation;activeUser=null;panel.hidden=true;guest.hidden=true;email.textContent='';field.value='';workspace.hidden=true;workspace.removeAttribute('href');
   status.textContent='در حال بررسی حساب…';
   if(!GLBackend.configured()){status.textContent='سرویس حساب در این محیط تنظیم نشده است.';return;}
   try{
     const {user,role}=isRefresh?await GLBackend.refreshAuth():{user:GLBackend.currentUser(),role:GLBackend.currentRole()};
     if(rev!==generation)return;
     if(!user){status.textContent='وارد حساب نشده‌ای.';guest.hidden=false;return;}
     const result=await GLBackend.getClient().from('profiles').select('display_name').eq('id',user.id).maybeSingle();
     if(rev!==generation)return;
     if(result.error)throw result.error;
     activeUser=user.id;email.textContent=user.email||'—';field.value=String(result.data?.display_name||user.user_metadata?.full_name||'').slice(0,80);
     if(['admin','editor','author'].includes(role)){workspace.hidden=false;workspace.href=role==='author'?'article-studio.html':'admin.html';}
     panel.hidden=false;status.textContent=GL.qs('notice')==='workspace'?'وارد حساب شدی؛ این حساب به فضای کاری دسترسی ندارد.':'حساب کاربری فعال است.';
     if(!result.data){save.disabled=true;status.textContent='پروفایل هنوز آماده نیست؛ دوباره وارد شو.';}else save.disabled=false;
   }catch{if(rev===generation)status.textContent='بارگیری حساب انجام نشد. اتصال را بررسی و صفحه را تازه کن.';}
 }
 form.addEventListener('submit',async e=>{
   e.preventDefault();
   const id=activeUser,rev=generation,name=field.value.trim();
   if(save.disabled||!id||!name||name.length>80)return;
   save.disabled=true;
   try{
     const {error,data}=await GLBackend.getClient().from('profiles').update({display_name:name}).eq('id',id).select('id').maybeSingle();
     if(error||data?.id!==id)throw error||new Error('No matching profile');
     if(rev===generation){field.value=name;status.textContent='نام نمایشی ذخیره شد.';}
   }catch{if(rev===generation)status.textContent='نام ذخیره نشد. دوباره تلاش کن.';}
   finally{if(rev===generation)save.disabled=false;}
 });
 logout.addEventListener('click',async ()=>{
   if(logout.disabled)return;
   logout.disabled=true;
   try{await GLBackend.signOut();await render();}
   catch{status.textContent='خروج انجام نشد. دوباره تلاش کن.';}
   finally{logout.disabled=false;}
 });
 document.addEventListener('gl:auth-changed',()=>void render());
 void render(true);
})();
