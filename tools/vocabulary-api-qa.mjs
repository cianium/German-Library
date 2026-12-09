import assert from 'node:assert/strict';
import handler from '../api/vocabulary.js';
import {normalizeVocabularyInput,vocabularyConfig} from '../server/vocabulary.js';
const env={SUPABASE_URL:'https://lex-vocab-fixture.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture',LEXIPFAD_VOCAB_DB_SECRET_KEY:'sb_secret_fixture_only',LEXIPFAD_VOCAB_ENABLED:'true'};
const old=Object.fromEntries(Object.keys(env).map(key=>[key,process.env[key]])),original=fetch;
const user='11111111-1111-4111-8111-111111111111',cardId='22222222-2222-4222-8222-222222222222',requestId='33333333-3333-4333-8333-333333333333';
const response=()=>({headers:{},setHeader(k,v){this.headers[k]=v},end(raw){this.value=JSON.parse(raw)}});
const send=async(method,body,headers={})=>{const res=response();await handler({method,headers:{'content-type':'application/json',authorization:'Bearer fixture.token.signature',...headers},body},res);return res;};
const save={action:'save',word:'  die   Bibliothek ',meaning:'کتابخانه',level:'A1',article:'die'};
assert.equal(normalizeVocabularyInput(save).word,'die Bibliothek');
for(const invalid of [{...save,user_id:user},{...save,word:'<script>'},{...save,meaning:''},{...save,level:'C3'},{...save,article:'ein'},{...save,meaning:'x'.repeat(501)},{action:'review',cardId,requestId,version:0,rating:3,due:'2029-01-01'},{action:'list',offset:-1},{action:'goal',goal:200},{action:'progress',xp:1000}])assert.equal(normalizeVocabularyInput(invalid),null);
const review={action:'review',cardId,requestId,version:0,rating:3};
const article={action:'article-save',articleId:cardId,version:'2026-12-09T01:00:00Z',position:42,completed:false};
for(const invalid of [{...article,position:-1},{...article,position:101},{...article,completed:'yes'},{...article,user_id:user},{...article,version:'invalid'}])assert.equal(normalizeVocabularyInput(invalid),null);
let calls=[],anonymous=false,prior=null,version=0,applied=0;
try{
 for(const key of Object.keys(env))delete process.env[key];
 assert.deepEqual((await send('GET')).value,{available:false});
 assert.equal((await send('POST',save)).statusCode,503);
 Object.assign(process.env,env);
 assert.equal(vocabularyConfig({...env,LEXIPFAD_VOCAB_DB_SECRET_KEY:'sb_publishable_fixture'}),null);
 globalThis.fetch=async (url,options)=>{
  const path=new URL(url).pathname;calls.push(path);
  assert.equal(options.redirect,'error');
  if(path==='/auth/v1/user'){
   assert.equal(options.headers.apikey,env.SUPABASE_PUBLISHABLE_KEY);
   return {ok:true,json:async()=>({id:user,is_anonymous:anonymous})};
  }
  assert.equal(options.headers.apikey,env.LEXIPFAD_VOCAB_DB_SECRET_KEY);
  assert.equal(options.headers.Authorization,undefined);
  const args=JSON.parse(options.body);assert.equal(args.p_user,user);
  let result;
  if(path.endsWith('/lex_vocab_save')){assert.equal(args.p_word,'die Bibliothek');result={created:true,id:cardId};}
  else if(path.endsWith('/lex_vocab_snapshot')){assert.equal(args.p_offset,40);result={entries:[],total:0,due:0,new:0,reviewedToday:0};}
  else if(path.endsWith('/lex_learning_progress'))result={xp:0,goal:5,today:0};
  else if(path.endsWith('/lex_article_read_save')){assert.equal(args.p_article,cardId);assert.equal(args.p_version,article.version);assert.equal(args.p_position,42);assert.equal(args.p_completed,false);result={saved:true,position:42,completed:false};}
  else if(path.endsWith('/lex_article_read_recent'))result=[];
  else if(path.endsWith('/lex_article_signal_set')){assert.equal(args.p_article,cardId);assert.equal(args.p_kind,'helpful');assert.equal(args.p_value,true);result={helpful:true,helpfulCount:1};}
  else if(path.endsWith('/lex_writer_article_stats'))result={error:'forbidden'};
  else if(path.endsWith('/lex_article_quiz_get')){assert.equal(args.p_article,cardId);assert.equal(args.p_version,article.version);result={available:true,quizId:cardId,completed:false,questions:[{prompt:'Test?',options:['A','B']}]};}
  else if(path.endsWith('/lex_article_quiz_submit')){assert.equal(args.p_quiz,cardId);assert.deepEqual(args.p_answers,[1]);result={completed:true,correct:1,total:1,replayed:false};}
  else if(path.endsWith('/lex_epub_write')){assert.equal(args.p_book,'sample-v1');assert.equal(args.p_action,'note');assert.equal(args.p_note,'My note\nMeine Notiz');result={saved:true,note:args.p_note};}
  else if(path.endsWith('/lex_learning_goal')){assert.equal(args.p_goal,10);result={goal:10};}
  else if(path.endsWith('/lex_vocab_review_context'))result=prior||{version,state:null,due:'2026-01-01T00:00:00Z'};
  else if(path.endsWith('/lex_vocab_apply_review')){
   assert.equal(args.p_version,0);assert.equal(args.p_rating,3);assert.equal(args.p_algorithm,'ts-fsrs@5.4.2/FSRS-6');
   assert.equal(args.p_state.reps,1);assert.equal(args.p_state.due,args.p_due);assert.ok(Date.parse(args.p_due)>Date.now());
   applied++;result={replayed:false,due:args.p_due,version:1};prior={...result,replayed:true};
  }else throw Error('Unexpected RPC');
  return {ok:true,json:async()=>result};
 };
 assert.equal((await send('POST',save,{'sec-fetch-site':'cross-site'})).statusCode,403);
 assert.equal((await send('POST',save,{authorization:''})).statusCode,401);
 assert.equal((await send('POST',{...save,user_id:user})).statusCode,400);
 assert.equal(calls.length,0);
 anonymous=true;assert.equal((await send('POST',save)).statusCode,401);assert.equal(calls.length,1);anonymous=false;
 const saved=await send('POST',save);assert.equal(saved.statusCode,200);assert.equal(saved.value.data.created,true);assert.match(saved.headers['Cache-Control'],/no-store/);
 assert.equal((await send('POST',{action:'list',offset:40})).statusCode,200);
 assert.equal((await send('POST',{action:'progress'})).value.data.xp,0);
 assert.equal((await send('POST',{action:'goal',goal:10})).value.data.goal,10);
 assert.equal((await send('POST',article)).value.data.position,42);
 assert.equal((await send('POST',{action:'article-signal-set',articleId:cardId,kind:'helpful',value:true})).value.data.helpfulCount,1);
 assert.equal((await send('POST',{action:'writer-stats'})).statusCode,403);
 const quiz=(await send('POST',{action:'article-quiz-get',articleId:cardId,version:article.version})).value.data;assert.equal(quiz.questions[0].answer,undefined);
 assert.equal((await send('POST',{action:'article-quiz-submit',quizId:cardId,answers:[1]})).value.data.correct,1);
 for(const body of [{action:'article-quiz-submit',quizId:cardId,answers:[4]},{action:'article-quiz-submit',quizId:cardId,answers:[1],score:1},{action:'article-quiz-submit',quizId:cardId,answers:[1],user_id:user}])assert.equal(normalizeVocabularyInput(body),null);
 assert.equal((await send('POST',{action:'epub-note',bookKey:'sample-v1',note:'My note\r\nMeine Notiz'})).value.data.note,'My note\nMeine Notiz');
 assert.equal(normalizeVocabularyInput({action:'epub-position',bookKey:'sample-v1',chapter:280,paragraph:0}),null);
 assert.equal(normalizeVocabularyInput({action:'epub-note',bookKey:'sample-v1',note:'x',filename:'book.epub'}),null);
 assert.equal(normalizeVocabularyInput({action:'article-signal-set',articleId:cardId,kind:'helpful',value:true,user_id:user}),null);
 assert.deepEqual((await send('POST',{action:'article-recent'})).value.data,[]);
 version=1;assert.equal((await send('POST',review)).statusCode,409);assert.equal(applied,0);
 version=0;assert.equal((await send('POST',review)).statusCode,200);assert.equal(applied,1);
 assert.equal((await send('POST',review)).value.data.replayed,true);assert.equal(applied,1);
 prior={error:'conflict'};assert.equal((await send('POST',review)).statusCode,409);
}finally{globalThis.fetch=original;for(const [key,value] of Object.entries(old)){if(value===undefined)delete process.env[key];else process.env[key]=value;}}
console.log('Vocabulary API QA PASS: disabled, authenticated ownership, anonymous denied, bounded input, server FSRS, conflict and replay.');
