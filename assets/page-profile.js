(()=>{
 const $=id=>document.getElementById(id);
 const status=$('profileStatus'),guest=$('profileGuest'),panel=$('profileUser'),workspace=$('profileWorkspace'),email=$('profileEmail'),field=$('profileDisplayName');
 const form=$('profileName'),save=form.querySelector('button'),logout=$('profileLogout'),retry=$('profileRetry'),authorRequest=$('profileAuthorRequest');
 let confirmedLearningScope=false;
 const fmt=new Intl.NumberFormat('fa-IR');
 function renderLearning(){
   const summary=$('profileWeeklyGoal'), meter=$('profileWeeklyMeter');
   const practice=window.LexPractice;
   const data=confirmedLearningScope?practice?.load():null;
   summary.hidden=!data?.enabled;
   meter.value=0;
   if(!data?.enabled){$('profileWeeklyLabel').textContent='هدف این هفته';return;}
   const count=practice.weekProgress(data);
   meter.max=data.goal;meter.value=Math.min(count,data.goal);
   $('profileWeeklyLabel').textContent='هدف این هفته: '+fmt.format(count)+' از '+fmt.format(data.goal)+' تمرین';
 }
 let generation=0,activeUser=null,activeRole=null,original='',saving=false,loggingOut=false;
 function message(value){status.textContent=value;}
 function updateSave(){save.disabled=saving||loggingOut||field.value.trim()===original||!field.value.trim();}
 async function render(isRefresh=false){
   const rev=++generation;confirmedLearningScope=false;renderLearning();activeUser=null;activeRole=null;original='';saving=false;
   panel.hidden=true;guest.hidden=true;email.textContent='';field.value='';workspace.hidden=true;workspace.removeAttribute('href');
   form.hidden=true;retry.hidden=true;message('در حال بررسی حساب…');
   if(!GLBackend.configured()){confirmedLearningScope=true;renderLearning();message('سرویس حساب در این محیط تنظیم نشده است.');return;}
   try{
     const {user,role}=isRefresh?await GLBackend.refreshAuth():{user:GLBackend.currentUser(),role:GLBackend.currentRole()};
     if(rev!==generation)return;
     confirmedLearningScope=true;renderLearning();
     if(!user){message('وارد حساب نشده‌ای.');guest.hidden=false;return;}
     activeUser=user.id;activeRole=role;email.textContent=user.email||'—';panel.hidden=false;
     authorRequest.hidden=role!=='learner';
     const result=await GLBackend.getClient().from('profiles').select('display_name').eq('id',user.id).maybeSingle();
     if(rev!==generation||GLBackend.currentUser()?.id!==user.id)return;
     if(result.error)throw result.error;
     original=String(result.data?.display_name||user.user_metadata?.full_name||'').slice(0,80).trim();
     field.value=original;
     if(['admin','editor','author'].includes(role)){workspace.hidden=false;workspace.href=role==='author'?'article-studio.html':'admin.html';}
     form.hidden=!result.data;
     message(GL.qs('notice')==='workspace'&&role==='learner'?'وارد حساب شدی؛ این حساب به فضای کاری دسترسی ندارد.':'حساب کاربری فعال است.');
     if(!result.data){retry.hidden=false;message('پروفایل هنوز آماده نیست. می‌توانی دوباره بارگیری کنی یا خارج شوی.');}
     updateSave();
   }catch{if(rev===generation){retry.hidden=false;message('بارگیری حساب انجام نشد. اتصال را بررسی و دوباره تلاش کن.');}}
 }
 field.addEventListener('input',updateSave);
 retry.addEventListener('click',()=>void render(true));
 form.addEventListener('submit',async e=>{
   e.preventDefault();
   const id=activeUser,rev=generation,name=field.value.trim();
   if(save.disabled||!id||GLBackend.currentUser()?.id!==id||!name||name.length>80)return;
   saving=true;updateSave();message('در حال ذخیرهٔ نام…');
   try{
     const {error,data}=await GLBackend.getClient().from('profiles').update({display_name:name}).eq('id',id).select('id').maybeSingle();
     if(error||data?.id!==id)throw error||new Error('No matching profile');
     if(rev===generation&&GLBackend.currentUser()?.id===id){
       original=name;
       if(field.value.trim()===name)field.value=name;
       message('نام نمایشی ذخیره شد.');
     }
   }catch{if(rev===generation)message('نام ذخیره نشد. دوباره تلاش کن.');}
   finally{if(rev===generation){saving=false;updateSave();}}
 });
 logout.addEventListener('click',async ()=>{
   if(loggingOut)return;
   loggingOut=true;logout.disabled=true;updateSave();
   try{await GLBackend.signOut();await render();if(!guest.hidden)guest.querySelector('a')?.focus();}
   catch{message('خروج انجام نشد. دوباره تلاش کن.');}
   finally{loggingOut=false;logout.disabled=false;updateSave();}
 });
 document.addEventListener('gl:auth-changed',()=>{
   // A token refresh for the same identity does not destroy a draft or shift focus.
   if(activeUser&&GLBackend.currentUser()?.id===activeUser&&GLBackend.currentRole()===activeRole)return;
   void render();
 });
 document.addEventListener('lex:practice-changed',renderLearning);
 renderLearning();
 void render(true);
})();
