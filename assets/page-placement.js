(()=>{
 'use strict';
 const $=id=>document.getElementById(id);
 const status=$('placementStatus'),start=$('placementStart'),form=$('placementAttempt'),result=$('placementResult'),level=$('placementLevel'),questionList=$('placementQuestions');
 const startButton=start.querySelector('button'),scoreButton=form.querySelector('button');
 let active=null,busy=false;
 const labels={reading:'خواندن',listening:'شنیدن'};
 const element=(tag,text)=>{const node=document.createElement(tag);if(text)node.textContent=text;return node;};
 const call=async(body)=>{
   const response=await fetch('/api/placement',body?{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify(body)}:{cache:'no-store'});
   if(!response.ok)throw Error('Request failed');return response.json();
 };
 async function initialize(){
   try{
    const options=await call();
    if(options.enabled!==true||!Array.isArray(options.levels)||!options.levels.length){status.textContent='سنجش هنوز فعال نیست؛ برای شروع به بانک سؤالِ بازبینی‌شده نیاز دارد.';return;}
    level.replaceChildren(...options.levels.filter(l=>['A1','A2','B1','B1+'].includes(l)).map(l=>element('option',l)));
    start.hidden=level.options.length===0;status.textContent=start.hidden?'آزمون معتبری در دسترس نیست.':'سطح مورد نظرت را انتخاب کن.';
   }catch{status.textContent='سرویس سنجش در دسترس نیست. بعداً دوباره تلاش کن.';}
 }
 start.addEventListener('submit',async e=>{
   e.preventDefault();if(busy)return;busy=true;startButton.disabled=true;status.textContent='در حال آماده‌سازی…';
   try{
    const data=await call({action:'start',level:level.value});
    if(typeof data.attempt!=='string'||!Array.isArray(data.questions)||data.questions.length<4)throw Error('Bad response');
    active=data;questionList.replaceChildren();
    for(const [index,q] of data.questions.entries()){
     const field=element('fieldset');field.className='practice-question';
     field.append(element('legend',`${GL.num(index+1)}. ${labels[q.skill]||''}`));
     if(typeof q.passage==='string'){const passage=element('p',q.passage);passage.dir='ltr';passage.lang='de';field.append(passage);}
     if(typeof q.audio==='string'&&/^\/assets\/placement\/[a-zA-Z0-9_-]{1,100}\.(?:mp3|ogg|m4a|wav)$/.test(q.audio)){
      const player=element('audio');player.src=q.audio;player.controls=true;player.preload='none';player.setAttribute('aria-label','صوت سؤال '+GL.num(index+1));field.append(player);
     }
     const prompt=element('p',q.question);prompt.dir='auto';field.append(prompt);
     q.options.forEach((value,i)=>{
      const label=element('label'),input=element('input');label.className='practice-opt';input.type='radio';input.name=q.id;input.value=String(i);input.required=true;
      const option=element('span',value);option.dir='auto';label.append(input,option);field.append(label);
     });
     questionList.append(field);
    }
    start.hidden=true;form.hidden=false;status.textContent='به همهٔ سؤال‌ها پاسخ بده. زمان پاسخ‌دهی ۳۰ دقیقه است.';
    questionList.querySelector('input')?.focus();
   }catch{status.textContent='آزمون باز نشد. دوباره تلاش کن.';}
   finally{busy=false;startButton.disabled=false;}
 });
 form.addEventListener('submit',async e=>{
   e.preventDefault();if(!active||busy)return;busy=true;scoreButton.disabled=true;
   try{
    const answers=Object.fromEntries([...new FormData(form)].map(([key,value])=>[key,Number(value)]));
    const data=await call({action:'score',attempt:active.attempt,answers});
    const rows=Object.entries(labels).map(([skill,label])=>{
      const mark=data.results?.[skill];
      if(!mark||!Number.isInteger(mark.correct)||!Number.isInteger(mark.total))throw Error('Bad score');
      return element('li',`${label}: ${GL.num(mark.correct)} از ${GL.num(mark.total)} پاسخ درست`);
    });
    $('placementScores').replaceChildren(...rows);status.textContent=`نتیجهٔ سطح انتخابی ${data.testedLevel} آماده است. این کارنامه معادل تعیین سطح رسمی نیست.`;
    form.hidden=true;questionList.replaceChildren();active=null;result.hidden=false;result.focus();
   }catch{status.textContent='نتیجه ثبت نشد. اگر زمان گذشته، صفحه را تازه کن و دوباره شروع کن.';}
   finally{busy=false;scoreButton.disabled=false;}
 });
 $('placementRestart').addEventListener('click',()=>{result.hidden=true;start.hidden=false;status.textContent='سطح مورد نظرت را انتخاب کن.';level.focus();});
 void initialize();
})();
