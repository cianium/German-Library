const fs=require('node:fs');
const s=Object.fromEntries(['assets/page-profile.js','assets/practice-state.js','assets/page-placement.js'].map(p=>[p,fs.readFileSync(p,'utf8')]));

const assert=require('node:assert/strict'),vm=require('node:vm');
const finish=()=>new Promise(resolve=>setImmediate(resolve));
const submitted={preventDefault(){}};
function element(tag='div'){
 const node={tagName:tag.toUpperCase(),children:[],textContent:'',value:'',hidden:false,disabled:false,listeners:{},
  addEventListener(name,fn){this.listeners[name]=fn;},append(...nodes){this.children.push(...nodes);},
  replaceChildren(...nodes){this.children=nodes;},
  removeAttribute(k){delete this[k];},setAttribute(k,v){this[k]=v;},focus(){this.focused=true;},
  querySelector(sel){return this.querySelectorAll(sel)[0]??null;},
  querySelectorAll(sel){return this.children.flatMap(x=>[...(x.tagName===sel.toUpperCase()?[x]:[]),...x.querySelectorAll(sel)]);},
  get options(){return this.children;}
 };return node;
}
function mockDom(ids){
 const pool=Object.fromEntries(ids.map(k=>[k,element()]));
 return {pool,document:{getElementById:k=>pool[k],createElement:element,listeners:{},addEventListener(e,fn){this.listeners[e]=fn;},dispatchEvent(e){this.listeners[e.type]?.(e);}}};
}
async function testProfile(source){
 const ids=['profileStatus','profileGuest','profileUser','profileWorkspace','profileEmail','profileDisplayName','profileName','profileLogout','profileRetry','profileAuthorRequest'];
 const {pool:n,document}=mockDom(ids);n.profileName.append(element('button'));n.profileGuest.append(element('a'));
 let auth={user:{id:'account-a',email:'a@example.invalid'},role:'learner'}, rowError=false, saved=[];
 const backend={configured:()=>true,currentUser:()=>auth.user,currentRole:()=>auth.role,refreshAuth:async()=>auth,signOut:async()=>{auth={user:null,role:'guest'};},
  getClient:()=>({from:t=>{assert.equal(t,'profiles');return {id:null,select(){return this;},eq(k,id){this.id=id;assert.equal(k,'id');assert.equal(id,auth.user.id);return this;},
    update(row){this.saved=row;return this;},async maybeSingle(){if(this.saved){saved.push([this.id,this.saved]);return {data:{id:this.id}};}return rowError?{error:'synthetic'}:{data:{display_name:'name-'+this.id}};}};}})};
 vm.runInNewContext(source,{GL:{qs:()=>null},GLBackend:backend,document});
 await finish();assert.equal(n.profileDisplayName.value,'name-account-a');assert.equal(n.profileWorkspace.hidden,true);
 n.profileDisplayName.value='unsaved';n.profileDisplayName.listeners.input();document.listeners['gl:auth-changed']();
 await finish();assert.equal(n.profileDisplayName.value,'unsaved','same identity refresh preserves focused draft');
 await n.profileName.listeners.submit(submitted);assert.equal(saved[0][0],'account-a');assert.equal(saved[0][1].display_name,'unsaved');
 rowError=true;auth={user:{id:'account-b',email:'b@example.invalid'},role:'admin'};document.listeners['gl:auth-changed']();
 await finish();assert.equal(n.profileEmail.textContent,'b@example.invalid');assert.equal(n.profileDisplayName.value,'');assert.equal(n.profileName.hidden,true);assert.equal(n.profileRetry.hidden,false);assert.equal(n.profileUser.hidden,false);
 await n.profileLogout.listeners.click();assert.equal(n.profileEmail.textContent,'');assert.equal(n.profileGuest.hidden,false);assert.equal(n.profileGuest.querySelector('a').focused,true);
}
function testPracticeState(source){
 const values=new Map(),storage={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
 let active=null;const window={GLBackend:{currentUser:()=>active}};
 vm.runInNewContext(source,{window,localStorage:storage,document:{dispatchEvent(){}},CustomEvent:class{}});
 const p=window.LexPractice;
 assert.equal(p.configure(true,'B1',3),true);assert.equal(p.toggle('saved','guest-only'),true);
 active={id:'11111111-1111-4111-8111-111111111111'};const a=p.scope();
 assert.equal(p.load('local').saved.length,0);assert.equal(p.configure(true,'A1',1),true);assert.equal(p.toggle('saved','account-a'),true);
 active={id:'22222222-2222-4222-8222-222222222222'};
 assert.equal(p.load(a).saved.length,0);assert.equal(p.clear(a),false);assert.equal(p.toggle('saved','unsafe',a),false);
 active={id:'bad-id'};assert.equal(p.scope(),null);assert.equal(p.load().saved.length,0);assert.equal(p.configure(true,'A1',1),false);assert.equal(values.has('lexipfad-practice-v1:null'),false);
 active=null;assert.equal(p.load().saved[0],'guest-only');
}
async function testPlacement(source){
 const ids=['placementStatus','placementStart','placementAttempt','placementResult','placementLevel','placementQuestions','placementCancel','placementRetry','placementAnswered','placementRestart','placementScores'];
 const {pool:n,document}=mockDom(ids);n.placementStart.append(element('button'));n.placementAttempt.append(element('button'));n.placementAttempt.hidden=true;n.placementResult.hidden=true;
 let first=true, scoreError=0, confirm=false, answers={}, calls=[];
 const questions=['reading','reading','listening','listening'].map((skill,i)=>({id:'q'+i,question:'Fixture '+i,options:['A','B','C','D'],skill,...(skill==='listening'?{audio:'/assets/placement/test.mp3'}:{passage:'Fixture passage'})}));
 const fetch=async (path,opts)=>{
  assert.equal(path,'/api/placement');
  const body=opts.body?JSON.parse(opts.body):null;calls.push(body);
  if(!body&&first){first=false;return {ok:false,status:503};}
  if(!body)return {ok:true,json:async()=>({enabled:true,levels:['A1','evil']})};
  if(body.action==='start')return {ok:true,json:async()=>({attempt:'dummy-attempt',level:'A1',questions})};
  if(scoreError)return {ok:false,status:scoreError};
  return {ok:true,json:async()=>({testedLevel:'A1',results:{reading:{correct:2,total:2},listening:{correct:1,total:2}}})};
 };
 vm.runInNewContext(source,{document,fetch,AbortSignal,FormData:function(){return Object.entries(answers);},GL:{num:String},window:{confirm:()=>confirm}});
 await finish();assert.equal(n.placementRetry.hidden,false);await n.placementRetry.listeners.click();await finish();assert.equal(n.placementStart.hidden,false);assert.equal(n.placementLevel.options.length,1);
 n.placementLevel.value='A1';await n.placementStart.listeners.submit(submitted);
 assert.equal(n.placementAttempt.hidden,false);assert.equal(n.placementQuestions.children.length,4);assert.equal(n.placementQuestions.children[0].children[0].children[1].textContent,'Fixture 0');
 assert.equal(n.placementQuestions.querySelectorAll('audio').length,2);
 answers={q0:0};n.placementAttempt.listeners.change();assert.match(n.placementAnswered.textContent,/۱ از ۴/);
 await n.placementAttempt.listeners.submit(submitted);assert.equal(calls.filter(x=>x?.action==='score').length,0);
 n.placementCancel.listeners.click();assert.equal(n.placementAttempt.hidden,false);
 answers={q0:0,q1:0,q2:1,q3:1};scoreError=503;await n.placementAttempt.listeners.submit(submitted);assert.equal(n.placementQuestions.children.length,4,'retryable server failure preserves answers');
 scoreError=0;await n.placementAttempt.listeners.submit(submitted);assert.equal(n.placementResult.hidden,false);assert.equal(n.placementResult.focused,true);
 n.placementRestart.listeners.click();assert.equal(n.placementLevel.focused,true);await n.placementStart.listeners.submit(submitted);
 scoreError=400;await n.placementAttempt.listeners.submit(submitted);assert.equal(n.placementStart.hidden,false);assert.equal(n.placementQuestions.children.length,0);
}
(async()=>{
 await testProfile(s['assets/page-profile.js']);testPracticeState(s['assets/practice-state.js']);await testPlacement(s['assets/page-placement.js']);
 console.log('PASS profile drafts/account switch/scoped save/retry/logout; practice guest-account isolation; placement retry, labels, progress, confirmation, timeout and result focus.');
})().catch(err=>{console.error(err);process.exitCode=1;});
