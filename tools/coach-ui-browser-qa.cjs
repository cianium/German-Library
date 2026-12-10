/* Local Chromium acceptance. Synthetic bearer, coach, and microphone; no provider. */
const assert=require('node:assert/strict'),http=require('node:http'),path=require('node:path'),fs=require('node:fs/promises');
const {chromium}=require(process.env.PLAYWRIGHT_DIR||'playwright');
const root=path.resolve(__dirname,'../dist');
const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222';
const backend=`
window.qaAccount='${A}';
window.GLBackend={hydrate:async()=>{},getStatus:()=>({status:"ready"}),currentUser:()=>window.qaAccount?{id:window.qaAccount}:null,
 getClient:()=>({auth:{getSession:async()=>({data:{session:{user:{id:window.qaSession||window.qaAccount},access_token:"test-only"}}})}})};
`;
(async()=>{
 const server=http.createServer(async(req,res)=>{
  try{
   const u=new URL(req.url,'http://127.0.0.1'),pathname=decodeURIComponent(u.pathname),p=path.resolve(root,'.'+pathname);
   assert.ok(p.startsWith(root+path.sep));
   res.setHeader('content-type',({'.html':'text/html;charset=utf-8','.css':'text/css','.js':'application/javascript','.png':'image/png','.webp':'image/webp','.woff2':'font/woff2'})[path.extname(p)]||'application/octet-stream');
   res.setHeader('Permissions-Policy','camera=(), microphone=(self)');
   return res.end(await fs.readFile(p));
  }catch{res.statusCode=404;res.end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({executablePath:process.env.LEXIPFAD_TEST_CHROMIUM||undefined,
  args:['--no-sandbox','--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream']});
 try{
 for(const lang of ['de','fa']){
  const c=await browser.newContext({viewport:{width:320,height:844},reducedMotion:lang==='fa'?'reduce':'no-preference'}),p=await c.newPage(),error=[],outbound=[],sent=[];
  if(lang==='fa')await c.addCookies([{name:'lexipfad_language',value:'fa',url:origin}]);
  let capabilities={available:true,voice:true,provider:'openai'},slow=false,release;
  await c.addInitScript(()=>{
   window.localSpoken=[];
   window.SpeechSynthesisUtterance=class{constructor(text){this.text=text;}};
   Object.defineProperty(window,'speechSynthesis',{value:{
    getVoices:()=>[{lang:'de-DE',localService:false},{lang:'de-DE',localService:true}],
    speak:u=>window.localSpoken.push({text:u.text,local:u.voice.localService}),cancel(){}
   }});
  });
  p.on('pageerror',err=>error.push(err.message));
  await c.route('**/*',async r=>{
   const u=new URL(r.request().url());
   if(u.protocol==='blob:')return r.continue();
   if(u.origin!==origin){outbound.push(r.request().url());return r.abort();}
   if(u.pathname==='/assets/backend.js')return r.fulfill({contentType:'application/javascript',body:backend});
   if(u.pathname==='/api/coach'){
    if(r.request().method()==='GET')return r.fulfill({json:capabilities});
    sent.push({body:r.request().postDataJSON(),auth:r.request().headers().authorization,provider:r.request().headers()['x-lexipfad-coach-provider']});
    if(slow)await new Promise(r=>{release=r;});
    try{return await r.fulfill({json:{transcript:sent.at(-1).body.mode==='voice'?'Ich übe.':'',answer:{
     meaning:'Sinn',explanation:'<em>Text bleibt Text</em>',example:'Ich übe.',translation:'Übersetzung',practice:'Sag es noch einmal.',german:'Deutsche Antwort.'
    }}});}catch{/* Browser aborted the request. */return;}
   }
   return r.continue();
  });
  const switchTo=id=>p.evaluate(id=>{window.qaAccount=id;document.dispatchEvent(new CustomEvent('gl:auth-changed'));},id);
  const navigation=await p.goto(origin+'/practice.html#coach');
  assert.equal(navigation.status(),200,'built practice page must exist');
  await p.locator('#coachControls').waitFor();
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'320px');
  assert.equal(await p.locator('#coachPlan').isVisible(),false,'local analysis is opt-in per visit');
  await p.locator('#coachPlanShow').click();
  assert.match(await p.locator('#coachPlanStats').innerText(),lang==='de'?/noch keine/:/هنوز داده/);
  await p.evaluate(()=>{window.LexPractice.configure(true,'B1',3);window.LexPractice.toggle('saved','private-resource-name');window.LexPractice.toggle('completed','completed-only');});
  assert.match(await p.locator('#coachPlanStats').innerText(),lang==='de'?/1 von 3/:/۱ از ۳/);
  assert.equal(await p.locator('#coachPlanSteps a').first().getAttribute('href'),'#savedPracticeResources');
  assert.equal(await p.locator('#coachPlan').innerText().then(x=>x.includes('private-resource-name')),false);
  assert.equal(sent.length,0,'local review never calls the coach');
  await p.locator('#coachPlanHide').click();
  assert.equal(await p.evaluate(()=>document.activeElement?.id),'coachPlanShow');
  assert.equal(await p.locator('#coachPlanStats').innerText(),'');
  await p.locator('#coachPlanShow').click();
  await p.locator('#coachMessage').fill('Was bedeutet üben?');
  assert.equal(await p.locator('#coachTextSend').isDisabled(),true);
  assert.equal(await p.locator('#coachRecord').isDisabled(),true);
  assert.equal(sent.length,0);
  await p.locator('#coachContext').fill('Ich übe heute.');
  await p.locator('#coachTextConsent').check();
  await p.locator('#coachLevel').selectOption('B1+');
  await p.locator('#coachTextSend').click();
  await p.locator('#coachResult').waitFor();
  assert.equal(await p.locator('#coachAnswer em').count(),0,'answer treated as plain text');
  assert.equal(await p.evaluate(()=>document.activeElement?.id),'coachResultTitle');
  assert.deepEqual(sent[0],{auth:'Bearer test-only',provider:'openai',body:{mode:'tutor',language:lang,level:'B1+',consent:true,message:'Was bedeutet üben?',context:'Ich übe heute.'}});
  await p.locator('#coachSpeak').click();
  assert.deepEqual(await p.evaluate(()=>window.localSpoken),[{text:'Ich übe.',local:true}]);
  await p.locator('#coachSpeakStop').click();
  await p.evaluate(id=>{window.qaSession=id;},B);
  await p.locator('#coachTextSend').click();
  await p.waitForFunction(()=>!document.getElementById('coachTextSend').disabled);
  assert.equal(sent.length,1,'mismatched bearer owner cannot POST');
  await p.evaluate(()=>{delete window.qaSession;});
  await p.locator('#coachVoiceConsent').check();
  await p.evaluate(()=>{
   const device=navigator.mediaDevices;
   window.qaRealMic=device.getUserMedia.bind(device);
   device.getUserMedia=()=>new Promise((resolve,reject)=>{window.qaDenyMic=()=>reject(new DOMException('Denied','NotAllowedError'));});
  });
  await p.locator('#coachRecord').click();
  await p.waitForFunction(()=>typeof window.qaDenyMic==='function');
  assert.equal(await p.evaluate(()=>document.activeElement?.id),'coachRecordStop','keyboard focus moves to the pending microphone cancel action');
  await p.evaluate(()=>window.qaDenyMic());
  await p.waitForFunction(()=>!document.getElementById('coachRecord').disabled);
  assert.match(await p.locator('#coachStatus').textContent(),lang==='de'?/nicht verfügbar/:/در دسترس نیست/);
  assert.equal(await p.evaluate(()=>document.activeElement?.id),'coachRecord','denied microphone returns focus to retry');
  assert.equal(sent.length,1,'denied microphone sends no request');
  await p.evaluate(()=>{navigator.mediaDevices.getUserMedia=window.qaRealMic;});
  await p.locator('#coachRecord').click();
  await p.waitForFunction(()=>!document.getElementById('coachRecordStop').disabled&&document.getElementById('coachStatus').textContent.includes('8')||document.getElementById('coachStatus').textContent.includes('۸'));
  assert.equal(await p.locator('#coachRecordStop').getAttribute('data-capture'),'recording');
  assert.equal(await p.locator('#coachRecordStop').evaluate(el=>getComputedStyle(el,'::before').animationName),lang==='fa'?'none':'lex-coach-stop-in');
  await p.waitForTimeout(500);
  await p.locator('#coachRecordStop').click();
  await p.locator('#coachLocalPreview').waitFor();
  assert.equal(await p.evaluate(()=>document.activeElement?.id),'coachAudio');
  assert.equal(await p.locator('#coachLocalPreview').evaluate(el=>getComputedStyle(el).animationName),lang==='fa'?'none':'lex-coach-result-in');
  const old=await p.locator('#coachAudio').getAttribute('src');assert.ok(old.startsWith('blob:'));
  assert.equal(sent.length,1,'local recording never sends itself');
  await p.locator('#coachVoiceSend').click();
  await p.locator('#coachResult').waitFor();
  assert.match(await p.locator('#coachAnswer').textContent(),/Ich übe/);
  assert.equal(await p.locator('#coachLocalPreview').isVisible(),false);
  assert.equal(sent[1].auth,'Bearer test-only');
  assert.equal(sent[1].provider,'openai');
  assert.deepEqual(Object.keys(sent[1].body).sort(),['audio','consent','format','language','level','mode']);
  assert.ok(sent[1].body.audio.length>0&&sent[1].body.audio.length<=380000);
  assert.ok(['webm','ogg','mp4'].includes(sent[1].body.format));
  assert.equal(await p.evaluate(async url=>{try{await fetch(url);return true;}catch{return false;}},old),false,'sent recording blob is revoked');
  slow=true;
  await p.locator('#coachTextSend').click();
  await p.waitForFunction(()=>!document.getElementById('coachCancel').hidden);
  for(let i=0;i<30&&!release;i++)await new Promise(r=>setTimeout(r,25));
  assert.ok(release,'delayed POST received by the simulated API');
  await switchTo(B);release();slow=false;
  assert.equal(await p.locator('#coachMessage').inputValue(),'');
  assert.equal(await p.locator('#coachTextConsent').isChecked(),false);
  assert.equal(await p.locator('#coachVoiceConsent').isChecked(),false);
  assert.equal(await p.locator('#coachResult').isVisible(),false);
  assert.equal(await p.locator('#coachPlan').isVisible(),false,'old account local summary is cleared');
  assert.equal(await p.locator('#coachPlanStats').innerText(),'');
  await p.locator('#coachPlanShow').click();
  assert.match(await p.locator('#coachPlanStats').innerText(),lang==='de'?/noch keine/:/هنوز داده/);
  await switchTo(null);
  assert.equal(await p.locator('#coachControls').isVisible(),false);
  assert.equal(await p.locator('#coachLogin').isVisible(),true);
  capabilities={available:true,voice:false};
  await p.reload();await p.locator('#coachControls').waitFor();
  assert.equal(await p.locator('#coachVoice').isVisible(),false);
  capabilities={available:false,voice:false};
  await p.reload();assert.equal(await p.locator('#coachControls').isVisible(),false);
  assert.equal(await p.locator('#coachPlan').isVisible(),false);
  await p.locator('#coachPlanShow').click();
  assert.equal(await p.locator('#coachPlan').isVisible(),true,'local guidance works with AI off');
  assert.equal(sent.length,3,'no additional request came from local plan');
  assert.deepEqual(outbound,[]);assert.deepEqual(error,[]);
  await c.close();
  console.log('Coach widget browser PASS '+lang+'; opt-in text/voice, real local fake-mic preview, bearer account match, no automatic send, safe response, cancellation and reset, zero external requests.');
 }
 }finally{await browser.close();server.close();}
})().catch(err=>{console.error(err);process.exit(1);});
