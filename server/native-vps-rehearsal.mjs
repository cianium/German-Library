import http from 'node:http';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {nativeStaffAuth} from './native-staff-auth.mjs';
import {contentSessionDigest} from './native-content-access.mjs';
import {nativeBookIntake} from './native-book-intake.mjs';
import {nativeCatalog} from './native-catalog.mjs';
import {nativePhoneHttp} from './native-phone-http.mjs';
import {nativeAccountPages} from './native-account-pages.mjs';
import {nativeBlogReview} from './native-blog-review.mjs';
import {nativeBlogPublic} from './native-blog-public.mjs';
import {nativeReadingWorkflow} from './native-reading-workflow.mjs';
import {nativePrivateDownloads} from './native-private-downloads.mjs';
import {createNativeAuthRehearsal} from './native-auth-rehearsal.mjs';
import {nativeSessions} from './native-sessions.mjs';
import {nativeMembership} from './native-membership.mjs';
import {nativeProtectedReadings} from './native-protected-readings.mjs';

const origin='https://native-rehearsal.example.invalid';
const prefix='__Host-lexipfad_session=';
const json=(status,data,extra={})=>new Response(JSON.stringify(data),{status,headers:{
  'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store',
  'X-Content-Type-Options':'nosniff',...extra
}});
const notFound=()=>json(404,{status:'not_found'});
const allowedPaths=new Set(['/health','/api/native/membership','/api/native/membership/trial']);
async function readBody(req,limit=4096){
  let bytes=0;
  const chunks=[];
  for await(const chunk of req.iterator({destroyOnReturn:false})){
    bytes+=chunk.length;
    if(bytes>limit){req.resume();return null;}
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
async function send(res,response){
  for(const [key,value] of response.headers)res.setHeader(key,value);
  res.statusCode=response.status;
  if(!response.body){res.end();return;}
  await pipeline(Readable.fromWeb(response.body),res);
}

// No command-line startup, external host binding or live delivery. This is
// the independent Node HTTP rehearsal, not a production listener.
export async function startNativeVpsRehearsal({db,deliverFixture,deliverRecoveryFixture,storageRoot,staffMfaKey,staffClock,accountWebRoot,phoneOtpFixture,publicBlog=false,publicHome=false}){
  const auth=createNativeAuthRehearsal({db,origin,deliverFixture,deliverRecoveryFixture});
  const sessions=nativeSessions(db),membership=nativeMembership(db),readings=nativeProtectedReadings(db);
  const workflow=nativeReadingWorkflow(db,origin),blog=nativeBlogPublic(db),blogReview=nativeBlogReview(db,origin);
  const staffLogin=staffMfaKey?nativeStaffAuth(db,staffMfaKey,{now:staffClock}):null;
  const downloads=storageRoot?await nativePrivateDownloads(db,storageRoot):null;
  const staffPageAllowed=Boolean(downloads&&staffLogin&&accountWebRoot);
  const phone=phoneOtpFixture&&accountWebRoot?nativePhoneHttp(db,{origin,fixture:phoneOtpFixture}):null;
  if(publicHome&&!publicBlog)throw Error('Public home rehearsal requires the native article feed.');
  if(publicBlog&&!accountWebRoot)throw Error('Blog rehearsal requires a web bundle.');
  const blogPages=publicBlog?(await import('./native-blog-pages.mjs')).nativeBlogPages(db,origin):null;
  const accountPages=accountWebRoot?await nativeAccountPages(accountWebRoot,{phoneEnabled:!!phone,staffEnabled:staffPageAllowed,blogEnabled:publicBlog,homeEnabled:publicHome}):null;
  if(phone&&!accountPages('/phone.html'))throw Error('Expected the opt-in phone preview bundle.');
  const intake=staffPageAllowed&&accountPages('/staff.html')?await nativeBookIntake(db,storageRoot,origin):null;
  const catalog=accountPages?nativeCatalog(db,{downloadsEnabled:Boolean(downloads)}):null;
  const server=http.createServer({maxHeaderSize:8192,requestTimeout:10000,headersTimeout:5000},async(req,res)=>{
    const respond=response=>send(res,response);
    try{
      const target=req.url||'';
      if(req.socket.remoteAddress!=='127.0.0.1'||req.headers.host!=='127.0.0.1:'+server.address().port)return await respond(notFound());
      if(blogPages&&target.length<=4096&&target.startsWith('/')&&!target.startsWith('//')){
        const url=new URL(target,origin);
        const match=url.pathname.match(/^\/articles\/([a-z0-9][a-z0-9-]{0,79})$/);
        if(match||url.pathname==='/articles'||url.pathname==='/api/articles'){
          if(req.method!=='GET'&&req.method!=='HEAD')req.resume();
          return await blogPages(req,res,url,match?.[1]);
        }
      }
      if(accountPages&&req.method==='GET'){
        const page=accountPages(target);
        if(page)return await respond(page);
      }
      if(!/^\/[A-Za-z0-9/-]{1,160}$/.test(target)||target.startsWith('//'))return await respond(notFound());
      if(target.startsWith('/api/native/admin/book-files/')){
        if(!intake){req.resume();return await respond(notFound());}
        const answer=await intake({url:target,headers:req.headers,method:req.method,receive:limit=>readBody(req,limit)});
        req.resume();
        return await respond(answer);
      }
      const isPhone=target.startsWith('/api/native-phone/');
      if(isPhone&&!phone)return await respond(notFound());
      const isAuth=target.startsWith('/api/native-auth/'),isReading=target.startsWith('/api/native/readings/');
      const isCatalog=target==='/api/native/catalog'||target.startsWith('/api/native/catalog/');
      const isDownload=target.startsWith('/api/native/downloads/');
      const isWorkflow=target.startsWith('/api/native/admin/readings/');
      const isStaffLogin=target==='/api/native-staff-auth/login';
      const isStaffSession=target==='/api/native-staff-auth/session';
      const isBlog=target.startsWith('/api/native/blog/');
      const isBlogReview=target.startsWith('/api/native/admin/blog-review/');
      if(!isPhone&&!isAuth&&!isReading&&!isDownload&&!isWorkflow&&!isStaffLogin&&!isStaffSession&&!isBlog&&!isBlogReview&&!isCatalog&&!allowedPaths.has(target))return await respond(notFound());
      const expected=(isWorkflow||isBlogReview)&&req.method==='POST'?'POST':isPhone||isAuth||isStaffLogin||target==='/api/native/membership/trial'?'POST':'GET';
      if(req.method!==expected)return await respond(json(405,{status:'method_not_allowed'},{Allow:expected}));
      if(expected==='POST'&&req.headers.origin!==origin)return await respond(json(403,{status:'forbidden'}));
      const body=expected==='POST'?await readBody(req):undefined;
      if(body===null)return await respond(json(413,{status:'too_large'},{Connection:'close'}));
      const request=new Request(origin+target,{method:expected,headers:req.headers,body});
      if(target==='/health'){
        // A probe that remains red until required schemas exist.
        await db.query('SELECT 1 FROM lex_identity.accounts LIMIT 0');
        await db.query('SELECT trial_started_at FROM lex_billing.access LIMIT 0');
        await db.query('SELECT revision FROM lex_catalog.readings LIMIT 0');
        await db.query('SELECT 1 FROM lex_catalog.reading_history LIMIT 0');
        await db.query('SELECT 1 FROM lex_blog.publications LIMIT 0');
        await db.query('SELECT 1 FROM lex_blog.review_audit LIMIT 0');
        if(staffLogin)await db.query('SELECT staff_mfa_at FROM lex_identity.sessions LIMIT 0');
        if(phone){
          await db.query('SELECT verified_phone_key FROM lex_identity.accounts LIMIT 0');
          await db.query('SELECT grant_digest FROM lex_identity.phone_challenges LIMIT 0');
          await db.query('SELECT used FROM lex_identity.phone_request_budgets LIMIT 0');
        }
        if(downloads)await db.query('SELECT 1 FROM lex_catalog.downloads LIMIT 0');
        if(intake)await db.query('SELECT registered_sha256 FROM lex_catalog.downloads LIMIT 0');
        if(catalog)await db.query('SELECT category FROM lex_catalog.readings LIMIT 0');
        return await respond(json(200,{status:'rehearsal_ready',productionReady:false}));
      }
      if(isStaffSession){
        if(!staffLogin)return await respond(notFound());
        const {rows}=await db.query(
          `SELECT 1 FROM lex_identity.sessions s JOIN lex_identity.accounts a
            ON a.id=s.account_id AND a.session_epoch=s.account_epoch
           WHERE s.token_digest=$1::bytea AND s.staff_mfa_at IS NOT NULL
             AND s.expires_at>statement_timestamp() AND a.enabled AND a.role='admin'`,[contentSessionDigest(request)]);
        return await respond(json(rows.length?200:401,{status:rows.length?'signed_in':'unauthenticated'},{Vary:'Cookie'}));
      }
      if(isStaffLogin){
        if(!staffLogin)return await respond(notFound());
        if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||''))return await respond(json(400,{status:'invalid'}));
        let input;
        try{input=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(body));}catch{return await respond(json(400,{status:'invalid'}));}
        if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!['email','password','otp'].includes(k)))
          return await respond(json(400,{status:'invalid'}));
        const login=await staffLogin(input);
        if(!login)return await respond(json(401,{status:'unauthenticated'}));
        return await respond(json(200,{status:'signed_in'},{
          'Set-Cookie':`${prefix}${login.token}; Path=/; Max-Age=7200; Secure; HttpOnly; SameSite=Lax`
        }));
      }
      if(isPhone)return await respond(await phone(request,req.socket.remoteAddress));
      if(isAuth)return await respond(await auth(request,req.socket.remoteAddress));
      if(isWorkflow)return await respond(await workflow(request));
      if(isCatalog)return await respond(catalog?await catalog(request):notFound());
      if(isReading)return await respond(await readings(request));
      if(isBlog)return await respond(await blog(request));
      if(isBlogReview)return await respond(await blogReview(request));
      if(isDownload)return await respond(downloads?await downloads(request):notFound());
      const cookies=(request.headers.get('cookie')||'').split(';').map(part=>part.trim()).filter(part=>part.startsWith(prefix));
      const account=await sessions.resolve(cookies.length===1?cookies[0].slice(prefix.length):null);
      if(!account||account.role!=='learner')return await respond(json(401,{status:'login_required'}));
      if(target==='/api/native/membership/trial'){
        if(body.length!==0)return await respond(json(400,{status:'invalid'}));
        return await respond(json(200,await membership.startTrial(account.id)));
      }
      return await respond(json(200,await membership.status(account.id)));
    }catch{
      if(!res.headersSent)await respond(json(503,{status:'temporarily_unavailable'}));
      else res.destroy();
    }
  });
  await new Promise((resolve,reject)=>{
    server.once('error',reject);server.listen(0,'127.0.0.1',()=>{server.removeListener('error',reject);resolve();});
  });
  return {url:'http://127.0.0.1:'+server.address().port,origin,close:()=>new Promise(resolve=>server.close(resolve))};
}
