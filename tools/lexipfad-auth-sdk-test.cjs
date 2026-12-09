
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const s=Object.fromEntries(['assets/backend.js','assets/page-login.js','assets/page-signup.js','assets/page-reset-password.js'].map(p=>[p,fs.readFileSync(p,'utf8')]));
const record=[];
function backend(pathname,search='',hash=''){
 let session={user:{id:'ordinary'},access_token:'ordinary-token'},cb;
 const sdk={auth:{
  onAuthStateChange(fn){cb=fn;},
  async getSession(){return {data:{session},error:null};},
  async signUp(data){record.push(['signup',data]);return {data:{session:null,user:null}};},
  async resend(data){record.push(['resend',data]);return {data:{}};},
  async resetPasswordForEmail(email,opts){record.push(['reset',email,opts]);return {data:{}};},
  async updateUser(data){record.push(['update',data]);return {data:{user:session.user}};}
 },from:()=>({select(){return this},eq(){return this},async maybeSingle(){return {data:{role:'learner'}}}})};
 const location={pathname,search,hash,protocol:'https:',hostname:'library.invalid'};
 const document={dispatchEvent(){}};
 const window={GL_CONFIG:{supabaseUrl:'https://synthetic.invalid',supabasePublishableKey:'public-key'},GL:{},supabase:{createClient:()=>sdk},addEventListener(){}};
 const c={window,location,document,CustomEvent:class{},URLSearchParams,setTimeout,clearTimeout};vm.runInNewContext(s['assets/backend.js'],c);
 return {api:window.GLBackend,event:(event,v)=>{session=v;cb(event,v);},location};
}
function el(){return {disabled:false,value:'',textContent:'',classList:{add(){},remove(){}},addEventListener(event,fn){this[event]=fn},focus(){this.focused=true},replaceChildren(...args){this.textContent=args.map(o=>o.textContent??o).join('')}}}
function domSignup(){
 const form=el(),notice=el(),resend=el(),login=el(),button=el();
 form.querySelector=()=>button;form.querySelectorAll=()=>[button];form.elements={displayName:{value:'Fixture learner'},email:{value:'fixture@library.invalid'},password:{value:'fixture-password'}};
 const selectors={signupForm:form,signupNotice:notice,resendSignup:resend};
 const sent=[];
 const GLBackend={configured:()=>true,signUp:async (...args)=>{sent.push(['signup',...args]);return {session:null}},resendSignup:async (...args)=>{sent.push(['resend',...args]);}};
 const timers=[];
 const location={href:'https://library.invalid/app/signup.html?next=author-request.html',replace(){}};
 const c={GL:{boot:f=>f(),qs:()=> 'author-request.html'},GLBackend,URL,location,document:{getElementById:k=>selectors[k],querySelectorAll:()=>[login]},setTimeout:f=>{timers.push(f);return timers.length;},clearTimeout(){}};
 vm.runInNewContext(s['assets/page-signup.js'],c);
 return {form,notice,resend,login,sent,timers};
}
(async()=>{
 const common=backend('/app/signup.html');
 const link='https://library.invalid/app/login.html?next=author-request.html&confirmation=1';
 await common.api.signUp('fixture@library.invalid','fixture-password','Fixture learner',link);
 assert.equal(record[0][1].options.emailRedirectTo,link);
 assert.deepEqual(Object.keys(record[0][1].options.data),['full_name']);
 await common.api.resendSignup('fixture@library.invalid',link);
 assert.equal(record[1][1].type,'signup');
 assert.equal(record[1][1].options.emailRedirectTo,link);
 const f=domSignup();
 const e={preventDefault(){}};
 await f.form.submit(e);assert.equal(f.sent[0][4],link);assert.equal(f.form.elements.password.value,'');
 assert.equal(f.resend.disabled,true);await f.resend.click();assert.equal(f.sent.length,1);
 f.timers.at(-1)();await f.resend.click();assert.equal(f.sent[1][2],link);assert.equal(f.resend.disabled,true);
 const blocked=backend('/app/reset-password.html','','#type=recovery');
 assert.equal(blocked.api.hadRecoveryCallback(),true);
 assert.equal(await blocked.api.hasRecoverySession(),false);
 await assert.rejects(()=>blocked.api.updatePassword('fixture-password'));assert.equal(record.filter(r=>r[0]==='update').length,0);
 const b=backend('/app/reset-password.html','?code=fixture');
 b.location.search=''; // SDK strips the callback before page boot.
 assert.equal(b.api.hadRecoveryCallback(),true);
 b.event('PASSWORD_RECOVERY',{user:{id:'recovered'},access_token:'recovery-token'});
 assert.equal(await b.api.hasRecoverySession({wait:true}),true);
 await b.api.updatePassword('fixture-password');assert.equal(record.filter(r=>r[0]==='update').length,1);
 assert.equal(await b.api.hasRecoverySession(),false);
 b.event('PASSWORD_RECOVERY',{user:{id:'recovered'},access_token:'another-recovery-token'});
 b.event('SIGNED_IN',{user:{id:'different'},access_token:'different-token'});
 assert.equal(await b.api.hasRecoverySession(),false);
 console.log('PASS mock-SDK signup confirmation and resend allowlisted callback/cooldown; non-recovery reset denied, verified reset accepted once; session swap denied.');
})().catch(err=>{console.error(err);process.exitCode=1;});
