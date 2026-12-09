import assert from 'node:assert/strict';
import {getPlacementConfig,startPlacement,scorePlacement} from '../server/placement.js';
import handler from '../api/placement.js';
const items=['reading','listening'].flatMap(skill=>[0,1,2].map(n=>({
 id:skill+'-'+n,level:'B1+',skill,question:'Synthetic fixture '+n,
 ...(skill==='reading'?{passage:'Synthetic only'}:{audio:'/assets/placement/test.mp3'}),
 options:['Alpha','Beta','Gamma','Delta'],answer:0,
})));
const env={LEXIPFAD_PLACEMENT_BANK:JSON.stringify({items}),LEXIPFAD_PLACEMENT_SECRET:'local-fixture-signing-key-not-for-production'};
assert.equal(getPlacementConfig({}),null);
let c=getPlacementConfig(env);
assert.deepEqual(c?.levels,['B1+']);
assert.equal(getPlacementConfig({...env,LEXIPFAD_PLACEMENT_BANK:JSON.stringify({items:items.map(i=>({...i,audio:'https://example.test/other.mp3'}))})}),null);
assert.equal(startPlacement(c,'B2'),null);
// A level is advertised only when a configured bank has both approved skill sets.
const advanced = items.flatMap(item => ['C1','B2','C2'].map(level => ({...item,id:level.toLowerCase()+'-'+item.id,level})));
const advancedConfig=getPlacementConfig({...env,LEXIPFAD_PLACEMENT_BANK:JSON.stringify({items:[...items,...advanced.filter(i=>i.level!=='C2')]})});
assert.deepEqual(advancedConfig?.levels,['B1+','B2','C1']);
assert.equal(startPlacement(advancedConfig,'C1').questions.length,6);
assert.equal(startPlacement(advancedConfig,'C2'),null);
const c2=getPlacementConfig({...env,LEXIPFAD_PLACEMENT_BANK:JSON.stringify({items:advanced.filter(i=>i.level==='C2')})});
assert.deepEqual(c2?.levels,['C2']);assert.equal(startPlacement(c2,'C2').questions.length,6);
assert.equal(getPlacementConfig({...env,LEXIPFAD_PLACEMENT_BANK:JSON.stringify({items:advanced.filter(i=>i.level==='C2'&&i.skill==='reading')})}),null);

const now=1700000000000;
const run=startPlacement(c,'B1+',now);
assert.equal(run.questions.length,6);
assert.ok(run.questions.every(v=>!Object.hasOwn(v,'answer')));
const answers=Object.fromEntries(run.questions.map(i=>[i.id,i.options.indexOf('Alpha')]));
const score=scorePlacement(c,run.attempt,answers,now+1);
assert.deepEqual(score,{testedLevel:'B1+',results:{reading:{correct:3,total:3},listening:{correct:3,total:3}}});
assert.equal(scorePlacement(c,run.attempt,answers,now+30*60*1000),null);
assert.equal(scorePlacement(c,run.attempt+'X',answers,now+1),null);
assert.equal(scorePlacement(c,run.attempt,{...answers,unexpected:1},now+1),null);
assert.equal(scorePlacement({...c,version:'changed'},run.attempt,answers,now+1),null);
function response(){return{headers:{},setHeader(k,v){this.headers[k]=v},end(raw){this.value=raw?JSON.parse(raw):null}};}
for(const envName of Object.keys(env))delete process.env[envName];
let res=response();
await handler({method:'GET',headers:{}},res);
assert.deepEqual(res.value,{enabled:false,levels:[]});
Object.assign(process.env,env);
try{
 res=response();
 await handler({method:'POST',headers:{'content-type':'application/json','sec-fetch-site':'cross-site'},body:{action:'start',level:'B1+'}},res);
 assert.equal(res.statusCode,403);
 res=response();
 await handler({method:'POST',headers:{'content-type':'application/json'},body:{action:'start',level:'B1+'}},res);
 assert.equal(res.statusCode,200);assert.ok(!res.value.questions.some(q=>q.answer!==undefined));
 res=response();await handler({method:'PUT',headers:{}},res);assert.equal(res.statusCode,405);
}finally{for(const name of Object.keys(env))delete process.env[name];}
console.log('Placement QA: disabled by default, answer keys server-only, all-correct scores, scope/expiry/tamper rejection, methods passed.');
