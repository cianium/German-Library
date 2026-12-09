(()=>{
 const t=(fa,de)=>globalThis.LexLocale?.t(fa,de)??fa;
 const $=id=>document.getElementById(id);
 const status=$('profileStatus'),guest=$('profileGuest'),panel=$('profileUser'),workspace=$('profileWorkspace'),email=$('profileEmail'),field=$('profileDisplayName');
 const form=$('profileName'),save=form.querySelector('button'),logout=$('profileLogout'),retry=$('profileRetry'),authorRequest=$('profileAuthorRequest');
 const writerStatus=$('profileWriterStatus');
 let confirmedLearningScope=false;
 const fmt=new Intl.NumberFormat(t('fa-IR','de-DE'));
 status.removeAttribute('data-de');$('profileWeeklyLabel').removeAttribute('data-de');
 function renderLearning(){
   const summary=$('profileWeeklyGoal'), meter=$('profileWeeklyMeter');
   const practice=window.LexPractice;
   const data=confirmedLearningScope?practice?.load():null;
   summary.hidden=!data?.enabled;
   meter.value=0;
   if(!data?.enabled){$('profileWeeklyLabel').textContent=t('هدف این هفته',"Ziel für diese Woche");return;}
   const count=practice.weekProgress(data);
   meter.max=data.goal;meter.value=Math.min(count,data.goal);
   $('profileWeeklyLabel').textContent=t('هدف این هفته: '+fmt.format(count)+' از '+fmt.format(data.goal)+' تمرین','Ziel für diese Woche: '+fmt.format(count)+' von '+fmt.format(data.goal)+' Übungen');
 }
 let generation=0,activeUser=null,activeRole=null,original='',saving=false,loggingOut=false;
 function message(value){status.textContent=value;}
 function writerState(message,label,href='author-request.html'){
   if(!writerStatus)return;writerStatus.removeAttribute('data-de');authorRequest.removeAttribute('data-de');writerStatus.textContent=message;authorRequest.textContent=label;authorRequest.href=href;authorRequest.hidden=false;
 }
 async function writerAccount(user,role,rev){
   if(!writerStatus)return;
   if(['author','editor','admin'].includes(role)){writerState(t('حساب شما به استودیو دسترسی دارد.','Du kannst Artikel schreiben.'),t('ورود به Writer Studio','Artikelstudio öffnen'),'article-studio.html');return;}
   if(role!=='learner'){writerState(t('وضعیت نویسندگی در دسترس نیست.','Dein Schreibstatus ist nicht verfügbar.'),t('مرکز نویسندگی','Schreibbereich'));return;}
   writerState(t('در حال بررسی وضعیت نویسندگی…','Dein Schreibstatus wird geladen …'),t('درخواست و دعوت‌نامه','Bewerbung und Einladung'));
   try{
    const client=GLBackend.getClient();const [req,inv]=await Promise.all([client.from('author_requests').select('status').eq('user_id',user.id).order('created_at',{ascending:false}).limit(1),client.from('author_invitations').select('expires_at').eq('user_id',user.id).eq('status','pending').limit(10)]);
    if(rev!==generation||GLBackend.currentUser()?.id!==user.id)return;
    if(req.error||inv.error)throw Error('writer status');
    if((inv.data||[]).some(i=>Date.parse(i.expires_at)>Date.now()))writerState(t('یک دعوت‌نامه معتبر برای شما وجود دارد.','Du hast eine Einladung.'),t('مشاهده و پذیرش دعوت','Einladung ansehen'));
    else if(req.data?.[0]?.status==='pending')writerState(t('درخواست شما در صف بررسی است.','Deine Bewerbung wird geprüft.'),t('پیگیری درخواست','Bewerbung ansehen'));
    else if(req.data?.[0]?.status==='rejected')writerState(t('نتیجه درخواست قبلی آماده است.','Es gibt eine Antwort auf deine Bewerbung.'),t('مشاهده نتیجه / درخواست مجدد','Antwort ansehen'));
    else writerState(t('می‌توانی برای نوشتن مقاله درخواست بدهی.','Du kannst dich als Autor bewerben.'),t('درخواست نویسندگی','Bewerben'));
   }catch{if(rev===generation&&GLBackend.currentUser()?.id===user.id)writerState(t('وضعیت فعلاً بارگیری نشد.','Der Status ist gerade nicht verfügbar.'),t('مرکز نویسندگی','Schreibbereich'));}
 }
 function updateSave(){save.disabled=saving||loggingOut||field.value.trim()===original||!field.value.trim();}
 async function render(isRefresh=false){
   const rev=++generation;confirmedLearningScope=false;renderLearning();activeUser=null;activeRole=null;original='';saving=false;
   panel.hidden=true;guest.hidden=true;email.textContent='';field.value='';workspace.hidden=true;workspace.removeAttribute('href');
   writerState(t('برای نوشتن وارد حساب شو.','Melde dich an, um zu schreiben.'),t('ثبت‌نام یا ورود برای نویسندگی','Anmelden oder Konto erstellen'));
   form.hidden=true;retry.hidden=true;message(t('در حال بررسی حساب…',"Dein Konto wird geladen …"));
   if(!GLBackend.configured()){confirmedLearningScope=true;renderLearning();message(t('سرویس حساب در این محیط تنظیم نشده است.',"Hier gibt es noch keinen Zugang zu deinem Konto."));return;}
   try{
     const {user,role}=isRefresh?await GLBackend.refreshAuth():{user:GLBackend.currentUser(),role:GLBackend.currentRole()};
     if(rev!==generation)return;
     confirmedLearningScope=true;renderLearning();
     if(!user){message(t('وارد حساب نشده‌ای.',"Du bist nicht angemeldet."));guest.hidden=false;return;}
     activeUser=user.id;activeRole=role;email.textContent=user.email||'—';panel.hidden=false;
     if(writerStatus)void writerAccount(user,role,rev);else authorRequest.hidden=role!=='learner';
     const result=await GLBackend.getClient().from('profiles').select('display_name').eq('id',user.id).maybeSingle();
     if(rev!==generation||GLBackend.currentUser()?.id!==user.id)return;
     if(result.error)throw result.error;
     original=String(result.data?.display_name||user.user_metadata?.full_name||'').slice(0,80).trim();
     field.value=original;
     if(['admin','editor'].includes(role)){workspace.hidden=false;workspace.href='admin.html';}
     form.hidden=!result.data;
     message(GL.qs('notice')==='workspace'&&role==='learner'?t('وارد حساب شدی؛ این حساب به فضای کاری دسترسی ندارد.',"Du bist angemeldet. Dein Konto hat keinen Zugang zum Arbeitsbereich."):t('حساب کاربری فعال است.',"Du bist angemeldet."));
     if(!result.data){retry.hidden=false;message(t('پروفایل هنوز آماده نیست. می‌توانی دوباره بارگیری کنی یا خارج شوی.',"Dein Profil ist noch nicht bereit. Versuche es noch einmal oder melde dich ab."));}
     updateSave();
   }catch{if(rev===generation){retry.hidden=false;message(t('بارگیری حساب انجام نشد. اتصال را بررسی و دوباره تلاش کن.',"Wir können dein Konto nicht laden. Prüfe das Internet und versuche es noch einmal."));}}
 }
 field.addEventListener('input',updateSave);
 retry.addEventListener('click',()=>void render(true));
 form.addEventListener('submit',async e=>{
   e.preventDefault();
   const id=activeUser,rev=generation,name=field.value.trim();
   if(save.disabled||!id||GLBackend.currentUser()?.id!==id||!name||name.length>80)return;
   saving=true;updateSave();message(t('در حال ذخیرهٔ نام…',"Wir speichern deinen Namen …"));
   try{
     const {error,data}=await GLBackend.getClient().from('profiles').update({display_name:name}).eq('id',id).select('id').maybeSingle();
     if(error||data?.id!==id)throw error||new Error('No matching profile');
     if(rev===generation&&GLBackend.currentUser()?.id===id){
       original=name;
       if(field.value.trim()===name)field.value=name;
       message(t('نام نمایشی ذخیره شد.',"Dein Name ist gespeichert."));
     }
   }catch{if(rev===generation)message(t('نام ذخیره نشد. دوباره تلاش کن.',"Dein Name wurde nicht gespeichert. Versuche es noch einmal."));}
   finally{if(rev===generation){saving=false;updateSave();}}
 });
 logout.addEventListener('click',async ()=>{
   if(loggingOut)return;
   loggingOut=true;logout.disabled=true;updateSave();
   try{await GLBackend.signOut();await render();if(!guest.hidden)guest.querySelector('a')?.focus();}
   catch{message(t('خروج انجام نشد. دوباره تلاش کن.',"Abmelden geht gerade nicht. Versuche es noch einmal."));}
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
