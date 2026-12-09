(()=>{
 'use strict';
 const tr=(fa,de)=>window.LexLocale?.t(fa,de)??fa;
 const displayCount=new Intl.NumberFormat(tr('fa-IR','de-DE'),{useGrouping:false}).format;
 const $=id=>document.getElementById(id);
 const status=$('placementStatus'),start=$('placementStart'),form=$('placementAttempt'),result=$('placementResult'),level=$('placementLevel'),questionList=$('placementQuestions');
 const startButton=start.querySelector('button'),scoreButton=form.querySelector('button'),cancel=$('placementCancel'),retry=$('placementRetry'),answerStatus=$('placementAnswered');
 let active=null,busy=false;
 const levels=['A1','A2','B1','B1+','B2','C1','C2'];
 const labels={reading:tr('خواندن',"Lesen"),listening:tr('شنیدن',"Hören")};
 const element=(tag,text)=>{const node=document.createElement(tag);if(text)node.textContent=text;return node;};
 const call=async(body)=>{
   const response=await fetch('/api/placement',{...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{}),cache:'no-store',signal:AbortSignal.timeout?.(15000)});
   if(!response.ok){const error=Error('Request failed');error.status=response.status;throw error;}
   return response.json();
 };
 async function initialize(focus=false){
   if(busy)return;busy=true;retry.hidden=true;start.hidden=true;
   status.textContent=tr('در حال بررسی آزمون‌های موجود…',"Verfügbare Tests werden geprüft …");
   try{
    const options=await call();
    if(options.enabled!==true||!Array.isArray(options.levels)||!options.levels.length){status.textContent=tr('سنجش هنوز فعال نیست؛ برای شروع به بانک سؤالِ بازبینی‌شده نیاز دارد.',"Der Test ist noch nicht verfügbar. Zuerst müssen die Fragen geprüft werden.");return;}
    level.replaceChildren(...levels.filter(l=>options.levels.includes(l)).map(l=>element('option',l)));
    start.hidden=level.options.length===0;status.textContent=start.hidden?tr('آزمون معتبری در دسترس نیست.',"Kein Test verfügbar."):tr('سطح مورد نظرت را انتخاب کن.',"Wähle ein Niveau.");
    if(focus&&!start.hidden)level.focus();
   }catch{status.textContent=tr('سرویس سنجش در دسترس نیست. دوباره تلاش کن.',"Der Test ist gerade nicht erreichbar. Versuche es erneut.");retry.hidden=false;if(focus)retry.focus();}
   finally{busy=false;}
 }
 function back(message=tr('سطح مورد نظرت را انتخاب کن.',"Wähle ein Niveau.")){
   active=null;form.hidden=true;questionList.replaceChildren();answerStatus.textContent='';result.hidden=true;start.hidden=false;
   status.textContent=message;level.focus();
 }
 function answers(){return Object.fromEntries([...new FormData(form)].map(([key,value])=>[key,Number(value)]));}
 function progress(){
   if(!active)return;
   const value=tr(`${displayCount(Object.keys(answers()).length)} از ${displayCount(active.questions.length)} سؤال پاسخ داده شده`,`${displayCount(Object.keys(answers()).length)} von ${displayCount(active.questions.length)} Fragen beantwortet`);
   if(answerStatus.textContent!==value)answerStatus.textContent=value;
 }
 start.addEventListener('submit',async e=>{
   e.preventDefault();if(busy||!levels.includes(level.value))return;busy=true;startButton.disabled=true;status.textContent=tr('در حال آماده‌سازی…',"Der Test wird vorbereitet …");
   try{
    const data=await call({action:'start',level:level.value});
    if(typeof data.attempt!=='string'||!data.attempt||data.attempt.length>4096||data.level!==level.value||!Array.isArray(data.questions)||data.questions.length<4||data.questions.length>8)throw Error('Bad response');
    const seen=new Set(),sections=[];
    for(const [index,q] of data.questions.entries()){
     if(!q||!Object.hasOwn(labels,q.skill)||typeof q.id!=='string'||!/^[a-z0-9][a-z0-9_-]{0,47}$/.test(q.id)||seen.has(q.id)||typeof q.question!=='string'||!q.question.trim()||!Array.isArray(q.options)||q.options.length!==4||!q.options.every(t=>typeof t==='string'&&t.trim()))throw Error('Bad question');
     seen.add(q.id);
     const field=element('fieldset');field.className='practice-question';
     const legend=element('legend');legend.append(element('span',displayCount(index+1)+'. '+labels[q.skill]));
     const prompt=element('span',q.question);prompt.dir='auto';legend.append(prompt);field.append(legend);
     if(q.skill==='reading'&&typeof q.passage==='string'){const passage=element('p',q.passage);passage.dir='ltr';passage.lang='de';field.append(passage);}
     if(q.skill==='listening'&&typeof q.audio==='string'&&/^\/assets\/placement\/[a-zA-Z0-9_-]{1,100}\.(?:mp3|ogg|m4a|wav)$/.test(q.audio)){
      const player=element('audio');player.src=q.audio;player.controls=true;player.preload='none';player.setAttribute('aria-label',tr('صوت سؤال ',"Audio zur Frage ")+displayCount(index+1));field.append(player);
     }
     q.options.forEach((value,i)=>{
      const label=element('label'),input=element('input');label.className='practice-opt';input.type='radio';input.name=q.id;input.value=String(i);input.required=true;
      const option=element('span',value);option.dir='auto';label.append(input,option);field.append(label);
     });
     sections.push(field);
    }
    active=data;questionList.replaceChildren(...sections);start.hidden=true;form.hidden=false;progress();
    status.textContent=tr('به همهٔ سؤال‌ها پاسخ بده. زمان پاسخ‌دهی ۳۰ دقیقه است.',"Beantworte alle Fragen. Du hast 30 Minuten Zeit.");
    questionList.querySelector('input')?.focus();
   }catch{status.textContent=tr('آزمون باز نشد. دوباره تلاش کن.',"Der Test konnte nicht geöffnet werden. Versuche es erneut.");startButton.focus();}
   finally{busy=false;startButton.disabled=false;}
 });
 form.addEventListener('change',progress);
 form.addEventListener('submit',async e=>{
   e.preventDefault();if(!active||busy)return;
   const response=answers();
   if(Object.keys(response).length!==active.questions.length){status.textContent=tr('پیش از محاسبه، به همهٔ سؤال‌ها پاسخ بده.',"Beantworte zuerst alle Fragen.");return;}
   busy=true;scoreButton.disabled=true;cancel.disabled=true;form.setAttribute('aria-busy','true');status.textContent=tr('در حال محاسبهٔ نتیجه…',"Das Ergebnis wird berechnet …");
   const fields=[...questionList.querySelectorAll('fieldset')];fields.forEach(field=>{field.disabled=true;});
   try{
    const data=await call({action:'score',attempt:active.attempt,answers:response});
    if(data.testedLevel!==active.level)throw Error('Bad level');
    const rows=Object.entries(labels).map(([skill,label])=>{
      const mark=data.results?.[skill],count=active.questions.filter(q=>q.skill===skill).length;
      if(!mark||!Number.isInteger(mark.correct)||mark.correct<0||mark.correct>count||mark.total!==count)throw Error('Bad score');
      return element('li',tr(`${label}: ${displayCount(mark.correct)} از ${displayCount(mark.total)} پاسخ درست`,`${label}: ${displayCount(mark.correct)} von ${displayCount(mark.total)} richtig`));
    });
    $('placementScores').replaceChildren(...rows);status.textContent=tr(`نتیجهٔ سطح انتخابی ${data.testedLevel} آماده است. این کارنامه معادل تعیین سطح رسمی نیست.`,`Dein Ergebnis für ${data.testedLevel} ist da. Es ist kein offizieller Einstufungstest.`);
    form.hidden=true;questionList.replaceChildren();answerStatus.textContent='';active=null;result.hidden=false;result.focus();
   }catch(error){
    if(error.status===400)back(tr('آزمون معتبر نیست یا زمان پاسخ‌گویی گذشته. دوباره شروع کن.',"Der Test ist ungültig oder die Zeit ist vorbei. Starte noch einmal."));
    else status.textContent=tr('نتیجه محاسبه نشد. پاسخ‌ها هنوز اینجا هستند؛ دوباره تلاش کن.',"Das Ergebnis konnte nicht berechnet werden. Deine Antworten sind noch da. Versuche es erneut.");
   }
   finally{busy=false;scoreButton.disabled=false;cancel.disabled=false;form.removeAttribute('aria-busy');fields.forEach(field=>{field.disabled=false;});}
 });
 retry.addEventListener('click',()=>void initialize(true));
 cancel.addEventListener('click',()=>{if(!busy&&(!Object.keys(answers()).length||window.confirm(tr('با بازگشت، پاسخ‌های همین آزمون حذف می‌شوند. ادامه می‌دهی؟',"Wenn du zurückgehst, werden deine Antworten gelöscht. Fortfahren?"))))back();});
 $('placementRestart').addEventListener('click',()=>back());
 void initialize();
})();
