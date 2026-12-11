
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const s=Object.fromEntries(['assets/backend.js','assets/page-login.js','assets/page-signup.js','assets/page-reset-password.js'].map(p=>[p,fs.readFileSync(p,'utf8')]));
const prevent={preventDefault(){}};
function el(value=''){
 const cl=new Set(['hidden']);
 return {value,disabled:false,textContent:'',removeAttribute(){},classList:{add:k=>cl.add(k),remove:k=>cl.delete(k),contains:k=>cl.has(k)},focus(){this.focused=true},addEventListener(e,fn){this[e]=fn},replaceChildren(...args){this.textContent=args.map(o=>o.textContent??o).join('')}};
}
async function recover(state,german=false){
 const requestForm=el(),passwordForm=el(),message=el(),requestButton=el(),passwordButton=el(),email=el('fixture@library.invalid'),password=el('fixture-password'),confirm=el('fixture-password');
 const nodes={resetRequestForm:requestForm,newPasswordForm:passwordForm,resetMessage:message};
 requestForm.classList.remove('hidden');
 requestForm.elements={email};passwordForm.elements={password,confirmPassword:confirm};
 requestForm.querySelector=()=>requestButton;passwordForm.querySelector=()=>passwordButton;
 requestForm.querySelectorAll=()=>[email,requestButton];requestForm.reset=passwordForm.reset=()=>{};
 const calls=[];
 let run; const c={LexLocale:{t:(fa,de)=>german?de:fa},GL:{boot:f=>{run=f()}},GLBackend:{configured:()=>true,hadRecoveryCallback:()=>state!=='normal',hasRecoverySession:async()=>state==='valid',requestPasswordReset:async (...args)=>calls.push(['request',...args]),updatePassword:async p=>calls.push(['update',p])}, document:{getElementById:k=>nodes[k],createElement:()=>el()}, location:{href:'https://library.invalid/lab/reset-password.html',pathname:'/lab/reset-password.html'}, history:{replaceState(...args){calls.push(['history',...args]);}},URL};
 vm.runInNewContext(s['assets/page-reset-password.js'],c);await run;
 return {requestForm,passwordForm,message,password,confirm,calls};
}
async function login(next,role,german=false){
 const form=el(),button=el(),notice=el(),message=el(),head=el(),signup=el();head.removeAttribute=()=>{};let redirect='',signedOut=false;
 form.email=el('fixture@library.invalid');form.password=el('fixture-password');form.querySelector=()=>button;form.querySelectorAll=()=>[button];
 vm.runInNewContext(s['assets/page-login.js'],{LexLocale:{t:(fa,de)=>german?de:fa},GL:{boot:f=>f(),qs:k=>k==='next'?next:null},GLBackend:{configured:()=>true,signIn:async()=>({user:{id:'fixture'},role}),signOut:async()=>{signedOut=true;}},document:{getElementById:k=>({loginForm:form,message,demoNotice:notice}[k]),querySelector:selector=>selector==='[data-login-signup]'?signup:selector==='main h1'?head:el(),querySelectorAll:()=>[signup]},location:{replace:x=>{redirect=x;}}});
 await form.submit(prevent);return {redirect,signup:signup.href,head:head.textContent,signedOut,hidden:signup.hidden};
}
(async()=>{
 const n=await recover('normal');assert.equal(n.passwordForm.classList.contains('hidden'),true);
 await n.requestForm.onsubmit(prevent);assert.equal(n.calls[0][2],'https://library.invalid/lab/reset-password.html');
 const b=await recover('expired');assert.equal(b.passwordForm.classList.contains('hidden'),true);await b.passwordForm.onsubmit(prevent);assert.deepEqual(b.calls.map(x=>x[0]),['history']);
 const g=await recover('valid');assert.equal(g.passwordForm.classList.contains('hidden'),false);assert.equal(g.password.focused,true);
 g.confirm.value='unequal';await g.passwordForm.onsubmit(prevent);assert.deepEqual(g.calls.map(x=>x[0]),['history']);
 g.confirm.value=g.password.value;await g.passwordForm.onsubmit(prevent);assert.deepEqual(g.calls.map(x=>x[0]),['history','update']);assert.equal(g.passwordForm.classList.contains('hidden'),true);
 assert.equal((await login('https://outside.invalid','learner')).redirect,'profile.html');for(const role of ['learner','author']){const denied=await login('admin.html',role);assert.equal(denied.redirect,'');assert.equal(denied.signedOut,true);}assert.equal((await login('admin.html','editor')).redirect,'admin.html');assert.equal((await login('admin.html','admin')).redirect,'admin.html');
 const de=await recover('expired',true);assert.match(de.message.textContent,/Der Link geht nicht mehr/);
 assert.equal((await login('author-request.html','learner',true)).signup,'signup.html?next=author-request.html');
 assert.deepEqual(await login('super-admin.html','admin',true),{redirect:'admin.html',signup:undefined,head:'ورود به فضای کاری',signedOut:false,hidden:true});
 console.log('PASS auth UI: reset neutral request, invalid callback hides password form, valid callback focuses password and prevents mismatch, login role routing and destination allowlist preserved.');
})().catch(err=>{console.error(err);process.exitCode=1;});
