(()=>{'use strict';
const doc=document,win=window,$=id=>doc.getElementById(id);
const tr=(fa,de)=>win.LexLocale?.lang==='fa'?fa:de;
const root=$('lexVocabBody');if(!root)return;
const status=$('lexVocabStatus'),login=$('lexVocabLogin'),add=$('lexVocabAdd'),search=$('lexVocabSearch'),list=$('lexVocabList');
const next=$('lexVocabNext'),prev=$('lexVocabPrev'),card=$('lexVocabCard'),answer=$('lexVocabAnswer'),reveal=$('lexVocabReveal');
let epoch=0,controller=null,busy=false,offset=0,entryCount=0,queue=[],active=null,attempt=null,sessionUser=null,filters={search:'',level:'',category:''};
const el=(tag,text='')=>{const n=doc.createElement(tag);n.textContent=text;return n;};
const message=(fa,de)=>status.textContent=tr(fa,de);
const err=(code)=>Object.assign(new Error('Vocabulary request failed'),{code});
const session=async()=>{const result=await win.GLBackend?.getClient?.()?.auth?.getSession?.();return result?.data?.session||null;};
const formData=form=>Object.fromEntries(new FormData(form));
function lock(value){busy=value;for(const control of root.querySelectorAll('button,input,select'))control.disabled=value; if(!value){prev.disabled=offset===0;next.disabled=entryCount<40;}}
function clear(){epoch++;controller?.abort();controller=null;busy=false;sessionUser=null;offset=0;entryCount=0;filters={search:'',level:'',category:''};queue=[];active=null;attempt=null;root.hidden=true;login.hidden=true;list.replaceChildren();$('lexVocabStats').replaceChildren();$('lexVocabHistoryList').replaceChildren();$('lexArticleRecentList').replaceChildren();$('lexLearningSummary').textContent='';$('lexWeeklyChallenge').textContent='';$('lexActivityCalendar').replaceChildren();$('lexLearningAchievements').replaceChildren();$('lexDailyProgress').value=0;$('lexLearningGoal').reset();card.hidden=true;answer.hidden=true;reveal.hidden=false;for(const id of ['lexVocabQuestion','lexVocabBack','lexVocabExample'])$(id).textContent='';add.reset();search.reset();lock(false);}
async function call(body,expected=epoch){
 const s=await session();if(expected!==epoch)throw err('stale');
 if(!s?.access_token||s.user?.id!==sessionUser)throw err('sign-in-required');
 const res=await fetch('/api/vocabulary',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+s.access_token},body:JSON.stringify(body),cache:'no-store',redirect:'error',signal:controller?.signal});
 if(expected!==epoch)throw err('stale');
 const payload=await res.json();if(expected!==epoch)throw err('stale');if(!res.ok)throw err(payload.error||'unavailable');return payload.data;
}
function failure(e){
 if(e.code==='stale'||e.name==='AbortError')return;
 if(e.code==='sign-in-required'){clear();login.hidden=false;message('برای ادامه وارد حساب شو.','Bitte melde dich an.');}
 else if(e.code==='conflict')message('وضعیت تغییر کرده است. مرور را دوباره بارگیری کن.','Die Karte hat sich geändert. Lade sie neu.');
 else if(e.code==='limit')message('سقف دفترچه پر است.','Deine Wortliste ist voll.');
 else message('عملیات انجام نشد. دوباره تلاش کن.','Das hat nicht geklappt. Versuche es noch einmal.');
}
async function work(fn){
 if(busy||root.hidden)return;const expected=epoch;controller=new AbortController();lock(true);
 try{await fn(expected);}catch(e){if(expected===epoch)failure(e);}finally{if(expected===epoch){controller=null;lock(false);}}
}
function render(data){
 const stats=$('lexVocabStats');stats.replaceChildren();
 for(const [key,fa,de] of [['total','واژه‌ها','Wörter'],['due','آماده مرور','Jetzt lernen'],['new','کارت جدید','Neue Karten'],['reviewedToday','مرور امروز (UTC)','Heute gelernt (UTC)']]){
  stats.append(el('span',tr(fa,de)+': '+Number(data[key]||0)));
 }
 list.replaceChildren();entryCount=(data.entries||[]).length;
 for(const item of data.entries||[]){
  const li=el('li'),title=el('strong',item.word);title.lang='de';title.dir='ltr';
  const meaning=el('p',item.meaning);meaning.dir='auto';li.append(title,meaning);
  if(item.article||item.plural||item.level||item.category)li.append(el('p',[item.article,item.plural,item.level,item.category].filter(Boolean).join(' · ')));
  if(item.example)li.append(el('p',item.example));
  const del=el('button',tr('حذف','Löschen'));del.type='button';del.className='soft-btn';
  del.addEventListener('click',()=>{if(!win.confirm(tr('واژه و کارت‌ها و تاریخچه مرتبط حذف شوند؟','Wort, Karten und Lernverlauf löschen?')))return;void work(async e=>{await call({action:'delete',entryId:item.id},e);queue=[];active=null;attempt=null;card.hidden=true;await load(e);});});
  li.append(del);list.append(li);
 }
 if(!list.children.length)list.append(el('li',tr('واژه‌ای پیدا نشد.','Keine Wörter gefunden.')));
 next.disabled=(data.entries||[]).length<40;prev.disabled=offset===0;
}
async function loadProgress(e){
 try{
  const data=await call({action:'progress'},e);if(e!==epoch)return;
  $('lexLearningSummary').textContent=tr('سطح ','Level ')+data.level+' · XP '+data.xp+' · '+tr('روزهای پیوسته: ','Tage in Folge: ')+data.streak;
  const goal=Number(data.goal)||5,done=Number(data.today)||0;
  $('lexDailyProgress').max=goal;$('lexDailyProgress').value=Math.min(goal,done);
  $('lexDailyLabel').textContent=tr('هدف روزانه: ','Tagesziel: ')+done+' / '+goal;
  $('lexLearningGoal').elements.goal.value=String(goal);
  $('lexWeeklyChallenge').textContent=tr('چالش اختیاری هفته: ۳ روز مرور در ۷ روز اخیر — ','Wochenziel: 3 Lerntage in 7 Tagen — ')+data.weekDays+'/3';
  const calendar=$('lexActivityCalendar');calendar.replaceChildren();
  for(const item of data.calendar||[]){
   const cell=el('li',String(item.words));cell.className=item.words?'lex-learning-active':'';
   const date=new Date(item.day+'T00:00:00Z').toLocaleDateString(tr('fa-IR','de-DE'),{timeZone:'UTC',month:'short',day:'numeric'});
   cell.setAttribute('aria-label',date+': '+item.words+' '+tr('واژه','Wörter'));cell.title=date;calendar.append(cell);
  }
  const achievements=$('lexLearningAchievements'),labels={'first-review':tr('اولین مرور','Erste Wiederholung'),'seven-days':tr('هفت روز یادگیری','Sieben Lerntage'),'hundred-xp':tr('صد امتیاز','100 XP')};
  achievements.replaceChildren();for(const id of data.achievements||[])if(labels[id])achievements.append(el('li',labels[id]));
  if(!achievements.children.length)achievements.append(el('li',tr('با اولین مرور، اولین دستاوردت ثبت می‌شود.','Dein erster Erfolg kommt mit der ersten Wiederholung.')));
 }catch(error){if(e===epoch&&error.code!=='stale'&&error.name!=='AbortError')$('lexLearningSummary').textContent=tr('گزارش پیشرفت در دسترس نیست.','Lernfortschritt ist nicht verfügbar.');}
}
async function load(e){let data=await call({action:'list',...filters,offset},e);if(e!==epoch)return;if(offset>0&&!data.entries?.length){offset=Math.max(0,offset-40);data=await call({action:'list',...filters,offset},e);}if(e===epoch){render(data);await loadProgress(e);}}
async function initialize(){
 clear();const e=epoch;controller=new AbortController();
 try{
  const res=await fetch('/api/vocabulary',{cache:'no-store',redirect:'error',signal:controller.signal});
  if(!res.ok)throw err('unavailable');const state=await res.json();
  if(e!==epoch)return;
  if(!state.available){message('مرور آنلاین فعلاً فعال نیست.','Die Online-Wortliste ist noch nicht verfügbar.');return;}
  const s=await session();if(e!==epoch)return;
  if(!s?.user?.id||!s.access_token){login.hidden=false;message('برای دفترچه خصوصی وارد حساب شو.','Melde dich für deine Wortliste an.');return;}
  sessionUser=s.user.id;root.hidden=false;lock(true);await load(e);message('دفترچه خصوصی آماده است.','Deine Wortliste ist bereit.');
 }catch(error){if(e===epoch)failure(error);}finally{if(e===epoch){controller=null;lock(false);}}
}
function showCard(){
 active=queue.shift()||null;attempt=null;answer.hidden=true;reveal.hidden=false;card.hidden=!active;
 if(!active){message('کارت آماده مرور دیگری نیست.','Keine weiteren Karten.');return;}
 $('lexVocabQuestion').textContent=active.direction==='de-fa'?active.word:active.meaning;
 $('lexVocabBack').textContent=active.direction==='de-fa'?active.meaning:active.word;
 $('lexVocabExample').textContent=active.example||active.context||'';
 reveal.focus();
}
add.addEventListener('submit',e=>{e.preventDefault();const values=formData(add);void work(async epoch=>{const result=await call({action:'save',...values},epoch);add.reset();offset=0;await load(epoch);message(result.created?'واژه ذخیره شد.':'این واژه با همین معنی قبلاً ذخیره شده است.',result.created?'Wort gespeichert.':'Dieses Wort ist schon gespeichert.');});});
search.addEventListener('submit',e=>{e.preventDefault();if(busy)return;filters=formData(search);offset=0;void work(load);});
next.addEventListener('click',()=>{offset+=40;void work(load);});prev.addEventListener('click',()=>{offset=Math.max(0,offset-40);void work(load);});
$('lexVocabStart').addEventListener('click',()=>void work(async e=>{queue=await call({action:'due'},e);showCard();}));
reveal.addEventListener('click',()=>{if(!active)return;answer.hidden=false;reveal.hidden=true;$('lexVocabRatings').querySelector('button').focus();});
$('lexVocabRatings').addEventListener('click',e=>{const button=e.target.closest('button[data-rating]');if(!button||!active||answer.hidden||busy)return;
 const rating=Number(button.dataset.rating);
 if(!attempt)attempt={action:'review',cardId:active.id,requestId:crypto.randomUUID(),version:active.version,rating};
 if(attempt.rating!==rating){message('برای تلاش مجدد همان گزینه قبلی را بزن.','Wähle für den neuen Versuch dieselbe Antwort.');return;}
 void work(async epoch=>{await call(attempt,epoch);showCard();await load(epoch);});
});
async function articleRecent(e){
 const items=await call({action:'article-recent'},e);if(e!==epoch)return;
 const recent=$('lexArticleRecentList');recent.replaceChildren();
 for(const item of Array.isArray(items)?items:[]){
  if(typeof item.slug!=='string'||!(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).test(item.slug)||typeof item.title!=='string')continue;
  const li=el('li'),link=el('a',item.title);link.href='/articles/'+encodeURIComponent(item.slug);link.dir='auto';
  const state=item.stale?tr('نسخه تازه','Neue Version'):item.completed?tr('خوانده‌شده','Gelesen'):String(Math.max(0,Math.min(100,Number(item.position)||0)))+'%';li.append(link,el('p',state));
  recent.append(li);
 }
 if(!recent.children.length)recent.append(el('li',tr('هنوز مقاله‌ای ذخیره نشده است.','Noch keine Lesestelle gespeichert.')));
}
$('lexArticleRecent').addEventListener('toggle',()=>{if($('lexArticleRecent').open)void work(articleRecent);});
$('lexArticleRecentRefresh').addEventListener('click',()=>void work(articleRecent));
$('lexVocabHistory').addEventListener('toggle',()=>{if(!$('lexVocabHistory').open)return;void work(async e=>{const items=await call({action:'history'},e),history=$('lexVocabHistoryList');history.replaceChildren();for(const item of items){const li=el('li',item.word+' · '+new Date(item.reviewed_at).toLocaleString(tr('fa-IR','de-DE'))+' · '+item.rating+'/4');li.dir='auto';history.append(li);}if(!items.length)history.append(el('li',tr('هنوز مروری ثبت نشده است.','Noch keine Wiederholungen.')));});});
$('lexLearningGoal').addEventListener('submit',e=>{e.preventDefault();const goal=Number(e.currentTarget.elements.goal.value);void work(async epoch=>{await call({action:'goal',goal},epoch);await loadProgress(epoch);});});
$('lexVocabRefresh').addEventListener('click',()=>void initialize());
doc.addEventListener('gl:auth-changed',()=>void initialize());
win.addEventListener('storage',e=>{if(typeof e.key==='string'&&/^sb-.+-auth-token$/.test(e.key))void initialize();});
win.addEventListener('pagehide',clear);
win.addEventListener('pageshow',e=>{if(e.persisted)void initialize();});
void initialize();
})();
