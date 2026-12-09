/* Deliberate account-bound reading checkpoints. No requests on initial page load. */
(()=>{'use strict';
 const root=document.getElementById('lexReadingCheckpoint'),body=document.querySelector('.article-content');
 if(!root||!body)return;
 const t=(fa,de)=>document.documentElement.lang==='fa'?fa:de;
 const status=root.querySelector('#lexReadingStatus'),buttons=[...root.querySelectorAll('[data-reading-action]')],by=action=>buttons.find(button=>button.dataset.readingAction===action);
 const articleId=root.dataset.articleId,version=root.dataset.version;
 let epoch=0,job=null,saved=null;
 const say=(fa,de)=>{status.textContent=t(fa,de);};
 function reset(){epoch++;job?.abort();job=null;saved=null;status.textContent='';for(const b of buttons)b.disabled=false;by('resume').hidden=true;by('clear').hidden=true;}
 function show(data){
  saved=data?.saved===true?data:null;by('resume').hidden=!saved;by('clear').hidden=!saved&&!data?.stale;
  if(data?.stale)say('مقاله نسخه جدید دارد؛ جای قبلی معتبر نیست.','Der Artikel wurde geändert. Die alte Lesestelle passt nicht mehr.');
  else if(saved)status.textContent=(saved.completed?t('خوانده‌شده · جای ذخیره‌شده: ','Gelesen · Lesestelle: '):t('جای ذخیره‌شده: ','Gespeichert: '))+saved.position+'%';
  else say('هنوز جایی ذخیره نشده است.','Noch keine Lesestelle gespeichert.');
 }
 function position(){const rect=body.getBoundingClientRect();return Math.max(0,Math.min(100,Math.round((Math.min(rect.height,Math.max(0,innerHeight*.35-rect.top))/Math.max(1,rect.height))*100)));}
 function resume(){if(!saved)return;const rect=body.getBoundingClientRect();window.scrollTo({top:Math.max(0,scrollY+rect.top+rect.height*saved.position/100-innerHeight*.35),behavior:'auto'});}
 async function call(action){
  if(job)return;
  if(action==='resume'){resume();return;}
  if(action==='clear'&&!window.confirm(t('جای مطالعه این مقاله حذف شود؟','Lesestelle dieses Artikels löschen?')))return;
  const e=epoch,controller=new AbortController();job=controller;for(const b of buttons)b.disabled=true;
  const timeout=setTimeout(()=>controller.abort(),15000);
  try{
   const availability=await fetch('/api/vocabulary',{cache:'no-store',redirect:'error',signal:controller.signal});
   if(!availability.ok||(await availability.json()).available!==true){if(e===epoch)say('ذخیره آنلاین هنوز فعال نیست.','Online-Speichern ist noch nicht verfügbar.');return;}
   const access=await window.LexWordAuth?.getAccessToken?.();
   if(e!==epoch||controller.signal.aborted)return;
   if(typeof access!=='string'||!access){say('برای ذخیره یا بازیابی وارد حساب شو.','Bitte melde dich zuerst an.');return;}
   const payload={action:action==='load'?'article-get':action==='clear'?'article-clear':'article-save',articleId};
   if(action!=='clear')payload.version=version;
   if(action==='save'||action==='complete'){payload.position=action==='complete'?100:position();payload.completed=action==='complete';}
   const r=await fetch('/api/vocabulary',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+access},body:JSON.stringify(payload),cache:'no-store',redirect:'error',signal:controller.signal});
   const data=await r.json();if(e!==epoch||controller.signal.aborted)return;
   if(r.status===401){say('نشست حساب معتبر نیست. دوباره وارد شو.','Bitte melde dich erneut an.');return;}
   if(r.status===409){say('مقاله تغییر کرده یا سقف ذخیره پر است. صفحه را تازه کن.','Der Artikel wurde geändert oder die Liste ist voll. Lade die Seite neu.');return;}
   if(!r.ok||!data?.data)throw Error('response');
   if(action==='clear'){show({saved:false});say('جای مطالعه پاک شد.','Lesestelle gelöscht.');}else show(data.data);
  }catch{if(e===epoch)say('ذخیره یا بازیابی انجام نشد. دوباره تلاش کن.','Das hat nicht geklappt. Versuche es erneut.');}
  finally{clearTimeout(timeout);if(e===epoch&&job===controller){job=null;for(const b of buttons)b.disabled=false;}}
 }
 root.addEventListener('click',event=>{const b=event.target.closest('button[data-reading-action]');if(b&&!b.disabled)void call(b.dataset.readingAction);});
 document.addEventListener('gl:auth-changed',reset);
 window.addEventListener('storage',e=>{if(typeof e.key==='string'&&/^sb-.+-auth-token$/.test(e.key))reset();});
 window.addEventListener('pagehide',reset);
})();
