/* V7.3: shared presentation; content ownership remains in the existing catalog. */
(()=>{
  const key='gl_theme_v73';
  const locale=window.LexLocale;
  const local=(fa,de)=>locale?.t(fa,de)??fa;
  const languageButton=()=>{
    if(!locale||locale.staff)return null;
    const b=document.createElement('button');b.type='button';b.className='soft-btn language-toggle';b.dataset.lexToggle='';
    const label=b.appendChild(document.createElement('span'));label.lang=local('de','fa');label.dir=local('ltr','rtl');label.textContent=local('Deutsch','پارسی');
    locale.bind(b);return b;
  };
  const icons={
    home:'<path d="m3 10 9-7 9 7v10h-6v-6H9v6H3z"/>',
    levels:'<path d="M4 4h16v16H4zM4 10h16M10 4v16"/>',
    library:'<path d="M4 5v14M9 5v14M14 5v14M19 5v14M2 20h20"/>',
    media:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m10 9 5 3-5 3Z"/>',
    audio:'<path d="M3 13v-2a9 9 0 0 1 18 0v2M3 13h4v7H5a2 2 0 0 1-2-2zm18 0h-4v7h2a2 2 0 0 0 2-2z"/>',
    practice:'<path d="M3 5.5C6 4 9 4 12 6v14c-3-2-6-2-9-.5zM21 5.5C18 4 15 4 12 6v14c3-2 6-2 9-.5z"/>',
    assistant:'<path d="M4 5h16v12h-9l-5 4v-4H4zM8 9h8m-8 4h5"/>',
    articles:'<path d="M5 4.5A2.5 2.5 0 0 1 7.5 2H20v18H7.5A2.5 2.5 0 0 1 5 17.5z"/><path d="M5 6H3v14h14M9 7h7m-7 4h7m-7 4h5"/>',
    special:'<path d="m12 2 2.8 6.2L22 9l-5.2 4.7 1.5 7.3L12 17.4 5.7 21l1.5-7.3L2 9l7.2-.8z"/>',
    dashboard:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
    tools:'<path d="M12 3v3m0 12v3M3 12h3m12 0h3M5.6 5.6l2.2 2.2m8.4 8.4 2.2 2.2m0-12.8-2.2 2.2m-8.4 8.4-2.2 2.2"/><circle cx="12" cy="12" r="4"/>',
    search:'<circle cx="11" cy="11" r="7"/><path d="m20 20-3.2-3.2"/>',
    user:'<circle cx="12" cy="8" r="4"/><path d="M4.5 21a7.5 7.5 0 0 1 15 0"/>',
    sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M19.1 4.9l-1.4 1.4M6.3 17.7l-1.4 1.4"/>',
    moon:'<path d="M20 14.5A8 8 0 0 1 9.5 4 8.1 8.1 0 1 0 20 14.5Z"/>',
    instagram:'<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.4" cy="6.6" r="1" fill="currentColor" stroke="none"/>',
    telegram:'<path d="m3 11 17-7-4 16-5-5-3 3 1-5z"/><path d="m9 13 7-6"/>'
  };
  const svg=name=>`<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${icons[name]||icons.home}</svg>`;
  function applyTheme(next){document.documentElement.dataset.theme=next;try{localStorage.setItem(key,next)}catch(e){};document.querySelectorAll('[data-theme-toggle]').forEach(b=>{b.innerHTML=svg(next==='dark'?'sun':'moon');b.setAttribute('aria-label',next==='dark'?local('فعال کردن حالت روشن','Helle Ansicht'):local('فعال کردن حالت تیره','Dunkle Ansicht'));b.title=b.getAttribute('aria-label')});document.querySelector('meta[name=theme-color]')?.setAttribute('content',next==='dark'?'#0d1a21':'#f8f5ee')}
  const stored=(()=>{try{return localStorage.getItem(key)}catch(e){return null}})();
  applyTheme(stored==='dark'?'dark':'light');
  document.querySelectorAll('.header-actions').forEach(box=>{if(box.querySelector('[data-theme-toggle]'))return;const b=document.createElement('button');b.type='button';b.className='icon-btn theme-toggle';b.dataset.themeToggle='';box.prepend(b);b.addEventListener('click',()=>applyTheme(document.documentElement.dataset.theme==='dark'?'light':'dark'))});
  applyTheme(document.documentElement.dataset.theme);
  const primaryHeader=[...document.querySelectorAll('.header-actions')].find(el=>!el.closest('.admin-page'));
  if(primaryHeader&&!document.querySelector('[data-lex-toggle]')){
    const button=languageButton();if(button)primaryHeader.insertBefore(button,primaryHeader.querySelector('.mobile-menu')||null);
  }
  const bottomItems=[['learn.html','practice',local('یادگیری','Lernen')],['media.html?mode=watch','media',local('تماشا','Videos')],['media.html?mode=listen','audio',local('شنیدن','Hören')],['books.html','library',local('کتابخانه','Bibliothek')],['practice.html#coach','assistant',local('دستیار','Assistent')]];
  const navItems=[['index.html','home',local('خانه','Start')],['media.html?mode=watch','media',local('تماشا','Videos')],bottomItems[3],['media.html?mode=listen','audio',local('شنیدن','Hören')],['articles','articles',local('مقالات','Artikel')]];
  const menuGroups=[
    [local('حساب و خانه','Start und Konto'),[navItems[0],['profile.html','user',local('پروفایل','Profil')]]],
    [local('یادگیری','Lernen'),[bottomItems[0],['practice.html#vocabulary','review',local('مرور واژه‌ها','Wörter üben')],['levels.html','levels',local('سطوح','Niveaus')],['placement.html','placement',local('بررسی سطح','Niveau testen')],['practice.html','exercise',local('مرکز تمرین','Üben')],['roadmap.html','roadmap',local('نقشهٔ راه','Lernplan')],bottomItems[4]]],
    [local('محتوا و نویسندگی','Inhalte und Schreiben'),[bottomItems[3],bottomItems[1],bottomItems[2],navItems[4],['author-request.html','writing',local('مرکز نویسندگی','Schreiben')],['special.html','special',local('منتخب‌های ویژه','Unsere Tipps')]]]
  ];
  const current=location.pathname.split('/').pop()||'index.html';
  const workspacePages=new Set(['admin.html','article-studio.html','article-preview.html','login.html','signup.html','author-request.html','reset-password.html']);
  const isWorkspace=workspacePages.has(current);
  if(current==='index.html'&&!document.body?.hasAttribute?.('data-native-public-home')&&!window.GLBackend?.nativeAccountRehearsal&&window.isSecureContext&&'serviceWorker' in navigator){
    const register=()=>navigator.serviceWorker.register('/pwa-worker.js',{updateViaCache:'none'}).catch(()=>{});
    if(document.readyState==='complete')register();
    else window.addEventListener('load',register,{once:true});
  }
  const activeKey=['levels.html','level.html','resources.html','resource.html','roadmap.html'].includes(current)?'levels':current==='media.html'?'media':current==='books.html'||current==='course.html'||current==='special.html'||current==='reader.html'?'library':current==='articles'||current==='article.html'||location.pathname.startsWith('/articles')?'articles':['profile.html','practice.html','placement.html'].includes(current)?'user':current==='index.html'?'home':'';
  const desktopKey=current==='media.html'&&new URLSearchParams(location.search).get('mode')==='listen'?'audio':activeKey;
  const mobileFor=key=>['levels','library','articles',''].includes(key)?'library':key;
  const currentMobileKey=()=>current==='practice.html'?(location.hash==='#coach'?'assistant':'practice'):['placement.html','learn.html','roadmap.html'].includes(current)?'practice':mobileFor(desktopKey);
  const menuKey=({ 'placement.html':'placement','practice.html':location.hash==='#coach'?'assistant':'exercise','learn.html':'practice','roadmap.html':'roadmap','special.html':'special' })[current]||activeKey;
  if(!isWorkspace){
    document.body.classList.add('public-page');
    document.querySelectorAll('.brand-subtitle').forEach(el=>{
      if(locale?.isGerman)el.textContent='Deutsch lernen';
    });
    document.querySelectorAll('.header-actions').forEach(box=>{
      if(current==='reader.html')return;
      let search=box.querySelector(':scope > a[href^="resources.html"]');
      if(!search){search=document.createElement('a');search.href='resources.html';search.className='icon-btn public-search-link';box.insertBefore(search,box.querySelector('.mobile-menu')||null)}
      search.classList.add('public-search-link');search.innerHTML=svg('search');search.setAttribute('aria-label',local('جست‌وجوی منابع','Suchen'));search.title=search.getAttribute('aria-label');
      if(!box.querySelector('[data-account-link]')){const account=document.createElement('a');account.className='icon-btn public-account-link';account.dataset.accountLink='';account.innerHTML=svg('user');box.insertBefore(account,box.querySelector('.mobile-menu')||null)}
    });
    const updateAccount=()=>{const signedIn=Boolean(window.GLBackend?.currentUser?.());document.querySelectorAll('[data-account-link]').forEach(a=>{a.href=signedIn?'profile.html':'login.html';a.setAttribute('aria-label',signedIn?local('پروفایل کاربر','Mein Profil'):local('ورود به حساب','Anmelden'));a.title=a.getAttribute('aria-label')})};
    updateAccount();document.addEventListener('gl:auth-changed',updateAccount);
    document.addEventListener('gl:backend-status',updateAccount);
    window.addEventListener('pageshow',updateAccount);
    if(window.visualViewport){
      const syncKeyboard=()=>{
        const field=document.activeElement;
        const editing=field?.matches('textarea,[contenteditable="true"],input:not([type=button]):not([type=checkbox]):not([type=radio]):not([type=submit]):not([type=file])');
        document.body.classList.toggle('keyboard-open',Boolean(editing&&window.visualViewport.scale<1.1&&window.visualViewport.height<window.innerHeight*.78));
      };
      window.visualViewport.addEventListener('resize',syncKeyboard);
      window.addEventListener('pageshow',syncKeyboard);
      document.addEventListener('focusin',syncKeyboard);
      document.addEventListener('focusout',()=>requestAnimationFrame(syncKeyboard));
      syncKeyboard();
    }
  }
  document.querySelectorAll('.mobile-bottom-nav:not(.admin-mobile-nav)').forEach(nav=>{
    nav.classList.add('floating-glass-nav');nav.setAttribute('aria-label',local('ناوبری اصلی موبایل','Hauptmenü'));
    nav.innerHTML=bottomItems.map(([href,icon,label])=>`<a data-section-key="${icon}" href="${href}" ${currentMobileKey()===icon?'class="active" aria-current="page"':''}>${svg(icon)}<span>${label}</span></a>`).join('');
  });
  document.querySelectorAll('.desktop-nav').forEach(nav=>{if(nav.closest('.admin-page'))return;nav.setAttribute('aria-label',local('ناوبری اصلی','Hauptmenü'));nav.innerHTML=navItems.map(([href,icon,label])=>`<a data-section-key="${icon}" href="${href}" ${desktopKey===icon?'class="active" aria-current="page"':''}>${label}</a>`).join('')});
  function highlightNavigation(selector,key){document.querySelectorAll(selector).forEach(a=>{const active=a.dataset.sectionKey===key;a.classList.toggle('active',active);if(active)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});}
  if(!isWorkspace){
    window.LexNav=Object.freeze({setSection:key=>{
      highlightNavigation('.desktop-nav a[data-section-key]',key);
      highlightNavigation('.mobile-bottom-nav:not(.admin-mobile-nav) a[data-section-key]',mobileFor(key));
    }});
    if(current==='practice.html')window.addEventListener('hashchange',()=>highlightNavigation('.mobile-bottom-nav:not(.admin-mobile-nav) a[data-section-key]',currentMobileKey()));
  }
  document.querySelectorAll('.mobile-menu-panel').forEach(nav=>{
    nav.setAttribute('aria-label',local('منوی موبایل','Weitere Seiten'));
    nav.classList.add('lex-grouped-menu');
    const chosen=current==='media.html'?desktopKey:menuKey;
    nav.innerHTML=menuGroups.map(([title,items])=>`<div class="lex-menu-group"><p>${title}</p>${items.map(([href,icon,label])=>`<a href="${href}" ${chosen===icon?'class="active" aria-current="page"':''}>${svg(icons[icon]?icon:icon==='writing'?'articles':'practice')}<span>${label}</span></a>`).join('')}</div>`).join('');
    if(!isWorkspace){
      const toggle=document.createElement('button');toggle.type='button';toggle.className='soft-btn secondary-theme-toggle';toggle.dataset.themeToggle='';
      toggle.addEventListener('click',()=>{
        applyTheme(document.documentElement.dataset.theme==='dark'?'light':'dark');
        const menu=nav.closest('details');if(menu){menu.open=false;menu.querySelector('summary')?.focus();}
      });nav.append(toggle);
    }
  });
  applyTheme(document.documentElement.dataset.theme);
  if(!isWorkspace){
    const menus=[...document.querySelectorAll('details.mobile-menu')];
    for(const menu of menus){
      const trigger=menu.querySelector('summary');
      trigger?.setAttribute('aria-label',local('باز کردن منو','Menü öffnen'));
      menu.addEventListener('toggle',()=>trigger?.setAttribute('aria-label',menu.open?local('بستن منو','Menü schließen'):local('باز کردن منو','Menü öffnen')));
      menu.addEventListener('keydown',event=>{
        if(event.key!=='Escape'||!menu.open)return;
        event.preventDefault();menu.open=false;trigger?.focus();
      });
      menu.addEventListener('click',event=>{if(event.target.closest('nav a'))menu.open=false;});
    }
    document.addEventListener('pointerdown',event=>{
      for(const menu of menus)if(menu.open&&!menu.contains(event.target))menu.open=false;
    });
  }
  const socialLink=(url,icon,label,allowed)=>{
    try{
      const p=new URL(url);
      if(p.protocol!=='https:'||p.username||p.password||p.port||p.pathname==='/'||!allowed.includes(p.hostname))return '';
      return `<a class="footer-social-link" href="${GL.esc(p.href)}" target="_blank" rel="noopener noreferrer">${svg(icon)}<span>${label}</span></a>`;
    }catch{return '';}
  };
  document.querySelectorAll('footer.footer').forEach(footer=>{
    if(current==='reader.html'){footer.classList.add('reader-footer');footer.replaceChildren();return;}
    const config=window.GL_CONFIG||{};
    const links=socialLink(config.instagramUrl,'instagram',local('اینستاگرام','Instagram'),['instagram.com','www.instagram.com'])+socialLink(config.telegramUrl,'telegram',local('تلگرام','Telegram'),['t.me','www.t.me','telegram.me']);
    const rootPath=document.body.hasAttribute('data-not-found')?'/':'';
    footer.innerHTML=`<div class="footer-grid"><div class="footer-intro"><a class="footer-brand" href="${rootPath}index.html"><span class="brand-mark"><img src="${rootPath}assets/brand/lexipfad-icon.png" alt="" width="29" height="26" decoding="async"></span><span class="brand-title"><img class="brand-word brand-word-light" src="${rootPath}assets/brand/lexipfad-wordmark-light.png" alt="Lexipfad" width="85" height="24" decoding="async"><img class="brand-word brand-word-dark" src="${rootPath}assets/brand/lexipfad-wordmark-dark.png" alt="" width="85" height="24" decoding="async"></span></a><p>${local('کتابخانهٔ تعاملی آلمانی','Deine Bibliothek für Deutsch')}</p>${links?`<div class="footer-social-row" aria-label="${local('شبکه\u200cهای اجتماعی','Soziale Medien')}">${links}</div>`:''}</div><nav class="footer-links" aria-label="${local('محصول','Entdecken')}"><strong>${local('محصول','Entdecken')}</strong><a href="${rootPath}books.html">${local('کتابخانه','Bibliothek')}</a><a href="${rootPath}media.html?mode=watch">${local('تماشا','Videos')}</a><a href="${rootPath}media.html?mode=listen">${local('شنیدن','Hören')}</a></nav><nav class="footer-links" aria-label="${local('راهنما','Hilfe')}"><strong>${local('راهنما','Hilfe')}</strong><a href="${rootPath}roadmap.html">${local('نقشهٔ راه','Lernplan')}</a><a href="${rootPath}articles">${local('مقالات','Artikel')}</a><a href="${rootPath}index.html#faq-title">${local('سؤال\u200cهای رایج','Fragen und Antworten')}</a></nav><nav class="footer-links" aria-label="${local('درباره و قوانین','Über uns und Rechtliches')}"><strong>${local('درباره و قوانین','Über uns und Rechtliches')}</strong><a href="/about.html">${local('درباره ما','Über uns')}</a><a href="/privacy.html">${local('حریم خصوصی','Datenschutz')}</a><a href="/terms.html">${local('قوانین و شرایط','Bedingungen')}</a></nav></div><div class="footer-bottom"><span>Lexipfad · Designed & built by <strong class="footer-signature">Kian</strong></span></div>`;
  });
})();
