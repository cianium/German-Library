/* Catalog descriptions currently have no persisted language field. Only opt in clear German prose. */
(()=>{
 'use strict';
 const distinctive=new Set('aber als beim bist dass dein deine deinem deinen deiner deines den dem deutschen deutsch dich diese diesem diesen dir doch du durch eine einem einen einer eines euch findest finden für gibt haben hast heißt heute hier ihr ihnen im immer ist kann kannst keine lernen möchten muss nach nicht noch ohne oder schon sich sind soll über unser unsere viele vom von warum weil welche wenn wird wir wo zum zur zwischen'.split(' '));
 const structure=new Set('auf aus bei bis das dass dein den dem der des die du eine einem einen einer es für im in ist mit nach sich sind und vom von wir zu zum zur'.split(' '));
 const reject=new Set('and are can about choose here how is learn please that the these this they was were when which with would you your'.split(' '));
 function germanProse(text){
   if(typeof text!=='string'||text.length<26||/[\p{Script=Arabic}\p{Script=Cyrillic}\p{Script=Han}\p{Script=Hebrew}]/u.test(text))return false;
   const words=text.toLocaleLowerCase('de-DE').match(/[\p{Script=Latin}]+/gu)||[];
   if(words.length<6)return false;
   const unique=new Set(words);
   let strong=0,grammar=0,foreign=0;
   for(const word of unique){if(distinctive.has(word))strong++;if(structure.has(word))grammar++;if(reject.has(word))foreign++;}
   return foreign<=1&&((strong>=2&&grammar>=2)||(strong>=3&&grammar>=1)||(strong>=2&&grammar>=1&&/[äöüß]/iu.test(text)));
 }
 window.LexDetailWordSurfaces=Object.freeze({
   germanProse,
   attrs:(text,publicContent)=>publicContent&&germanProse(text)?' lang="de" dir="ltr" data-lex-word-surface':' dir="auto"'
 });
})();
