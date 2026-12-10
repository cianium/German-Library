import {openEpub} from './epub-text.js';
const tr=(fa,de)=>window.LexLocale?.t(fa,de)??fa;
const $=id=>document.getElementById(id);
const sample={id:'sample-v1',title:tr('Ein kurzer Besuch · نمونهٔ A1',"Ein kurzer Besuch · Beispiel A1"),count:1,chapter:async()=>[
  'Am Samstag besuche ich die Bibliothek. Dort ist es ruhig.',
  'Ich lese ein Buch und schreibe ein neues Wort auf.',
  'Die Bibliothek hat heute bis sechs Uhr geöffnet.'
]};
const glossary=new Map([
  ['bibliothek',['die Bibliothek',['جمع: die Bibliotheken','Plural: die Bibliotheken'],'کتابخانه','Die Bibliothek ist heute geöffnet.']],
  ['ruhig',['ruhig',['صفت','Adjektiv'],'آرام، ساکت','Hier ist es sehr ruhig.']],
  ['besuche',['besuchen',['فعل','Verb'],'دیدن یا سر زدن به جایی','Ich besuche meine Freundin.']],
  ['lese',['lesen',['فعل','Verb'],'خواندن','Ich lese jeden Abend ein Buch.']],
  ['buch',['das Buch',['جمع: die Bücher','Plural: die Bücher'],'کتاب','Das Buch ist interessant.']],
  ['wort',['das Wort',['جمع در این معنی: die Wörter','Plural in dieser Bedeutung: die Wörter'],'واژه','Dieses Wort ist neu für mich.']],
  ['geöffnet',['öffnen',['صفت مفعولی: geöffnet','Partizip II: geöffnet'],'باز، دایر','Das Geschäft ist bis sechs Uhr geöffnet.']]
]);
const storeKey='lexipfad.reader.words.v1';
const term=v=>String(v||'').trim().match(/^\p{L}[\p{L}\p{M}'’-]{0,59}$/u)?.[0]||'';
let words=[];
try{const data=JSON.parse(localStorage.getItem(storeKey)||'[]');if(Array.isArray(data))words=data.map(term).filter(Boolean).slice(0,250);}catch{}
const pointKey='lexipfad.reader.points.v1',prefsKey='lexipfad.reader.prefs.v1';
const points=new Map();
const reviewKey='lexipfad.reader.review.v1',progressKey='lexipfad.reader.progress.v1';
let reviews=new Map(),progress=new Map(),reviewing=null;
try{
  const each=(key,f)=>{const a=JSON.parse(localStorage.getItem(key)||'[]');if(Array.isArray(a))a.slice(0,250).filter(p=>Array.isArray(p)&&p.length===2).forEach(f);};
  each(reviewKey,([w,{due,stage}={}])=>{if(term(w)&&Number.isSafeInteger(due)&&due>=0&&Number.isInteger(stage)&&stage>=-1&&stage<=4)reviews.set(w,{due,stage});});
  each(pointKey,([id,point])=>{if(/^(sample-v1|[a-f0-9]{64})$/.test(id)&&Array.isArray(point)&&point.length===2&&point.every(n=>Number.isSafeInteger(n)&&n>=0))points.set(id,point);});
  each(progressKey,([id,i])=>{if(/^(sample-v1|[a-f0-9]{64})$/.test(id)&&Number.isInteger(i)&&i>=0&&i<280)progress.set(id,i);});
}catch{/* Reopen with empty local progress when storage is invalid. */}
let book=sample,pos=0,version=0,selected='',currentText=[],utterance,partIndex=0,dialogTrigger=null,audioToken=0,audioInDialog=false,wordNodes=[],wordIndices=new Map();
const dialog=$('wordDialog'),audioStatus=$('readerAudioStatus');
const output=$('readerText'),notice=$('readerStatus');
function updateWord(v){
  selected=term(v);if(!selected)return;
  $('readerWord').value=selected;const entry=glossary.get(selected.toLocaleLowerCase('de'));
  paintDefinition($('wordResult'),entry);
  $('wordSay').disabled=false;$('wordSave').disabled=words.includes(selected)||words.length>=250;
}
function paintDefinition(result,entry){
  result.replaceChildren();
  if(entry){
    const [head,grammar,meaning,sentence]=entry;
    const definition=document.createElement('strong');definition.className='reader-definition-meaning';definition.textContent=meaning;definition.lang='fa';definition.dir='rtl';
    const headword=document.createElement('bdi');headword.className='reader-definition-head';headword.lang='de';headword.dir='ltr';headword.textContent=head;
    const note=document.createElement('span');note.className='reader-definition-grammar';note.lang=tr('fa','de');note.dir=tr('rtl','ltr');note.textContent=tr(...grammar);
    const example=document.createElement('bdi');example.className='reader-definition-example';example.lang='de';example.dir='ltr';example.textContent=sentence;
    result.append(definition,headword,note,example);
  }else result.textContent=tr('برای این واژه هنوز مدخل آفلاین نداریم. می‌توانی آن را برای مرور ذخیره کنی.',"Dieses Wort ist nicht im Offline-Wörterbuch. Du kannst es trotzdem zum Wiederholen merken.");
}
function contextFor(origin){
  const row=origin?.closest('[data-reader-row]');
  if(!row)return '';
  const text=row.textContent;
  let index=0;
  for(let node=origin.previousSibling;node;node=node.previousSibling)index+=node.textContent.length;
  if(typeof Intl.Segmenter==='function'){
    const sentences=new Intl.Segmenter('de',{granularity:'sentence'}).segment(text);
    const sentence=sentences.containing(index)?.segment.trim();
    if(sentence&&sentence.length<=500)return sentence;
  }
  const left=Math.max(0,index-160),right=Math.min(text.length,index+340);
  return (left?'…':'')+text.slice(left,right).trim()+(right<text.length?'…':'');
}
function revealWord(word,origin=null){
  updateWord(word);
  if(!selected)return;
  const row=origin?.closest('[data-reader-row]');
  if(row){setPoint(Number(row.dataset.readerRow)); rove(origin);}
  const context=contextFor(origin);
  $('dialogWord').textContent=selected;
  $('dialogDefinition').replaceChildren(...Array.from($('wordResult').childNodes,node=>node.cloneNode(true)));
  $('dialogContext').textContent=context;
  $('dialogContextGroup').hidden=!context;
  $('dialogListen').disabled=!context;
  $('dialogAudioStatus').textContent='';
  $('dialogLookup').href='https://www.dwds.de/wb/'+encodeURIComponent(selected);
  $('dialogSave').disabled=$('wordSave').disabled;
  if(!dialog.open){dialogTrigger=origin||document.activeElement;dialog.showModal();}
}
dialog.addEventListener('close',()=>{
  if(dialog.open)return;
  if(audioInDialog)stopAudio();
  const active=document.activeElement;
  if(dialogTrigger?.isConnected&&(active===document.body||dialog.contains(active)))dialogTrigger.focus({preventScroll:true});
});
function rove(word){
  const previous=output.querySelector('[data-word][tabindex="0"]');
  if(previous&&previous!==word)previous.tabIndex=-1;
  if(word)word.tabIndex=0;
}
function setPoint(index){
  if(!Number.isSafeInteger(index)||index<0||index>=currentText.length)return;
  partIndex=index;
  output.querySelector('.current-paragraph')?.classList.remove('current-paragraph');
  output.children[index]?.classList.add('current-paragraph');
  points.delete(book.id);
  points.set(book.id,[pos,index]);
  try{localStorage.setItem(pointKey,JSON.stringify([...points].slice(-30)));return true;}catch{return false;}
}
function putWords(next){
  try{localStorage.setItem(storeKey,JSON.stringify(next));words=next;renderWords();}
  catch{notice.textContent=tr('این مرورگر اجازهٔ ذخیرهٔ فهرست را نداد.',"Die Liste konnte in diesem Browser nicht gespeichert werden.");}
}
const intervals=[1,3,7,14,30];
const dueWords=()=>words.filter(w=>(reviews.get(w)?.due||0)<=Date.now());
const resetReview=()=>{reviewing=null;$('reviewCard').hidden=true;$('reviewAnswer').textContent='';};
function renderDue(){
  const n=dueWords().length;
  $('reviewDue').textContent=n?new Intl.NumberFormat(tr('fa','de')).format(n)+tr(' واژه برای مرور آماده است.'," Wörter sind bereit."):tr('الان واژه‌ای برای مرور موعددار نیست.',"Gerade sind keine Wörter fällig.");
  $('reviewStart').disabled=n===0;
}
function startReview(){
  reviewing=dueWords()[0]||null;
  if(!reviewing){resetReview();renderDue();return;}
  $('reviewWord').textContent=reviewing;
  $('reviewAnswer').textContent='';
  $('reviewCard').hidden=false;
  $('reviewAgain').disabled=true;$('reviewGot').disabled=true;
  $('reviewReveal').focus();
}
function score(remembered){
  if(!reviewing||$('reviewGot').disabled)return;
  const next=new Map(reviews), stage=remembered?Math.min(4,(next.get(reviewing)?.stage??-1)+1):-1;
  next.set(reviewing,{stage,due:Date.now()+(remembered?intervals[stage]*86400000:600000)});
  try{
    localStorage.setItem(reviewKey,JSON.stringify([...next].filter(([w])=>words.includes(w))));
    reviews=next;resetReview();renderDue();
    // Grading hides the card. Keep the next keyboard stop in the review section.
    ($('reviewStart').disabled?$('review-title'):$('reviewStart')).focus();
  }
  catch{notice.textContent=tr('زمان مرور ذخیره نشد.',"Der nächste Termin konnte nicht gespeichert werden.");}
}
function renderWords(){
  const rows=words.map(word=>{const li=document.createElement('li'),b=document.createElement('button');b.type='button';b.className='soft-btn';b.lang='de';b.textContent=word;b.onclick=()=>revealWord(word,b);li.append(b);return li;});
  $('wordList').replaceChildren(...rows);$('wordClear').hidden=!words.length;$('wordSave').disabled=!selected||words.includes(selected)||words.length>=250;renderDue();
}
function stopAudio(){
  audioToken++;
  window.speechSynthesis?.cancel();
  utterance=null;audioInDialog=false;
  $('readerStop').disabled=true;$('dialogStop').disabled=true;
  $('readerPause').disabled=true;$('readerPause').textContent=tr('مکث',"Pause");
}
function speak(items,{continueBook=false,dialogMode=false}={}){
  const status=dialogMode?$('dialogAudioStatus'):audioStatus;
  const engine=window.speechSynthesis;
  const voice=engine?.getVoices().find(v=>v.localService&&/^de(?:$|[-_])/i.test(v.lang));
  if(!voice||typeof SpeechSynthesisUtterance!=='function'){
    status.textContent=tr('صدای آفلاین آلمانی پیدا نشد. در تنظیمات دستگاه صدای آلمانی نصب کن.',"Keine deutsche Offline-Stimme gefunden. Installiere eine deutsche Stimme in den Geräteeinstellungen.");
    return;
  }
  stopAudio();
  audioInDialog=dialogMode;
  const version=audioToken,rate=Number($('readerRate').value)||1,first=partIndex;
  function play(row,offset=0){
    if(version!==audioToken)return;
    const source=items[row];
    if(!source){
      stopAudio();
      status.textContent=continueBook?tr('پایان خواندن این بخش.',"Dieser Abschnitt ist zu Ende."):tr('پخش پایان یافت.',"Die Wiedergabe ist zu Ende.");return;
    }
    const remaining=source.slice(offset);
    const next=remaining.length>800?remaining.lastIndexOf(' ',800):-1;
    const size=next>0?next:Math.min(800,remaining.length);
    if(continueBook&&!offset)setPoint(first+row);
    status.textContent=continueBook?tr('در حال خواندن بند ',"Absatz wird gelesen: ")+new Intl.NumberFormat(tr('fa','de')).format(first+row+1):tr('در حال پخش تلفظ…',"Die Aussprache wird abgespielt …");
    utterance=new SpeechSynthesisUtterance(remaining.slice(0,size));
    utterance.voice=voice;utterance.lang=voice.lang;utterance.rate=rate;
    utterance.onend=()=>offset+size<source.length?play(row,offset+size):play(row+1);
    utterance.onerror=()=>{if(version!==audioToken)return;stopAudio();status.textContent=tr('پخش صدا انجام نشد.',"Der Ton konnte nicht abgespielt werden.");};
    $('readerStop').disabled=dialogMode;
    $('dialogStop').disabled=!dialogMode;
    $('readerPause').disabled=dialogMode;
    engine.speak(utterance);
  }
  play(0);
}
async function chapter(position,paragraph=0,{restore=false,announce=false}={}){
  const v=++version;
  stopAudio();audioStatus.textContent='';
  $('readerMark').disabled=true;
  $('readerNext').disabled=true;$('readerPrev').disabled=true;$('readerSpeak').disabled=true;
  output.setAttribute('aria-busy','true');
  notice.textContent=tr('در حال خواندن بخش…',"Der Abschnitt wird geladen …");
  try{
    const rows=await book.chapter(position);
    if(v!==version)return;
    const frag=document.createDocumentFragment();
    wordNodes=[];wordIndices=new Map();
    for(const [index,text] of rows.entries()){
      const p=document.createElement('p');p.dataset.readerRow=String(index);
      for(const part of text.split(/(\p{L}[\p{L}\p{M}'’-]*)/u)){
        const word=term(part);
        if(word){const span=document.createElement('span');span.dataset.word=word;span.tabIndex=-1;span.role='button';span.textContent=word;wordIndices.set(span,wordNodes.length);wordNodes.push(span);p.append(span);}else if(part)p.append(document.createTextNode(part));
      }
      frag.append(p);
    }
    output.replaceChildren(frag);currentText=rows;pos=position;$('readerBook').textContent=book.title;
    $('readerChapter').textContent=tr(`بخش ${position+1} از ${book.count}`,`Teil ${position+1} von ${book.count}`);
    notice.textContent=rows.length?'':tr('متن قابل خواندن در این بخش پیدا نشد.',"Kein Text in diesem Abschnitt gefunden.");
    if(announce)$('readerChapter').focus();
    if(rows.length){
      const index=Math.max(0,Math.min(rows.length-1,paragraph));
      setPoint(index);
      rove(output.children[index]?.querySelector('[data-word]')||output.querySelector('[data-word]'));
      if(restore&&index>0)output.children[index]?.scrollIntoView({block:'center',behavior:'instant'});
      $('readerMark').disabled=false;
      progress.delete(book.id);progress.set(book.id,position);
      try{localStorage.setItem(progressKey,JSON.stringify([...progress].slice(-30)));}catch{}
    }
  }catch{if(v===version){output.replaceChildren();currentText=[];notice.textContent=tr('این بخش از EPUB قابل خواندن نیست.',"Dieser EPUB-Abschnitt kann nicht geöffnet werden.");}}
  finally{if(v===version){output.setAttribute('aria-busy','false');$('readerPrev').disabled=position===0;$('readerNext').disabled=position+1>=book.count;$('readerSpeak').disabled=!currentText.length;pos=position;}}
}
$('readerFile').onchange=async e=>{
 const input=e.target,file=input.files?.[0];if(!file)return;input.value='';
 resetCloud();
 const rev=++version;document.body.dataset.readerLoaded='true';notice.textContent=tr('در حال باز کردن فایل…',"Datei wird geöffnet …");
 stopAudio();audioStatus.textContent='';output.setAttribute('aria-busy','true');
 $('readerPrev').disabled=true;$('readerNext').disabled=true;$('readerSpeak').disabled=true;$('readerMark').disabled=true;
 try{const parsed=await openEpub(file);if(rev!==version)return;book=parsed;const [saved,paragraph]=points.get(book.id)||[progress.get(book.id)||0,0];await chapter(Math.min(saved,book.count-1),paragraph,{restore:true,announce:false});}
 catch{if(rev===version){document.body.dataset.readerLoaded=String(book!==sample);notice.textContent=tr('EPUB باز نشد. یک EPUB متنی بدون قفل و کوچک‌تر از ۱۶ مگابایت انتخاب کن.',"Die Datei lässt sich nicht öffnen. Wähle eine EPUB-Datei mit Text ohne Kopierschutz, höchstens 16 MB.");output.setAttribute('aria-busy','false');$('readerPrev').disabled=pos===0;$('readerNext').disabled=pos+1>=book.count;$('readerSpeak').disabled=!currentText.length;$('readerMark').disabled=!currentText.length;}}
};
$('readerPrev').onclick=()=>chapter(pos-1,0,{announce:true});$('readerNext').onclick=()=>chapter(pos+1,0,{announce:true});
$('readerSpeak').onclick=()=>speak(currentText.slice(partIndex),{continueBook:true});
$('readerStop').onclick=()=>{stopAudio();audioStatus.textContent=tr('صدا متوقف شد.',"Ton gestoppt.");};
$('readerPause').onclick=()=>{
  const engine=window.speechSynthesis;
  if(!utterance||!engine)return;
  if(engine.paused){engine.resume();$('readerPause').textContent=tr('مکث',"Pause");audioStatus.textContent=tr('پخش ادامه دارد.',"Die Wiedergabe läuft weiter.");}
  else{engine.pause();$('readerPause').textContent=tr('ادامهٔ صدا',"Weiter abspielen");audioStatus.textContent=tr('پخش مکث شد.',"Wiedergabe pausiert.");}
};
$('readerMark').onclick=()=>{
  const start=Math.min(window.innerHeight*0.42,350);
  let nearest=null,distance=Infinity;
  for(const row of output.children){
    const rect=row.getBoundingClientRect();
    if(rect.bottom<=0||rect.top>=window.innerHeight)continue;
    const gap=Math.max(0,rect.top-start,start-rect.bottom);
    if(gap<distance){nearest=row;distance=gap;}
  }
  const saved=setPoint(nearest?Number(nearest.dataset.readerRow):partIndex);
  notice.textContent=saved?tr('جای خواندن ذخیره شد: بند ',"Leseposition gespeichert: Absatz ")+new Intl.NumberFormat(tr('fa','de')).format(partIndex+1)+'.':tr('مرورگر اجازهٔ ذخیرهٔ جای خواندن را نداد.',"Die Leseposition konnte in diesem Browser nicht gespeichert werden.");
};
// Account storage is deliberately separate from the existing local reader.
const cloudButtons=['readerCloudLoad','readerCloudPosition','readerCloudResume','readerCloudSaveNote','readerCloudClear'].map($);
let cloudEpoch=0,cloudJob=null,cloudPoint=null,cloudToken='';
const cloudStatus=$('readerCloudStatus'),cloudNote=$('readerCloudNote');
function resetCloud(){
 cloudEpoch++;cloudJob?.abort();cloudJob=null;cloudPoint=null;cloudToken='';cloudNote.value='';cloudNote.disabled=false;cloudStatus.textContent='';$('readerCloudResume').hidden=true;cloudButtons.forEach(b=>b.disabled=false);
}
const cloudMessage=(fa,de)=>{cloudStatus.textContent=tr(fa,de);};
async function cloudAction(action){
 if(cloudJob||output.getAttribute('aria-busy')==='true')return;
 if(action==='position'&&!currentText.length)return;
 if(action==='clear'&&!confirm(tr('یادداشت و جای مطالعه این کتاب از حساب حذف شود؟','Notiz und Lesestelle dieses Buches aus dem Konto löschen?')))return;
 const e=cloudEpoch,bookKey=book.id,controller=new AbortController();cloudJob=controller;
 cloudButtons.forEach(b=>b.disabled=true);cloudNote.disabled=true;
 const timeout=setTimeout(()=>controller.abort(),15000);
 try{
  const token=await window.LexWordAuth?.getAccessToken?.();
  if(e!==cloudEpoch||book.id!==bookKey||controller.signal.aborted)return;
  if(!token){resetCloud();cloudMessage('برای این قابلیت وارد حساب شو.','Bitte melde dich an.');return;}
  if(cloudToken&&token!==cloudToken){resetCloud();cloudMessage('نشست حساب تغییر کرده؛ دوباره داده‌های حساب را بازیابی کن.','Deine Sitzung hat sich geändert. Lade die Daten erneut.');return;}
  cloudToken=token;
  if(action==='resume'){
   const point=cloudPoint;
   if(point&&Number.isInteger(point.chapter)&&point.chapter>=0&&point.chapter<book.count)await chapter(point.chapter,point.paragraph,{restore:true,announce:true});
   return;
  }
  const body={action:'epub-'+action,bookKey};
  if(action==='position'){body.chapter=pos;body.paragraph=partIndex;}
  if(action==='note')body.note=cloudNote.value;
  const response=await fetch('/api/vocabulary',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(body),cache:'no-store',redirect:'error',signal:controller.signal});
  const result=await response.json();
  if(e!==cloudEpoch||book.id!==bookKey||controller.signal.aborted)return;
  const currentToken=await window.LexWordAuth?.getAccessToken?.();
  if(e!==cloudEpoch||book.id!==bookKey||controller.signal.aborted)return;
  if(currentToken!==token){resetCloud();return;}
  if(response.status===401){resetCloud();cloudMessage('دوباره وارد حساب شو.','Bitte melde dich erneut an.');return;}
  if(response.status===409){cloudMessage('ظرفیت ذخیره حساب پر است.','Dein Speicher ist voll.');return;}
  if(!response.ok||!result.data)throw Error('reader account');
  const data=result.data;
  if(action==='clear'){resetCloud();cloudMessage('داده‌های حساب این کتاب حذف شد؛ داده محلی دست‌نخورده است.','Kontodaten zu diesem Buch gelöscht. Lokale Daten bleiben erhalten.');return;}
  cloudPoint=Number.isInteger(data.chapter)&&Number.isInteger(data.paragraph)&&data.chapter>=0&&data.chapter<book.count&&data.paragraph>=0?{chapter:data.chapter,paragraph:data.paragraph}:null;
  $('readerCloudResume').hidden=!cloudPoint;
  // Saving only the checkpoint must not replace an unsaved personal note.
  if(action==='get'||action==='note')cloudNote.value=typeof data.note==='string'?data.note.slice(0,1500):'';
  if(action==='get')cloudMessage(data.saved?'اطلاعات حساب بازیابی شد.':'برای این کتاب هنوز داده‌ای در حساب نیست.',data.saved?'Kontodaten geladen.':'Noch keine Kontodaten zu diesem Buch.');
  else cloudMessage('در حساب ذخیره شد.','Im Konto gespeichert.');
 }catch{if(e===cloudEpoch)cloudMessage('عملیات انجام نشد. سرویس یا اتصال را بررسی کن.','Das hat nicht geklappt. Prüfe deine Verbindung.');}
 finally{clearTimeout(timeout);if(e===cloudEpoch&&cloudJob===controller){cloudJob=null;cloudButtons.forEach(b=>b.disabled=false);cloudNote.disabled=false;}}
}
$('readerCloudLoad').onclick=()=>void cloudAction('get');
$('readerCloudPosition').onclick=()=>void cloudAction('position');
$('readerCloudResume').onclick=()=>void cloudAction('resume');
$('readerCloudSaveNote').onclick=()=>void cloudAction('note');
$('readerCloudClear').onclick=()=>void cloudAction('clear');
document.addEventListener('gl:auth-changed',resetCloud);
window.addEventListener('storage',e=>{if(typeof e.key==='string'&&/^sb-.+-auth-token$/.test(e.key))resetCloud();});
window.addEventListener('pagehide',resetCloud);
function readPrefs(){
  try{
    const prefs=JSON.parse(localStorage.getItem(prefsKey)||'{}');
    if(['small','normal','large'].includes(prefs.size))$('readerSize').value=prefs.size;
    if(['0.75','1','1.25'].includes(prefs.rate))$('readerRate').value=prefs.rate;
  }catch{}
  output.dataset.size=$('readerSize').value;
}
function writePrefs(){
  output.dataset.size=$('readerSize').value;
  try{localStorage.setItem(prefsKey,JSON.stringify({size:$('readerSize').value,rate:$('readerRate').value}));}catch{}
}
$('readerSize').onchange=writePrefs;$('readerRate').onchange=writePrefs;
const saveSelected=()=>{if(selected&&!words.includes(selected)&&words.length<250)putWords([...words,selected]);};
$('wordSay').onclick=()=>speak([selected]);
$('wordSave').onclick=saveSelected;
$('dialogSay').onclick=()=>speak([selected],{dialogMode:true});
$('dialogListen').onclick=()=>speak([$('dialogContext').textContent],{dialogMode:true});
$('dialogStop').onclick=()=>{stopAudio();$('dialogAudioStatus').textContent=tr('صدا متوقف شد.',"Ton gestoppt.");};
$('dialogSave').onclick=()=>{saveSelected();$('dialogSave').disabled=$('wordSave').disabled;};
const coachButton=$('dialogCoach');
if(coachButton){
 const enable=()=>{coachButton.hidden=!window.LexWordAssist?.open;};
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',enable,{once:true});else queueMicrotask(enable);
 coachButton.addEventListener('click',()=>{
   if(!window.LexWordAssist?.open||!selected)return;
   const details={word:selected,context:$('dialogContext').textContent,opener:dialogTrigger};
   dialog.addEventListener('close',()=>window.LexWordAssist.open(details),{once:true});
   dialog.close();
 });
}

$('wordClear').onclick=()=>{if(window.confirm(tr('واژه‌های ذخیره‌شده و زمان‌بندی مرور در این مرورگر پاک شوند؟',"Gemerkte Wörter und Termine in diesem Browser löschen?"))){
 putWords([]);if(!words.length){reviews.clear();try{localStorage.removeItem(reviewKey);}catch{}resetReview();renderDue();}
}};
$('reviewStart').onclick=startReview;
$('reviewReveal').onclick=()=>{
 if(!reviewing)return;
 const e=glossary.get(reviewing.toLocaleLowerCase('de'));
 if(e)paintDefinition($('reviewAnswer'),e);else $('reviewAnswer').textContent=tr('معنی این واژه در واژه‌نامهٔ نمونه نیست؛ یادآوری خودت را بسنج.',"Das Wort ist nicht im Beispielwörterbuch. Prüfe, ob du es noch weißt.");
 $('reviewAgain').disabled=false;$('reviewGot').disabled=false;
};
$('reviewAgain').onclick=()=>score(false);$('reviewGot').onclick=()=>score(true);

$('wordSearch').onsubmit=e=>{e.preventDefault();const valid=term($('readerWord').value);if(valid)revealWord(valid);else $('wordResult').textContent=tr('برای کارت واژه، یک واژهٔ آلمانی وارد کن.',"Gib ein deutsches Wort ein.");};
$('readerWord').oninput=()=>{selected='';$('wordResult').textContent='';$('wordSave').disabled=true;$('wordSay').disabled=true;};
let hold,start,heldTarget=null,heldAt=0;
output.addEventListener('click',e=>{
  const origin=e.target.closest('[data-word]');
  if(origin===heldTarget&&Date.now()-heldAt<900)return;
  if(origin&&!window.getSelection()?.toString().trim())revealWord(origin.dataset.word,origin);
});
output.addEventListener('keydown',e=>{
  const word=e.target.closest('[data-word]');
  if(!word)return;
  if(['Enter',' '].includes(e.key)){e.preventDefault();revealWord(word.dataset.word,word);return;}
  if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;
  e.preventDefault();
  const next=wordNodes[wordIndices.get(word)+(['ArrowLeft','ArrowUp'].includes(e.key)?-1:1)];
  if(next){rove(next);next.focus();}
});
const stopHold=()=>{clearTimeout(hold);start=null;};
output.addEventListener('pointerdown',e=>{
  stopHold();heldTarget=null;
  const word=e.target.closest('[data-word]');
  if(word&&e.isPrimary&&e.button===0){
    start=[e.clientX,e.clientY];
    hold=setTimeout(()=>{heldTarget=word;heldAt=Date.now();revealWord(word.dataset.word,word);},430);
  }
});
output.addEventListener('pointermove',e=>{if(start&&Math.hypot(e.clientX-start[0],e.clientY-start[1])>9)stopHold();});
['pointerup','pointercancel','pointerleave'].forEach(event=>output.addEventListener(event,stopHold));
output.addEventListener('contextmenu',e=>{if(start&&e.target.closest('[data-word]'))e.preventDefault();});
readPrefs();renderWords();void chapter(0,points.get(sample.id)?.[1]||0);
