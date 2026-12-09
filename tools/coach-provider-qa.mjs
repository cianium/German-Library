import assert from 'node:assert/strict';
import handler from '../api/coach.js';
import {coachConfig,normalizeCoachInput,runCoach} from '../server/coach.js';
const env={
 SUPABASE_URL:'https://lexipfad-coach-test.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fakeonly',
 LEXIPFAD_COACH_DB_SECRET_KEY:'sb_secret_fixture_only',LEXIPFAD_COACH_ENABLED:'true',
 LEXIPFAD_COACH_PROVIDER:'anthropic',LEXIPFAD_COACH_ANTHROPIC_PRIVACY_REVIEWED:'true',
 LEXIPFAD_COACH_ANTHROPIC_API_KEY:'sk-ant-fixture-never-send',LEXIPFAD_COACH_ANTHROPIC_MODEL:'claude-fixture'
};
assert.equal(coachConfig({...env,LEXIPFAD_COACH_ANTHROPIC_PRIVACY_REVIEWED:'false'}),null);
assert.equal(coachConfig({...env,LEXIPFAD_COACH_PROVIDER:'https://evil.invalid'}),null);
assert.equal(coachConfig(env).voice,'');
const phrase={mode:'phrase',language:'de',level:'C2',consent:true,message:'Ich lese ein Buch.',context:'Heute ist Sonntag.'};
const fields={meaning:'Ich lese.',explanation:'Ein Satz im Präsens.',example:'Ich lese jeden Tag.',translation:'Ich lese jeden Tag.',practice:'Bilde einen Satz.',german:'Ich lese ein Buch.',meaningFa:'من کتاب می‌خوانم.',exampleTranslationFa:'هر روز می‌خوانم.',lemma:'',article:'',plural:'',partOfSpeech:'',conjugation:'lesen',synonyms:'',antonyms:''};
const user='11111111-1111-4111-8111-111111111111',saved=Object.fromEntries(Object.keys(env).map(key=>[key,process.env[key]])),original=fetch;
const calls=[];let malformed=false,stopReason='end_turn',quota=true;
try{
 Object.assign(process.env,env);
 globalThis.fetch=async(url,options)=>{
  calls.push(url);assert.equal(options.redirect,'error');
  if(url.endsWith('/auth/v1/user'))return {ok:true,json:async()=>({id:user})};
  if(url.endsWith('/rpc/lexipfad_consume_coach_quota'))return {ok:true,json:async()=>quota};
  assert.equal(url,'https://api.anthropic.com/v1/messages');
  assert.equal(options.headers['x-api-key'],env.LEXIPFAD_COACH_ANTHROPIC_API_KEY);assert.equal(options.headers.Authorization,undefined);
  const sent=JSON.parse(options.body);assert.equal(sent.model,env.LEXIPFAD_COACH_ANTHROPIC_MODEL);assert.equal(sent.tools,undefined);assert.equal(sent.max_tokens,1000);assert.equal(sent.output_config.format.type,'json_schema');assert.equal(sent.output_config.format.schema.additionalProperties,false);
  const input=JSON.parse(sent.messages[0].content);assert.equal(input.task,'phrase');assert.equal(input.level,'C2');assert.equal(input.message,phrase.message);assert.equal(input.user_id,undefined);
  const output=malformed?{...fields,cefr:'C2'}:fields;
  return {ok:true,json:async()=>({role:'assistant',stop_reason:stopReason,content:[{type:'text',text:JSON.stringify(output)}]})};
 };
 const req=async(method,body,provider)=>{const res={headers:{},setHeader(k,v){this.headers[k]=v},end(raw){this.value=JSON.parse(raw)}};await handler({method,headers:{'content-type':'application/json',authorization:'Bearer fixture.token.signature',...(provider?{'x-lexipfad-coach-provider':provider}:{})},body},res);return res;};
 assert.deepEqual((await req('GET')).value,{available:true,voice:false,provider:'anthropic'});
 assert.equal((await req('POST',phrase,'openai')).statusCode,409);
 assert.equal((await req('POST',phrase)).statusCode,409);assert.equal(calls.length,0);
 const voice={mode:'voice',language:'fa',level:'C2',consent:true,format:'webm',audio:Buffer.concat([Buffer.from([0x1a,0x45,0xdf,0xa3]),Buffer.alloc(24)]).toString('base64')};
 assert.equal((await req('POST',voice,'anthropic')).statusCode,503);assert.equal(calls.length,0);
 quota=false;assert.equal((await req('POST',phrase,'anthropic')).statusCode,429);assert.equal(calls.length,2);
 quota=true;calls.length=0;const res=await req('POST',phrase,'anthropic');assert.equal(res.statusCode,200);assert.deepEqual(res.value.answer,fields);
 assert.deepEqual(calls,[env.SUPABASE_URL+'/auth/v1/user',env.SUPABASE_URL+'/rest/v1/rpc/lexipfad_consume_coach_quota','https://api.anthropic.com/v1/messages']);
 malformed=true;await assert.rejects(runCoach(fetch,coachConfig(env),normalizeCoachInput(phrase)),/Answer format/);
 malformed=false;stopReason='max_tokens';await assert.rejects(runCoach(fetch,coachConfig(env),normalizeCoachInput(phrase)),/No complete answer/);
}finally{globalThis.fetch=original;for(const [key,value] of Object.entries(saved)){if(value===undefined)delete process.env[key];else process.env[key]=value;}}
console.log('Coach provider QA PASS: explicit privacy gate, provider consent/mismatch, text-only capability, quota, schema validation and no implicit failover.');
