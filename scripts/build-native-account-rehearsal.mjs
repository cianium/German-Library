import {lstat,mkdir,readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

const root=path.resolve(import.meta.dirname,'..');
export const learnerPages=['login.html','signup.html','reset-password.html'];
export const extraPages=['confirm-account.html','profile.html'];
export const learnerAssets=[
 'assets/learner-i18n.js','assets/theme-init.js','assets/styles.css','assets/learner-shell.css','assets/auth-account.css',
 'assets/site-ui.js','assets/site-back.js','assets/auth-account.js','assets/page-login.js','assets/page-signup.js','assets/page-reset-password.js',
 'assets/brand/favicon.ico','assets/brand/favicon-32.png','assets/brand/favicon-16.png','assets/brand/apple-touch-icon.png',
 'assets/brand/lexipfad-icon.png','assets/brand/lexipfad-wordmark-light.png','assets/brand/lexipfad-wordmark-dark.png'
];
export const nativeAccountAssets=['assets/native-account-adapter.js','assets/native-account-extra.js','assets/native-catalog-page.js','assets/native-catalog-page.css'];
const remove=['runtime-config.js','vendor/supabase-js-2.117.2.js','app.js','backend.js'];
const scripts='<script src="assets/native-account-adapter.js"></script><script src="assets/learner-i18n.js"></script>';
const mark='<p class="notice" data-de="Nur Test · Kein echter Account.">محیط آزمایشی · بدون حساب واقعی</p>';

function relatedPage(confirm,phone){
 const form=confirm?`<form id="native-confirm" class="auth-form">
 <div class="field"><label for="confirm-name" data-de="Dein Name">نام نمایشی</label><input class="input" id="confirm-name" name="displayName" maxlength="80" autocomplete="nickname" dir="auto" required></div>
 <div class="field"><label for="confirm-password" data-de="Neues Passwort (mind. 15 Zeichen)">رمز جدید (حداقل ۱۵ نویسه)</label><input class="input" id="confirm-password" name="password" type="password" minlength="15" maxlength="512" dir="ltr" autocomplete="new-password" required></div>
 <button class="primary-btn" type="submit" data-de="Konto bestätigen">تأیید حساب</button></form>
 <a href="/signup.html" data-de="Neuen Link holen">درخواست لینک تازه</a>`:
 `<p id="native-account-name" dir="auto"></p>
 <p><a class="soft-btn" href="/books.html" data-de="Zur Bibliothek">رفتن به کتابخانه</a></p>
 ${phone?'<p><a class="soft-btn" href="/link-phone.html" data-de="Nummer mit diesem Konto verbinden · Test">اتصال شماره به همین حساب · آزمایشی</a></p>':''}
 <section aria-labelledby="membership-title"><h2 id="membership-title" data-de="Dein Zugang">دسترسی حساب</h2>
 <p id="native-membership" role="status" tabindex="-1"></p>
 <button class="primary-btn" id="native-trial" type="button" data-de="14 Tage als Geschenk starten" hidden>شروع هدیهٔ ۱۴ روزه</button>
 <p data-de="Ohne Karte. Danach bleibt dein kostenloser Zugang.">بدون کارت و برداشت خودکار. بعد از پایان هدیه، دسترسی رایگان می‌ماند.</p>
 </section>
 <button class="soft-btn" id="native-account-logout" type="button" data-de="Abmelden" hidden>خروج</button>`;
 return `<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow">
 <title>Lexipfad · Konto</title>${scripts}<link rel="stylesheet" href="assets/styles.css"><link rel="stylesheet" href="assets/auth-account.css">
 <main id="main" class="shell auth-page"><section class="neo-card page-card auth-card">${mark}
 <h1 data-de="${confirm?'Konto bestätigen':'Dein Testkonto'}">${confirm?'تأیید حساب':'حساب آزمایشی'}</h1>
 ${form}<p id="native-account-status" role="status"></p></section></main>
 <script src="assets/auth-account.js"></script><script src="assets/native-account-extra.js"></script></html>`;
}

export async function buildNativeAccountRehearsal(destination,{phone=false,staff=false,blog=false,home=false}={}){
 const output=path.resolve(destination);
 if(home&&!blog)throw Error('Public home rehearsal requires the native article feed.');
 const contents=new Map();
 const blogAssets=blog?['assets/word-assist.js','assets/word-assist.css']:[];
 const homeAssets=home?['assets/app.js','assets/home-studio.css','assets/page-index.js',
   'assets/brand/icon-192.png','assets/brand/reader-preview.webp']:[];
 for(const file of [...learnerAssets,...blogAssets,...homeAssets]){
   const source=path.join(root,file);
   if(!(await lstat(source)).isFile())throw Error('Missing staged account file: '+file);
   contents.set(file,await readFile(source));
 }
 for(const file of learnerPages){
   let html=await readFile(path.join(root,file),'utf8');
   for(const name of remove)html=html.replace(`<script src="assets/${name}"></script>`,'');
   html=html.replace('<script src="data/content.js"></script>','').replace('<link rel="manifest" href="site.webmanifest">','');
   if(!html.includes('<script src="assets/learner-i18n.js"></script>')||!html.includes('</h1>'))throw Error('Missing auth page anchors.');
   html=html.replace('<script src="assets/learner-i18n.js"></script>',scripts).replace('</h1>','</h1>'+mark);
   if(/supabase|data\/content\.js|assets\/backend\.js/i.test(html))throw Error('Legacy account dependency in staging page.');
   if(phone&&file==='login.html')html=html.replace('</h1>','</h1><p><a class="soft-btn" href="/phone.html" data-de="Mit Handynummer anmelden · Test">ورود با شماره تلفن · آزمایشی</a></p>');
   contents.set(file,html);
 }
 if(home){
   let html=await readFile(path.join(root,'index.html'),'utf8');
   for(const name of [...remove.filter(name=>name!=='app.js'),'practice-state.js'])
     html=html.replace(`<script defer src="assets/${name}"></script>`,'');
   html=html.replace('<script defer src="data/content.js"></script>','')
     .replace('<link rel="manifest" href="site.webmanifest">','')
     .replace('<body class="lex-home">','<body class="lex-home" data-native-public-home>');
   if(/supabase|data\/content\.js|assets\/backend\.js/i.test(html)||!html.includes('data-native-public-home'))throw Error('Unexpected public home dependencies.');
   contents.set('index.html',html);
 }
 for(const [index,name] of extraPages.entries())contents.set(name,relatedPage(index===0,phone));
 contents.set('books.html',await readFile(path.join(root,'tools','fixtures','native-catalog-page.html')));
 for(const name of nativeAccountAssets)contents.set(name,await readFile(path.join(root,'tools','fixtures',path.basename(name))));
 if(phone){
   const page=await readFile(path.join(root,'tools','fixtures','native-phone-page.html'),'utf8');
   contents.set('phone.html',page);
   contents.set('link-phone.html',page
     .replace('data-de="Mit Handynummer anmelden">ورود با شماره تلفن','data-de="Nummer mit diesem Konto verbinden">اتصال شماره به همین حساب')
     .replace('<form id="phone-profile"', '<form inert id="phone-profile"')
     .replace('<p><a href="/login.html"', '<p><a class="soft-btn" href="/profile.html" data-de="Zurück zum Konto">بازگشت به حساب</a></p><p><a href="/login.html"'));

   contents.set('assets/native-phone-page.js',await readFile(path.join(root,'tools','fixtures','native-phone-page.js')));
 }
 if(staff){
   const file=name=>readFile(path.join(root,'tools','fixtures',name));
   const html=(await file('native-staff.html')).toString('utf8')
     .replace('<body>','<body data-book-intake>')
     .replace('/native-staff.css','/assets/native-staff.css').replace('/native-staff.js','/assets/native-staff.js');
   contents.set('staff.html',html);
   contents.set('assets/native-staff.css',await file('native-staff.css'));
   contents.set('assets/native-staff.js',await file('native-staff.js'));
 }
 await mkdir(output);
 for(const [name,bytes] of contents){
   const file=path.join(output,name);
   await mkdir(path.dirname(file),{recursive:true});
   await writeFile(file,bytes,{flag:'wx'});
 }
 await writeFile(path.join(output,'native-account-profile.json'),JSON.stringify({
   profile:'native-account-rehearsal',productionReady:false,paths:[...contents.keys()],...(blog?{publicBlog:true}:{}),...(home?{publicHome:true}:{})
 })+'\n',{flag:'wx'});
}

if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
 if(process.argv.length!==3)throw Error('Use a new folder for the staged account UI.');
 await buildNativeAccountRehearsal(process.argv[2]);
}
