GL.boot(async()=>{
  const t=(fa,de)=>window.LexLocale?.t(fa,de)??de;
  const $=id=>document.getElementById(id);
  const notice=$('requestNotice'),form=$('requestForm'),history=$('requestHistory'),invitePanel=$('authorInvitations'),inviteActions=$('authorInviteActions');
  const studioLink=()=>{
    const a=document.createElement('a');a.href='article-studio.html';a.textContent=t('باز کردن استودیوی نویسندگی','Artikelstudio öffnen');return a;
  };
  const announce=(message,{focus=false,error=false,link}={})=>{
    // After auth resolves, keep static i18n from replacing dynamic status.
    notice.removeAttribute('data-de');notice.removeAttribute('data-fa');
    notice.classList.remove('hidden');notice.classList.toggle('error',error);
    notice.replaceChildren(message,...(link?[' ',link]:[]));
    if(focus)notice.focus();
  };
  const accountAction=(href,fa,de)=>{
    const a=document.createElement('a');a.href=href+'?next=author-request.html';a.textContent=t(fa,de);return a;
  };
  let busy=false;
  try{
    if(!GLBackend.configured()){
      announce(t('سرویس درخواست نویسندگی در دسترس نیست. بعداً دوباره امتحان کن.','Bewerbungen sind gerade nicht möglich. Versuche es später noch einmal.'),{error:true});
      return;
    }
    const {user,role}=await GLBackend.refreshAuth();
    if(!user){
      announce(t('برای درخواست نویسندگی وارد حساب شو یا حساب تازه بساز.','Melde dich an oder erstelle ein Konto, um dich zu bewerben.'));
      notice.append(' ',accountAction('login.html','ورود','Anmelden'),' · ',accountAction('signup.html','ساخت حساب','Konto erstellen'));
      return;
    }
    if(['author','editor','admin'].includes(role)){
      announce(t('این حساب به استودیوی مقاله دسترسی دارد.','Dein Konto hat Zugriff auf das Artikelstudio.'),{link:studioLink()});
      return;
    }
    if(role!=='learner'){
      announce(t('درخواست نویسندگی فقط برای حساب زبان‌آموز در دسترس است.','Nur Lernkonten können sich bewerben.'));
      return;
    }
    const client=GLBackend.getClient();
    const [profile,requests,invites]=await Promise.all([
      client.from('profiles').select('display_name').eq('id',user.id).maybeSingle(),
      client.from('author_requests').select('status,created_at,review_note').eq('user_id',user.id).order('created_at',{ascending:false}).limit(1),
      client.from('author_invitations').select('id,status,expires_at').eq('user_id',user.id).eq('status','pending').order('created_at',{ascending:false}).limit(10)
    ]);
    if(typeof GLBackend.currentUser==='function'&&GLBackend.currentUser()?.id!==user.id)return;
    const activeInvites=(invites.data||[]).filter(row=>row.status==='pending'&&Date.parse(row.expires_at)>Date.now());
    if(activeInvites.length){
      invitePanel.hidden=false;
      for(const row of activeInvites){
        const button=document.createElement('button');button.type='button';button.className='soft-btn';
        const expiry=new Intl.DateTimeFormat(window.LexLocale?.isGerman===false?'fa-IR':'de-DE',{dateStyle:'medium',timeStyle:'short'}).format(new Date(row.expires_at));
        button.textContent=t('پذیرش دعوت (تا '+expiry+')','Einladung annehmen (bis '+expiry+')');
        button.addEventListener('click',async()=>{
          if(busy)return;
          busy=true;[...inviteActions.querySelectorAll('button'),form.querySelector('button')].forEach(b=>b.disabled=true);
          announce(t('در حال بررسی دعوت‌نامه…','Wir prüfen deine Einladung …'));
          try{
            const active=await GLBackend.refreshAuth();
            if(active.user?.id!==user.id)throw Error('session');
            const receipt=await client.rpc('accept_author_invitation',{invitation_id:row.id});
            if(receipt.error||!receipt.data?.ok)throw Error('invitation');
            try{await GLBackend.refreshAuth()}catch{}
            invitePanel.hidden=true;form.classList.add('hidden');history.hidden=true;
            announce(t('دعوت پذیرفته شد.','Einladung angenommen.'),{focus:true,link:studioLink()});
          }catch{
            announce(t('پذیرش انجام نشد. ممکن است دعوت منقضی شده باشد؛ صفحه را تازه کن.','Die Einladung konnte nicht angenommen werden. Lade die Seite neu. Sie ist vielleicht abgelaufen.'),{error:true,focus:true});
          }finally{busy=false;[...inviteActions.querySelectorAll('button'),form.querySelector('button')].forEach(b=>b.disabled=false);}
        });
        inviteActions.append(button);
      }
    }
    if(profile.error||requests.error){
      announce(t('وضعیت درخواست خوانده نشد. این صفحه را تازه کن.','Deine Bewerbung konnte nicht geladen werden. Lade die Seite neu.'),{error:true});return;
    }
    form.elements.displayName.value=profile.data?.display_name||user.user_metadata?.full_name||'';
    const latest=requests.data?.[0];
    if(latest?.status==='pending'){
      announce(t('درخواستت در صف بررسی است.','Deine Bewerbung wird geprüft.'));
      const date=new Date(latest.created_at);
      if(!Number.isNaN(+date)){
        const displayDate=date.toLocaleDateString(window.LexLocale?.isGerman===false?'fa-IR':'de-DE');
        history.textContent=t('ثبت‌شده در '+displayDate,'Gesendet am '+displayDate);history.hidden=false;
      }
      return;
    }
    if(latest?.status==='approved'){
      history.textContent=t('درخواست قبلی تأیید شده بود، اما نقش فعلی حساب اجازه ورود به استودیو را نمی‌دهد. برای بررسی دوباره درخواست بده.','Deine frühere Bewerbung war erfolgreich, aber dein Konto hat jetzt keinen Schreibzugang. Du kannst dich erneut bewerben.');history.hidden=false;
    }
    if(latest?.status==='rejected'){
      history.replaceChildren(t('درخواست قبلی پذیرفته نشد. می‌توانی درخواست تازه‌ای بفرستی.','Die letzte Bewerbung wurde abgelehnt. Du kannst dich erneut bewerben.'));
      if(latest.review_note){
        const note=document.createElement('bdi');note.textContent=latest.review_note;
        history.append(t(' بازخورد: ',' Rückmeldung: '),note);
      }
      history.hidden=false;
    }
    if(invites.error)announce(t('دعوت‌نامه‌ها بارگیری نشدند. فرم درخواست همچنان در دسترس است.','Einladungen konnten nicht geladen werden. Du kannst dich trotzdem bewerben.'),{error:true});
    else notice.classList.add('hidden');
    form.classList.remove('hidden');
    form.addEventListener('submit',async e=>{
      e.preventDefault();if(busy)return;
      const name=form.elements.displayName.value.trim(),message=form.elements.applicationMessage.value.trim();
      const button=form.querySelector('button[type=submit]');
      if(name.length<2||name.length>80||message.length<30||message.length>1600){
        announce(t('نام و معرفی را در حد نویسهٔ مشخص‌شده بنویس.','Prüfe die Länge deines Namens und deiner Vorstellung.'),{error:true,focus:true});return;
      }
      busy=true;button.disabled=true;
      announce(t('در حال ارسال درخواست…','Deine Bewerbung wird gesendet …'));
      try{
        const active=await GLBackend.refreshAuth();
        if(active.user?.id!==user.id)throw Error('session');
        const result=await client.rpc('submit_author_application',{display_name:name,application_message:message});
        if(result.error||!result.data?.ok)throw Error('submit');
        form.classList.add('hidden');history.hidden=true;
        announce(t('درخواستت ثبت شد و در صف بررسی است.','Deine Bewerbung wurde gesendet und wird geprüft.'),{focus:true});
      }catch{
        announce(t('ارسال انجام نشد. متن حفظ شد؛ صفحه را تازه نکن و دوباره تلاش کن.','Das Senden ist fehlgeschlagen. Dein Text ist noch da. Versuche es erneut.'),{error:true,focus:true});
      }finally{busy=false;button.disabled=false;}
    });
  }catch{
    announce(t('بررسی حساب ناموفق بود. صفحه را تازه کن یا دوباره وارد شو.','Das Konto konnte nicht geprüft werden. Lade die Seite neu oder melde dich erneut an.'),{error:true,link:accountAction('login.html','ورود','Anmelden')});
  }
});
