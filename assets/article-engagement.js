/* Deliberate, revocable votes. No page-view tracking or requests on load. */
(()=>{'use strict';
 const root=document.getElementById('lexArticleEngagement');if(!root)return;
 const t=(fa,de)=>document.documentElement.lang==='fa'?fa:de;
 const buttons=[...root.querySelectorAll('button[data-signal]')],status=root.querySelector('#lexArticleEngagementStatus');
 let state=null,epoch=0,job=null;
 function render(){for(const b of buttons){if(b.dataset.signal==='load')continue;const kind=b.dataset.signal,selected=state?.[kind]===true;b.setAttribute('aria-pressed',String(selected));b.textContent=kind==='helpful'?(selected?t('پس گرفتن رأی مفید','Stimme zurücknehmen'):t('مفید بود','Hilfreich')):(selected?t('پس گرفتن اعلام مطالعه','Lesemeldung zurücknehmen'):t('برای آمار: خواندم','Für die Statistik: gelesen'));}}
 function reset(){epoch++;job?.abort();job=null;state=null;buttons.forEach(b=>b.disabled=false);status.textContent='';render();}
 async function act(kind){if(job)return;const controller=new AbortController(),e=epoch;job=controller;buttons.forEach(b=>b.disabled=true);const timeout=setTimeout(()=>controller.abort(),15000);
  try{
   const token=await window.LexWordAuth?.getAccessToken?.();if(e!==epoch||controller.signal.aborted)return;
   if(!token){status.textContent=t('برای ثبت رأی وارد حساب شو.','Bitte melde dich an.');return;}
   const body={action:kind==='load'?'article-signal-get':'article-signal-set',articleId:root.dataset.articleId};
   if(kind!=='load'){body.kind=kind;body.value=state?.[kind]!==true;}
   const res=await fetch('/api/vocabulary',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(body),cache:'no-store',redirect:'error',signal:controller.signal});
   const result=await res.json();if(e!==epoch||controller.signal.aborted)return;
   if(res.status===403){status.textContent=t('نویسنده نمی‌تواند به مقاله خودش رأی بدهد.','Du kannst nicht für deinen eigenen Artikel stimmen.');return;}
   if(res.status===401){status.textContent=t('دوباره وارد حساب شو.','Bitte melde dich erneut an.');return;}
   if(!res.ok||!result.data)throw Error('vote');state=result.data;render();
   status.textContent=t('رأی مفید: ','Hilfreich: ')+Number(state.helpfulCount||0)+' · '+t('اعلام مطالعه: ','Lesemeldungen: ')+Number(state.readCount||0);
  }catch{if(e===epoch)status.textContent=t('ثبت رأی در دسترس نیست؛ دوباره تلاش کن.','Deine Stimme konnte nicht geladen oder gespeichert werden.');}
  finally{clearTimeout(timeout);if(e===epoch&&job===controller){job=null;buttons.forEach(b=>b.disabled=false);}}
 }
 root.addEventListener('click',e=>{const b=e.target.closest('button[data-signal]');if(b&&!b.disabled)void act(b.dataset.signal);});
 document.addEventListener('gl:auth-changed',reset);window.addEventListener('storage',e=>{if(typeof e.key==='string'&&/^sb-.+-auth-token$/.test(e.key))reset();});window.addEventListener('pagehide',reset);
})();
