import {learnerId} from './coach.js';
import {scheduleReview,validRating} from './fsrs.js';
export const vocabularyMaxBody=8192;
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const levels=['','A1','A2','B1','B2','C1','C2'];
const articles=['','der','die','das'];
const safeText=(raw,max,required=false)=>{
 if(typeof raw!=='string'||raw.length>max||/[\u0000-\u0008\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(raw))return null;
 const value=raw.normalize('NFC').trim().replace(/\s+/gu,' ');
 return value.length<=max&&(!required||value.length)?value:null;
};
const validWord=value=>value!==null&&/\p{Script=Latin}/u.test(value)&&!/[^\p{Script=Latin}\p{M}\d ,.;:!?…„“”"'’()–—/-]/u.test(value);
const only=(body,keys)=>Object.keys(body).every(k=>keys.includes(k));
export function vocabularyConfig(env=process.env){
 const url=String(env.SUPABASE_URL||'').trim().replace(/\/+$/,'');
 const key=String(env.SUPABASE_PUBLISHABLE_KEY||'').trim();
 const secret=String(env.LEXIPFAD_VOCAB_DB_SECRET_KEY||'').trim();
 if(env.LEXIPFAD_VOCAB_ENABLED!=='true'||!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url)||!/^sb_publishable_[a-z0-9_-]+$/i.test(key)||!/^sb_secret_[a-z0-9_-]+$/i.test(secret))return null;
 return {url,key,secret};
}
export function normalizeVocabularyInput(body){
 if(!body||typeof body!=='object'||Array.isArray(body))return null;
 const {action}=body;
 if(action==='save'){
  if(!only(body,['action','word','meaning','context','example','category','level','article','plural']))return null;
  const word=safeText(body.word,240,true),meaning=safeText(body.meaning,500,true);
  const context=safeText(body.context??'',480),example=safeText(body.example??'',480),category=safeText(body.category??'',80),plural=safeText(body.plural??'',120);
  const level=body.level??'',article=body.article??'';
  if(!validWord(word)||[meaning,context,example,category,plural].includes(null)||!levels.includes(level)||!articles.includes(article))return null;
  return {action,word,meaning,context,example,category,level,article,plural};
 }
 if(action==='list'){
  if(!only(body,['action','search','level','category','offset']))return null;
  const search=safeText(body.search??'',120),category=safeText(body.category??'',80),level=body.level??'',offset=body.offset??0;
  if(search===null||category===null||!levels.includes(level)||!Number.isInteger(offset)||offset<0||offset>2000)return null;
  return {action,search,level,category,offset};
 }
 if(['due','history','progress'].includes(action))return only(body,['action'])?{action}:null;
 if(['epub-get','epub-position','epub-note','epub-clear'].includes(action)){
  const fields=['action','bookKey',...(action==='epub-position'?['chapter','paragraph']:action==='epub-note'?['note']:[])];
  if(!only(body,fields)||typeof body.bookKey!=='string'||!/^(sample-v1|[a-f0-9]{64})$/.test(body.bookKey))return null;
  if(action==='epub-position'){
   if(!Number.isInteger(body.chapter)||body.chapter<0||body.chapter>279||!Number.isInteger(body.paragraph)||body.paragraph<0||body.paragraph>44999)return null;
   return {action,bookKey:body.bookKey,chapter:body.chapter,paragraph:body.paragraph};
  }
  if(action==='epub-note'){
   if(typeof body.note!=='string'||body.note.length>1500||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(body.note))return null;
   return {action,bookKey:body.bookKey,note:body.note.replace(/\r\n?/g,'\n').normalize('NFC').trim()};
  }
  return {action,bookKey:body.bookKey};
 }
 if(action==='article-quiz-get'){
  if(!only(body,['action','articleId','version'])||typeof body.articleId!=='string'||!uuid.test(body.articleId)||typeof body.version!=='string'||body.version.length>96||!Number.isFinite(Date.parse(body.version)))return null;
  return {action,articleId:body.articleId,version:body.version};
 }
 if(action==='article-quiz-submit'){
  if(!only(body,['action','quizId','answers'])||typeof body.quizId!=='string'||!uuid.test(body.quizId)||!Array.isArray(body.answers)||body.answers.length<1||body.answers.length>10||body.answers.some(v=>!Number.isInteger(v)||v<0||v>3))return null;
  return {action,quizId:body.quizId,answers:body.answers};
 }
 if(action==='writer-stats')return only(body,['action'])?{action}:null;
 if(action==='article-signal-get'||action==='article-signal-set'){
  const fields=['action','articleId',...(action==='article-signal-set'?['kind','value']:[])];
  if(!only(body,fields)||typeof body.articleId!=='string'||!uuid.test(body.articleId))return null;
  if(action==='article-signal-get')return {action,articleId:body.articleId};
  if(!['helpful','read'].includes(body.kind)||typeof body.value!=='boolean')return null;
  return {action,articleId:body.articleId,kind:body.kind,value:body.value};
 }
 if(action==='article-recent')return only(body,['action'])?{action}:null;
 if(action==='article-clear')return only(body,['action','articleId'])&&typeof body.articleId==='string'&&uuid.test(body.articleId)?{action,articleId:body.articleId}:null;
 if(action==='article-get'||action==='article-save'){
  const fields=['action','articleId','version',...(action==='article-save'?['position','completed']:[])];
  if(!only(body,fields)||typeof body.articleId!=='string'||!uuid.test(body.articleId)||typeof body.version!=='string'||body.version.length>96||!Number.isFinite(Date.parse(body.version)))return null;
  if(action==='article-get')return {action,articleId:body.articleId,version:body.version};
  if(!Number.isInteger(body.position)||body.position<0||body.position>100||typeof body.completed!=='boolean')return null;
  return {action,articleId:body.articleId,version:body.version,position:body.position,completed:body.completed};
 }
 if(action==='goal')return only(body,['action','goal'])&&[3,5,10,20].includes(body.goal)?{action,goal:body.goal}:null;
 if(action==='delete')return only(body,['action','entryId'])&&typeof body.entryId==='string'&&uuid.test(body.entryId)?{action,entryId:body.entryId}:null;
 if(action==='review'){
  if(!only(body,['action','cardId','requestId','rating','version'])||typeof body.cardId!=='string'||!uuid.test(body.cardId)||typeof body.requestId!=='string'||!uuid.test(body.requestId)||!validRating(body.rating)||!Number.isInteger(body.version)||body.version<0||body.version>2147483646)return null;
  return {action,cardId:body.cardId,requestId:body.requestId,rating:body.rating,version:body.version};
 }
 return null;
}
async function rpc(request,c,name,payload,signal){
 const budget=AbortSignal.timeout(6000);
 const res=await request(c.url+'/rest/v1/rpc/'+name,{
  method:'POST',headers:{apikey:c.secret,'Content-Type':'application/json'},body:JSON.stringify(payload),
  signal:signal?AbortSignal.any([signal,budget]):budget,redirect:'error',cache:'no-store'
 });
 if(!res.ok){const err=new Error('Vocabulary DB unavailable');err.status=res.status;throw err;}
 return res.json();
}
export {learnerId};
export async function vocabularyOperation(request,c,user,input,signal,now=()=>new Date()){
 if(!uuid.test(user||''))throw new Error('Invalid authenticated account');
 const p_user=user,call=(name,args={})=>rpc(request,c,name,{p_user,...args},signal);
 if(input.action==='save')return call('lex_vocab_save',{p_word:input.word,p_meaning:input.meaning,p_context:input.context,p_example:input.example,p_category:input.category,p_level:input.level,p_article:input.article,p_plural:input.plural});
 if(input.action==='list')return call('lex_vocab_snapshot',{p_search:input.search,p_level:input.level,p_category:input.category,p_offset:input.offset});
 if(input.action==='due')return call('lex_vocab_due');
 if(input.action==='history')return call('lex_vocab_history');
 if(input.action==='progress')return call('lex_learning_progress');
 if(input.action==='epub-get')return call('lex_epub_get',{p_book:input.bookKey});
 if(['epub-position','epub-note','epub-clear'].includes(input.action))return call('lex_epub_write',{p_book:input.bookKey,p_action:input.action.slice(5),...(input.action==='epub-position'?{p_chapter:input.chapter,p_paragraph:input.paragraph}:input.action==='epub-note'?{p_note:input.note}:{})});
 if(input.action==='article-quiz-get')return call('lex_article_quiz_get',{p_article:input.articleId,p_version:input.version});
 if(input.action==='article-quiz-submit')return call('lex_article_quiz_submit',{p_quiz:input.quizId,p_answers:input.answers});
 if(input.action==='writer-stats')return call('lex_writer_article_stats');
 if(input.action==='article-signal-get')return call('lex_article_signal_get',{p_article:input.articleId});
 if(input.action==='article-signal-set')return call('lex_article_signal_set',{p_article:input.articleId,p_kind:input.kind,p_value:input.value});
 if(input.action==='article-recent')return call('lex_article_read_recent');
 if(input.action==='article-clear')return call('lex_article_read_clear',{p_article:input.articleId});
 if(input.action==='article-get')return call('lex_article_read_get',{p_article:input.articleId,p_version:input.version});
 if(input.action==='article-save')return call('lex_article_read_save',{p_article:input.articleId,p_version:input.version,p_position:input.position,p_completed:input.completed});
 if(input.action==='goal')return call('lex_learning_goal',{p_goal:input.goal});
 if(input.action==='delete')return call('lex_vocab_delete',{p_entry:input.entryId});
 if(input.action==='review'){
  const args={p_card:input.cardId,p_request:input.requestId,p_rating:input.rating};
  const stored=await call('lex_vocab_review_context',args);
  if(stored?.error||stored?.replayed===true)return stored;
  const time=now(),due=new Date(stored?.due);
  if(!Number.isFinite(due.valueOf())||typeof stored?.version!=='number')throw new Error('Invalid stored card');
  if(stored.version!==input.version||due>time)return {error:'conflict'};
  const result=scheduleReview(stored.state,input.rating,time);
  return call('lex_vocab_apply_review',{...args,p_version:input.version,p_state:result.card,p_due:result.card.due,p_log:result.log,p_algorithm:result.algorithm});
 }
 throw new Error('Unknown vocabulary operation');
}
