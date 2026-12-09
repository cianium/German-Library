/* Presentation only: the existing course/resource IDs and catalog types remain unchanged. */
(()=>{
 'use strict';
 const t=(fa,de)=>window.LexLocale?.t(fa,de)??fa;
 const media=new Set(['Audio','Podcast','Video','Film','Series','Cartoon','Music','Audio Transcript','Podcast Transcript','Video Transcript']);
 const handouts=new Set(['Handout','Worksheet','Exercise Sheet','Arbeitsblatt']);
 const handoutTitle=/(?:\b(?:arbeitsblätter|arbeitsblatt|handouts?|worksheets?|exercise sheets?)\b|(?:^|\s)(?:جزوه|کاربرگ|برگهٔ تمرین)(?:\s|$))/iu;
 const fileType=item=>{
   let name=item.storagePath;
   if(!name&&item.url){try{const u=new URL(item.url);if(['http:','https:'].includes(u.protocol))name=u.pathname;}catch{/* Not a file URL. */}}
   return name?.match(/\.(pdf|epub)$/i)?.[1]?.toUpperCase()||'';
 };
 const groupOf=item=>{
   if(media.has(item.type))return 'media';
   if(item.type==='Arbeitsbuch'||handouts.has(item.type)||(['Book','PDF','Link','Transcript','Website'].includes(item.type)&&handoutTitle.test(item.title)))return 'handouts';
   if(['Kursbuch','Book'].includes(item.type)||fileType(item)==='EPUB')return 'books';
   return 'other';
 };
 const courseKind=(course,rows)=>{
   const hasPrimary=Boolean(course.storagePath||window.GL?.safeExternalUrl(course.url)||rows.some(row=>groupOf(row)==='books'));
   const hasCompanion=rows.some(row=>['media','handouts'].includes(groupOf(row)));
   return hasCompanion&&(hasPrimary||course.bookType==='Lehrwerk')?'package':'book';
 };
 const kindLabel=kind=>kind==='package'?t('بستهٔ آموزشی','Lernpaket'):t('کتاب مستقل','Einzelbuch');
 const groupLabel=group=>({
   books:t('کتاب و فایل‌های مطالعه','Buch und Lesedateien'),
   handouts:t('کتاب کار، کاربرگ و جزوه','Arbeitsbücher und Arbeitsblätter'),
   media:t('صوت و ویدیوی همراه','Audio und Video zum Buch'),
   other:t('فایل‌ها و پیوندهای دیگر','Weitere Dateien und Links')
 })[group];
 window.LexCatalogShelves=Object.freeze({fileType,groupOf,courseKind,kindLabel,groupLabel});
})();
