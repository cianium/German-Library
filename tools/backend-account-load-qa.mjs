import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const source=fs.readFileSync(new URL('../assets/backend.js',import.meta.url),'utf8');
for(const name of ['login.html','signup.html','reset-password.html','profile.html','author-request.html']){
 const calls=[];
 const u={id:'account-fixture'}, ctx={
   console,URLSearchParams,CustomEvent:class{},location:{pathname:'/'+name,search:'',hash:'',protocol:'https:',hostname:'fixture.test'},
   document:{dispatchEvent(){}},addEventListener(){},localStorage:{getItem(){return null;}},
   GL_CONFIG:{supabaseUrl:'https://fixture.supabase.co',supabasePublishableKey:'sb_publishable_fixture'}
 };
 ctx.supabase={createClient:()=>({auth:{
   onAuthStateChange(){},async getSession(){calls.push('session');return{data:{session:{user:u}}}},
   async signInWithPassword(){calls.push('password');return{data:{user:u}}}
 },from(t){calls.push(t);assert.equal(t,'profiles');return {select(){return this},eq(){return this},async maybeSingle(){return{data:{role:'learner'}}}}}})};
 ctx.window=ctx;
 vm.runInNewContext(source,ctx);
 assert.equal((await ctx.GLBackend.hydrate()).status,'ready');
 assert.deepEqual(calls,['session','profiles']);
 if(name==='login.html'){
  calls.length=0;assert.equal((await ctx.GLBackend.signIn('fixture','fixture')).role,'learner');
  assert.deepEqual(calls,['password','session','profiles']);
 }
}
console.log('Account payload QA: no catalog reads on five account entry points; role checked once after login.');
