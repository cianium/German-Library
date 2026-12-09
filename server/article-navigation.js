// SSR articles share the same five primary destinations as assets/site-ui.js.
const destinations=[
  {href:'/',label:'خانه',de:'Start',icon:'<path d="m3 10 9-7 9 7v10h-6v-6H9v6H3z"/>'},
  {href:'/levels.html',label:'سطوح',de:'Niveaus',icon:'<path d="M4 4h16v16H4zM4 10h16M10 4v16"/>'},
  {href:'/books.html',label:'کتابخانه',de:'Bibliothek',icon:'<path d="M4 5v14M9 5v14M14 5v14M19 5v14M2 20h20"/>'},
  {href:'/media.html',label:'رسانه',de:'Medien',icon:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m10 9 5 3-5 3Z"/>'},
  {href:'/articles',label:'مقالات',de:'Artikel',icon:'<path d="M5 4.5A2.5 2.5 0 0 1 7.5 2H20v18H7.5A2.5 2.5 0 0 1 5 17.5z"/><path d="M9 7h7m-7 4h7m-7 4h5"/>'}
];
const watch={href:'/media.html?mode=watch',label:'تماشا',de:'Videos',icon:destinations[3].icon};
const listen={href:'/media.html?mode=listen',label:'شنیدن',de:'Hören',icon:'<path d="M3 13v-2a9 9 0 0 1 18 0v2M3 13h4v7H5a2 2 0 0 1-2-2zm18 0h-4v7h2a2 2 0 0 0 2-2z"/>'};
const learning={href:'/learn.html',label:'یادگیری',de:'Lernen',icon:'<path d="M3 5.5C6 4 9 4 12 6v14c-3-2-6-2-9-.5zM21 5.5C18 4 15 4 12 6v14c3-2 6-2 9-.5z"/>'};
const tutor={href:'/practice.html#coach',label:'دستیار',de:'Assistent',icon:'<path d="M4 5h16v12h-9l-5 4v-4H4zM8 9h8m-8 4h5"/>'};
const bottom=[learning,watch,listen,destinations[2],tutor];
const desktop=[destinations[0],watch,destinations[2],listen,destinations[4]];
const groups=[
 ['حساب و خانه','Start und Konto',[destinations[0],{href:'/profile.html',label:'پروفایل',de:'Profil'}]],
 ['یادگیری','Lernen',[learning,{href:'/practice.html#vocabulary',label:'مرور واژه‌ها',de:'Wörter üben'},destinations[1],{href:'/placement.html',label:'بررسی سطح',de:'Niveau testen'},{href:'/practice.html',label:'مرکز تمرین',de:'Üben'},{href:'/roadmap.html',label:'نقشهٔ راه',de:'Lernplan'},tutor]],
 ['محتوا و نویسندگی','Inhalte und Schreiben',[destinations[2],watch,listen,destinations[4],{href:'/author-request.html',label:'مرکز نویسندگی',de:'Schreiben'},{href:'/special.html',label:'منتخب‌های ویژه',de:'Unsere Tipps'}]]
];
const active=a=>a.href==='/articles'?' class="active" aria-current="page"':'';
const svg=content=>`<svg viewBox="0 0 24 24" aria-hidden="true">${content}</svg>`;
const tr=(lang,fa,de)=>lang==='fa'?fa:de;
const navLink=(d,lang)=>`<a href="${d.href}"${active(d)}>${tr(lang,d.label,d.de)}</a>`;
export function desktopNav(lang='de'){return `<nav class="desktop-nav" aria-label="${tr(lang,'ناوبری اصلی','Hauptmenü')}">${desktop.map(d=>navLink(d,lang)).join('')}</nav>`;}
export function mobileMenu(lang='de'){return `<details class="mobile-menu"><summary class="menu-btn" aria-label="${tr(lang,'باز کردن منو','Menü öffnen')}">${svg('<path d="M4 7h16M4 12h16M4 17h16"/>')}</summary><nav class="mobile-menu-panel lex-grouped-menu" aria-label="${tr(lang,'منوی موبایل','Weitere Seiten')}">${groups.map(([fa,de,items])=>`<div class="lex-menu-group"><p>${tr(lang,fa,de)}</p>${items.map(d=>navLink(d,lang)).join('')}</div>`).join('')}</nav></details>`;}
export function mobileBottomNav(lang='de'){return `<nav class="mobile-bottom-nav" aria-label="${tr(lang,'ناوبری اصلی موبایل','Hauptmenü')}">${bottom.map(d=>`<a href="${d.href}"${d===destinations[2]?' class="active" aria-current="location"':''}>${svg(d.icon)}<span>${tr(lang,d.label,d.de)}</span></a>`).join('')}</nav>`;}
