// SSR articles share the same five primary destinations as assets/site-ui.js.
const destinations=[
  {href:'/',label:'خانه',icon:'<path d="m3 10 9-7 9 7v10h-6v-6H9v6H3z"/>'},
  {href:'/levels.html',label:'سطوح',icon:'<path d="M4 4h16v16H4zM4 10h16M10 4v16"/>'},
  {href:'/books.html',label:'کتابخانه',icon:'<path d="M4 5v14M9 5v14M14 5v14M19 5v14M2 20h20"/>'},
  {href:'/media.html',label:'رسانه',icon:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m10 9 5 3-5 3Z"/>'},
  {href:'/articles',label:'مقالات',icon:'<path d="M5 4.5A2.5 2.5 0 0 1 7.5 2H20v18H7.5A2.5 2.5 0 0 1 5 17.5z"/><path d="M9 7h7m-7 4h7m-7 4h5"/>'}
];
const bottom=[
  destinations[0],
  {href:'/media.html?mode=watch',label:'تماشا',icon:destinations[3].icon},
  destinations[2],
  {href:'/media.html?mode=listen',label:'شنیدن',icon:'<path d="M3 13v-2a9 9 0 0 1 18 0v2M3 13h4v7H5a2 2 0 0 1-2-2zm18 0h-4v7h2a2 2 0 0 0 2-2z"/>'},
  {href:'/profile.html',label:'پروفایل',icon:'<circle cx="12" cy="8" r="4"/><path d="M4.5 21a7.5 7.5 0 0 1 15 0"/>'}
];
const desktop=[bottom[0],bottom[1],bottom[2],bottom[3],destinations[4]];
const secondary=[destinations[4],destinations[1],{href:'/placement.html',label:'بررسی سطح'},{href:'/practice.html',label:'مرکز تمرین'},{href:'/roadmap.html',label:'نقشهٔ راه'},{href:'/special.html',label:'منتخب‌های ویژه'}];
const active=a=>a.href==='/articles'?' class="active" aria-current="page"':'';
const svg=content=>`<svg viewBox="0 0 24 24" aria-hidden="true">${content}</svg>`;
const navLink=d=>`<a href="${d.href}"${active(d)}>${d.label}</a>`;
export function desktopNav(){return `<nav class="desktop-nav" aria-label="ناوبری اصلی">${desktop.map(navLink).join('')}</nav>`}
export function mobileMenu(){return `<details class="mobile-menu"><summary class="menu-btn" aria-label="باز کردن منو">${svg('<path d="M4 7h16M4 12h16M4 17h16"/>')}</summary><nav class="mobile-menu-panel" aria-label="منوی موبایل">${secondary.map(navLink).join('')}</nav></details>`}
export function mobileBottomNav(){return `<nav class="mobile-bottom-nav" aria-label="ناوبری اصلی موبایل">${bottom.map(d=>`<a href="${d.href}">${svg(d.icon)}<span>${d.label}</span></a>`).join('')}</nav>`}
