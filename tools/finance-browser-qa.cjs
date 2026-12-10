/* Current customer's exact admin entry point in a synthetic, isolated browser fixture. */
const assert=require('node:assert/strict'),http=require('node:http'),path=require('node:path'),fs=require('node:fs/promises');
const {chromium}=require(process.env.PLAYWRIGHT_DIR||'playwright');
const root=path.join(__dirname,'..',process.env.LEX_FINANCE_QA_ROOT||'.');
const roles=['guest','learner','editor','author','demo','admin'];
const fixture=(role)=>`
window.operatorId='11111111-1111-4111-8111-111111111111'; window.operatorRole=${JSON.stringify(role)};window.financeCalls=0;window.financeScenario='missing';
const m=(month,complete,gross,refunds,net,receipts,through)=>({month,complete,through,gross,refunds,net,receipts});
const empty=month=>m(month,false,null,null,null,null,null);
const summary=(currency,months)=>{
 const periods=[empty('2026-01-01'),empty('2026-02-01'),empty('2026-03-01'),empty('2026-04-01'),empty('2026-05-01'),empty('2026-06-01'),empty('2026-07-01'),empty('2026-08-01'),empty('2026-09-01'),
  m('2026-10-01',true,'10000','0','10000','1','2026-10-31'),
  m('2026-11-01',true,'16000','1000','15000','1','2026-11-30'),
  m('2026-12-01',false,'0','500','-500','0','2026-12-09')];
 return {status:'ready',currency,timezone:'Asia/Tehran',coverageFrom:'2026-10-01',coverageThrough:'2026-12-09',periods:periods.slice(-months)};
};
const entry={select(){return this},eq(){return this},order(){return this},limit(){return this},then(fulfill){return Promise.resolve({data:[]}).then(fulfill);}};
window.GLBackend={requireStaff:async()=>({allowed:['admin','editor','author','demo'].includes(window.operatorRole),demo:window.operatorRole==='demo',role:window.operatorRole,reason:'role'}),
 currentUser:()=>window.operatorRole==='guest'?null:{id:window.operatorId},currentRole:()=>window.operatorRole,
 hydrate:async()=>{},getStatus:()=>({status:'ready'}),isCloudMode:()=>true,isStaff:()=>['admin','editor','author'].includes(window.operatorRole),
 getClient:()=>({from:()=>entry,rpc:(name,params)=>{
  if(name!=='lexipfad_finance_summary')throw Error('Unexpected RPC '+name);
  if(window.operatorRole!=='admin')throw Error('Forbidden finance RPC');
  window.financeCalls++;window.lastFinanceQuery=params;
  const scenario=window.financeScenario;
  return {abortSignal:async(signal)=>{
   if(scenario==='delay')await new Promise(r=>setTimeout(r,200));
   if(scenario==='missing')return {data:{status:'not_connected'}};
   if(scenario==='migration')return {error:{code:'PGRST202'}};
   if(scenario==='malformed')return {data:{status:'ready'}};
   return {data:summary(params.p_currency,params.p_months)};
  }};
 }})
};
`;
(async()=>{
 const server=http.createServer(async(req,res)=>{
  try{const u=new URL(req.url,'http://127.0.0.1'),p=path.resolve(root,'.'+u.pathname);if(!p.startsWith(path.resolve(root)+path.sep))throw Error();
   const mime={'.html':'text/html;charset=utf-8','.css':'text/css','.js':'application/javascript','.png':'image/png','.woff2':'font/woff2'};
   res.setHeader('content-type',mime[path.extname(p)]||'application/octet-stream');res.end(await fs.readFile(p));
  }catch{res.statusCode=404;res.end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({executablePath:process.env.LEXIPFAD_TEST_CHROMIUM||undefined,args:['--no-sandbox']});
 try{
 for(const role of roles){
  for(const width of role==='admin'?[320,390,1440]:[390]){
   const context=await browser.newContext({viewport:{width,height:844},reducedMotion:'reduce'}),p=await context.newPage(),errors=[];
   p.on('pageerror',e=>errors.push(e.message));
   await context.route('**/*',async r=>{
    const url=new URL(r.request().url());if(url.origin!==origin)return r.abort();
    if(url.pathname==='/assets/backend.js')return r.fulfill({contentType:'text/javascript',body:fixture(role)});
    return r.continue();
   });
   await p.goto(origin+'/admin.html');
   if(['guest','learner','author'].includes(role))await p.locator('#accessSlot h3').waitFor();
   else await p.locator('#adminApp').waitFor();
   const entry=p.locator('[data-quick=finance]');
   assert.equal(await entry.isVisible(),role==='admin');
   if(role!=='admin'){
    assert.equal(await p.locator('[data-tab=finance]').isVisible(),false);
    assert.equal(await p.locator('#financePanel').isVisible(),false);
    await entry.evaluate(e=>e.click());
    assert.equal(await p.evaluate(()=>window.financeCalls),0);
    if(['guest','learner','author'].includes(role))assert.equal(await p.locator('.admin-mobile-nav').isVisible(),false);
    if(role==='author')await p.locator('#accessSlot a[href="article-studio.html"]').waitFor();
   } else{
    await entry.click();
    assert.match(await p.locator('#financeStatus').textContent(),/درآمد صفر نیست/);
    assert.equal(await p.locator('#financeReport').isVisible(),false);
    await p.evaluate(()=>window.financeScenario='connected');
    await p.locator('#financeMonths').selectOption('3');
    await p.locator('#financeReport').waitFor();
    assert.equal(await p.locator('#financeTrend li').count(),3);
    assert.equal(await p.locator('.finance-bar.is-negative').count(),1);
    assert.match(await p.locator('#financeKPIs').textContent(),/۵۰٪/);
    assert.match(await p.locator('#financeTrend').textContent(),/ناقص/);
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),true);
    await p.locator('.finance-breakdown summary').click();await p.locator('#financeRows').waitFor();
    if(process.env.LEX_FINANCE_SHOTS)await p.screenshot({path:path.join(process.env.LEX_FINANCE_SHOTS,'finance-'+width+'.png')});
    await p.locator('#financeCurrency').selectOption('EUR');
    await p.locator('#financeReport').waitFor();
    assert.deepEqual(await p.evaluate(()=>window.lastFinanceQuery),{p_currency:'EUR',p_months:3});
    assert.match(await p.locator('#financeRows').textContent(),/۰٫/);
    await p.evaluate(()=>window.financeScenario='migration');await p.locator('#financeRefresh').click();
    await p.getByText('زیرساخت گزارش مالی هنوز روی این محیط نصب نیست.').waitFor();
    assert.equal(await p.locator('#financeRows tr').count(),0);
    await p.evaluate(()=>window.financeScenario='malformed');await p.locator('#financeRefresh').click();
    await p.getByText('دریافت گزارش مالی ناموفق بود. دوباره تلاش کن.').waitFor();
    await p.evaluate(()=>window.financeScenario='delay');await p.locator('#financeRefresh').click();
    await p.evaluate(()=>{window.operatorRole='editor';document.dispatchEvent(new CustomEvent('gl:auth-changed'));});
    await p.locator('#overviewPanel').waitFor();
    assert.equal(await p.locator('#financeRows tr').count(),0);
    assert.equal(await p.locator('#financePanel').isVisible(),false);
    assert.equal(await p.locator('[data-tab=finance]').isVisible(),false);
    assert.equal(await p.locator('#financeReport').isVisible(),false);
   }
   assert.deepEqual(errors,[]);await context.close();console.log('PASS '+role+' at '+width+'px');
  }
 }
 }finally{await browser.close();server.close();}
})().catch(err=>{console.error(err);process.exit(1);});
