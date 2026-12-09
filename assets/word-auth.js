/* Opt-in session bridge for the public article or another lightweight learner page. It never runs during page load. */
(()=>{
 'use strict';
 let sessionClient;
 function loadLocal(src){
   return new Promise((resolve,reject)=>{
     const script=document.createElement('script');script.src=src;
     script.addEventListener('load',resolve,{once:true});
     script.addEventListener('error',()=>{script.remove();reject(new Error('asset unavailable'));},{once:true});
     document.head.append(script);
   });
 }
 function create(){
   return (async()=>{
     if(!window.GL_CONFIG)await loadLocal('/assets/runtime-config.js');
     const config=window.GL_CONFIG||{};
     const url=config.supabaseUrl, key=config.supabasePublishableKey||config.supabaseAnonKey;
     if(!/^https:\/\/[a-z\d-]+\.supabase\.co\/?$/i.test(url||'')||!/^sb_publishable_[a-z\d_-]+$/i.test(key||''))return null;
     if(!window.supabase?.createClient)await loadLocal('/assets/vendor/supabase-js-2.117.2.js');
     // Consistent storage key with the main app; don't process login callbacks in articles.
     return window.supabase?.createClient(url,key,{auth:{persistSession:true,autoRefreshToken:false,detectSessionInUrl:false}})??null;
   })();
 }
 window.LexWordAuth=Object.freeze({
   async getAccessToken(){
     try{
       const existing=window.GLBackend?.getClient?.();
       if(!existing)sessionClient??=create();
       const client=existing||await sessionClient;
       const {data,error}=client?await client.auth.getSession():{};
       return !error&&typeof data?.session?.access_token==='string'?data.session.access_token:'';
     }catch{sessionClient=null;return '';}
   }
 });
})();
