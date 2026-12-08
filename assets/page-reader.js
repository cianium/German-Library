import {openEpub} from './epub-text.js';
const $=id=>document.getElementById(id);
const sample={id:'sample-v1',title:'Ein kurzer Besuch · نمونهٔ A1',count:1,chapter:async()=>[
  'Am Samstag besuche ich die Bibliothek. Dort ist es ruhig.',
  'Ich lese ein Buch und schreibe ein neues Wort auf.',
  'Die Bibliothek hat heute bis sechs Uhr geöffnet.'
]};
const glossary=new Map([
  ['bibliothek',['die Bibliothek · جمع: die Bibliotheken','کتابخانه','Die Bibliothek ist heute geöffnet.']],
  ['ruhig',['ruhig · صفت','آرام، ساکت','Hier ist es sehr ruhig.']],
  ['besuche',['besuchen · فعل','دیدن یا سر زدن به جایی','Ich besuche meine Freundin.']],
  ['lese',['lesen · فعل','خواندن','Ich lese jeden Abend ein Buch.']],
  ['buch',['das Buch · جمع: die Bücher','کتاب','Das Buch ist interessant.']],
  ['wort',['das Wort · جمع در این معنی: die Wörter','واژه','Dieses Wort ist neu für mich.']],
  ['geöffnet',['öffnen · صفت مفعولی: geöffnet','باز، دایر','Das Geschäft ist bis sechs Uhr geöffnet.']]
]);
const storeKey='lexipfad.reader.words.v1';
const term=v=>String(v||'').trim().match(/^\p{L}[\p{L}\p{M}'’-]{0,59}$/u)?.[0]||'';
let words=[];
try{const data=JSON.parse(localStorage.getItem(storeKey)||'[]');if(Array.isArray(data))words=data.map(term).filter(Boolean).slice(0,250);}catch{}
const reviewKey='lexipfad.reader.review.v1',progressKey='lexipfad.reader.progress.v1';
let reviews=new Map(),progress=new Map(),reviewing=null;
try{
  const each=(key,f)=>{const a=JSON.parse(localStorage.getItem(key)||'[]');if(Array.isArray(a))a.slice(0,250).filter(p=>Array.isArray(p)&&p.length===2).forEach(f);};
  each(reviewKey,([w,{due,stage}={}])=>{if(term(w)&&Number.isSafeInteger(due)&&due>=0&&Number.isInteger(stage)&&stage>=-1&&stage<=4)reviews.set(w,{due,stage});});
  each(progressKey,([id,i])=>{if(/^(sample-v1|[a-f0-9]{64})$/.test(id)&&Number.isInteger(i)&&i>=0&&i<280)progress.set(id,i);});
}catch{/* Reopen with empty local progress when storage is invalid. */}
let book=sample,pos=0,version=0,selected='',currentText=[],utterance;
const output=$('readerText'),notice=$('readerStatus');
function updateWord(v){
  selected=term(v);if(!selected)return;
  $('readerWord').value=selected;const entry=glossary.get(selected.toLocaleLowerCase('de'));
  const result=$('wordResult');result.replaceChildren();
  if(entry){
    const strong=document.createElement('bdi');strong.lang='de';strong.dir='ltr';strong.textContent=entry[0];
    const example=document.createElement('bdi');example.lang='de';example.dir='ltr';example.textContent=entry[2];
    result.append(strong,document.createTextNode(' | '+entry[1]+' | '),example);
  }else result.textContent='برای این واژه هنوز مدخل آفلاین نداریم. می‌توانی آن را برای مرور ذخیره کنی.';
  $('wordSay').disabled=false;$('wordSave').disabled=words.includes(selected)||words.length>=250;
}
function revealWord(word){
  updateWord(word);
  $('wordResult').scrollIntoView({block:'nearest',behavior:'instant'});
}
function putWords(next){
  try{localStorage.setItem(storeKey,JSON.stringify(next));words=next;renderWords();}
  catch{notice.textContent='این مرورگر اجازهٔ ذخیرهٔ فهرست را نداد.';}
}
const intervals=[1,3,7,14,30];
const dueWords=()=>words.filter(w=>(reviews.get(w)?.due||0)<=Date.now());
const resetReview=()=>{reviewing=null;$('reviewCard').hidden=true;$('reviewAnswer').textContent='';};
function renderDue(){
  const n=dueWords().length;
  $('reviewDue').textContent=n?new Intl.NumberFormat('fa').format(n)+' واژه برای مرور آماده است.':'الان واژه‌ای برای مرور موعددار نیست.';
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
  try{localStorage.setItem(reviewKey,JSON.stringify([...next].filter(([w])=>words.includes(w))));reviews=next;resetReview();renderDue();}
  catch{notice.textContent='زمان مرور ذخیره نشد.';}
}
function renderWords(){
  const rows=words.map(word=>{const li=document.createElement('li'),b=document.createElement('button');b.type='button';b.className='soft-btn';b.lang='de';b.textContent=word;b.onclick=()=>updateWord(word);li.append(b);return li;});
  $('wordList').replaceChildren(...rows);$('wordClear').hidden=!words.length;$('wordSave').disabled=!selected||words.includes(selected)||words.length>=250;renderDue();
}
function speak(text){
  if(!text)return;
  const engine=window.speechSynthesis;
  const voice=engine?.getVoices().find(v=>v.localService&&/^de(-|_)/i.test(v.lang));
  if(!voice){notice.textContent='صدای آفلاین آلمانی برای این مرورگر پیدا نشد.';return;}
  engine.cancel();utterance=new SpeechSynthesisUtterance(text.slice(0,4000));utterance.voice=voice;utterance.lang=voice.lang;
  utterance.onerror=()=>{notice.textContent='پخش صدا انجام نشد.';};engine.speak(utterance);
}
async function chapter(position){
  const v=++version;
  window.speechSynthesis?.cancel();
  $('readerNext').disabled=true;$('readerPrev').disabled=true;$('readerSpeak').disabled=true;
  notice.textContent='در حال خواندن بخش…';
  try{
    const rows=await book.chapter(position);
    if(v!==version)return;
    const frag=document.createDocumentFragment();
    for(const text of rows){
      const p=document.createElement('p');
      for(const part of text.split(/(\p{L}[\p{L}\p{M}'’-]*)/u)){
        const word=term(part);
        if(word){const span=document.createElement('span');span.dataset.word=word;span.textContent=word;p.append(span);}else if(part)p.append(document.createTextNode(part));
      }
      frag.append(p);
    }
    output.replaceChildren(frag);currentText=rows;pos=position;$('readerBook').textContent=book.title;
    $('readerChapter').textContent=`بخش ${position+1} از ${book.count}`;
    notice.textContent=rows.length?'':'متن قابل خواندن در این بخش پیدا نشد.';
    if(rows.length){
      progress.delete(book.id);progress.set(book.id,position);
      try{localStorage.setItem(progressKey,JSON.stringify([...progress].slice(-30)));}catch{}
    }
  }catch{if(v===version){output.replaceChildren();currentText=[];notice.textContent='این بخش از EPUB قابل خواندن نیست.';}}
  finally{if(v===version){$('readerPrev').disabled=position===0;$('readerNext').disabled=position+1>=book.count;$('readerSpeak').disabled=!currentText.length;pos=position;}}
}
$('readerFile').onchange=async e=>{
 const input=e.target,file=input.files?.[0];if(!file)return;input.value='';
 const rev=++version;notice.textContent='در حال باز کردن فایل…';
 $('readerPrev').disabled=true;$('readerNext').disabled=true;
 try{const parsed=await openEpub(file);if(rev!==version)return;book=parsed;await chapter(Math.min(progress.get(book.id)||0,book.count-1));}
 catch{if(rev===version){notice.textContent='EPUB باز نشد. یک EPUB متنی بدون قفل و کوچک‌تر از ۱۶ مگابایت انتخاب کن.';$('readerPrev').disabled=pos===0;$('readerNext').disabled=pos+1>=book.count;}}
};
$('readerPrev').onclick=()=>chapter(pos-1);$('readerNext').onclick=()=>chapter(pos+1);
$('readerSpeak').onclick=()=>speak(currentText.join(' '));$('readerStop').onclick=()=>window.speechSynthesis?.cancel();
$('wordSay').onclick=()=>speak(selected);$('wordSave').onclick=()=>{if(selected&&!words.includes(selected)&&words.length<250)putWords([...words,selected]);};
$('wordClear').onclick=()=>{if(window.confirm('واژه‌های ذخیره‌شده و زمان‌بندی مرور در این مرورگر پاک شوند؟')){
 putWords([]);if(!words.length){reviews.clear();try{localStorage.removeItem(reviewKey);}catch{}resetReview();renderDue();}
}};
$('reviewStart').onclick=startReview;
$('reviewReveal').onclick=()=>{
 if(!reviewing)return;
 const e=glossary.get(reviewing.toLocaleLowerCase('de'));
 $('reviewAnswer').textContent=e?e.join(' | '):'معنی این واژه در واژه‌نامهٔ نمونه نیست؛ یادآوری خودت را بسنج.';
 $('reviewAgain').disabled=false;$('reviewGot').disabled=false;
};
$('reviewAgain').onclick=()=>score(false);$('reviewGot').onclick=()=>score(true);

$('wordSearch').onsubmit=e=>{e.preventDefault();const valid=term($('readerWord').value);if(valid)updateWord(valid);else $('wordResult').textContent='برای کارت واژه، یک واژهٔ آلمانی وارد کن.';};
$('readerWord').oninput=()=>{selected='';$('wordResult').textContent='';$('wordSave').disabled=true;$('wordSay').disabled=true;};
output.addEventListener('click',e=>{const s=term(window.getSelection()?.toString());const v=s||e.target.closest('[data-word]')?.dataset.word;if(v)revealWord(v);});
let hold,start;
const stopHold=()=>{clearTimeout(hold);start=null;};
output.addEventListener('pointerdown',e=>{stopHold();const word=e.target.closest('[data-word]')?.dataset.word;if(word){start=[e.clientX,e.clientY];hold=setTimeout(()=>revealWord(word),430);}});
output.addEventListener('pointermove',e=>{if(start&&Math.hypot(e.clientX-start[0],e.clientY-start[1])>9)stopHold();});
['pointerup','pointercancel','pointerleave'].forEach(event=>output.addEventListener(event,stopHold));
renderWords();void chapter(0);
