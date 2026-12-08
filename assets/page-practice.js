(()=>{
 'use strict';
 const $=id=>document.getElementById(id);
 const form=$('practiceSettings'), status=$('practiceProgressStatus'), summary=$('practiceSummary');
 const {enabled,level,goal}=form.elements;
 let settingsScope=null;
 function paint(){
   const slot=LexPractice.scope(),s=LexPractice.load(slot);
   settingsScope=slot;
   enabled.checked=s.enabled;level.value=s.level;goal.value=String(s.goal);
   summary.hidden=!s.enabled;$('clearPractice').disabled=!s.enabled;
   if(!s.enabled)return;
   const done=LexPractice.weekProgress(s);
   $('weeklyLabel').textContent=`${GL.num(done)} از ${GL.num(s.goal)} منبع تکمیل‌شده در این هفته (شنبه تا جمعه)`;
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
 form.addEventListener('submit',e=>{
   e.preventDefault();
   const off=!enabled.checked, prior=LexPractice.load(settingsScope);
   if(off&&prior.enabled&&!window.confirm('با غیرفعال‌کردن، دادهٔ پیشرفتِ همین حساب روی این دستگاه حذف می‌شود. ادامه می‌دهی؟')){enabled.checked=true;return;}
   status.textContent=LexPractice.configure(!off,level.value,Number(goal.value),settingsScope)?'تنظیمات ذخیره شد.':'ذخیره انجام نشد. حساب یا تنظیمات مرورگر را بررسی کن.';
 });
 $('clearPractice').addEventListener('click',()=>{
   if(!window.confirm('فهرست منابع ذخیره‌شده و پیشرفتِ همین حساب روی این دستگاه پاک شود؟'))return;
   status.textContent=LexPractice.clear(settingsScope)?'پیشرفت و فهرست این مرکز پاک شد. واژه‌ها و جای مطالعه در ریدر جدا هستند.':'داده پاک نشد. دوباره تلاش کن.';
 });
 document.addEventListener('lex:practice-changed',paint);
 document.addEventListener('gl:auth-changed',()=>{dropVoice();$('practiceVoiceText').value='';status.textContent='';paint();});
 window.addEventListener('storage',e=>{if(e.key?.startsWith('lexipfad-practice-v1:'))paint();});
 void GL.boot(paint);

 const prompt=$('practiceVoiceText'),voiceStatus=$('practiceVoiceStatus'),audio=$('practiceAudio');
 const runSpeech=$('runPracticeSpeech'),stopSpeech=$('stopPracticeSpeech');
 const start=$('practiceRecord'),stop=$('practiceStop'),discard=$('practiceDiscard');
 let recorder,stream,chunks=[],timer,url,session=0,recording=0,reading=0;
 const synth=window.speechSynthesis;
 function stopReading(){
   reading++;synth?.cancel();stopSpeech.disabled=true;
 }
 runSpeech.addEventListener('click',()=>{
   stopReading();const text=prompt.value.trim();
   if(!text){voiceStatus.textContent='اول متن کوتاهی وارد کن.';return;}
   const local=synth?.getVoices().find(v=>v.localService&&/^de(?:-|$)/i.test(v.lang));
   if(!local||!window.SpeechSynthesisUtterance){voiceStatus.textContent='صدای آلمانیِ محلی روی این مرورگر در دسترس نیست؛ متن به سرویس بیرونی ارسال نشد.';return;}
   const current=reading,utterance=new SpeechSynthesisUtterance(text);
   utterance.voice=local;utterance.lang=local.lang;utterance.rate=.9;
   utterance.onend=()=>{if(current===reading)stopSpeech.disabled=true;};
   utterance.onerror=()=>{if(current===reading){stopSpeech.disabled=true;voiceStatus.textContent='پخش صدای دستگاه انجام نشد.';}};
   stopSpeech.disabled=false;voiceStatus.textContent='در حال خواندن با صدای دستگاه…';synth.speak(utterance);
 });
 stopSpeech.addEventListener('click',()=>{stopReading();voiceStatus.textContent='خواندن متوقف شد.';});
 function stopTracks(){stream?.getTracks().forEach(t=>t.stop());stream=undefined;}
 function endRecording(){clearTimeout(timer);if(recorder?.state==='recording')recorder.stop();}
 function clearAudio(){audio.pause();audio.removeAttribute('src');audio.load();audio.hidden=true;discard.hidden=true;if(url)URL.revokeObjectURL(url);url=undefined;}
 function dropVoice(){
   session++;recording++;endRecording();stopTracks();chunks=[];clearAudio();stopReading();
   start.disabled=!canRecord;stop.disabled=true;voiceStatus.textContent='';
 }
 const canRecord=Boolean(window.MediaRecorder&&navigator.mediaDevices?.getUserMedia);
 start.disabled=!canRecord;
 if(!canRecord)voiceStatus.textContent='ضبط صدا در این مرورگر یا اتصال در دسترس نیست.';
 start.addEventListener('click',async ()=>{
   if(start.disabled)return;
   const request=++session;start.disabled=true;stopReading();clearAudio();chunks=[];
   voiceStatus.textContent='در انتظار اجازهٔ میکروفون…';
   try{
     const requested=await navigator.mediaDevices.getUserMedia({audio:true,video:false});
     if(request!==session){requested.getTracks().forEach(t=>t.stop());return;}
     stream=requested;recorder=new MediaRecorder(stream);const attempt=++recording;
     recorder.ondataavailable=event=>{
       if(attempt!==recording||request!==session)return;
       if(event.data.size)chunks.push(event.data);
       // Also bound the in-memory file for unexpected encoders.
       if(chunks.reduce((sum,c)=>sum+c.size,0)>5*1024*1024){dropVoice();voiceStatus.textContent='ضبط از اندازهٔ مجاز بزرگ‌تر شد و نگه‌داری نشد.';}
     };
     recorder.onstop=()=>{
       if(attempt!==recording||request!==session)return;
       clearTimeout(timer);stopTracks();stop.disabled=true;start.disabled=!canRecord;
       if(chunks.length){
         url=URL.createObjectURL(new Blob(chunks,{type:recorder.mimeType||chunks[0].type}));
         audio.src=url;audio.hidden=false;discard.hidden=false;
         voiceStatus.textContent='ضبط آمادهٔ بازپخش است و به جایی ارسال نشده.';
       }else voiceStatus.textContent='صدایی ضبط نشد. دوباره تلاش کن.';
       chunks=[];
     };
     recorder.onerror=()=>{if(attempt===recording&&request===session){dropVoice();voiceStatus.textContent='ضبط انجام نشد.';}};
     recorder.start(500);stop.disabled=false;
     timer=window.setTimeout(endRecording,30000);
     voiceStatus.textContent='میکروفون فعال است. پس از حداکثر ۳۰ ثانیه خاموش می‌شود.';
   }catch{
     if(request!==session)return;
     stopTracks();start.disabled=!canRecord;stop.disabled=true;
     voiceStatus.textContent='ضبط شروع نشد. اجازهٔ میکروفون و تنظیمات دستگاه را بررسی کن.';
   }
 });
 stop.addEventListener('click',endRecording);
 discard.addEventListener('click',()=>{clearAudio();voiceStatus.textContent='ضبط حذف شد.';});
 window.addEventListener('pagehide',dropVoice);
})();
