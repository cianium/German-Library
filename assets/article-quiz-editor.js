/* Writer-only quiz draft editor; no answer keys go into article HTML. */
(()=>{'use strict';
 const $=id=>document.getElementById(id),root=$('studioQuiz');if(!root)return;
 const fields=$('quizDraftFields'),status=$('quizDraftStatus'),load=$('quizDraftLoad'),add=$('quizDraftAdd'),save=$('quizDraftSave'),approve=$('quizDraftApprove');
 let article=null,ctx=null,revision=null,loaded=false,changed=false,working=false,epoch=0;
 const el=(tag,text)=>{const n=document.createElement(tag);if(text)n.textContent=text;return n;};
 function controls(){
  const allowed=!!article&&ctx?.allowed?.()===true;
  root.hidden=!allowed;load.disabled=!allowed||working;add.disabled=!allowed||!loaded||working||fields.children.length>=10;save.disabled=!allowed||!loaded||working||!changed;
  approve.hidden=!ctx?.reviewer;approve.disabled=!allowed||working||!loaded||changed||revision===null||article?.status!=='published';
  for(const n of fields.querySelectorAll('input,textarea,select,button'))n.disabled=working||!allowed;
 }
 function mark(){changed=true;status.textContent='تغییرات آزمون ذخیره نشده است.';controls();}
 function question(data={}){
  const block=el('fieldset');block.className='studio-quiz-question';
  block.append(el('legend','سؤال چندگزینه‌ای'));
  const prompt=el('textarea');prompt.className='input';prompt.rows=2;prompt.maxLength=500;prompt.dir='auto';prompt.value=data.prompt||'';prompt.dataset.quizPrompt='';
  const label=el('label','متن سؤال');label.append(prompt);block.append(label);
  for(let i=0;i<4;i++){const input=el('input');input.className='input';input.type='text';input.maxLength=240;input.dir='auto';input.value=data.options?.[i]||'';input.dataset.quizOption=String(i);const l=el('label','گزینه '+(i+1)+(i>1?' (اختیاری)':''));l.append(input);block.append(l);}
  const select=el('select');select.className='select';select.dataset.quizAnswer='';
  for(let i=0;i<4;i++){const opt=el('option','گزینه '+(i+1));opt.value=String(i);select.append(opt);}
  select.value=String(data.answer??0);const correct=el('label','پاسخ درست');correct.append(select);block.append(correct);
  const remove=el('button','حذف سؤال');remove.type='button';remove.className='soft-btn';remove.addEventListener('click',()=>{block.remove();mark();});block.append(remove);
  block.addEventListener('input',mark);block.addEventListener('change',mark);fields.append(block);
 }
 function collect(){
  const out=[];
  for(const block of fields.children){
   const prompt=block.querySelector('[data-quiz-prompt]').value.trim(),raw=[...block.querySelectorAll('[data-quiz-option]')].map(n=>n.value.trim()),options=raw.filter(Boolean),answer=Number(block.querySelector('[data-quiz-answer]').value);
   if(prompt.length<4||prompt.length>500||options.length<2||new Set(options).size!==options.length||raw.slice(0,options.length).some(v=>!v)||answer<0||answer>=options.length)throw Error('متن و حداقل دو گزینه غیرتکراری را به ترتیب وارد کن و پاسخ صحیح را مشخص کن.');
   out.push({prompt,options,answer});
  }
  if(out.length<1||out.length>10||new TextEncoder().encode(JSON.stringify(out)).length>30000)throw Error('آزمون باید ۱ تا ۱۰ سؤال با حجم مجاز داشته باشد.');
  return out;
 }
 function replaceContext(row,context){
  if(row?.id&&row.id===article?.id){article=row;ctx=context;controls();return;}
  epoch++;article=row?.id?row:null;ctx=context||null;revision=null;loaded=false;changed=false;working=false;fields.replaceChildren();status.textContent='';controls();
 }
 async function run(action){
  if(working||!article||!ctx?.allowed?.())return;
  if(action==='load'&&changed&&!confirm('تغییرات ذخیره‌نشده آزمون کنار گذاشته شود؟'))return;
  if(action==='approve'&&(!ctx.reviewer||changed||revision===null||!ctx.readyToApprove?.()||article.status!=='published')){status.textContent='ابتدا نسخه مقاله و پیش‌نویس آزمون را ذخیره و مقاله را تأیید کن.';return;}
  if(action==='approve'&&!confirm('این نسخه آزمون برای نسخه تأییدشده مقاله منتشر شود؟'))return;
  const e=epoch,id=article.id,c=ctx.client;working=true;controls();status.textContent='در حال انجام عملیات…';
  try{
   if(action==='load'){
    const {data,error}=await c.from('lex_article_quiz_drafts').select('questions,revision').eq('article_id',id).maybeSingle();
    if(e!==epoch||!ctx?.allowed?.())return;if(error)throw Error('آزمون بارگیری نشد.');
    fields.replaceChildren();for(const q of Array.isArray(data?.questions)?data.questions.slice(0,10):[])question(q);
    revision=data?.revision??null;loaded=true;changed=false;status.textContent=revision?'پیش‌نویس نسخه '+revision+' بارگیری شد.':'هنوز آزمونی ساخته نشده است.';
   }else if(action==='save'){
    if(!loaded||!changed)return;const questions=collect();
    const query=revision===null?c.from('lex_article_quiz_drafts').insert({article_id:id,questions}):c.from('lex_article_quiz_drafts').update({questions}).eq('article_id',id).eq('revision',revision);
    const {data,error}=await query.select('revision').maybeSingle();
    if(e!==epoch||!ctx?.allowed?.())return;if(error||!data)throw Error('ذخیره انجام نشد؛ نسخه دیگری ذخیره شده یا مجوز کافی نیست.');
    revision=data.revision;changed=false;status.textContent='پیش‌نویس آزمون نسخه '+revision+' ذخیره شد.';
   }else{
    const {data,error}=await c.rpc('lex_approve_article_quiz',{p_article:id,p_article_revision:article.revision,p_draft_revision:revision});
    if(e!==epoch||!ctx?.allowed?.())return;if(error||data?.ok!==true)throw Error('تأیید انجام نشد؛ نسخه ذخیره‌شده مقاله و آزمون را بررسی کن.');
    status.textContent='آزمون برای نسخه تأییدشده مقاله منتشر شد.';
   }
  }catch(err){if(e===epoch)status.textContent=err.message||'عملیات انجام نشد.';}
  finally{if(e===epoch){working=false;controls();}}
 }
 load.onclick=()=>void run('load');save.onclick=()=>void run('save');approve.onclick=()=>void run('approve');add.onclick=()=>{if(loaded&&fields.children.length<10&&!working){question();mark();fields.lastElementChild.querySelector('textarea').focus();}};
 window.LexQuizEditor={setArticle:replaceContext,dirty:()=>changed,busy:()=>working};
})();
