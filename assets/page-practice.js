(()=>{
 const displayCount=new Intl.NumberFormat('fa-IR',{useGrouping:false}).format;
 'use strict';
 const $=id=>document.getElementById(id);
 const form=$('practiceSettings'), status=$('practiceProgressStatus'), summary=$('practiceSummary');
 const {enabled,level,goal}=form.elements;
 let settingsScope=null,ready=false,dirty=false;
 function paint(){
   if(!ready)return;
   const slot=LexPractice.scope(),s=LexPractice.load(slot),switched=slot!==settingsScope;
   settingsScope=slot;
   if(switched){dirty=false;prompt.value='';rate.value='1';dropVoice();status.textContent='';}
   renderSources(s,switched);syncControls();
   $('practiceFields').disabled=!slot;
   $('practiceScope').textContent=!slot?'هویت حساب مشخص نیست. برای جداسازی داده‌ها، ذخیره موقتاً غیرفعال است.':slot==='local'?'این پیشرفت برای حالت مهمان روی همین دستگاه است.':'این پیشرفت جداگانه برای همین حساب روی این دستگاه است.';
   if(!dirty){enabled.checked=s.enabled;level.value=s.level;goal.value=String(s.goal);}
   summary.hidden=!s.enabled;$('clearPractice').disabled=!s.enabled;
   if(!s.enabled){$('savedPracticeResources').replaceChildren();$('weeklyLabel').textContent='';$('weeklyProgress').value=0;return;}

   const done=LexPractice.weekProgress(s);
   $('weeklyLabel').textContent=`${displayCount(done)} از ${displayCount(s.goal)} منبع تکمیل‌شده در این هفته (شنبه تا جمعه)`;
   $('weeklyProgress').max=s.goal;$('weeklyProgress').value=Math.min(done,s.goal);
   const ul=$('savedPracticeResources');ul.replaceChildren();
   const catalog=new Map(GL.getMedia(GL.getContent()).map(r=>[r.id,r]));
   for(const id of s.saved){
     const r=catalog.get(id);if(!r)continue;
     const li=document.createElement('li'),a=document.createElement('a');
     a.href=GL.resourceHref(r);a.textContent=r.title;li.append(a);ul.append(li);
   }
   if(!ul.children.length){const li=document.createElement('li');li.textContent='منبع فعالی برای بعد ذخیره نکرده‌ای.';ul.append(li);}
 }
 form.addEventListener('change',()=>{if(ready&&settingsScope){dirty=true;status.textContent='تنظیمات هنوز ذخیره نشده است.';}});
 form.addEventListener('submit',e=>{
   e.preventDefault();if(!ready||!settingsScope||settingsScope!==LexPractice.scope()){paint();return;}
   const off=!enabled.checked, prior=LexPractice.load(settingsScope);
   if(off&&prior.enabled&&!window.confirm('با غیرفعال‌کردن، دادهٔ پیشرفتِ همین حساب روی این دستگاه حذف می‌شود. ادامه می‌دهی؟')){enabled.checked=true;return;}
   dirty=false;const saved=LexPractice.configure(!off,level.value,Number(goal.value),settingsScope);if(!saved)dirty=true;
   status.textContent=saved?'تنظیمات ذخیره شد.':'ذخیره انجام نشد. حساب یا تنظیمات مرورگر را بررسی کن.';
 });
 $('clearPractice').addEventListener('click',()=>{
   if(!ready||!settingsScope||settingsScope!==LexPractice.scope()){paint();return;}
   if(!window.confirm('فهرست منابع ذخیره‌شده و پیشرفتِ همین حساب روی این دستگاه پاک شود؟'))return;
   dirty=false;
   status.textContent=LexPractice.clear(settingsScope)?'پیشرفت و فهرست این مرکز پاک شد. واژه‌ها و جای مطالعه در ریدر جدا هستند.':'داده پاک نشد. دوباره تلاش کن.';
 });
 document.addEventListener('lex:practice-changed',paint);
 document.addEventListener('gl:auth-changed',paint);
 window.addEventListener('storage',e=>{if(e.key?.startsWith('lexipfad-practice-v1:'))paint();});

 const prompt=$('practiceVoiceText'),voiceStatus=$('practiceVoiceStatus'),audio=$('practiceAudio');
 const runSpeech=$('runPracticeSpeech'),stopSpeech=$('stopPracticeSpeech');
 const start=$('practiceRecord'),stop=$('practiceStop'),discard=$('practiceDiscard');
 const compare=$('practiceCompare'),source=$('voiceSource'),sourceLink=$('voiceSourceLink'),rate=$('voiceRate');
 const clock=$('voiceClock'),elapsed=$('voiceElapsed'),elapsedText=$('voiceElapsedText');
 const synth=window.speechSynthesis;
 const canRecord=Boolean(window.MediaRecorder&&navigator.mediaDevices?.getUserMedia);
 let recorder,stream,chunks=[],url,timeout,interval,startTime,session=0,reading=0,bytes=0;
 let phase='idle',sources=new Map(),restoring=false;
 function reflectSource(){
   const selected=sources.get(source.value);
   sourceLink.hidden=!selected;
   sourceLink.href=selected?GL.resourceHref(selected):'media.html';
 }
 function renderSources(state,reset){
   const selected=reset?'':source.value;
   sources.clear();
   if(state.enabled){
     const rows=new Map(GL.getMedia(GL.getContent()).map(r=>[r.id,r]));
     for(const id of state.saved){const r=rows.get(id);if(r)sources.set(id,r);}
   }
   source.replaceChildren(new Option('بدون منبع',''),...[...sources.values()].map(row=>new Option(row.title,row.id)));
   source.value=sources.has(selected)?selected:'';
   $('voiceContext').hidden=!sources.size;
   reflectSource();
 }
 source.addEventListener('change',reflectSource);
 function stopReading(){
   reading++;synth?.cancel();stopSpeech.disabled=true;
 }
 function speechAllowed(){
   return Boolean(synth&&typeof window.SpeechSynthesisUtterance==='function');
 }
 function syncControls(){
   const idle=phase==='idle';
   start.disabled=!ready||!settingsScope||!canRecord||!idle||restoring;
   stop.disabled=idle||phase==='finalizing';
   stop.textContent=phase==='pending'?'لغو درخواست میکروفون':'پایان ضبط';
   runSpeech.disabled=!idle||!prompt.value.trim()||!speechAllowed();
   clock.hidden=phase!=='recording';
   rate.disabled=!idle;
   prompt.readOnly=!idle;
   discard.disabled=!idle;
 }
 function updateElapsed(){
   const n=Math.min(30,Math.floor((performance.now()-startTime)/1000));
   elapsed.value=n;elapsedText.textContent=displayCount(n);
 }
 function clearTimers(){clearTimeout(timeout);clearInterval(interval);}
 function clearAudio(){
   audio.pause();audio.removeAttribute('src');audio.load();
   audio.hidden=true;compare.hidden=true;
   if(url)URL.revokeObjectURL(url);url=undefined;
 }
 function stopTracks(source=stream){source?.getTracks().forEach(t=>t.stop());if(source===stream)stream=undefined;}
 function endRecording(){
   if(phase!=='recording'||recorder?.state!=='recording')return;
   phase='finalizing';clearTimers();syncControls();
   try{recorder.stop();}catch{dropVoice();voiceStatus.textContent='ضبط انجام نشد.';}
 }
 function cancelPending(){
   session++;phase='idle';syncControls();
   voiceStatus.textContent='درخواست میکروفون لغو شد؛ صدایی ضبط نشد.';
   start.focus();
 }
 function dropVoice(){
   session++;clearTimers();
   if(recorder?.state==='recording'){try{recorder.stop();}catch{/* Already ended. */}}
   recorder=undefined;stopTracks();chunks=[];bytes=0;phase='idle';clearAudio();stopReading();
   syncControls();voiceStatus.textContent='';
 }
 prompt.addEventListener('input',()=>{stopReading();syncControls();});
 runSpeech.addEventListener('click',()=>{
   if(runSpeech.disabled)return;stopReading();audio.pause();
   const local=synth.getVoices().find(v=>v.localService&&/^de(?:-|$)/i.test(v.lang));
   if(!local){voiceStatus.textContent='صدای آلمانیِ محلی روی این مرورگر در دسترس نیست؛ متن به سرویس بیرونی ارسال نشد.';return;}
   const current=reading,utterance=new SpeechSynthesisUtterance(prompt.value.trim());
   utterance.voice=local;utterance.lang=local.lang;utterance.rate=rate.value==='0.75'?.75:1;
   utterance.onend=()=>{if(current===reading){stopSpeech.disabled=true;voiceStatus.textContent='خواندن متن پایان یافت.';}};
   utterance.onerror=()=>{if(current===reading){stopSpeech.disabled=true;voiceStatus.textContent='پخش صدای دستگاه انجام نشد.';}};
   stopSpeech.disabled=false;voiceStatus.textContent='در حال خواندن با صدای دستگاه…';synth.speak(utterance);
 });
 stopSpeech.addEventListener('click',()=>{stopReading();voiceStatus.textContent='خواندن متوقف شد.';});
 audio.addEventListener('play',()=>{
   if(phase!=='idle'){audio.pause();return;}stopReading();
 });
 start.addEventListener('click',async ()=>{
   if(start.disabled)return;
   const request=++session;phase='pending';stopReading();audio.pause();syncControls();
   voiceStatus.textContent='در انتظار اجازهٔ میکروفون…';
   try{
     const requested=await navigator.mediaDevices.getUserMedia({audio:true,video:false});
     if(request!==session||document.hidden){stopTracks(requested);if(request===session)dropVoice();return;}
     stream=requested;recorder=new MediaRecorder(stream);
     recorder.ondataavailable=event=>{
       if(request!==session)return;
       if(event.data.size){chunks.push(event.data);bytes+=event.data.size;}
       if(bytes>5*1024*1024){dropVoice();voiceStatus.textContent='ضبط از اندازهٔ مجاز بزرگ‌تر شد و نگه‌داری نشد.';}
     };
     recorder.onstop=()=>{
       if(request!==session)return;
       clearTimers();stopTracks();phase='idle';
       if(chunks.length){
         clearAudio();
         url=URL.createObjectURL(new Blob(chunks,{type:recorder.mimeType||chunks[0].type}));
         audio.src=url;audio.hidden=false;compare.hidden=false;
         voiceStatus.textContent='ضبط آمادهٔ بازپخش است و به جایی ارسال نشده.';
         $('voiceCompareTitle').focus({preventScroll:true});
       }else{voiceStatus.textContent='صدایی ضبط نشد. دوباره تلاش کن.';start.focus();}
       recorder=undefined;chunks=[];bytes=0;syncControls();
     };
     recorder.onerror=()=>{if(request===session){dropVoice();voiceStatus.textContent='ضبط انجام نشد.';start.focus();}};
     recorder.start(500);phase='recording';startTime=performance.now();updateElapsed();syncControls();
     timeout=window.setTimeout(endRecording,30000);interval=window.setInterval(updateElapsed,250);
     voiceStatus.textContent='میکروفون فعال است. پس از حداکثر ۳۰ ثانیه خاموش می‌شود.';
   }catch{
     if(request!==session)return;
     stopTracks();recorder=undefined;phase='idle';syncControls();
     voiceStatus.textContent='ضبط شروع نشد. اجازهٔ میکروفون و تنظیمات دستگاه را بررسی کن.';
     start.focus();
   }
 });
 stop.addEventListener('click',()=>{if(phase==='pending'){cancelPending();return;}endRecording();});
 discard.addEventListener('click',()=>{clearAudio();voiceStatus.textContent='ضبط حذف شد.';start.focus();});
 document.addEventListener('visibilitychange',()=>{
   if(!document.hidden)return;
   if(phase!=='idle'){dropVoice();voiceStatus.textContent='برای حفظ حریم خصوصی، ضبط یا درخواست میکروفون با خروج از زبانه متوقف شد.';}
   else{audio.pause();if(!stopSpeech.disabled){stopReading();voiceStatus.textContent='پخش با خروج از زبانه متوقف شد.';}}
 });
 window.addEventListener('pagehide',()=>{restoring=true;dropVoice();prompt.value='';});
 window.addEventListener('pageshow',()=>{restoring=false;syncControls();});
 syncControls();
 if(!canRecord)voiceStatus.textContent='ضبط صدا در این مرورگر یا اتصال در دسترس نیست.';
 void GL.boot(()=>{ready=true;paint();});
})();
