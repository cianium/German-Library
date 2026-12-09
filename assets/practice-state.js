(()=>{
 'use strict';
 const prefix='lexipfad-practice-v1:';
 const levels=['A1','A2','B1','B1+','B2','C1'];
 const defaults=()=>({enabled:false,level:'A2',goal:3,saved:[],completed:[]});
 const safeId=id=>typeof id==='string'&&/^[a-z0-9][a-z0-9_-]{0,127}$/i.test(id)&&!['constructor','prototype'].includes(id);
 const scope=()=>{const user=window.GLBackend?.currentUser?.();if(!user)return'local';const id=user.id;return typeof id==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)?'user:'+id.toLowerCase():null;};
 const key=(slot=scope())=>prefix+slot;
 function load(slot=scope()){
   const baseline=defaults();
   if(!slot||slot!==scope())return baseline;
   try{
    const raw=JSON.parse(localStorage.getItem(key(slot))||'null');
    if(!raw?.enabled)return baseline;
    const saved=Array.isArray(raw.saved)?[...new Set(raw.saved.filter(safeId))].slice(0,200):[];
    const completed=Array.isArray(raw.completed)?raw.completed.filter(r=>safeId(r?.id)&&Number.isSafeInteger(r.at)&&r.at>0&&r.at<=Date.now()).slice(0,200):[];
    return {enabled:true,level:levels.includes(raw.level)?raw.level:baseline.level,goal:[1,3,5,7].includes(raw.goal)?raw.goal:baseline.goal,saved,completed:[...new Map(completed.map(row=>[row.id,row])).values()]};
   }catch{return baseline;}
 }
 function persist(data,slot){try{
    if(!slot||slot!==scope())return false;
    localStorage.setItem(key(slot),JSON.stringify(data));
    document.dispatchEvent(new CustomEvent('lex:practice-changed'));
    return true;
   }catch{return false;}}
 function configure(enabled,level,goal,slot=scope()){
   if(!enabled)return clear(slot);
   if(!levels.includes(level)||![1,3,5,7].includes(goal))return false;
   return persist({...load(slot),enabled:true,level,goal},slot);
 }
 function clear(slot=scope()){try{
   if(!slot||slot!==scope())return false;
   localStorage.removeItem(key(slot));
   document.dispatchEvent(new CustomEvent('lex:practice-changed'));
   return true;
 }catch{return false;}}
 function toggle(kind,id,slot=scope()){
   const data=load(slot);
   if(!data.enabled||!safeId(id))return false;
   if(kind==='saved')data.saved=data.saved.includes(id)?data.saved.filter(key=>key!==id):[id,...data.saved].slice(0,200);
   else if(kind==='completed')data.completed=data.completed.some(a=>a.id===id)?data.completed.filter(a=>a.id!==id):[{id,at:Date.now()},...data.completed].slice(0,200);
   else return false;
   return persist(data,slot);
 }
 function weekProgress(data,now=new Date()){
   const start=new Date(now);
   start.setHours(0,0,0,0);
   start.setDate(start.getDate()-((start.getDay()+1)%7));
   return data.completed.filter(item=>item.at>=start.valueOf()&&item.at<=now.valueOf()).length;
 }
 window.LexPractice={defaults,scope,load,configure,clear,toggle,weekProgress};
})();
