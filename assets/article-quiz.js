/* Explicit authenticated quiz access; server owns all scores and answer keys. */
(()=>{'use strict';
 const $=id=>document.getElementById(id),root=$('lexArticleQuiz');if(!root)return;
 const t=(fa,de)=>document.documentElement.lang==='fa'?fa:de,form=$('lexQuizForm'),list=$('lexQuizQuestions'),load=$('lexQuizLoad'),status=$('lexQuizStatus');
 const el=(tag,text)=>{const n=document.createElement(tag);if(text)n.textContent=text;return n;};
 let quiz=null,tokenAtLoad='',job=null,epoch=0;
 function reset(){epoch++;job?.abort();job=null;quiz=null;tokenAtLoad='';list.replaceChildren();form.hidden=true;load.disabled=false;status.textContent='';}
 function render(data){
  list.replaceChildren();form.hidden=true;quiz=null;
  if(!data.available&&data.completed!==true){status.textContent=t('برای این نسخه مقاله آزمونی منتشر نشده است.','Für diese Version gibt es keinen Test.');return;}
  if(data.completed===true){status.textContent=t('نمره: ','Ergebnis: ')+Number(data.correct)+' / '+Number(data.total);return;}
  if(typeof data.quizId!=='string'||!Array.isArray(data.questions)||data.questions.length<1||data.questions.length>10)throw Error('quiz');
  for(const [i,q] of data.questions.entries()){
   if(typeof q.prompt!=='string'||!Array.isArray(q.options)||q.options.length<2||q.options.length>4||q.options.some(v=>typeof v!=='string'))throw Error('question');
   const group=el('fieldset');group.className='lex-quiz-question';const title=el('legend',String(i+1)+'. '+q.prompt);title.dir='auto';group.append(title);
   for(const [j,option] of q.options.entries()){const label=el('label'),radio=el('input');radio.type='radio';radio.name='q'+i;radio.value=String(j);radio.required=true;const text=el('span',option);text.dir='auto';label.append(radio,text);group.append(label);}
   list.append(group);
  }
  quiz={id:data.quizId,count:data.questions.length};form.hidden=false;status.textContent=t('به همه سؤال‌ها پاسخ بده.','Beantworte alle Fragen.');
 }
 async function run(submit=false){
  if(job)return;let answers;
  if(submit){if(!quiz)return;const data=new FormData(form);answers=Array.from({length:quiz.count},(_,i)=>data.get('q'+i));if(answers.some(v=>v===null)){status.textContent=t('به همه سؤال‌ها پاسخ بده.','Beantworte alle Fragen.');return;}if(!confirm(t('پاسخ‌ها ثبت شوند؟ برای این نسخه یک بار امکان ثبت نمره داری.','Antworten senden? Du kannst pro Version nur einmal antworten.')))return;}
  const e=epoch,controller=new AbortController();job=controller;load.disabled=true;const buttons=[...form.querySelectorAll('button,input')];buttons.forEach(b=>b.disabled=true);
  const timer=setTimeout(()=>controller.abort(),15000);
  try{
   const token=await window.LexWordAuth?.getAccessToken?.();if(e!==epoch||controller.signal.aborted)return;
   if(!token||(submit&&token!==tokenAtLoad)){reset();status.textContent=t('وارد حساب شو و آزمون را دوباره بارگیری کن.','Melde dich an und lade den Test neu.');return;}
   const body=submit?{action:'article-quiz-submit',quizId:quiz.id,answers:answers.map(Number)}:{action:'article-quiz-get',articleId:root.dataset.articleId,version:root.dataset.version};
   const res=await fetch('/api/vocabulary',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(body),cache:'no-store',redirect:'error',signal:controller.signal});
   const result=await res.json();if(e!==epoch||controller.signal.aborted)return;
   const check=await window.LexWordAuth?.getAccessToken?.();if(e!==epoch||controller.signal.aborted)return;if(check!==token){reset();return;}
   if(res.status===409){reset();status.textContent=t('نسخه آزمون تغییر کرده است. صفحه را تازه کن.','Der Test wurde geändert. Lade die Seite neu.');return;}
   if(!res.ok||!result.data)throw Error('response');
   tokenAtLoad=token;render(result.data);
  }catch{if(e===epoch)status.textContent=t('آزمون در دسترس نیست یا ثبت انجام نشد. دوباره تلاش کن.','Der Test ist nicht verfügbar. Versuche es erneut.');}
  finally{clearTimeout(timer);if(e===epoch){job=null;load.disabled=false;buttons.forEach(b=>b.disabled=false);}}
 }
 load.onclick=()=>void run();form.addEventListener('submit',e=>{e.preventDefault();void run(true);});
 document.addEventListener('gl:auth-changed',reset);window.addEventListener('storage',e=>{if(typeof e.key==='string'&&/^sb-.+-auth-token$/.test(e.key))reset();});window.addEventListener('pagehide',reset);
})();
