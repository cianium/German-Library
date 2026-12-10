(()=>{
 'use strict';
 const $=id=>document.getElementById(id);
 if(!$('coach'))return;
 const t=(fa,de)=>window.LexLocale?.t(fa,de)??fa;
 const uiLang=()=>window.LexLocale?.lang==='de'?'de':'fa';
 const plan=$('coachPlan'),planShow=$('coachPlanShow'),planHide=$('coachPlanHide');
 // Optional feedback derived only from self-marked practice on this device.
 // Never reference plan data in the text or audio request payload.
 let planScope=null;
 function hidePlan({returnFocus=false}={}){
  if(!plan)return;
  planScope=null;
  plan.hidden=true;planHide.hidden=true;planShow.setAttribute('aria-expanded','false');
  $('coachPlanStats').textContent='';$('coachPlanSteps').replaceChildren();
  if(returnFocus)planShow.focus();
 }
 function drawPlan(){
  const practice=window.LexPractice,scope=practice?.scope();
  if(!plan||!scope||scope!==planScope)return hidePlan();
  const data=practice.load(scope);
  const links=[];
  const tip=(href,fa,de)=>{links.push({href,label:t(fa,de)});};
  const format=new Intl.NumberFormat(uiLang()==='fa'?'fa-IR':'de-DE');
  let summary;
  if(!data.enabled){
   summary=t('هنوز دادهٔ محلی فعالی برای پیشنهاد شخصی وجود ندارد.','Auf diesem Gerät sind noch keine Übungsdaten aktiv.');
   tip('#progress-title','اگر خواستی، پیشرفت محلی را در تنظیمات فعال کن.','Wenn du möchtest, speichere deinen Fortschritt auf diesem Gerät.');
   tip('#voice','فعلاً یک جمله را با صدای دستگاه تمرین کن.','Übe bis dahin einen Satz mit der Gerätestimme.');
  }else{
   const completed=practice.weekProgress(data),goal=data.goal,saved=data.saved.filter(id=>!data.completed.some(row=>row.id===id)).length;
   summary=t(`این هفته ${format.format(completed)} از ${format.format(goal)} منبع را خودت کامل علامت زده‌ای؛ منابع ذخیره‌شده و تکمیل‌نشده: ${format.format(saved)}.`,`Diese Woche hast du ${format.format(completed)} von ${format.format(goal)} Medien selbst als fertig markiert. ${format.format(saved)} gemerkte Medien sind noch offen.`);
   if(completed>=goal)tip('#vocabulary','به هدف هفتگی رسیدی. اگر وقت داری واژه‌هایت را مرور کن.','Dein Wochenziel ist erreicht. Wiederhole deine Wörter, wenn du Zeit hast.');
   else if(saved)tip('#savedPracticeResources','از فهرست خودت یک منبع ناتمام انتخاب کن.','Wähle ein offenes Medium aus deiner Liste.');
   else tip('media.html','یک منبع کوتاه پیدا کن و با سرعت خودت شروع کن.','Wähle ein kurzes Medium und übe in deinem Tempo.');
   tip('#voice','برای تنوع، یک جمله را بشنو و بلند تکرار کن.','Hör einen Satz und sprich ihn nach.');
  }
  $('coachPlanStats').textContent=summary;
  $('coachPlanSteps').replaceChildren(...links.map(({href,label})=>{
   const li=document.createElement('li'),a=document.createElement('a');a.href=href;a.textContent=label;li.append(a);return li;
  }));
  plan.hidden=false;planHide.hidden=false;planShow.setAttribute('aria-expanded','true');
 }
 planShow?.addEventListener('click',()=>{planScope=window.LexPractice?.scope();drawPlan();});
 planHide?.addEventListener('click',()=>hidePlan({returnFocus:true}));
 document.addEventListener('lex:practice-changed',()=>{if(planScope)drawPlan();});
 document.addEventListener('gl:auth-changed',()=>{if(planScope&&planScope!==window.LexPractice?.scope())hidePlan();});
 document.addEventListener('gl:backend-status',()=>{if(planScope&&planScope!==window.LexPractice?.scope())hidePlan();});
 window.addEventListener('storage',e=>{if(planScope&&(!e.key||e.key==='lexipfad-practice-v1:'+planScope))drawPlan();});
 window.addEventListener('pagehide',()=>hidePlan());
 const panel=$('coachControls'),state=$('coachState'),status=$('coachStatus'),retry=$('coachRetry'),login=$('coachLogin');
 state.removeAttribute('data-de');
 const message=$('coachMessage'),context=$('coachContext'),textConsent=$('coachTextConsent'),voiceConsent=$('coachVoiceConsent'),level=$('coachLevel');
 const record=$('coachRecord'),stop=$('coachRecordStop'),audio=$('coachAudio'),preview=$('coachLocalPreview');
 const voiceSection=$('coachVoice'),voiceSupport=$('coachVoiceSupport'),cancel=$('coachCancel'),sendText=$('coachTextSend'),sendVoice=$('coachVoiceSend');
 const result=$('coachResult'),output=$('coachAnswer'),speak=$('coachSpeak'),stopSpeak=$('coachSpeakStop');
 const providerLabel=document.createElement('p');providerLabel.className='customer-panel-status';panel.prepend(providerLabel);
 const modes=[
  ['webm','audio/webm;codecs=opus'],['ogg','audio/ogg;codecs=opus'],['mp4','audio/mp4'],
  ['webm','audio/webm'],['ogg','audio/ogg']
 ];
 const codec=modes.find(([,mime])=>window.MediaRecorder?.isTypeSupported?.(mime));
 const canRecord=Boolean(codec&&navigator.mediaDevices?.getUserMedia);
 const maxBytes=270000;
 const answers=[
  ['meaning','معنی','Bedeutung'],['explanation','توضیح','Erklärung'],['example','مثال','Beispiel'],
  ['translation','ترجمه','Übersetzung'],['practice','تمرین پیشنهادی','Übungsvorschlag'],['german','پاسخ آلمانی','Antwort auf Deutsch']
 ];
 let account=null,caps=null,capsController=null,capsError=false,request=null,phase='idle',captureId=0;
 let recorder=null,stream=null,timer=null,chunks=[],size=0,blob=null,url='',reading=0,spoken='';
 const userId=()=>window.GLBackend?.currentUser?.()?.id||null;
 const say=(fa,de)=>{status.textContent=t(fa,de);};
 function sync(){
  const allowed=Boolean(caps?.available&&account);
  panel.hidden=!allowed;
  providerLabel.textContent=t('ارائه‌دهنده پاسخ: ','KI-Anbieter: ')+(caps?.provider==='anthropic'?'Anthropic':'OpenAI');
  voiceSection.hidden=!allowed||!caps?.voice;
  voiceSupport.hidden=canRecord;
  voiceSupport.textContent=t('ضبط امن در این مرورگر در دسترس نیست. از سؤال متنی استفاده کن.','Dieser Browser unterstützt keine passende Aufnahme. Stelle deine Frage schriftlich.');
  const busy=Boolean(request);
  cancel.hidden=!busy;
  sendText.disabled=!allowed||busy||phase!=='idle'||!textConsent.checked||!message.value.trim()||message.value.length>700||context.value.length>480;
  sendVoice.disabled=!allowed||!caps?.voice||busy||phase!=='idle'||!voiceConsent.checked||!blob;
  record.disabled=!allowed||!caps?.voice||busy||phase!=='idle'||!voiceConsent.checked||!canRecord;
  stop.dataset.capture=phase;
  stop.disabled=!['pending','recording'].includes(phase);
  stop.textContent=phase==='pending'?t('لغو درخواست میکروفون','Mikrofonanfrage abbrechen'):t('پایان ضبط','Aufnahme beenden');
  level.disabled=busy;
  preview.hidden=!blob;
  retry.hidden=!capsError;
  login.hidden=!caps?.available||Boolean(account);
  state.hidden=allowed;
  if(!allowed){
   state.textContent=capsError?t('وضعیت مربی بررسی نشد. دوباره تلاش کن.','Der Coach konnte nicht geprüft werden. Versuche es erneut.'):
    !caps?t('در حال بررسی دسترسی…','Verfügbarkeit wird geprüft …'):
    !caps.available?t('مربی هوشمند هنوز برای این سایت فعال نیست؛ تمرین صوتی محلی بالای همین صفحه در دسترس است.','Der KI-Coach ist hier noch nicht aktiv. Die lokale Sprechübung weiter oben bleibt verfügbar.'):
    t('برای استفاده از مربی وارد حسابت شو.','Melde dich an, um den Coach zu nutzen.');
  }
 }
 function stopReading(){
  reading++;if(!stopSpeak.hidden)window.speechSynthesis?.cancel();
  stopSpeak.hidden=true;
 }
 function clearOutput(){
  stopReading();spoken='';output.replaceChildren();result.hidden=true;speak.hidden=true;
 }
 function revokeAudio(){
  audio.pause();audio.removeAttribute('src');audio.load();
  if(url)URL.revokeObjectURL(url);
  blob=null;url='';
 }
 function stopTracks(current=stream){current?.getTracks().forEach(track=>track.stop());if(current===stream)stream=null;}
 function discardCapture(){
  captureId++;clearTimeout(timer);stopTracks();
  if(recorder?.state==='recording')try{recorder.stop();}catch{/* Already ended. */}
  recorder=null;chunks=[];size=0;phase='idle';revokeAudio();
 }
 function abortRequest(){
  const old=request;request=null;old?.controller.abort();sync();
 }
 function resetPrivate(){
  abortRequest();discardCapture();clearOutput();
  message.value='';context.value='';textConsent.checked=false;voiceConsent.checked=false;
  level.value='A1';status.textContent='';sync();
 }
 function reflectAccount(){
  const id=userId();
  if(id!==account){account=id;resetPrivate();}
  else sync();
 }
 async function checkCaps(){
  capsController?.abort();caps=null;capsError=false;sync();
  const controller=new AbortController();capsController=controller;
  try{
   const r=await fetch('/api/coach',{method:'GET',cache:'no-store',signal:controller.signal});
   if(!r.ok)throw Error();
   const data=await r.json();
   if(controller!==capsController||controller.signal.aborted)return;
   caps={available:data.available===true,voice:data.voice===true,provider:data.provider==='anthropic'?'anthropic':'openai'};
  }catch{
   if(controller!==capsController||controller.signal.aborted)return;
   capsError=true;
  }
  sync();
 }
 function showAnswer(data){
  const answer=data?.answer;
  if(!answer||typeof answer!=='object')throw Error('response');
  const fragment=document.createDocumentFragment();
  function add(label,value,language){
   if(typeof value!=='string'||!value.trim())return;
   const box=document.createElement('div'),dt=document.createElement('dt'),dd=document.createElement('dd');
   dt.textContent=label;dd.textContent=value.slice(0,3200);dd.dir='auto';if(language)dd.lang=language;
   box.append(dt,dd);fragment.append(box);
  }
  add(t('متن تشخیص داده‌شده','Erkannter Text'),data.transcript,'de');
  for(const [key,fa,de] of answers)add(t(fa,de),answer[key],['example','german'].includes(key)?'de':undefined);
  if(!fragment.childNodes.length)throw Error('response');
  output.replaceChildren(fragment);
  result.hidden=false;
  const speechText=typeof answer.example==='string'&&answer.example.trim()?answer.example:answer.german;
  spoken=typeof speechText==='string'?speechText.trim().slice(0,600):'';
  speak.hidden=!spoken;
  $('coachResultTitle').focus();
 }
 function fail(statusCode){
  if(statusCode===401||statusCode===403)say('نشست حساب را بررسی کن و دوباره وارد شو.','Prüfe deine Anmeldung und melde dich erneut an.');
  else if(statusCode===409){textConsent.checked=false;voiceConsent.checked=false;discardCapture();void checkCaps();say('ارائه‌دهنده تغییر کرده؛ دوباره بررسی و تأیید کن.','Der KI-Anbieter hat sich geändert. Bitte erneut zustimmen.');}
  else if(statusCode===429)say('درخواست‌ها زیاد است. کمی صبر کن و دوباره امتحان کن.','Zu viele Anfragen. Warte kurz und versuche es erneut.');
  else if(statusCode===413)say('ضبط بزرگ است. کوتاه‌تر ضبط کن یا سؤال متنی بفرست.','Die Aufnahme ist zu groß. Nimm kürzer auf oder frage schriftlich.');
  else say('پاسخ آماده نشد. دوباره تلاش کن یا از تمرین محلی استفاده کن.','Keine Antwort. Versuche es erneut oder nutze die lokale Sprechübung.');
 }
 const live=(job,consent)=>job===request&&!job.controller.signal.aborted&&userId()===job.account&&consent.checked;
 async function ask(mode,getPayload,consent){
  if(request||!account||account!==userId()||!consent.checked||!caps?.available||mode==='voice'&&!caps.voice)return;
  stopReading();audio.pause();clearOutput();
  const job={controller:new AbortController(),account,mode};
  request=job;sync();
  say('در حال آماده‌کردن درخواست…','Anfrage wird vorbereitet …');
  try{
   const auth=window.GLBackend?.getClient?.()?.auth;
   const sessionResult=await auth?.getSession?.();
   if(!live(job,consent))return;
   const session=sessionResult?.data?.session;
   if(sessionResult?.error||!session?.access_token||session.user?.id!==job.account){fail(401);return;}
   const payload=await getPayload();
   if(!live(job,consent))return;
   say('در انتظار پاسخ مربی…','Der Coach antwortet …');
   const res=await fetch('/api/coach',{
    method:'POST',credentials:'same-origin',cache:'no-store',signal:job.controller.signal,
    headers:{'content-type':'application/json','authorization':'Bearer '+session.access_token,'x-lexipfad-coach-provider':caps.provider},
    body:JSON.stringify({mode,language:uiLang(),level:level.value,consent:true,...payload})
   });
   if(!live(job,consent))return;
   if(!res.ok){fail(res.status);return;}
   const data=await res.json();
   if(!live(job,consent))return;
   showAnswer(data);status.textContent='';
   if(mode==='voice')revokeAudio();
  }catch{
   if(live(job,consent))fail();
  }finally{if(request===job){request=null;sync();}}
 }
 function base64(bytes){
  let binary='';
  for(let i=0;i<bytes.length;i+=0x2000)binary+=String.fromCharCode(...bytes.subarray(i,i+0x2000));
  return btoa(binary);
 }
 function captureHasFocus(){
  return document.activeElement===stop||document.activeElement===document.body;
 }
 function recoverCapture(){
  const restoreFocus=captureHasFocus();
  discardCapture();sync();
  if(restoreFocus&&!record.disabled)record.focus();
 }
 function endCapture(){
  if(phase!=='recording')return;
  phase='ending';clearTimeout(timer);sync();
  try{recorder.stop();}catch{recoverCapture();say('ضبط صدا انجام نشد.','Aufnahme fehlgeschlagen.');}
  stopTracks();
 }
 async function startCapture(){
  if(record.disabled)return;
  discardCapture();stopReading();
  const generation=++captureId,owner=account;
  const moveFocus=document.activeElement===record||document.activeElement===document.body;
  phase='pending';sync();if(moveFocus)stop.focus();say('در انتظار اجازهٔ میکروفون…','Warte auf Mikrofonfreigabe …');
  try{
   const pending=await navigator.mediaDevices.getUserMedia({audio:{channelCount:{ideal:1},echoCancellation:true},video:false});
   if(generation!==captureId||owner!==userId()||!voiceConsent.checked||document.hidden){stopTracks(pending);return;}
   stream=pending;
   recorder=new MediaRecorder(stream,{mimeType:codec[1],audioBitsPerSecond:56000});
   const mime=recorder.mimeType||codec[1];
   const cleanMime=mime.split(';',1)[0].toLowerCase();
   if(cleanMime!=='audio/'+codec[0])throw Error('format');
   const current=()=>generation===captureId&&owner===userId()&&voiceConsent.checked;
   recorder.ondataavailable=event=>{
    if(!current())return;
    if(event.data.size){chunks.push(event.data);size+=event.data.size;}
    if(size>maxBytes){recoverCapture();say('فایل ضبط بزرگ شد و نگه‌داری نشد. کوتاه‌تر ضبط کن.','Die Aufnahme war zu groß und wurde gelöscht. Nimm kürzer auf.');}
   };
   recorder.onstop=()=>{
    if(!current())return;
    clearTimeout(timer);stopTracks();
    if(chunks.length&&size){
     revokeAudio();blob=new Blob(chunks,{type:cleanMime});url=URL.createObjectURL(blob);audio.src=url;
     say('ضبط محلی آماده است. هنوز چیزی ارسال نشده است.','Die lokale Aufnahme ist bereit. Es wurde nichts gesendet.');
    }else say('صدایی ثبت نشد. دوباره امتحان کن.','Kein Ton aufgenommen. Versuche es erneut.');
    const restoreFocus=captureHasFocus();
    chunks=[];size=0;phase='idle';recorder=null;sync();
    if(restoreFocus)(blob?audio:record).focus();
   };
   recorder.onerror=()=>{if(current()){recoverCapture();say('ضبط صدا انجام نشد.','Aufnahme fehlgeschlagen.');}};
   recorder.start(250);phase='recording';sync();
   timer=setTimeout(endCapture,8000);say('میکروفون فعال است و حداکثر تا ۸ ثانیه خاموش می‌شود.','Das Mikrofon ist an. Die Aufnahme endet nach spätestens 8 Sekunden.');
  }catch{
   if(generation!==captureId)return;
   recoverCapture();say('میکروفون در دسترس نیست. می‌توانی سؤال متنی بپرسی.','Das Mikrofon ist nicht verfügbar. Du kannst schriftlich fragen.');
  }
 }
 $('coachTextForm').addEventListener('submit',e=>{
  e.preventDefault();if(sendText.disabled)return;
  const text=message.value.trim(),detail=context.value.trim();
  void ask('tutor',()=>({message:text,...(detail?{context:detail}:{})}),textConsent);
 });
 sendVoice.addEventListener('click',()=>{
  if(sendVoice.disabled)return;
  const localBlob=blob;
  void ask('voice',async()=>{
   const binary=base64(new Uint8Array(await localBlob.arrayBuffer()));
   if(!binary||binary.length>380000)throw Error('size');
   return {format:codec[0],audio:binary};
  },voiceConsent);
 });
 for(const input of [message,context])input.addEventListener('input',sync);
 textConsent.addEventListener('change',()=>{if(!textConsent.checked&&request?.mode==='tutor'){abortRequest();status.textContent='';}sync();});
 voiceConsent.addEventListener('change',()=>{
  if(!voiceConsent.checked){if(request?.mode==='voice')abortRequest();discardCapture();status.textContent='';}
  sync();
 });
 record.addEventListener('click',()=>void startCapture());
 stop.addEventListener('click',()=>{
  if(phase==='pending'){discardCapture();sync();record.focus();say('درخواست میکروفون لغو شد.','Mikrofonanfrage abgebrochen.');}
  else endCapture();
 });
 $('coachDiscard').addEventListener('click',()=>{
  if(request?.mode==='voice')abortRequest();
  discardCapture();sync();record.focus();say('ضبط از این دستگاه حذف شد.','Die Aufnahme auf diesem Gerät wurde gelöscht.');
 });
 cancel.addEventListener('click',()=>{
  const mode=request?.mode;abortRequest();
  say('درخواست متوقف شد. زمانی که ارسال شده باشد، داده قابل پس‌گرفتن نیست.','Anfrage abgebrochen. Bereits gesendete Daten lassen sich nicht zurückholen.');
  (mode==='voice'?sendVoice:sendText).focus();
 });
 $('coachClear').addEventListener('click',()=>{clearOutput();message.focus();});
 retry.addEventListener('click',()=>void checkCaps());
 speak.addEventListener('click',()=>{
  stopReading();audio.pause();
  const engine=window.speechSynthesis;
  const local=engine?.getVoices().find(v=>v.localService&&/^de(?:-|$)/i.test(v.lang));
  if(!local||!window.SpeechSynthesisUtterance){say('صدای آلمانی روی دستگاه نصب نشده؛ به سرویس بیرونی ارسال نشد.','Keine lokale deutsche Stimme. Es wurde nichts dafür gesendet.');return;}
  const index=reading,utterance=new SpeechSynthesisUtterance(spoken);
  utterance.voice=local;utterance.lang=local.lang;
  const done=()=>{if(index===reading)stopSpeak.hidden=true;};
  utterance.onend=done;utterance.onerror=done;stopSpeak.hidden=false;engine.speak(utterance);
 });
 stopSpeak.addEventListener('click',stopReading);
 audio.addEventListener('play',stopReading);
 document.addEventListener('gl:auth-changed',reflectAccount);
 document.addEventListener('gl:backend-status',reflectAccount);
 document.addEventListener('visibilitychange',()=>{
  if(!document.hidden)return;
  stopReading();audio.pause();
  if(phase!=='idle'){discardCapture();say('با خروج از زبانه، میکروفون متوقف شد.','Das Mikrofon wurde beim Tab-Wechsel gestoppt.');}
  if(request){abortRequest();say('درخواست با خروج از زبانه متوقف شد.','Anfrage beim Tab-Wechsel abgebrochen.');}
  sync();
 });
 window.addEventListener('pagehide',()=>{capsController?.abort();resetPrivate();});
 window.addEventListener('pageshow',e=>{if(e.persisted){reflectAccount();void checkCaps();}});
 reflectAccount();void checkCaps();
})();
