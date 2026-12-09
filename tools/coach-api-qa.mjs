import assert from 'node:assert/strict';
import handler from '../api/coach.js';
import {coachConfig,normalizeCoachInput} from '../server/coach.js';
const env={
 SUPABASE_URL:'https://lexipfad-synthetic.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fakeonly',
 LEXIPFAD_COACH_DB_SECRET_KEY:'sb_secret_local_fixture_only',LEXIPFAD_COACH_OPENAI_API_KEY:'sk-local-fixture-never-send',
 LEXIPFAD_COACH_ENABLED:'true',LEXIPFAD_COACH_MODEL:'gpt-fixture',
 LEXIPFAD_COACH_TRANSCRIBE_MODEL:'gpt-4o-mini-transcribe',LEXIPFAD_COACH_PROVIDER:'openai'
};
const response=()=>({headers:{},setHeader(k,v){this.headers[k]=v},end(raw){this.value=raw?JSON.parse(raw):null}});
const valid={mode:'word',consent:true,language:'fa',level:'A1',word:'Bibliothek',context:'Das ist die Bibliothek.'};
const phrase={mode:'phrase',consent:true,language:'fa',level:'A1',message:'Ich lese ein Buch.',context:'Heute habe ich Zeit.'};
const voice=Buffer.concat([Buffer.from([0x1a,0x45,0xdf,0xa3]),Buffer.alloc(24)]).toString('base64');
const options={mode:'voice',consent:true,language:'de',level:'A2',format:'webm',audio:voice};
const {fetch:before}=globalThis,saved=Object.fromEntries(Object.keys(env).map(key=>[key,process.env[key]]));
const logged=[],oldLog=console.error;
const calls=[];let quota=true,unavailable=false;
const user='11111111-1111-4111-8111-111111111111';
try{
 console.error=v=>logged.push(String(v));
 for(const k of Object.keys(env))delete process.env[k];
 let res=response();await handler({method:'GET',headers:{}},res);assert.deepEqual(res.value,{available:false,voice:false});
 assert.equal(coachConfig({...env,LEXIPFAD_COACH_DB_SECRET_KEY:'sb_publishable_no'}),null);
 assert.equal(normalizeCoachInput({...valid,context:'x'.repeat(481)}),null);
 assert.equal(coachConfig({...env,LEXIPFAD_COACH_PROVIDER:'constructor'}),null);
 assert.equal(normalizeCoachInput({...valid,level:'C2'}).level,'C2');
 assert.equal(normalizeCoachInput({...options,audio:Buffer.alloc(32).toString('base64')}),null);
 Object.assign(process.env,env);
 assert.deepEqual(normalizeCoachInput(valid),{mode:'word',language:'fa',level:'A1',message:'Bibliothek',context:'Das ist die Bibliothek.'});
 assert.deepEqual(normalizeCoachInput(phrase),{mode:'phrase',language:'fa',level:'A1',message:'Ich lese ein Buch.',context:'Heute habe ich Zeit.'});
 for(const message of ['Buch','<script>Hallo Welt</script>','Hallo دنیا','a '.repeat(121),'123 456',''])assert.equal(normalizeCoachInput({...phrase,message}),null);
 assert.equal(normalizeCoachInput({...phrase,consent:false}),null);
 assert.equal(normalizeCoachInput({...phrase,word:'Buch'}),null);
 assert.equal(normalizeCoachInput({...phrase,message:'Ich  lese\n ein Buch.'}).message,'Ich lese ein Buch.');
 globalThis.fetch=async (url,{headers,method,body,redirect})=>{
   assert.equal(redirect,'error');
   calls.push(new URL(url).pathname);
   if(url===env.SUPABASE_URL+'/auth/v1/user'){
    assert.equal(headers.apikey,env.SUPABASE_PUBLISHABLE_KEY);assert.equal(headers.Authorization,'Bearer fixture.token.signature');
    return {ok:true,json:async()=>({id:user})};
   }
   if(url===env.SUPABASE_URL+'/rest/v1/rpc/lexipfad_consume_coach_quota'){
    assert.equal(method,'POST');assert.equal(headers.apikey,env.LEXIPFAD_COACH_DB_SECRET_KEY);assert.equal(headers.Authorization,undefined);
    assert.deepEqual(JSON.parse(body),{user_id:user,units:expectedUnits});return {ok:true,json:async()=>quota};
   }
   assert.equal(headers.Authorization,'Bearer '+env.LEXIPFAD_COACH_OPENAI_API_KEY);
   if(url==='https://api.openai.com/v1/audio/transcriptions'){
    assert.ok(body instanceof FormData);assert.equal(body.get('file').type,'audio/webm');
    assert.equal(body.get('language'),'de');return {ok:true,json:async()=>({text:'Ich lese ein Buch.'})};
   }
   assert.equal(url,'https://api.openai.com/v1/responses');
   const sent=JSON.parse(body);
   assert.equal(sent.store,false);assert.equal(sent.tools,undefined);assert.equal(sent.text.format.strict,true);
   const payload=JSON.parse(sent.input[0].content[0].text);
   assert.equal(payload.message,expectedUnits===2?'Ich lese ein Buch.':expectedMessage);
   assert.equal(payload.task,expectedUnits===2?'tutor':expectedMode);
   assert.equal(Object.keys(payload).includes('user_id'),false);
   if(unavailable)return {ok:false,status:500};
   const result={meaning:'Bibliothek',explanation:'Kurze Erklärung',example:'Die Bibliothek ist offen.',translation:'کتابخانه باز است.',practice:'Ergänze einen kurzen Satz.',german:'Ich gehe in die Bibliothek.'};
   if(expectedUnits!==2)Object.assign(result,{meaningFa:'کتابخانه',exampleTranslationFa:'کتابخانه باز است.',lemma:'Bibliothek',article:'die',plural:'Bibliotheken',partOfSpeech:'Nomen',conjugation:'',synonyms:'',antonyms:''});
   return {ok:true,json:async()=>({status:'completed',output:[{type:'message',role:'assistant',content:[{type:'output_text',text:JSON.stringify(result)}]}]})};
 };
 let expectedUnits=1,expectedMessage='Bibliothek',expectedMode='word';
 const post=async(body,extra={})=>{
   const res=response();await handler({method:'POST',headers:{'content-type':'application/json',authorization:'Bearer fixture.token.signature',...extra},body},res);return res;
 };
 res=response();await handler({method:'GET',headers:{}},res);assert.deepEqual(res.value,{available:true,voice:true,provider:'openai'});
 assert.equal((await post({...valid,consent:false})).statusCode,400);
 assert.equal((await post(valid,{authorization:''})).statusCode,401);
 assert.equal((await post(valid,{'sec-fetch-site':'cross-site'})).statusCode,403);
 assert.equal(calls.length,0);
 quota=false;assert.equal((await post(valid)).statusCode,429);assert.equal(calls.length,2);
 quota=true;calls.length=0;res=await post(valid);assert.equal(res.statusCode,200);assert.equal(res.value.answer.meaning,'Bibliothek');
 assert.deepEqual(calls,['/auth/v1/user','/rest/v1/rpc/lexipfad_consume_coach_quota','/v1/responses']);
 assert.match(res.headers['Cache-Control'],/no-store/);
 expectedMessage=phrase.message;expectedMode='phrase';calls.length=0;
 res=await post(phrase);assert.equal(res.statusCode,200);assert.deepEqual(calls,['/auth/v1/user','/rest/v1/rpc/lexipfad_consume_coach_quota','/v1/responses']);
 expectedMessage='Bibliothek';expectedMode='word';
 expectedUnits=2;calls.length=0;res=await post(options);assert.equal(res.value.transcript,'Ich lese ein Buch.');
 assert.deepEqual(calls,['/auth/v1/user','/rest/v1/rpc/lexipfad_consume_coach_quota','/v1/audio/transcriptions','/v1/responses']);
 unavailable=true;expectedUnits=1;res=await post(valid);assert.equal(res.statusCode,503);
 assert.ok(logged.every(line=>!line.includes(env.LEXIPFAD_COACH_OPENAI_API_KEY)&&!line.includes(valid.context)));
}finally{
 globalThis.fetch=before;console.error=oldLog;
 for(const [k,v] of Object.entries(saved)){if(v===undefined)delete process.env[k];else process.env[k]=v;}
}
console.log('Coach API fixture PASS: off by default, explicit consent/auth, quota before provider, bounded input/voice, no tools or persisted messages.');
