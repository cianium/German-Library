/* Lexipfad word help: learner-selected prose only; authored markup stays untouched. */
(()=>{
 'use strict';
 const doc=document,win=window;
 const language=win.LexLocale?.lang==='fa'||(!win.LexLocale&&doc.documentElement.lang==='fa')?'fa':'de';
 const T=(fa,de)=>language==='fa'?fa:de;
 const surfaceSelector='[data-lex-word-surface]';
 const excluded='a,button,input,textarea,select,summary,label,pre,code,[role="button"],[contenteditable]:not([contenteditable="false"]),[data-reader-row],#readerText,[data-lex-word-ignore]';
 const proseSelector='p,li,blockquote,dd,[data-lex-word-prose]';
 const wordPattern=/^\p{Script=Latin}[\p{Script=Latin}\p{M}'’\u2010\u2011-]{0,59}$/u;
 const wordOnly=text=>{const s=String(text||'').trim();return wordPattern.test(s)?s:'';};
 const phraseOnly=value=>{
  if(typeof value!=='string'||value.length>240)return '';
  const text=value.trim().replace(/\s+/gu,' ');
  if(!/^[\p{Script=Latin}\p{M}\d ,.;:!?…„“”"'’()–—-]+$/u.test(text))return '';
  return (text.match(/\p{Script=Latin}[\p{Script=Latin}\p{M}]*/gu)||[]).length>=2?text:'';
 };
 const savedKey='lexipfad.reader.words.v1';
 const coachUrl=new URL('/api/coach',location.origin).href;
 // Same deliberately small, existing sample glossary as the private EPUB reader.
 const lexicalDetails=new Map([
 ['bibliothek',{lemma:'Bibliothek',article:'die',plural:'Bibliotheken',pos:['اسم','Nomen'],translation:'کتابخانه امروز باز است.'}],
 ['buch',{lemma:'Buch',article:'das',plural:'Bücher',pos:['اسم','Nomen'],translation:'کتاب جالب است.'}],
 ['wort',{lemma:'Wort',article:'das',plural:'Wörter / Worte',pos:['اسم','Nomen'],translation:'این واژه برای من جدید است.'}],
 ['ruhig',{lemma:'ruhig',pos:['صفت','Adjektiv'],translation:'اینجا خیلی آرام است.'}],
 ['besuche',{lemma:'besuchen',pos:['فعل','Verb'],conjugation:'ich besuche · du besuchst · er besucht',translation:'من به دیدن دوستم می‌روم.'}],
 ['lese',{lemma:'lesen',pos:['فعل','Verb'],conjugation:'ich lese · du liest · er liest',translation:'من هر شب یک کتاب می‌خوانم.'}],
 ['geöffnet',{lemma:'öffnen',pos:['صفت فعلی / Partizip II','Partizip II / Adjektiv'],translation:'فروشگاه تا ساعت شش باز است.'}]
 ]);
 const glossary=new Map([
  ['bibliothek',['کتابخانه','Bibliothek: Ein Ort mit Büchern.','Die Bibliothek ist heute geöffnet.']],
  ['ruhig',['آرام، ساکت','Es ist leise.','Hier ist es sehr ruhig.']],
  ['besuche',['دیدن یا سر زدن به جایی','Ich gehe zu jemandem oder an einen Ort.','Ich besuche meine Freundin.']],
  ['lese',['خواندن','Ich sehe Wörter in einem Text und verstehe sie.','Ich lese jeden Abend ein Buch.']],
  ['buch',['کتاب','Ein Text mit vielen Seiten.','Das Buch ist interessant.']],
  ['wort',['واژه','Ein Teil von einem Satz.','Dieses Wort ist neu für mich.']],
  ['geöffnet',['باز، دایر','Es ist offen. Man kann hineingehen.','Das Geschäft ist bis sechs Uhr geöffnet.']]
 ]);
 function dom(tag,attrs={},text=''){
  const node=doc.createElement(tag);
  for(const [name,value] of Object.entries(attrs))node.setAttribute(name,value);
  if(text)node.textContent=text;
  return node;
 }
 const button=(text,classes='soft-btn')=>dom('button',{type:'button',class:classes},text);
 function prose(node){
  const element=node?.nodeType===Node.ELEMENT_NODE?node:node?.parentElement;
  const paragraph=element?.closest(proseSelector);
  const proseLanguage=element?.closest('[lang]');
  if(proseLanguage&&proseLanguage!==doc.documentElement&&!/^de(?:-|$)/i.test(proseLanguage.lang))return null;
  if(!paragraph||element.closest(excluded)||paragraph.closest(excluded)||!paragraph.closest(surfaceSelector)||!paragraph.getClientRects().length)return null;
  return paragraph;
 }
 function offsetIn(block,node,offset){
  try{const r=doc.createRange();r.selectNodeContents(block);r.setEnd(node,offset);return r.toString().length;}catch{return 0;}
 }
 function passage(block,node,offset){
  const text=block.textContent||'',index=Math.min(Math.max(0,offsetIn(block,node,offset)),Math.max(0,text.length-1));
  if(!text.trim())return '';
  const fallback=()=>{const left=Math.max(0,index-130),right=Math.min(text.length,left+355);return (left?'…':'')+text.slice(left,right).trim()+(right<text.length?'…':'');};
  // Skip ICU segmentation on giant imported paragraphs; bound either path.
  if(text.length<24000&&typeof Intl.Segmenter==='function'){
   try{const sentence=new Intl.Segmenter('de',{granularity:'sentence'}).segment(text).containing(index)?.segment.trim();if(sentence&&sentence.length<=360)return sentence;}catch{}
  }
  return fallback();
 }
 function selectionRecord(){
  const s=win.getSelection?.();
  if(!s||s.rangeCount!==1||s.isCollapsed)return null;
  const r=s.getRangeAt(0),text=r.toString(),word=wordOnly(text)||phraseOnly(text);
  if(!word||r.startContainer.nodeType!==Node.TEXT_NODE||r.endContainer.nodeType!==Node.TEXT_NODE)return null;
  const block=prose(r.startContainer);
  if(!block||prose(r.endContainer)!==block)return null;
  // Do not include linked, editable, private or differently tagged inline text.
  if(r.startContainer!==r.endContainer){
   const fragment=r.cloneContents();
   if(fragment.querySelector(excluded)||Array.from(fragment.querySelectorAll('[lang]')).some(el=>!/^de(?:-|$)/i.test(el.lang)))return null;
  }
  return {word,context:passage(block,r.startContainer,r.startOffset)};
 }
 function pointedWord(x,y){
  const point=doc.caretPositionFromPoint?.(x,y)||doc.caretRangeFromPoint?.(x,y);
  const target=point?.offsetNode||point?.startContainer,offset=point?.offset??point?.startOffset;
  if(target?.nodeType!==Node.TEXT_NODE||!Number.isInteger(offset))return null;
  const block=prose(target);if(!block)return null;
  const parsed=/\p{Script=Latin}[\p{Script=Latin}\p{M}'’\u2010\u2011-]*/gu;
  for(const token of target.nodeValue.matchAll(parsed)){
   const start=token.index,end=start+token[0].length;
   if(start>offset)break;
   if(offset>end||!wordOnly(token[0]))continue;
   const box=doc.createRange();box.setStart(target,start);box.setEnd(target,end);
   const hit=Array.from(box.getClientRects()).some(b=>x>=b.left-2&&x<=b.right+2&&y>=b.top-2&&y<=b.bottom+2);
   if(hit)return {word:token[0],context:passage(block,target,start)};
  }
  return null;
 }
 const tool=button(T('کمک واژه','Wort erklären'),'primary-btn lex-word-entry');
 tool.hidden=true;tool.setAttribute('aria-haspopup','dialog');
 const dialog=dom('dialog',{class:'neo-card lex-word-dialog','aria-labelledby':'lexWordTitle'});
 if(typeof dialog.showModal!=='function')return;
 const close=button(T('بستن','Schließen'));close.autofocus=true;
 const wordTitle=dom('h2',{id:'lexWordTitle',lang:'de',dir:'ltr'});
 const dialogHeader=dom('header',{class:'lex-word-header'});dialogHeader.append(wordTitle,close);dialog.append(dialogHeader);
 const definition=dom('div',{class:'lex-word-definition'});
 const contextHeading=dom('h3',{},T('جملهٔ منبع','Satz aus dem Text'));
 const contextText=dom('blockquote',{class:'lex-word-context',lang:'de',dir:'auto'});
 const contextGroup=dom('section');contextGroup.append(contextHeading,contextText);
 const controls=dom('div',{class:'lex-word-controls'});
 const say=button(T('تلفظ واژه','Wort hören')),sayContext=button(T('شنیدن جمله','Satz hören')),stop=button(T('توقف صدا','Ton stoppen')),save=button(T('ذخیره برای مرور','Zum Wiederholen merken'),'primary-btn');
 const feedback=dom('p',{role:'status',class:'lex-word-feedback'});
 const accountSave=button(T('افزودن به دفترچه خصوصی','In meine Wortliste'));
 const accountForm=dom('form',{class:'lex-word-coach',hidden:''});
 const accountMeaning=dom('input',{type:'text',required:'',maxlength:'500',class:'input',dir:'auto','aria-label':T('معنی پارسی','Bedeutung auf Persisch'),placeholder:T('معنی پارسی را وارد کن','Bedeutung auf Persisch')});
 const accountSubmit=dom('button',{type:'submit',class:'primary-btn'},T('ذخیره در حساب','Im Konto speichern'));
 const accountHint=dom('p',{},T('واژه، معنی و جمله همراه در حساب تو ذخیره می‌شوند.','Wort, Bedeutung und Satz werden in deinem Konto gespeichert.'));
 accountForm.append(accountHint,accountMeaning,accountSubmit);
 controls.append(accountSave);
 controls.append(say,sayContext,stop,save);
 dialog.append(definition,contextGroup,controls,accountForm,feedback);
 const coach=dom('details',{class:'lex-word-coach'});
 const coachSummary=dom('summary',{},T('توضیح بیشتر با دستیار (اختیاری)','KI-Hilfe (optional)'));
 const coachHint=dom('p',{},T('فقط انتخاب تو و جمله همراه برای پاسخ ارسال می‌شوند. بدون رضایت تو هیچ متنی ارسال نمی‌شود.','Nur deine Auswahl und der Satz unten werden gesendet. Ohne deine Zustimmung wird kein Text gesendet.'));
 const coachLabel=dom('label',{for:'lexWordCoachContext'},T('جملهٔ همراه (اختیاری)','Satz dazu (optional)'));
 const coachContext=dom('textarea',{id:'lexWordCoachContext',maxlength:'360',rows:'2',dir:'auto',class:'input'});
 const agree=dom('input',{type:'checkbox'});
 const agreeLabel=dom('label',{class:'lex-word-consent'});
 agreeLabel.append(agree,dom('span',{},T('می‌خواهم متن انتخابی و جمله همراه برای پاسخ ارسال شوند.','Ich möchte meine Auswahl und diesen Satz für eine Antwort senden.')));
 const ask=button(T('درخواست توضیح','Erklärung anfragen'),'primary-btn');
 const coachStatus=dom('p',{role:'status',class:'lex-word-feedback'});
 const coachAnswer=dom('div',{class:'lex-word-answer'});
 coach.append(coachSummary,coachHint,coachLabel,coachContext,agreeLabel,ask,coachStatus,coachAnswer);dialog.append(coach);
 let current=null,pendingSelection=null,focusOrigin=null,press=null,deliberate=0,speechRun=0,controller=null,saveController=null;
 const synth=win.speechSynthesis;
 function stopSpeech(){
  speechRun++;synth?.cancel();stop.disabled=true;
 }
 function pronounce(text){
  if(!text)return;
  stopSpeech();
  const voice=synth?.getVoices().find(v=>v.localService===true&&/^de(?:[-_]|$)/i.test(v.lang));
  if(!voice||typeof win.SpeechSynthesisUtterance!=='function'){feedback.textContent=T('صدای آلمانی آفلاین در دسترس نیست؛ چیزی ارسال نشد.','Keine deutsche Offline-Stimme verfügbar. Es wurde nichts gesendet.');return;}
  const token=speechRun,line=new win.SpeechSynthesisUtterance(text);
  line.lang=voice.lang;line.voice=voice;
  line.onend=()=>{if(token===speechRun)stop.disabled=true;};
  line.onerror=()=>{if(token===speechRun){stop.disabled=true;feedback.textContent=T('پخش صدا انجام نشد.','Ton nicht verfügbar.');}};
  try{stop.disabled=false;feedback.textContent='';synth.speak(line);}catch{stop.disabled=true;feedback.textContent=T('پخش صدا انجام نشد.','Ton nicht verfügbar.');}
 }
 function savedWords(){
  try{const raw=JSON.parse(localStorage.getItem(savedKey)||'[]');return Array.isArray(raw)?raw.map(wordOnly).filter(Boolean).slice(0,250):[];}catch{return [];}
 }
 function updateSave(){
  const words=savedWords(),present=current&&words.some(w=>w.toLocaleLowerCase('de')===current.word.toLocaleLowerCase('de'));
  save.hidden=Boolean(current&&!wordOnly(current.word));
  save.disabled=save.hidden||Boolean(present)||words.length>=250;
  save.textContent=present?T('برای مرور ذخیره شد','Gemerkt'):T('ذخیره برای مرور','Zum Wiederholen merken');
 }
 function suspendCoach(){controller?.abort();controller=null;}
 function resetCoach(){
  suspendCoach();coach.open=false;coachContext.value='';agree.checked=false;agree.disabled=false;coachContext.disabled=false;ask.disabled=true;coachStatus.textContent='';coachAnswer.replaceChildren();
 }
 function show(record,opener){
  if(!record||dialog.open)return false;
  focusOrigin=opener?.isConnected?opener:doc.activeElement!==doc.body?doc.activeElement:null;
  current=record;wordTitle.textContent=record.word;
  const lookup=record.word.toLocaleLowerCase('de');
  const found=glossary.get(lookup),details=lexicalDetails.get(lookup);
  definition.replaceChildren();
  say.textContent=wordOnly(record.word)?T('تلفظ واژه','Wort hören'):T('شنیدن متن انتخابی','Text hören');
  if(found){
   definition.append(dom('p',{},language==='fa'?found[0]:found[1]),dom('p',{lang:'de',dir:'ltr',class:'lex-word-example'},found[2]));
   definition.append(dom('p',{dir:'auto',lang:language==='fa'?'de':'fa'},language==='fa'?found[1]:found[0]));
   if(details){
    const pairs=[[T('شکل پایه','Grundform'),details.lemma],[T('آرتیکل','Artikel'),details.article],[T('جمع','Plural'),details.plural],[T('نوع واژه','Wortart'),T(...details.pos)],[T('صرف فعل','Verbformen'),details.conjugation],[T('ترجمه مثال','Beispiel auf Persisch'),details.translation]];
    for(const [label,value] of pairs)if(value)definition.append(dom('p',{dir:'auto'},label+': '+value));
   }
   record.localMeaning=found[0];record.localDetails=details||null;
  }else definition.append(dom('p',{},wordOnly(record.word)?T('این واژه در واژه‌نامهٔ کوچکِ آفلاین نیست.','Das Wort steht nicht im kleinen Offline-Wörterbuch.'):T('برای تحلیل عبارت یا جمله، با رضایت خودت از دستیار کمک بگیر.','Du kannst die KI nach diesem Text fragen.')));
  contextText.textContent=record.context;contextGroup.hidden=!record.context;sayContext.hidden=!record.context;
  feedback.textContent='';stop.disabled=true;resetCoach();coachContext.value=record.context;accountForm.hidden=true;accountMeaning.value='';accountSubmit.disabled=false;accountMeaning.disabled=false;accountSave.disabled=false;
  updateSave();tool.hidden=true;dialog.showModal();return true;
 }
 function clearPress(){clearTimeout(press?.timer);press=null;}
 function onClose(){
  stopSpeech();resetCoach();saveController?.abort();saveController=null;accountMeaning.value='';accountForm.hidden=true;current=null;
  const restore=focusOrigin;focusOrigin=null;syncSelection();
  if(restore?.isConnected&&!restore.hidden)restore.focus({preventScroll:true});
 }
 function syncSelection(){
  pendingSelection=selectionRecord();
  tool.textContent=pendingSelection&&!wordOnly(pendingSelection.word)?T('تحلیل متن','Text erklären'):T('کمک واژه','Wort erklären');
  tool.hidden=dialog.open||!pendingSelection;
 }
 async function token(){
  try{
   if(typeof win.LexWordAuth?.getAccessToken==='function')return await win.LexWordAuth.getAccessToken();
   const result=await win.GLBackend?.getClient?.()?.auth?.getSession?.();
   return result?.data?.session?.access_token||'';
  }catch{return '';}
 }
 const fail=(message)=>Object.assign(Error(message),{learnerMessage:true});
 async function askForHelp(){
  if(!current||!agree.checked||controller)return;
  const request=new AbortController();controller=request;ask.disabled=true;agree.disabled=true;coachContext.disabled=true;coachAnswer.replaceChildren();
  const timeout=setTimeout(()=>{if(controller===request){request.abort();controller=null;ask.disabled=!agree.checked;agree.disabled=false;coachContext.disabled=false;coachStatus.textContent=T('مهلت پاسخ تمام شد. دوباره تلاش کن.','Zeit abgelaufen. Versuche es noch einmal.');}},24000);
  const chosen=current.word,context=coachContext.value.trim().slice(0,360);
  const selection=wordOnly(chosen)?{mode:'word',word:chosen}:{mode:'phrase',message:chosen};
  coachStatus.textContent=T('در حال بررسی دسترسی…','Verfügbarkeit wird geprüft …');
  try{
   const status=await fetch(coachUrl,{method:'GET',cache:'no-store',signal:request.signal,redirect:'error'});
   const info=status.ok?await status.json():{};
   if(info.available!==true)throw fail(T('دستیار فعلاً در دسترس نیست؛ متن ارسال نشد.','Die KI-Hilfe ist nicht verfügbar. Es wurde kein Text gesendet.'));
   const provider=info.provider==='anthropic'?'anthropic':'openai';
   if(provider==='anthropic'&&!win.confirm(T('متن انتخابی برای Anthropic فرستاده می‌شود. موافق هستی؟','Deine Auswahl wird an Anthropic gesendet. Bist du einverstanden?')))throw fail(T('ارسال لغو شد.','Senden abgebrochen.'));
   const access=await token();
   if(request.signal.aborted)return;
   if(typeof access!=='string'||access.length<16||access.length>8192||/\s/.test(access))throw fail(T('برای استفاده از دستیار وارد حساب شو. متن ارسال نشد.','Melde dich für die KI-Hilfe an. Es wurde kein Text gesendet.'));
   const answer=await fetch(coachUrl,{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+access,'x-lexipfad-coach-provider':provider},body:JSON.stringify({...selection,language,level:'A1',context,consent:true}),cache:'no-store',signal:request.signal,redirect:'error'});
   if(answer.status===429)throw fail(T('سهمیهٔ امروز دستیار تمام شده.','Dein KI-Limit für heute ist erreicht.'));
   if(answer.status===401)throw fail(T('نشست حساب اعتبار ندارد؛ دوباره وارد شو.','Deine Anmeldung ist abgelaufen. Melde dich erneut an.'));
   if(!answer.ok)throw fail(T('دستیار پاسخ نداد. دوباره تلاش کن.','Keine Antwort von der KI-Hilfe. Versuche es erneut.'));
   const payload=(await answer.json()).answer;
   if(request.signal.aborted||current?.word!==chosen)return;
   const keys=[['meaningFa',T('معنی پارسی','Bedeutung auf Persisch')],['meaning',T('معنی در جمله','Bedeutung im Satz')],['lemma',T('شکل پایه','Grundform')],['article',T('آرتیکل','Artikel')],['plural',T('جمع','Plural')],['partOfSpeech',T('نوع واژه','Wortart')],['conjugation',T('صرف','Verbformen')],['synonyms',T('مترادف','Ähnliche Wörter')],['antonyms',T('متضاد','Gegenteile')],['explanation',T('توضیح','Erklärung')],['example',T('مثال','Beispiel')],['exampleTranslationFa',T('ترجمه پارسی مثال','Beispiel auf Persisch')],['translation',T('ترجمه','Übersetzung')],['practice',T('تمرین','Übung')],['german',T('آلمانی ساده','Einfaches Deutsch')]];
   current.aiMeaning=typeof payload?.meaningFa==='string'?payload.meaningFa.trim().slice(0,500):'';
   const rows=[];
   for(const [key,label] of keys)if(typeof payload?.[key]==='string'&&payload[key].trim()){
    const item=dom('div');item.append(dom('h3',{},label),dom('p',{dir:'auto'},payload[key].trim().slice(0,1200)));rows.push(item);
   }
   if(!rows.length)throw fail(T('دستیار پاسخ قابل نمایش نداد.','Die KI-Hilfe hat keine passende Antwort geliefert.'));
   coachAnswer.replaceChildren(...rows);coachStatus.textContent=T('پاسخ دستیار آماده است. ممکن است نیاز به بررسی داشته باشد.','Die KI-Antwort ist da. Prüfe, ob sie passt.');
  }catch(error){
   if(!request.signal.aborted)coachStatus.textContent=error?.learnerMessage?error.message:T('اتصال به دستیار برقرار نشد.','Die KI-Hilfe ist nicht erreichbar.');
  }finally{
   clearTimeout(timeout);
   if(controller===request){controller=null;ask.disabled=!agree.checked;agree.disabled=false;coachContext.disabled=false;}
  }
 }
 function init(){
  doc.body.append(tool,dialog);
  win.LexWordAssist=Object.freeze({open({word,context='',opener}={}){
   const bounded=wordOnly(word)||phraseOnly(word);if(!bounded)return false;
   return show({word:bounded,context:typeof context==='string'?context.trim().slice(0,360):''},opener);
  }});
  tool.addEventListener('pointerdown',event=>event.preventDefault()); // retain the user's selection until click
  tool.addEventListener('click',()=>show(pendingSelection));
  close.addEventListener('click',()=>dialog.close());
  dialog.addEventListener('close',onClose);
  say.addEventListener('click',()=>pronounce(current?.word));
  sayContext.addEventListener('click',()=>pronounce(current?.context));
  stop.addEventListener('click',()=>{stopSpeech();feedback.textContent=T('صدا متوقف شد.','Ton gestoppt.');});
  save.addEventListener('click',()=>{
   if(!current||save.disabled||!wordOnly(current.word))return;
   try{const list=savedWords();if(list.length>=250)return;localStorage.setItem(savedKey,JSON.stringify([current.word,...list]));updateSave();feedback.textContent=T('فقط در این مرورگر ذخیره شد.','Nur in diesem Browser gemerkt.');}catch{feedback.textContent=T('ذخیره انجام نشد.','Speichern fehlgeschlagen.');}
  });
  accountSave.addEventListener('click',()=>{
   if(!current||saveController)return;accountForm.hidden=!accountForm.hidden;
   if(!accountForm.hidden){if(!accountMeaning.value)accountMeaning.value=current.localMeaning||current.aiMeaning||'';accountMeaning.focus();}
  });
  accountForm.addEventListener('submit',async event=>{
   event.preventDefault();if(!current||saveController||!accountMeaning.value.trim())return;
   const record=current,meaning=accountMeaning.value,request=new AbortController();saveController=request;accountSubmit.disabled=true;accountMeaning.disabled=true;
   const timeout=setTimeout(()=>request.abort(),15000);
   try{
    const availability=await fetch('/api/vocabulary',{cache:'no-store',redirect:'error',signal:request.signal});
    if(!availability.ok||(await availability.json()).available!==true)throw fail(T('دفترچه آنلاین فعلاً فعال نیست.','Die Online-Wortliste ist noch nicht verfügbar.'));
    const access=await token();if(request.signal.aborted)return;
    if(typeof access!=='string'||access.length<16||access.length>8192||/\s/.test(access))throw fail(T('ابتدا وارد حساب شو.','Bitte melde dich an.'));
    const res=await fetch('/api/vocabulary',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+access},body:JSON.stringify({action:'save',word:record.word,meaning,context:record.context,...(record.localDetails&&meaning===record.localMeaning?{article:record.localDetails.article||'',plural:record.localDetails.plural||''}:{})}),cache:'no-store',redirect:'error',signal:request.signal});
    if(!res.ok)throw fail(T('ذخیره در حساب انجام نشد.','Speichern hat nicht geklappt.'));
    const payload=await res.json();if(request.signal.aborted||current!==record)return;
    feedback.textContent=payload.data?.created?T('در دفترچه خصوصی و فلش‌کارت‌ها ذخیره شد.','In deiner Wortliste und deinen Karten gespeichert.'):T('این معنی قبلاً ذخیره شده است.','Diese Bedeutung ist schon gespeichert.');
    accountForm.hidden=true;accountMeaning.value='';
   }catch(error){if(current===record&&!request.signal.aborted)feedback.textContent=error?.learnerMessage?error.message:T('ارتباط برقرار نشد.','Keine Verbindung.');}
   finally{clearTimeout(timeout);if(saveController===request){if(request.signal.aborted&&current===record)feedback.textContent=T('مهلت ذخیره تمام شد.','Zeit abgelaufen.');saveController=null;accountSubmit.disabled=false;accountMeaning.disabled=false;}}
  });
  agree.addEventListener('change',()=>{ask.disabled=!agree.checked||Boolean(controller);});
  ask.addEventListener('click',()=>void askForHelp());
  doc.addEventListener('selectionchange',syncSelection);
  doc.addEventListener('pointerdown',event=>{
   clearPress();
   if(dialog.open||!event.isPrimary||event.button!==0||event.pointerType==='mouse'||!prose(event.target))return;
   const {clientX:x,clientY:y,pointerId:id}=event;
   press={x,y,id,timer:setTimeout(()=>{if(press?.id!==id)return;clearPress();const record=pointedWord(x,y);if(record){deliberate=performance.now();show(record);}},600)};
  },{passive:true});
  doc.addEventListener('pointermove',event=>{if(press?.id===event.pointerId&&Math.hypot(event.clientX-press.x,event.clientY-press.y)>10)clearPress();},{passive:true});
  for(const name of ['pointerup','pointercancel','scroll'])doc.addEventListener(name,clearPress,{capture:true,passive:true});
  doc.addEventListener('contextmenu',event=>{if(dialog.open&&performance.now()-deliberate<1200&&prose(event.target))event.preventDefault();});
  const scrub=()=>{if(dialog.open){stopSpeech();resetCoach();saveController?.abort();saveController=null;accountForm.hidden=true;accountMeaning.value='';accountSubmit.disabled=false;accountMeaning.disabled=false;if(current)current.aiMeaning='';coachContext.value=current?.context||'';}};
  doc.addEventListener('gl:auth-changed',scrub);
  win.addEventListener('storage',e=>{if(typeof e.key==='string'&&/^sb-.+-auth-token$/.test(e.key))scrub();});
  doc.addEventListener('visibilitychange',()=>{if(doc.hidden){clearPress();scrub();}});
 }
 if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
