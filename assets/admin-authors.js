/* Author workflow: in-app invitations only, with account-bound RPCs. */
(() => {
  'use strict';
  const byId=id=>document.getElementById(id);
  const uuid=v=>/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
  const labels={learner:'زبان‌آموز',author:'نویسنده',admin:'مدیر',editor:'ویراستار',
    pending:'در انتظار پذیرش',accepted:'پذیرفته‌شده',revoked:'لغوشده',expired:'منقضی'};
  const date=new Intl.DateTimeFormat('fa-IR',{dateStyle:'medium',timeStyle:'short'});
  const describeDate=raw=>{const parsed=Date.parse(raw);return Number.isFinite(parsed)?date.format(parsed):'نامشخص';};
  function el(tag,body,className){
    const n=document.createElement(tag);if(body!==undefined)n.textContent=body;if(className)n.className=className;return n;
  }
  function button(label,handler,destructive=false){
    const b=el('button',label,'small-btn'+(destructive?' danger':''));b.type='button';b.addEventListener('click',handler);return b;
  }
  const actionText={
    invite:['ثبت دعوت نویسندگی','دعوت در حساب زبان‌آموز قرار می‌گیرد و تا ۷ روز قابل پذیرش است. ایمیل یا پیامی ارسال نمی‌شود.','دعوت در حساب ثبت شد.'],
    revoke:['لغو نقش نویسنده','حساب به نقش زبان‌آموز برمی‌گردد.','نقش نویسنده لغو شد.'],
    approve:['تأیید درخواست نویسندگی','با تأیید نهایی، نقش نویسنده برای این حساب فعال می‌شود.','درخواست تأیید شد.'],
    reject:['رد درخواست نویسندگی','نقش کاربر تغییری نمی‌کند. اگر یادداشت بنویسی، در پروندهٔ درخواست ذخیره می‌شود.','درخواست رد شد.'],
    revokeInvite:['لغو دعوت نویسندگی','کاربر دیگر نمی‌تواند این دعوت را بپذیرد.','دعوت لغو شد.']
  };
  function mount({enabled,accountId}){
    const box=byId('roleManagement'),queue=byId('authorRequestsList'),users=byId('roleUsersList'),invites=byId('authorInvitationsList');
    const status=byId('roleActionStatus'),idInput=byId('roleUserId'),refresh=byId('refreshAuthors');
    const modal=byId('authorConfirmDialog'),note=byId('authorReviewNote'),cancel=byId('authorConfirmCancel'),submit=byId('authorConfirmSubmit'),modalStatus=byId('authorConfirmStatus');
    let revision=0,controller=null,busy=false,pending=null;
    const allowed=()=>Boolean(enabled&&accountId&&GLBackend.currentUser()?.id===accountId&&GLBackend.currentRole()==='admin');
    function syncAccess(){
      const ok=allowed();
      document.querySelectorAll('[data-author-admin]').forEach(n=>{n.hidden=!ok;});
      box.hidden=!ok;
      if(ok)return;
      revision++;controller?.abort();
      if(modal.open)modal.close();pending=null;busy=false;
      idInput.value='';note.value='';status.textContent='';modalStatus.textContent='';
      for(const area of [queue,users,invites]){area.replaceChildren();area.removeAttribute('aria-busy');}
      refresh.disabled=false;submit.disabled=false;cancel.disabled=false;
    }
    function open(action,id,trigger){
      if(!allowed()||busy||modal.open)return;
      if(!uuid(id)){status.textContent='شناسهٔ معتبر این حساب را وارد کن.';idInput.focus();return;}
      if((action==='invite'||action==='revoke')&&id.toLowerCase()===accountId.toLowerCase()){status.textContent='این اقدام روی حساب خودت انجام نمی‌شود.';return;}
      const [title,detail]=actionText[action];
      pending={action,id,trigger};note.value='';modalStatus.textContent='';status.textContent='';
      byId('authorConfirmTitle').textContent=title;
      byId('authorConfirmDetail').textContent=detail;
      byId('authorReviewNoteField').hidden=action!=='reject';
      submit.textContent=title;
      modal.showModal();
    }
    function makeRow(name,details=[]){
      const row=el('article',undefined,'role-user-row'),copy=el('div');
      copy.append(el('strong',name));
      for(const [text,dir] of details){const line=el('p',text);if(dir)line.dir=dir;copy.append(line);}
      const actions=el('div',undefined,'admin-actions');row.append(copy,actions);return [row,actions];
    }
    function setList(area,items,render,empty){
      if(!Array.isArray(items))throw Error('Missing author data');
      area.replaceChildren(...(items.length?items.map(render):[el('p',empty)]));
    }
    async function read(area,query,render,missing,signal,rev){
      area.setAttribute('aria-busy','true');area.replaceChildren(el('p','در حال بارگیری…'));
      try{
        const {data,error}=await query().abortSignal(signal);
        if(revision!==rev||!allowed())return;
        if(error){
          area.replaceChildren(el('p',['PGRST205','42P01'].includes(error.code)?missing:'بارگیری ناموفق بود. دوباره تلاش کن.'));
          return;
        }
        render(data);
      }catch{if(revision===rev&&allowed())area.replaceChildren(el('p','بارگیری ناموفق بود. دوباره تلاش کن.'));}
      finally{if(revision===rev)area.removeAttribute('aria-busy');}
    }
    async function load(){
      if(!allowed())return;
      controller?.abort();controller=new AbortController();
      const rev=++revision,signal=controller.signal,client=GLBackend.getClient();
      if(!client)return;
      refresh.disabled=true;
      await Promise.all([
        read(queue,()=>client.from('author_requests').select('id,user_id,message,created_at').eq('status','pending').order('created_at',{ascending:true}).limit(50),data=>{
          setList(queue,data,item=>{
            const [row,actions]=makeRow('درخواست نویسندگی',[[item.message||'بدون پیام','auto'],[describeDate(item.created_at)],['حساب: '+item.user_id]]);
            actions.append(button('تأیید',e=>open('approve',item.id,e.currentTarget)),button('رد',e=>open('reject',item.id,e.currentTarget),true));
            return row;
          },'درخواست در انتظار وجود ندارد.');
        },'فهرست درخواست‌ها روی این محیط آماده نیست.',signal,rev),
        read(users,()=>client.from('profiles').select('id,role,display_name').order('created_at',{ascending:false}).limit(30),data=>{
          setList(users,data.filter(p=>['learner','author'].includes(p.role)),item=>{
            const [row,actions]=makeRow(item.display_name||'بدون نام نمایشی',[[labels[item.role]],[item.id,'ltr']]);
            actions.append(button('انتخاب حساب',()=>{idInput.value=item.id;idInput.focus();}));
            return row;
          },'در حساب‌های اخیر زبان‌آموز یا نویسنده‌ای پیدا نشد.');
        },'فهرست حساب‌ها روی این محیط آماده نیست.',signal,rev),
        read(invites,()=>client.from('author_invitations').select('id,user_id,status,expires_at,created_at').order('created_at',{ascending:false}).limit(50),data=>{
          setList(invites,data,item=>{
            const current=item.status==='pending'&&Date.parse(item.expires_at)<=Date.now()?'expired':item.status;
            const [row,actions]=makeRow(labels[current]||'وضعیت نامشخص',[['حساب: '+item.user_id],['پایان مهلت: '+describeDate(item.expires_at)]]);
            if(current==='pending')actions.append(button('لغو دعوت',e=>open('revokeInvite',item.id,e.currentTarget),true));
            return row;
          },'دعوتی ثبت نشده است.');
        },'زیرساخت دعوت روی این محیط نصب نیست.',signal,rev)
      ]);
      if(revision===rev)refresh.disabled=false;
    }
    byId('inviteAuthor').addEventListener('click',e=>open('invite',idInput.value.trim(),e.currentTarget));
    byId('revokeAuthor').addEventListener('click',e=>open('revoke',idInput.value.trim(),e.currentTarget));
    refresh.addEventListener('click',load);
    cancel.addEventListener('click',()=>{if(!busy)modal.close();});
    modal.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
    modal.addEventListener('close',()=>{const trigger=pending?.trigger;pending=null;note.value='';if(!allowed())return;if(trigger?.isConnected)trigger.focus();else byId('authorManagerTitle').focus();});
    byId('authorConfirmForm').addEventListener('submit',async e=>{
      e.preventDefault();
      if(!allowed()||!pending||busy)return;
      const op=pending;
      const {action,id}=op;
      const call=action==='invite'?['admin_create_author_invitation',{target_user_id:id}]:
        action==='revokeInvite'?['admin_revoke_author_invitation',{invitation_id:id}]:
        action==='revoke'?['admin_set_author',{target_user_id:id,make_author:false}]:
          ['admin_review_author_request',{request_id:id,approve:action==='approve',response:action==='reject'?note.value.trim():''}];
      busy=true;submit.disabled=true;cancel.disabled=true;modalStatus.textContent='در حال ثبت…';
      try{
        const {data,error}=await GLBackend.getClient().rpc(...call);
        if(!allowed()||pending!==op)return;
        if(error||data?.ok!==true){
          modalStatus.textContent=['PGRST202','42883'].includes(error?.code)?'ابزار دعوت یا بررسی روی این محیط نصب نیست.':'ثبت انجام نشد. ممکن است وضعیت حساب یا درخواست تغییر کرده باشد؛ فهرست را به‌روزرسانی کن.';
          return;
        }
        status.textContent=actionText[action][2];GL.toast(status.textContent);
        if(action==='invite'||action==='revoke')idInput.value='';
        modal.close();await load();if(allowed())byId('authorManagerTitle').focus({preventScroll:true});
      }catch{if(allowed()&&pending===op)modalStatus.textContent='ارتباط برقرار نشد. قبل از تلاش دوباره وضعیت فهرست را بررسی کن.';}
      finally{if(allowed()){busy=false;submit.disabled=false;cancel.disabled=false;}}
    });
    document.addEventListener('gl:auth-changed',syncAccess);
    syncAccess();
    return {allowed,load};
  }
  window.GLLexAdminAuthors=Object.freeze({mount});
})();
