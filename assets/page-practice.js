(()=>{
 'use strict';
 const tr=(fa,de)=>window.LexLocale?.t(fa,de)??fa;
 const displayCount=new Intl.NumberFormat(tr('fa-IR','de-DE'),{useGrouping:false}).format;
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
   $('practiceScope').textContent=!slot?tr('هویت حساب مشخص نیست. برای جداسازی داده‌ها، ذخیره موقتاً غیرفعال است.',"Das Konto konnte nicht erkannt werden. Speichern ist vorübergehend nicht möglich."):slot==='local'?tr('این پیشرفت برای حالت مهمان روی همین دستگاه است.',"Dieser Fortschritt gilt für Gäste auf diesem Gerät."):tr('این پیشرفت جداگانه برای همین حساب روی این دستگاه است.',"Dieser Fortschritt gilt nur für dieses Konto auf diesem Gerät.");
   if(!dirty){enabled.checked=s.enabled;level.value=s.level;goal.value=String(s.goal);}
   summary.hidden=!s.enabled;$('clearPractice').disabled=!s.enabled;
   if(!s.enabled){$('savedPracticeResources').replaceChildren();$('weeklyLabel').textContent='';$('weeklyProgress').value=0;return;}

   const done=LexPractice.weekProgress(s);
   $('weeklyLabel').textContent=tr(`${displayCount(done)} از ${displayCount(s.goal)} منبع تکمیل‌شده در این هفته (شنبه تا جمعه)`,`${displayCount(done)} von ${displayCount(s.goal)} Medien diese Woche abgeschlossen (Samstag bis Freitag)`);
   $('weeklyProgress').max=s.goal;$('weeklyProgress').value=Math.min(done,s.goal);
   const ul=$('savedPracticeResources');ul.replaceChildren();
   const catalog=new Map(GL.getMedia(GL.getContent()).map(r=>[r.id,r]));
   for(const id of s.saved){
     const r=catalog.get(id);if(!r)continue;
     const li=document.createElement('li'),a=document.createElement('a');
     a.href=GL.resourceHref(r);a.textContent=r.title;li.append(a);ul.append(li);
   }
   if(!ul.children.length){const li=document.createElement('li');li.textContent=tr('منبع فعالی برای بعد ذخیره نکرده‌ای.',"Du hast noch keine Medien für später gemerkt.");ul.append(li);}
 }
 form.addEventListener('change',()=>{if(ready&&settingsScope){dirty=true;status.textContent=tr('تنظیمات هنوز ذخیره نشده است.',"Die Einstellungen sind noch nicht gespeichert.");}});
 form.addEventListener('submit',e=>{
   e.preventDefault();if(!ready||!settingsScope||settingsScope!==LexPractice.scope()){paint();return;}
   const off=!enabled.checked, prior=LexPractice.load(settingsScope);
   if(off&&prior.enabled&&!window.confirm(tr('با غیرفعال‌کردن، دادهٔ پیشرفتِ همین حساب روی این دستگاه حذف می‌شود. ادامه می‌دهی؟',"Wenn du das ausschaltest, wird der Fortschritt dieses Kontos auf dem Gerät gelöscht. Fortfahren?"))){enabled.checked=true;return;}
   dirty=false;const saved=LexPractice.configure(!off,level.value,Number(goal.value),settingsScope);if(!saved)dirty=true;
   status.textContent=saved?tr('تنظیمات ذخیره شد.',"Einstellungen gespeichert."):tr('ذخیره انجام نشد. حساب یا تنظیمات مرورگر را بررسی کن.',"Speichern fehlgeschlagen. Prüfe dein Konto oder deine Browsereinstellungen.");
 });
 $('clearPractice').addEventListener('click',()=>{
   if(!ready||!settingsScope||settingsScope!==LexPractice.scope()){paint();return;}
   if(!window.confirm(tr('فهرست منابع ذخیره‌شده و پیشرفتِ همین حساب روی این دستگاه پاک شود؟',"Gemerkte Medien und Fortschritt dieses Kontos auf diesem Gerät löschen?")))return;
   dirty=false;
   status.textContent=LexPractice.clear(settingsScope)?tr('پیشرفت و فهرست این مرکز پاک شد. واژه‌ها و جای مطالعه در ریدر جدا هستند.',"Fortschritt und Liste wurden gelöscht. Wörter und Leseposition bleiben in der Leseansicht."):tr('داده پاک نشد. دوباره تلاش کن.',"Die Daten wurden nicht gelöscht. Versuche es erneut.");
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
   source.replaceChildren(new Option(tr('بدون منبع',"Ohne Medium"),''),...[...sources.values()].map(row=>new Option(row.title,row.id)));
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
   stop.textContent=phase==='pending'?tr('لغو درخواست میکروفون',"Mikrofonanfrage abbrechen"):tr('پایان ضبط',"Aufnahme beenden");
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
   try{recorder.stop();}catch{dropVoice();voiceStatus.textContent=tr('ضبط انجام نشد.',"Aufnahme fehlgeschlagen.");}
 }
 function cancelPending(){
   session++;phase='idle';syncControls();
   voiceStatus.textContent=tr('درخواست میکروفون لغو شد؛ صدایی ضبط نشد.',"Mikrofonanfrage abgebrochen. Es wurde nichts aufgenommen.");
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
   if(!local){voiceStatus.textContent=tr('صدای آلمانیِ محلی روی این مرورگر در دسترس نیست؛ متن به سرویس بیرونی ارسال نشد.',"Keine lokale deutsche Stimme verfügbar. Dein Text wurde nicht an einen externen Dienst gesendet.");return;}
   const current=reading,utterance=new SpeechSynthesisUtterance(prompt.value.trim());
   utterance.voice=local;utterance.lang=local.lang;utterance.rate=rate.value==='0.75'?.75:1;
   utterance.onend=()=>{if(current===reading){stopSpeech.disabled=true;voiceStatus.textContent=tr('خواندن متن پایان یافت.',"Vorlesen beendet.");}};
   utterance.onerror=()=>{if(current===reading){stopSpeech.disabled=true;voiceStatus.textContent=tr('پخش صدای دستگاه انجام نشد.',"Die Gerätestimme konnte nicht abgespielt werden.");}};
   stopSpeech.disabled=false;voiceStatus.textContent=tr('در حال خواندن با صدای دستگاه…',"Das Gerät liest vor …");synth.speak(utterance);
 });
 stopSpeech.addEventListener('click',()=>{stopReading();voiceStatus.textContent=tr('خواندن متوقف شد.',"Vorlesen gestoppt.");});
 audio.addEventListener('play',()=>{
   if(phase!=='idle'){audio.pause();return;}stopReading();
 });
 start.addEventListener('click',async ()=>{
   if(start.disabled)return;
   const request=++session;phase='pending';stopReading();audio.pause();syncControls();
   voiceStatus.textContent=tr('در انتظار اجازهٔ میکروفون…',"Warte auf Mikrofonfreigabe …");
   try{
     const requested=await navigator.mediaDevices.getUserMedia({audio:true,video:false});
     if(request!==session||document.hidden){stopTracks(requested);if(request===session)dropVoice();return;}
     stream=requested;recorder=new MediaRecorder(stream);
     recorder.ondataavailable=event=>{
       if(request!==session)return;
       if(event.data.size){chunks.push(event.data);bytes+=event.data.size;}
       if(bytes>5*1024*1024){dropVoice();voiceStatus.textContent=tr('ضبط از اندازهٔ مجاز بزرگ‌تر شد و نگه‌داری نشد.',"Die Aufnahme war zu groß und wurde nicht gespeichert.");}
     };
     recorder.onstop=()=>{
       if(request!==session)return;
       clearTimers();stopTracks();phase='idle';
       if(chunks.length){
         clearAudio();
         url=URL.createObjectURL(new Blob(chunks,{type:recorder.mimeType||chunks[0].type}));
         audio.src=url;audio.hidden=false;compare.hidden=false;
         voiceStatus.textContent=tr('ضبط آمادهٔ بازپخش است و به جایی ارسال نشده.',"Du kannst die Aufnahme abspielen. Sie wurde nicht übertragen.");
         $('voiceCompareTitle').focus({preventScroll:true});
       }else{voiceStatus.textContent=tr('صدایی ضبط نشد. دوباره تلاش کن.',"Kein Ton aufgenommen. Versuche es erneut.");start.focus();}
       recorder=undefined;chunks=[];bytes=0;syncControls();
     };
     recorder.onerror=()=>{if(request===session){dropVoice();voiceStatus.textContent=tr('ضبط انجام نشد.',"Aufnahme fehlgeschlagen.");start.focus();}};
     recorder.start(500);phase='recording';startTime=performance.now();updateElapsed();syncControls();
     timeout=window.setTimeout(endRecording,30000);interval=window.setInterval(updateElapsed,250);
     voiceStatus.textContent=tr('میکروفون فعال است. پس از حداکثر ۳۰ ثانیه خاموش می‌شود.',"Das Mikrofon ist an. Es geht spätestens nach 30 Sekunden aus.");
   }catch{
     if(request!==session)return;
     stopTracks();recorder=undefined;phase='idle';syncControls();
     voiceStatus.textContent=tr('ضبط شروع نشد. اجازهٔ میکروفون و تنظیمات دستگاه را بررسی کن.',"Aufnahme nicht gestartet. Prüfe den Mikrofonzugriff und deine Geräteeinstellungen.");
     start.focus();
   }
 });
 stop.addEventListener('click',()=>{if(phase==='pending'){cancelPending();return;}endRecording();});
 discard.addEventListener('click',()=>{clearAudio();voiceStatus.textContent=tr('ضبط حذف شد.',"Aufnahme gelöscht.");start.focus();});
 document.addEventListener('visibilitychange',()=>{
   if(!document.hidden)return;
   if(phase!=='idle'){dropVoice();voiceStatus.textContent=tr('برای حفظ حریم خصوصی، ضبط یا درخواست میکروفون با خروج از زبانه متوقف شد.',"Beim Verlassen des Tabs ging das Mikrofon aus oder die Anfrage wurde abgebrochen.");}
   else{audio.pause();if(!stopSpeech.disabled){stopReading();voiceStatus.textContent=tr('پخش با خروج از زبانه متوقف شد.',"Die Wiedergabe wurde beim Verlassen des Tabs gestoppt.");}}
 });
 window.addEventListener('pagehide',()=>{restoring=true;dropVoice();prompt.value='';});
 window.addEventListener('pageshow',()=>{restoring=false;syncControls();});
 syncControls();
 if(!canRecord)voiceStatus.textContent=tr('ضبط صدا در این مرورگر یا اتصال در دسترس نیست.',"Mit diesem Browser oder dieser Verbindung ist keine Aufnahme möglich.");
 void GL.boot(()=>{ready=true;paint();});
})();
