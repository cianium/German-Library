const slugPattern=/^[a-z0-9][a-z0-9-]{0,79}$/;
const acceptedVisibility=new Set(['public','free','premium']);
const keys=new Set(['slug','state','visibility','working','publicSnapshot','scheduledAt','oldSlugs','metadata']);
const snapshotKeys=new Set(['revision','format','title','body']);
const metadataKeys=new Set(['sourceId','ownerId','authorName','createdAt','publishedAt','updatedAt','category','locale','labels','levels','skills','cover','seo','history','attachments','quiz','feedback']);
const object=value=>Boolean(value)&&typeof value==='object'&&!Array.isArray(value);
const same=(existing,entry)=>existing.slug===entry.slug&&existing.title===entry.title&&existing.body===entry.body&&
  existing.visibility===entry.visibility&&existing.publication===entry.publication&&existing.revision===1;

function validateSnapshot(s,label,reasons){
  if(!object(s)||![...snapshotKeys].every(k=>Object.hasOwn(s,k))||Object.keys(s).some(k=>!snapshotKeys.has(k))){
    reasons.add(label+'_unknown');return false;
  }
  if(s.format!=='plain')reasons.add('body_format_unmapped');
  if(s.revision!==1)reasons.add('revision_unmapped');
  const titleOK=typeof s.title==='string'&&Boolean(s.title.trim())&&s.title.trim()===s.title&&
    [...s.title].length<=160&&s.title.isWellFormed()&&!/[\x00-\x1f\x7f]/.test(s.title);
  if(!titleOK)reasons.add('title_invalid');
  if(typeof s.body!=='string'||!s.body.trim()||!s.body.isWellFormed()||s.body.includes('\0'))reasons.add('body_invalid');
  else if(Buffer.byteLength(s.body)>3000||s.body.length>1500||
          (titleOK&&Buffer.byteLength(JSON.stringify({operation:'edit',revision:2147483646,title:s.title,body:s.body,visibility:'premium'}))>4096))
    reasons.add('editor_size_limit');
  return true;
}

function sourceRows(input){
  if(!object(input)||input.format!=='lexipfad-neutral-v1'||!Array.isArray(input.items)||
     input.items.length>500||Object.keys(input).some(k=>!['format','items'].includes(k)))throw Error('Unrecognized neutral transfer envelope.');
  return input.items;
}

// Planning ONLY. Never emit article text or a SQL mutation; no lost metadata
// is an acceptable default. The flat PGlite/PG rehearsal target is not the blog.
export async function planNativeReadingTransfer(db,input){
  const sources=sourceRows(input);
  const counts=new Map();
  for(const entry of sources){
    if(typeof entry?.slug==='string'&&slugPattern.test(entry.slug))counts.set(entry.slug,(counts.get(entry.slug)||0)+1);
  }
  const plan= sources.map((entry,index)=>{
    const reasons=new Set();
    if(!object(entry))return {index,slug:null,reasons:['entry_invalid']};
    const slug=typeof entry.slug==='string'&&slugPattern.test(entry.slug)?entry.slug:null;
    if(!slug)reasons.add('identifier_invalid');
    if(counts.get(slug)>1)reasons.add('duplicate_source_identifier');
    if(![...keys].every(k=>Object.hasOwn(entry,k))||Object.keys(entry).some(k=>!keys.has(k)))reasons.add('entry_shape_unknown');
    if(!acceptedVisibility.has(entry.visibility))reasons.add('visibility_unknown');
    if(entry.scheduledAt!==null)reasons.add('schedule_unmapped');
    if(!Array.isArray(entry.oldSlugs)||entry.oldSlugs.length)reasons.add('redirects_unmapped');
    if(!object(entry.metadata))reasons.add('metadata_unknown');
    else for(const [key,value] of Object.entries(entry.metadata)){
      if(!metadataKeys.has(key))reasons.add('metadata_unknown');
      else if(value!==null)reasons.add('unmapped_'+key);
    }
    const workingOK=validateSnapshot(entry.working,'working_revision',reasons);
    if(entry.state==='published'){
      const publicOK=validateSnapshot(entry.publicSnapshot,'public_revision',reasons);
      if(workingOK&&publicOK&&[...snapshotKeys].some(k=>entry.working[k]!==entry.publicSnapshot[k]))reasons.add('public_and_private_revisions_differ');
    }else if(entry.state==='draft'){
      if(entry.publicSnapshot!==null)reasons.add('public_and_private_revisions_differ');
    }else reasons.add(entry.state==='archived'?'archive_unmapped':'publication_state_unmapped');
    return {index,slug,reasons:[...reasons],...(reasons.size?{}:{
      sample:{slug,publication:entry.state,visibility:entry.visibility,title:entry.working.title,body:entry.working.body}
    })};
  });
  const comparable=plan.filter(row=>row.sample).map(row=>row.slug);
  let rows=[];
  if(comparable.length){
    try{
      ({rows}=await db.query('SELECT slug,title,body,publication,visibility,revision FROM lex_catalog.readings WHERE slug=ANY($1::text[])',[comparable]));
    }catch{
      // Do not call an article safe if target state is unavailable.
      return {productionReady:false,rows:plan.map(({index,slug,reasons})=>({
        index,slug,decision:'hold',reasons:reasons.length?reasons:['target_unavailable']
      }))};
    }
  }
  const destination=new Map(rows.map(row=>[row.slug,row]));
  return {productionReady:false,rows:plan.map(({index,slug,reasons,sample})=>{
    if(!sample)return {index,slug,decision:'hold',reasons};
    const existing=destination.get(slug);
    if(!existing)return {index,slug,decision:'text_candidate_only',reasons:[]};
    return same(existing,sample)?{index,slug,decision:'already_matches',reasons:[]}
      :{index,slug,decision:'hold',reasons:['target_conflict']};
  })};
}
