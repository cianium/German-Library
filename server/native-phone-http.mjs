import {nativeLearnerPhoneOtp} from './native-learner-phone-auth.mjs';

const grantCookie='__Host-lexipfad_phone_profile';
const sessionCookie='__Host-lexipfad_session';
const profileToken=/^([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})\.([A-Za-z0-9_-]{43})$/;
const fields={
 request:['phone'],verify:['challenge','code'],profile:['firstName','lastName']
};
const cookie=(key,value,maxAge)=>key+'='+value+'; Path=/; Max-Age='+maxAge+'; Secure; HttpOnly; SameSite=Strict';
const reply=(status,data,setCookie)=>new Response(JSON.stringify(data),{status,headers:{
 'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store', 'X-Content-Type-Options':'nosniff',
 ...(setCookie?{'Set-Cookie':setCookie}:{})
}});
export function nativePhoneHttp(db,{origin,fixture}){
 const otp=nativeLearnerPhoneOtp(db,fixture);
 return async(request,peer)=>{
   const u=new URL(request.url),action=u.pathname.split('/').pop();
   if(u.origin!==origin||u.search||!Object.hasOwn(fields,action)||u.pathname!=='/api/native-phone/'+action)return reply(404,{status:'not_found'});
   if(request.method!=='POST'||request.headers.get('origin')!==origin)return reply(403,{status:'forbidden'});
   if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')||''))return reply(400,{status:'invalid'});
   let input;
   try{input=await request.json();}catch{return reply(400,{status:'invalid'});}
   if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length!==fields[action].length||
      !fields[action].every(key=>typeof input[key]==='string'))return reply(400,{status:'invalid'});
   if(action==='request'){
     return reply(202,await otp.request(input.phone,{peer}),cookie(grantCookie,'',0));
   }
   if(action==='verify'){
     const result=await otp.verify(input.challenge,input.code);
     if(!result)return reply(400,{status:'invalid'});
     if(result.status==='profile_required')
       return reply(200,{status:result.status},cookie(grantCookie,input.challenge+'.'+result.grant,300));
     if(result.status==='signed_in')return reply(200,{status:result.status},cookie(sessionCookie,result.session.token,43200));
     return reply(400,{status:'invalid'});
   }
   const matches=(request.headers.get('cookie')||'').split(';').map(x=>x.trim()).filter(x=>x.startsWith(grantCookie+'='));
   const proof=matches.length===1?matches[0].slice(grantCookie.length+1).match(profileToken):null;
   if(!proof)return reply(400,{status:'invalid'});
   const result=await otp.createProfile(proof[1],proof[2],input);
   return result?reply(200,{status:'signed_in'},cookie(sessionCookie,result.session.token,43200)):reply(400,{status:'invalid'});
 };
}
