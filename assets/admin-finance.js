/* Operator reporting only. No payment initiation, ledger writes or browser storage. */
(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const number = new Intl.NumberFormat('fa-IR');
  const comparable = new Intl.NumberFormat('fa-IR', {maximumFractionDigits:1, signDisplay:'exceptZero'});
  const gregorian = new Intl.DateTimeFormat('fa-IR-u-ca-gregory', {year:'numeric', month:'long', timeZone:'UTC'});
  const day = new Intl.DateTimeFormat('fa-IR-u-ca-gregory', {year:'numeric', month:'short', day:'numeric', timeZone:'UTC'});
  const currencies = new Set(['IRR','EUR','USD']);
  const date = value => {
    if(typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value))throw new Error('Invalid date');
    const d = new Date(value + 'T00:00:00Z');
    if(!Number.isFinite(d.getTime()) || d.toISOString().slice(0,10)!==value)throw new Error('Invalid date');
    return d;
  };
  const quantity = value => {
    if(typeof value !== 'string' || !/^-?\d{1,32}$/.test(value))throw new Error('Invalid amount');
    return BigInt(value);
  };
  const abs = n => n<0n?-n:n;
  const money = (minor, currency) => {
    const fraction = currency==='IRR' ? 0 : 2;
    const base=10n**BigInt(fraction), magnitude=abs(minor);
    const fmt = new Intl.NumberFormat('fa-IR', {style:'currency', currency, minimumFractionDigits:fraction, maximumFractionDigits:fraction});
    const cents = new Intl.NumberFormat('fa-IR', {minimumIntegerDigits:2,useGrouping:false});
    return (minor<0n?'− ':'')+fmt.formatToParts(magnitude/base).map(part=>part.type==='fraction'?cents.format(magnitude%base):part.value).join('');
  };
  const append = (parent, tag, value, className) => {
    const node=document.createElement(tag);
    if(className)node.className=className;
    if(value!==undefined)node.textContent=value;
    parent.append(node);
    return node;
  };
  function parse(data, currency, months) {
    if(data?.status==='not_connected')return null;
    if(data?.status!=='ready'||data.currency!==currency||data.timezone!=='Asia/Tehran'||!Array.isArray(data.periods)||data.periods.length!==months)throw new Error('Invalid finance report');
    const start=date(data.coverageFrom),end=date(data.coverageThrough);
    if(start>end)throw new Error('Invalid report coverage');
    let latest=null;
    const periods=data.periods.map(p=>{
      const month=date(p.month);
      if(month.getUTCDate()!==1 || (latest&&month.getUTCFullYear()*12+month.getUTCMonth()!==latest.getUTCFullYear()*12+latest.getUTCMonth()+1) || typeof p.complete!=='boolean')throw new Error('Invalid period');
      latest=month;
      if(p.through===null){
        if(p.complete||[p.gross,p.refunds,p.net,p.receipts].some(v=>v!==null))throw new Error('Invalid unavailable period');
        return {month,complete:false,through:null};
      }
      const through=date(p.through),gross=quantity(p.gross),refunds=quantity(p.refunds),net=quantity(p.net),receipts=quantity(p.receipts);
      if(through<month||through>end||month<start||through.getUTCMonth()!==month.getUTCMonth()||through.getUTCFullYear()!==month.getUTCFullYear()||gross<0n||refunds<0n||receipts<0n||net!==gross-refunds)throw new Error('Invalid period breakdown');
      return {month,complete:p.complete,through,gross,refunds,net,receipts};
    });
    return {start,end,periods};
  }
  function growth(periods) {
    const full=periods.filter(p=>p.complete);
    const [previous,current]=full.slice(-2);
    if(!previous||!current||previous.net<=0n)return 'مبنای مقایسه کافی نیست';
    const delta=current.net-previous.net;
    const tenths=(abs(delta)*1000n+previous.net/2n)/previous.net*(delta<0n?-1n:1n);
    if(abs(tenths)>1000000n)return tenths>0n?'بیش از ۱۰۰٬۰۰۰٪ رشد':'بیش از ۱۰۰٬۰۰۰٪ افت';
    return comparable.format(Number(tenths)/10)+'٪';
  }
  function mount({enabled,accountId}) {
    const panel=byId('financePanel'), report=byId('financeReport'), status=byId('financeStatus');
    const currencySelect=byId('financeCurrency'), monthsSelect=byId('financeMonths'), refresh=byId('financeRefresh');
    const kpis=byId('financeKPIs'), chart=byId('financeTrend'), rows=byId('financeRows');
    let epoch=0, controller=null;
    const allowed = () => Boolean(enabled&&accountId&&GLBackend.currentUser()?.id===accountId&&GLBackend.currentRole()==='admin');
    function clear() { report.hidden=true; kpis.replaceChildren(); chart.replaceChildren(); rows.replaceChildren(); }
    function syncAccess() {
      const ok=allowed();
      document.querySelectorAll('[data-finance-only]').forEach(node=>{node.hidden=!ok;});
      panel.hidden=!ok;
      if(!ok){ epoch++; controller?.abort(); clear(); status.textContent='نمایش فقط برای مدیر.'; panel.setAttribute('aria-busy','false'); refresh.disabled=false; }
    }
    function render(parsed,currency) {
      const periods=parsed.periods, actual=periods.filter(p=>p.through);
      const maximum=actual.reduce((current,p)=>abs(p.net)>current?abs(p.net):current,0n);
      const latest=actual.at(-1), complete=periods.filter(p=>p.complete).slice(-2);
      const kpi=(title,value,detail)=>{const tile=append(kpis,'div',undefined,'finance-kpi');append(tile,'strong',title);append(tile,'bdi',value);append(tile,'small',detail);};
      if(latest){
        const label=gregorian.format(latest.month)+(latest.complete?'':' · دورهٔ ناقص');
        kpi('دریافتی',money(latest.gross,currency),label);
        kpi('بازپرداخت',money(latest.refunds,currency),label);
        kpi('درآمد خالص',money(latest.net,currency),label);
      }
      kpi('رشد خالص',growth(periods),complete.length===2?complete.map(p=>gregorian.format(p.month)).join(' تا '):'دو ماه کامل لازم است');
      for(const p of periods){
        const label=gregorian.format(p.month)+(p.through&&!p.complete?' · ناقص':'');
        const item=append(chart,'li',undefined,'finance-point');
        append(item,'span',label);
        const area=append(item,'div',undefined,'finance-bar-track'); area.setAttribute('aria-hidden','true');
        if(p.through&&p.net!==0n){
          const bar=append(area,'i',undefined,p.net<0n?'finance-bar is-negative':'finance-bar is-positive');
          bar.style.setProperty('--finance-bar-width',Math.max(1,Number(abs(p.net)*5000n/maximum)/100)+'%');
        }
        append(item,'bdi',p.through?money(p.net,currency):'بدون پوشش');
        const row=append(rows,'tr');
        append(row,'th',label).scope='row';
        for(const field of ['gross','refunds','net','receipts']){
          const cell=append(row,'td');
          append(cell,'bdi',p.through?(field==='receipts'?number.format(p[field]):money(p[field],currency)):'—');
        }
      }
      report.hidden=false;
      status.textContent='پوشش دادهٔ تطبیق‌شده: '+day.format(parsed.start)+' تا '+day.format(parsed.end)+(actual.length?'؛ ماه ناقص در محاسبهٔ رشد وارد نمی‌شود.':'؛ بازهٔ انتخابی هنوز ماه قابل گزارش ندارد.');
    }
    async function open(){
      syncAccess();
      if(!allowed())return;
      controller?.abort(); controller=new AbortController();
      const seq=++epoch, currency=currencySelect.value, months=Number(monthsSelect.value);
      clear();
      if(!currencies.has(currency)||![3,6,12].includes(months))return;
      panel.setAttribute('aria-busy','true'); refresh.disabled=true;
      status.textContent='در حال دریافت گزارش…';
      try{
        const result=await GLBackend.getClient().rpc('lexipfad_finance_summary',{p_currency:currency,p_months:months}).abortSignal(controller.signal);
        if(seq!==epoch||!allowed())return;
        if(result.error){
          status.textContent=['PGRST202','42883'].includes(result.error.code)
            ?'زیرساخت گزارش مالی هنوز روی این محیط نصب نیست.'
            :'دریافت گزارش مالی ناموفق بود. دوباره تلاش کن.';
          return;
        }
        const parsed=parse(result.data,currency,months);
        if(!parsed){status.textContent='برای این ارز هنوز دادهٔ مالی تطبیق‌یافته متصل نشده است؛ این وضعیت به معنی درآمد صفر نیست.';return;}
        render(parsed,currency);
      }catch(error){
        if(seq===epoch&&allowed()) {clear();status.textContent='دریافت گزارش مالی ناموفق بود. دوباره تلاش کن.';}
      }finally{
        if(seq===epoch){panel.setAttribute('aria-busy','false');refresh.disabled=false;}
      }
    }
    refresh.addEventListener('click',open);
    for(const filter of [currencySelect,monthsSelect])filter.addEventListener('change',open);
    document.addEventListener('gl:auth-changed',syncAccess);
    syncAccess();
    return {open,allowed};
  }
  window.GLLexFinance=Object.freeze({mount});
})();
