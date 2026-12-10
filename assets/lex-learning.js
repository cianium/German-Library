(()=>{
'use strict';
const $=id=>document.getElementById(id);
const tr=(de,fa)=>window.LexLocale?.t(fa,de)??de;
const t=a=>tr(a[0],a[1]);
const pair=(de,fa)=>[de,fa];
const num=new Intl.NumberFormat(window.LexLocale?.lang==='fa'?'fa-IR':'de-DE');
const steps=[
 {id:'grammar',title:pair('Grammatik','دستور زبان'),prompt:pair('Welches Wort passt?','کدام واژه درست است؟'),quote:'Ich ___ in Berlin.',choices:['wohne','wohnst','wohnen'],answer:0,tip:pair('Bei „ich“ endet wohnen auf -e. Ich wohne.','با ضمیر ich، پایان فعل wohnen به ‎-e‎ تبدیل می‌شود: Ich wohne.'),more:'resources.html'},
 {id:'listen',title:pair('Hören','شنیدن'),prompt:pair('Hör den Satz. Welches Wort hörst du?','جمله را بشنو. کدام واژه را می‌شنوی؟'),clip:'Ich trinke Wasser.',choices:['Tee','Wasser','Kaffee'],answer:1,tip:pair('Achte auf das letzte Wort.','به آخرین واژه دقت کن.'),more:'media.html?mode=listen'},
 {id:'read',title:pair('Lesen','خواندن'),prompt:pair('Lies den Satz. Wo ist der Schlüssel?','جمله را بخوان. کلید کجاست؟'),quote:'Der Schlüssel liegt auf dem Tisch.',choices:['auf dem Tisch','im Bad','in der Tasche'],answer:0,tip:pair('„Auf dem Tisch“ sagt, wo der Schlüssel liegt.','عبارت auf dem Tisch یعنی «روی میز» و جای کلید را نشان می‌دهد.'),more:'reader.html'},
 {id:'write',title:pair('Schreiben','نوشتن'),prompt:pair('Schreib den ganzen Satz. Verwende „Ich“ und „lerne Deutsch“.','جمله را کامل بنویس. از Ich و lerne Deutsch استفاده کن.'),answer:'Ich lerne Deutsch.',tip:pair('Ein Satz beginnt groß und endet hier mit einem Punkt.','ابتدای جمله را با حرف بزرگ شروع کن و در پایان نقطه بگذار.'),more:'practice.html#coach'},
 {id:'words',title:pair('Wörter','واژگان'),prompt:pair('Was ist eine „Bibliothek“?','معنی Bibliothek چیست؟'),choices:[pair('Ein Ort für Bücher','جایی برای کتاب‌ها'),pair('Ein Zimmer zum Schlafen','اتاقی برای خوابیدن'),pair('Ein Platz zum Essen','جایی برای غذا خوردن')],answer:0,tip:pair('In einer Bibliothek kannst du oft Bücher ausleihen.','در کتابخانه معمولاً می‌توانی کتاب امانت بگیری.'),more:'practice.html#vocabulary'},
 {id:'sentence',title:pair('Sätze bauen','جمله‌سازی'),prompt:pair('Tipp die Wörter in der richtigen Reihenfolge an. Beginne mit „Heute“.','واژه‌ها را به ترتیب درست لمس کن. با Heute شروع کن.'),tokens:['ich','Deutsch','Heute','lerne'],answer:'Heute lerne ich Deutsch',tip:pair('In diesem Satz steht das Verb an zweiter Stelle.','در این جمله، فعل جای دوم می‌آید.'),more:'resources.html'},
 {id:'speak',title:pair('Sprechen','گفتن'),prompt:pair('Lies den Satz laut. Du kannst erst zuhören und dann nachsprechen.','جمله را بلند بخوان. اول می‌توانی بشنوی و بعد تکرار کنی.'),quote:'Guten Morgen! Ich lerne Deutsch.',clip:'Guten Morgen! Ich lerne Deutsch.',tip:pair('Sprich langsam. Mach nach „Guten Morgen“ eine kleine Pause.','آهسته بگو. بعد از Guten Morgen مکث کوتاهی کن.'),more:'practice.html#voice'}
];
let active=0,finished=new Set(),session=0,talk=null;
const button=(label,fn)=>{const b=document.createElement('button');b.type='button';b.className='soft-btn';b.textContent=label;b.addEventListener('click',fn);return b;};
const el=(tag,string)=>{const n=document.createElement(tag);if(string!==undefined)n.textContent=string;return n;};
const localVoice=()=>{try{return window.speechSynthesis?.getVoices().find(v=>v.localService===true&&/^de(?:[-_]|$)/i.test(v.lang));}catch{return null;}};
const stop=()=>{talk=null;window.speechSynthesis?.cancel();$('learnVoiceState').textContent='';};
const speak=text=>{
 stop();
 const voice=localVoice();
 if(!voice||typeof SpeechSynthesisUtterance!=='function'){$('learnVoiceState').textContent=tr('Keine deutsche Stimme auf diesem Gerät. Du kannst den Text lesen.','صدای آلمانیِ محلی موجود نیست؛ متن را می‌توانی بخوانی.');return;}
 const u=new SpeechSynthesisUtterance(text);u.voice=voice;u.lang=voice.lang;u.rate=.85;talk=u;
 $('learnVoiceState').textContent=tr('Die Gerätestimme liest vor.','صدای دستگاه در حال خواندن است.');
 u.onend=()=>{if(talk===u)$('learnVoiceState').textContent='';};
 u.onerror=()=>{if(talk===u)$('learnVoiceState').textContent=tr('Die Stimme konnte nicht starten.','پخش صدا انجام نشد.');};
 window.speechSynthesis.speak(u);
};
const map=$('learnMap'), panel=$('learnExercise'), mapButtons=[];
steps.forEach((s,i)=>{
 const li=el('li'),b=button('',()=>render(i,true)),badge=el('span'),label=el('span',t(s.title));
 badge.className='lex-learn-badge';badge.setAttribute('aria-hidden','true');b.append(badge,label);li.append(b);map.append(li);mapButtons.push([b,badge]);
});
function update(){
 mapButtons.forEach(([b,badge],i)=>{
  if(i===active)b.setAttribute('aria-current','step');else b.removeAttribute('aria-current');
  badge.textContent=finished.has(i)?'✓':num.format(i+1);
  b.setAttribute('aria-label',t(steps[i].title)+(finished.has(i)?tr(', geübt','، تمرین شد'):''));
 });
 $('learnCount').textContent=tr(num.format(finished.size)+' von '+num.format(steps.length)+' geübt',num.format(finished.size)+' از '+num.format(steps.length)+' تمرین شد');
}
// Keep the localized result in the existing live region; the icon is decorative.
function showFeedback(target,state,message=''){
 target.replaceChildren();
 if(!state){delete target.dataset.result;return;}
 target.dataset.result=state;
 const ns='http://www.w3.org/2000/svg', icon=document.createElementNS(ns,'svg'), path=document.createElementNS(ns,'path');
 icon.setAttribute('viewBox','0 0 24 24');icon.setAttribute('aria-hidden','true');
 path.setAttribute('d',state==='success'?'m5 12 4 4L19 6':'M12 5v8m0 4h.01');
 icon.append(path);target.append(icon,document.createTextNode(message));
}
function render(index,focus){
 active=index;++session;stop();const s=steps[index], response=$('learnResponse'), quote=$('learnQuote'), feedback=$('learnFeedback'), next=$('learnNext');
 panel.hidden=false;panel.classList.remove('lex-learn-enter');const turn=session;
 if(focus)requestAnimationFrame(()=>{if(turn===session)panel.classList.add('lex-learn-enter');});
 $('learnStep').textContent=tr('Schritt '+num.format(index+1),'قدم '+num.format(index+1));
 $('learnExerciseTitle').textContent=t(s.title);$('learnPrompt').textContent=t(s.prompt);$('learnTip').textContent=t(s.tip);$('learnMore').href=s.more;
 document.querySelector('.lex-learn-tip').open=false;
 quote.textContent=s.quote||'';quote.hidden=!s.quote;showFeedback(feedback);next.hidden=!finished.has(index)||index===steps.length-1;response.replaceChildren();
 const done=message=>{finished.add(index);showFeedback(feedback,'success',message||tr('Richtig. '+s.tip[0],'درست است. '+s.tip[1]));next.hidden=index===steps.length-1;update();};
 const retry=()=>{showFeedback(feedback,'retry',tr('Noch nicht. Lies den Tipp und versuche es noch einmal.','هنوز درست نیست. سرنخ را بخوان و دوباره امتحان کن.'));};
 if(s.clip){
  const row=el('div');row.className='lex-learn-actions';
  row.append(button(tr('Satz hören','شنیدن جمله'),()=>speak(s.clip)));
  if(!s.quote)row.append(button(tr('Satz lesen','دیدن متن جمله'),()=>{quote.textContent=s.clip;quote.hidden=false;}));
  response.append(row);
 }
 if(s.choices){
  const row=el('div');row.className='lex-learn-options';row.setAttribute('role','group');row.setAttribute('aria-label',tr('Antworten','گزینه‌های پاسخ'));
  s.choices.forEach((a,i)=>row.append(button(Array.isArray(a)?t(a):a,()=>i===s.answer?done():retry())));
  response.append(row);
 }else if(s.id==='write'){
  const form=el('form'),label=el('label',tr('Dein Satz','جملهٔ تو')), input=el('input'),check=button(tr('Prüfen','بررسی'),()=>{});
  input.id='learnWriting';input.className='input';input.lang='de';input.dir='ltr';input.maxLength=80;input.required=true;input.autocomplete='off';label.htmlFor=input.id;check.type='submit';form.append(label,input,check);
  form.addEventListener('submit',e=>{e.preventDefault();const entered=input.value.trim().replace(/\s+/g,' ');entered===s.answer?done(tr('Passt genau: '+s.answer,'درست است: '+s.answer)):retry();});response.append(form);
 }else if(s.tokens){
  const row=el('div'),arranged=el('p',tr('Noch keine Wörter.','هنوز واژه‌ای انتخاب نشده.')),chosen=[];
  row.className='lex-learn-options';arranged.dir='auto';arranged.setAttribute('aria-live','polite');
  const choices=s.tokens.map((token,i)=>{const b=button(token,()=>{chosen.push(i);b.setAttribute('aria-disabled','true');arranged.textContent=chosen.map(k=>s.tokens[k]).join(' ');if(chosen.length===s.tokens.length){chosen.map(k=>s.tokens[k]).join(' ')===s.answer?done():retry();}});b.lang='de';b.addEventListener('click',e=>{if(b.getAttribute('aria-disabled')==='true')e.stopImmediatePropagation();},{capture:true});return b;});
  row.append(...choices);response.append(arranged,row,button(tr('Neu ordnen','چیدن از نو'),()=>{chosen.length=0;choices.forEach(b=>b.removeAttribute('aria-disabled'));arranged.textContent=tr('Noch keine Wörter.','هنوز واژه‌ای انتخاب نشده.');showFeedback(feedback);choices[0].focus();}));
 }else{
  response.append(button(tr('Ich habe laut gesprochen','بلند خواندم'),()=>done(tr('Gut. Hier gibt es keine Bewertung der Aussprache.','خوب است. اینجا تلفظت نمره‌گذاری نمی‌شود.'))));
 }
 update();if(focus)$('learnExerciseTitle').focus();
}
$('learnNext').addEventListener('click',()=>{if(active<steps.length-1)render(active+1,true);});
$('learnTipVoice').addEventListener('click',()=>speak(steps[active].tip[0]));
$('learnStopVoice').addEventListener('click',stop);
window.addEventListener('pagehide',stop);
document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
render(0,false);
})();
