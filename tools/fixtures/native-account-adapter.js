(()=>{
 'use strict';
 const post=async(action,body={})=>{
   const response=await fetch('/api/native-auth/'+action,{method:'POST',
     headers:{'content-type':'application/json'},body:JSON.stringify(body),
     signal:AbortSignal.timeout(10000),cache:'no-store',credentials:'same-origin',redirect:'error'});
   if(!response.ok)throw Error('Account request unavailable.');
   return response.json();
 };
 const recovery=new URLSearchParams(location.hash.slice(1)).get('recovery');
 // Opening a link in the same reset tab can be a fragment-only navigation.
 if(location.pathname==='/reset-password.html')window.addEventListener('hashchange',()=>{
   const value=new URLSearchParams(location.hash.slice(1)).get('recovery');
   if(value)location.reload();
 });
 let user=null;
 async function refreshAuth(){
   try{
     const {account}=await post('session');
     user={id:account.id,user_metadata:{full_name:account.display_name}};
     return {user,role:'learner'};
   }catch{user=null;return {user:null,role:null};}
 }
 // No fallback data or simulated success: all account operations use native HTTP.
 window.GLBackend={
   nativeAccountRehearsal:true, configured:()=>true,demoAllowed:()=>false,currentUser:()=>user,
   signUp:async email=>{await post('register',{email,resume:'profile'});return {};},
   resendSignup:(email)=>post('register',{email,resume:'profile'}),
   signIn:async (email,password)=>{await post('login',{email,password,resume:'profile'});return refreshAuth();},
   requestPasswordReset:email=>post('recovery',{email}),
   hadRecoveryCallback:()=>Boolean(recovery),
   hasRecoverySession:async()=>{try{await post('recovery-check',{token:recovery});return true;}catch{return false;}},
   updatePassword:password=>post('recovery-complete',{token:recovery,password}),
   confirmAccount:(token,password,displayName)=>post('confirm',{token,password,displayName}),
   refreshAuth,signOut:async()=>{await post('logout');user=null;}
 };
 // Minimal shell bridge for the unchanged auth pages; no legacy SDK or catalog.
 window.GL={
   boot:callback=>Promise.resolve().then(callback),
   qs:field=>new URLSearchParams(location.search).get(field),
   esc:value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]))
 };
 document.addEventListener('DOMContentLoaded',()=>{
   // Features outside this staging build must never appear to work.
   for(const link of document.querySelectorAll('a[href]')){
     const url=new URL(link.href);
     if(url.origin===location.origin&&!['/','/index.html','/login.html','/signup.html','/reset-password.html','/profile.html','/books.html','/phone.html','/link-phone.html'].includes(url.pathname)){
       link.hidden=true;
     }
   }
 });
})();
