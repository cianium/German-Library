(() => {
  const fa=new URLSearchParams(location.search).get('lang')==='fa';
  const t=(de,ps)=>fa?ps:de;
  const $=id=>document.getElementById(id);
  document.documentElement.lang=t('de','fa');
  document.documentElement.dir=t('ltr','rtl');
  const current=new Intl.NumberFormat(t('de-DE','fa-IR'));
  const formatDate=new Intl.DateTimeFormat(t('de-DE','fa-IR'),{dateStyle:'medium',timeZone:'UTC'});
  const notice=(de,ps)=>{$('message').textContent=t(de,ps);};
  $('badge').textContent=t('Nur Test · Kein echtes Geld','فقط آزمایش · بدون پول واقعی');
  $('heading').textContent=t('Dein Lexipfad-Abo','اشتراک Lexipfad');
  $('subtitle').textContent=t('Alle Abos haben den gleichen Zugang. Nur die Dauer ist anders.','دسترسی همهٔ اشتراک‌ها یکسان است؛ فقط مدت آن‌ها فرق دارد.');
  $('check-payment').textContent=t('Zahlung prüfen','بررسی پرداخت');
  $('open-fixture').textContent=t('Testinhalt öffnen','باز کردن محتوای آزمایشی');
  $('membership-title').textContent=t('14 Tage als Geschenk','۱۴ روز اشتراک هدیه');
  $('membership-info').textContent=t('Keine Karte nötig. Ohne Kauf nutzt du danach den kostenlosen Bereich.','بدون کارت بانکی. اگر خرید نکنی، بعد از دورهٔ هدیه بخش رایگان همچنان در دسترس است.');
  $('start-trial').textContent=t('Geschenk starten','شروع دورهٔ هدیه');
  $('open-free').textContent=t('Kostenloses Beispiel öffnen','باز کردن نمونهٔ رایگان');
  const membershipStatus=(de,ps)=>{$('membership-status').textContent=t(de,ps);};
  $('start-trial').onclick=async()=>{
    if(busy)return;
    const button=$('start-trial');busy=true;button.disabled=true;
    try{
      const answer=await request('trial');
      if(!answer.ok)throw Error();
      const rendered=await render();
      if(!rendered)throw Error();
      $('membership-title').focus();
    }catch{membershipStatus('Das Geschenk konnte nicht gestartet werden. Versuche es erneut.','شروع هدیه انجام نشد. دوباره تلاش کن.');}
    finally{busy=false;button.disabled=false;}
  };
  $('open-free').onclick=async()=>{
    try{
      if(!(await fetch('/api/native/readings/free-demo')).ok){notice('Bitte zuerst anmelden.','ابتدا وارد حساب شوید.');return;}
      notice('Kostenloses Beispiel geöffnet.','نمونهٔ رایگان باز شد.');
    }catch{notice('Das Beispiel ist gerade nicht da.','نمونه فعلاً در دسترس نیست.');}
  };
  const titles={
    monthly:t('1 Monat','ماهانه'),quarterly:t('3 Monate','سه‌ماهه'),
    semiannual:t('6 Monate','شش‌ماهه'),annual:t('1 Jahr','سالانه')
  };
  let order=null,busy=false;
  async function request(action,data={}) {
    const response=await fetch('/fixture-api/'+action,{method:'POST',
      headers:{'content-type':'application/json'},body:JSON.stringify(data)});
    return {ok:response.ok,value:await response.json()};
  }
  async function render() {
    try {
      const {ok,value}=await request('plans');
      if(!ok||!Array.isArray(value.plans))throw Error();
      const membership=value.membership;
      $('start-trial').hidden=!membership?.canStartTrial;
      if(membership?.tier==='trial'){
        const date=formatDate.format(new Date(membership.expiresAt));
        membershipStatus('Geschenk aktiv bis '+date,'هدیه فعال تا '+date);
      }else if(membership?.tier==='paid')membershipStatus('Abo aktiv','اشتراک فعال است');
      else if(value.account)membershipStatus('Kostenloser Zugang','دسترسی رایگان');
      else membershipStatus('Melde dich für das Geschenk an.','برای دریافت هدیه وارد حسابت شو.');
      const nodes=[];
      for(const row of value.plans){
        const section=document.createElement('section');section.className='neo-card qa-card';
        const title=document.createElement('h2');title.textContent=titles[row.code];
        const price=document.createElement('p'),button=document.createElement('button');
        const ready=typeof row.price_irr==='string'&&/^[1-9][0-9]{0,12}$/.test(row.price_irr);
        const priceIrr=ready?BigInt(row.price_irr):0n;
        price.textContent=ready?(priceIrr%10n===0n?current.format(priceIrr/10n)+t(' Toman',' تومان'):current.format(priceIrr)+t(' Rial',' ریال'))
          :t('Noch kein Preis','قیمت هنوز تعیین نشده');
        button.type='button';button.className='primary-btn';button.disabled=!ready||!value.account;
        button.textContent=t('Testkauf starten','شروع خرید آزمایشی');
        button.setAttribute('aria-label',titles[row.code]+': '+button.textContent);
        button.onclick=async()=>{
          if(busy||order)return;
          busy=true;button.disabled=true;
          try{
            const r=await request('begin',{plan:row.code});
            if(!r.ok||!r.value.id)throw Error();
            order=r.value.id;
            $('check-payment').hidden=false;
            $('check-payment').focus();
            $('plans').querySelectorAll('button').forEach(el=>{el.disabled=true;});
            notice('Die Testzahlung wartet.','پرداخت آزمایشی در انتظار تأیید است.');
          }catch{button.disabled=false;notice('Der Testkauf geht gerade nicht.','خرید آزمایشی فعلاً در دسترس نیست.');}
          finally{busy=false;}
        };
        section.append(title,price,button);nodes.push(section);
      }
      $('plans').replaceChildren(...nodes);
      if(!value.account)notice('Bitte zuerst anmelden.','ابتدا وارد حساب شوید.');
      else if(value.expiresAt)$('message').textContent=t('Zugang bis ','دسترسی تا ')+formatDate.format(new Date(value.expiresAt));
      return true;
    }catch{notice('Die Abos sind gerade nicht da.','اشتراک‌ها فعلاً بارگذاری نشدند.');}
    finally{$('checkout').setAttribute('aria-busy','false');}
  }
  $('check-payment').onclick=async()=>{
    if(!order||busy)return;
    busy=true;
    try{
      const r=await request('verify',{order});
      if(!r.ok||!r.value.expiresAt){notice('Die Zahlung ist noch nicht bestätigt.','پرداخت هنوز تأیید نشده است.');return;}
      order=null;
      $('check-payment').hidden=true;
      $('open-fixture').focus();
      await render();
    }catch{notice('Die Zahlung konnte nicht geprüft werden.','بررسی پرداخت انجام نشد.');}
    finally{busy=false;}
  };
  $('open-fixture').onclick=async()=>{
    try{
      const r=await request('private');
      if(!r.ok){notice('Du brauchst ein aktives Abo oder Geschenk.','برای این محتوا دورهٔ هدیه یا اشتراک فعال لازم است.');return;}
      notice('Testinhalt geöffnet.','محتوای آزمایشی باز شد.');
    }catch{notice('Der Inhalt ist gerade nicht da.','محتوا فعلاً در دسترس نیست.');}
  };
  void render();
})();
