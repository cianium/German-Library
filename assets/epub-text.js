/* Local text-only EPUB. Never mounts book markup or loads book URLs. */
const decoder = new TextDecoder('utf-8', {fatal:true});
const maxInput = 16 * 1024 * 1024, maxEntry = 1024 * 1024;
function bad(){throw new Error('Unsupported or damaged EPUB');}
function elements(root,name){return [...root.getElementsByTagNameNS('*',name)];}
function xml(source){
  if(/<!DOCTYPE|<!ENTITY/i.test(source))bad();
  const doc=new DOMParser().parseFromString(source,'application/xml');
  if(elements(doc,'parsererror').length)bad();
  return doc;
}
function resolveInside(dir,raw){
  if(!raw||/[\\:#?\x00]/.test(raw)||raw.startsWith('/'))bad();
  const parts=dir.split('/').filter(Boolean);
  for(const item of raw.split('/')){
    const name=decodeURIComponent(item);
    if(!name||name==='.')continue;
    if(name==='..'){if(!parts.length)bad();parts.pop();}
    else if(/[/\\:\x00]/.test(name))bad();
    else parts.push(name);
  }
  return parts.join('/');
}
function entries(bytes){
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const u16=i=>v.getUint16(i,true), u32=i=>v.getUint32(i,true);
  let end=-1;
  for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--){
    if(u32(i)===0x06054b50&&i+22+u16(i+20)===bytes.length){end=i;break;}
  }
  if(end===-1||u16(end+4)||u16(end+6))bad();
  const count=u16(end+10), length=u32(end+12);
  let pos=u32(end+16);
  if(!count||count!==u16(end+8)||count>1200||pos+length!==end)bad();
  const centralStart=pos, index=new Map();
  for(let i=0;i<count;i++){
    if(pos+46>end||u32(pos)!==0x02014b50)bad();
    const flags=u16(pos+8),method=u16(pos+10),packed=u32(pos+20),size=u32(pos+24);
    const n=u16(pos+28),extra=u16(pos+30),comment=u16(pos+32),local=u32(pos+42);
    const next=pos+46+n+extra+comment;
    if(!n||next>end||local>=centralStart||u16(pos+34)||(flags&1))bad();
    const name=decoder.decode(bytes.subarray(pos+46,pos+46+n));
    if(index.has(name))bad();
    index.set(name,{local,packed,size,method,centralStart});
    pos=next;
  }
  if(pos!==end)bad();
  return {index,u16,u32};
}
export async function openEpub(file){
  if(file.size<22||file.size>maxInput)throw new Error('EPUB must be 16 MB or smaller');
  const bytes=new Uint8Array(await file.arrayBuffer());
  const {index,u16,u32}=entries(bytes);
  const own=async (name)=>{
    const x=index.get(name);
    if(!x||!x.size||x.size>maxEntry||![0,8].includes(x.method)||x.local+30>x.centralStart||u32(x.local)!==0x04034b50)bad();
    const at=x.local+30+u16(x.local+26)+u16(x.local+28);
    if(at+x.packed>x.centralStart||u16(x.local+8)!==x.method||(u16(x.local+6)&1))bad();
    const raw=bytes.subarray(at,at+x.packed);
    if(x.method===0){if(raw.length!==x.size)bad();return decoder.decode(raw);}
    const stream=new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
    const out=new Uint8Array(x.size);
    let offset=0;
    try{
      while(true){const {done,value}=await stream.read();if(done)break;if(offset+value.length>out.length){await stream.cancel();bad();}out.set(value,offset);offset+=value.length;}
      if(offset!==out.length)bad();
    } finally {stream.releaseLock();}
    return decoder.decode(out);
  };
  if((await own('mimetype')).trim()!=='application/epub+zip')bad();
  const root=elements(xml(await own('META-INF/container.xml')),'rootfile')[0];
  const opfPath=resolveInside('',root?.getAttribute('full-path'));
  const opf=xml(await own(opfPath)),dir=opfPath.split('/').slice(0,-1).join('/');
  const contents=new Map(elements(opf,'item').filter(e=>e.getAttribute('media-type')==='application/xhtml+xml').map(e=>[e.getAttribute('id'),resolveInside(dir,e.getAttribute('href'))]));
  const chapters=elements(opf,'itemref').filter(e=>e.getAttribute('linear')!=='no').map(e=>contents.get(e.getAttribute('idref'))).filter(Boolean);
  if(!chapters.length||chapters.length>280)bad();
  const id=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');
  return {
    id,
    title:(elements(opf,'title')[0]?.textContent.trim()||file.name).slice(0,120), count:chapters.length,
    async chapter(i){
      if(!Number.isInteger(i)||i<0||i>=chapters.length)bad();
      const doc=xml(await own(chapters[i]));
      const body=elements(doc,'body')[0];if(!body||body.getElementsByTagName('*').length>12000)bad();
      for(const tag of ['script','style','iframe','video','audio','svg','object','math','template','noscript'])elements(body,tag).forEach(n=>n.remove());
      const accepted=new Set(['p','h1','h2','h3','h4','blockquote','li','pre','dt','dd','div']);
      const blocks=[...body.getElementsByTagName('*')].filter(e=>accepted.has(e.localName)&&![...e.getElementsByTagName('*')].some(c=>accepted.has(c.localName)));
      const text=(blocks.length?blocks:[body]).map(n=>n.textContent.replace(/\s+/gu,' ').trim()).filter(Boolean);
      return text.join('\n\n').slice(0,45000).split('\n\n').filter(Boolean);
    }
  };
}
