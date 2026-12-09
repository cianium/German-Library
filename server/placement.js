import {createHash,createHmac,randomInt,timingSafeEqual} from 'node:crypto';

export const placementLevels=['A1','A2','B1','B1+','B2','C1','C2'];
const skills=['reading','listening'];
const itemId=/^[a-z0-9][a-z0-9_-]{0,47}$/;
const mediaPath=/^\/assets\/placement\/[a-zA-Z0-9_-]{1,100}\.(?:mp3|ogg|m4a|wav)$/;
const validText=(text,lo,hi)=>typeof text==='string'&&text.trim().length>=lo&&text.length<=hi;
export function getPlacementConfig(env=process.env){
 const raw=env.LEXIPFAD_PLACEMENT_BANK||'',secret=env.LEXIPFAD_PLACEMENT_SECRET||'';
 if(!raw||Buffer.byteLength(raw)>65536||Buffer.byteLength(secret)<32)return null;
 try{
  const {items}=JSON.parse(raw);
  if(!Array.isArray(items)||items.length<4||items.length>96)return null;
  const ids=new Set();
  for(const entry of items){
   if(!entry||typeof entry.id!=='string'||!itemId.test(entry.id)||ids.has(entry.id)||!placementLevels.includes(entry.level)||!skills.includes(entry.skill)||
      !validText(entry.question,3,300)||!Array.isArray(entry.options)||entry.options.length!==4||
      !entry.options.every(t=>validText(t,1,160))||new Set(entry.options.map(t=>t.trim())).size!==4||
      !Number.isInteger(entry.answer)||entry.answer<0||entry.answer>=entry.options.length)return null;
   if(entry.skill==='reading'&&!validText(entry.passage,10,1400))return null;
   if(entry.skill==='listening'&&(typeof entry.audio!=='string'||!mediaPath.test(entry.audio)))return null;
   ids.add(entry.id);
  }
  const levels=placementLevels.filter(level=>skills.every(skill=>items.filter(i=>i.level===level&&i.skill===skill).length>=2));
  if(!levels.length)return null;
  return {levels,items,secret,version:createHash('sha256').update(raw).digest('hex')};
 }catch{return null;}
}
function shuffle(values){for(let i=values.length-1;i>0;i--){const j=randomInt(i+1);[values[i],values[j]]=[values[j],values[i]];}return values;}
const mac=(text,secret)=>createHmac('sha256',secret).update('lexipfad-placement:v1:'+text).digest('base64url');
function pack(data,secret){const payload=Buffer.from(JSON.stringify(data)).toString('base64url');return payload+'.'+mac(payload,secret);}

export function startPlacement(config,level,now=Date.now()){
 if(!config?.levels.includes(level))return null;
 const chosen=skills.flatMap(skill=>shuffle(config.items.filter(i=>i.level===level&&i.skill===skill)).slice(0,4))
    .map(item=>({item,indices:shuffle([0,1,2,3])}));
 const data={version:config.version,level,until:now+30*60*1000,items:chosen.map(({item,indices})=>({id:item.id,indices}))};
 return {
   attempt:pack(data,config.secret),level,
   questions:chosen.map(({item,indices})=>({id:item.id,skill:item.skill,question:item.question,options:indices.map(i=>item.options[i]),
     ...(item.skill==='reading'?{passage:item.passage}:{audio:item.audio})})),
 };
}

export function scorePlacement(config,attempt,answers,now=Date.now()){
 if(!config||typeof attempt!=='string'||attempt.length>4096||!answers||typeof answers!=='object'||Array.isArray(answers))return null;
 const parts=attempt.split('.');
 if(parts.length!==2||!/^[A-Za-z0-9_-]+$/.test(parts[0])||!/^[A-Za-z0-9_-]{43}$/.test(parts[1]))return null;
 if(!timingSafeEqual(Buffer.from(parts[1]),Buffer.from(mac(parts[0],config.secret))))return null;
 try{
  const data=JSON.parse(Buffer.from(parts[0],'base64url').toString('utf8'));
  if(data.version!==config.version||!Number.isSafeInteger(data.until)||data.until<=now||data.until-now>30*60*1000||!config.levels.includes(data.level)||
    !Array.isArray(data.items)||data.items.length<4||data.items.length>8||Object.keys(answers).length!==data.items.length)return null;
  const results={reading:{correct:0,total:0},listening:{correct:0,total:0}};
  const bank=new Map(config.items.map(item=>[item.id,item]));
  const seen=new Set();
  for(const {id,indices} of data.items){
   const item=bank.get(id),answer=answers[id];
   if(!item||item.level!==data.level||seen.has(id)||!Object.hasOwn(answers,id)||!Number.isInteger(answer)||answer<0||answer>3||
      !Array.isArray(indices)||indices.length!==4||new Set(indices).size!==4||indices.some(n=>!Number.isInteger(n)||n<0||n>3))return null;
   seen.add(id);results[item.skill].total++;
   if(indices[answer]===item.answer)results[item.skill].correct++;
  }
  return {testedLevel:data.level,results};
 }catch{return null;}
}
