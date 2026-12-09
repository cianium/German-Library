export async function requestJson(request,url,options,timeout,clientSignal){
 const budget=AbortSignal.timeout(timeout);
 const signal=clientSignal?AbortSignal.any([budget,clientSignal]):budget;
 if(signal.aborted)signal.throwIfAborted();
 const res=await request(url,{...options,signal,redirect:'error'});
 if(!res.ok){
  const err=new Error('Upstream unavailable');err.status=res.status;throw err;
 }
 return res.json();
}

const clean=(value,n)=>typeof value==='string'&&value.trim().length<=n?value.trim():null;
const types={webm:'audio/webm',ogg:'audio/ogg',mp4:'audio/mp4'};
const openai={
 configure(env){
  const apiKey=String(env.LEXIPFAD_COACH_OPENAI_API_KEY||'').trim();
  const model=String(env.LEXIPFAD_COACH_MODEL||'').trim(),voice=String(env.LEXIPFAD_COACH_TRANSCRIBE_MODEL||'').trim();
  if(!/^sk-[a-z0-9_-]{12,}$/i.test(apiKey)||!/^gpt-[a-z0-9._-]{1,80}$/i.test(model))return null;
  return {apiKey,model,voice:/^(?:gpt-(?:4o-mini-)?transcribe(?:-[\d-]+)?|whisper-1)$/i.test(voice)?voice:''};
 },
 async generate(request,c,task,signal){
  const body={model:c.model,store:false,max_output_tokens:task.maxTokens,instructions:task.instructions,
   input:[{role:'user',content:[{type:'input_text',text:task.message}]}],
   text:{format:{type:'json_schema',name:'lexipfad_coach_answer',strict:true,schema:task.schema}}};
  const res=await requestJson(request,'https://api.openai.com/v1/responses',{method:'POST',headers:{Authorization:'Bearer '+c.apiKey,'Content-Type':'application/json'},body:JSON.stringify(body)},15000,signal);
  if(res?.status!=='completed')throw new Error('No complete answer');
  return res.output?.filter(x=>x.type==='message'&&x.role==='assistant').flatMap(x=>x.content||[]).filter(x=>x.type==='output_text').map(x=>x.text).join('');
 },
 async transcribe(request,c,input,signal){
  if(!c.voice)throw new Error('Voice not configured');
  const form=new FormData();
  form.append('file',new Blob([input.bin],{type:types[input.format]}),'recording.'+input.format);
  form.append('model',c.voice);form.append('language','de');
  const res=await requestJson(request,'https://api.openai.com/v1/audio/transcriptions',{method:'POST',headers:{Authorization:'Bearer '+c.apiKey},body:form},12000,signal);
  const transcript=clean(res?.text,700);
  if(!transcript)throw new Error('No usable transcription');return transcript;
 }
};
const anthropic={
 configure(env){
  // Explicit admin gate: confirm applicable provider terms, cost, data processing and model availability before enabling.
  if(env.LEXIPFAD_COACH_ANTHROPIC_PRIVACY_REVIEWED!=='true')return null;
  const apiKey=String(env.LEXIPFAD_COACH_ANTHROPIC_API_KEY||'').trim();
  const model=String(env.LEXIPFAD_COACH_ANTHROPIC_MODEL||'').trim();
  if(!/^sk-ant-[a-z0-9_-]{12,}$/i.test(apiKey)||!/^claude-[a-z0-9._-]{1,100}$/i.test(model))return null;
  return {apiKey,model,voice:''};
 },
 async generate(request,c,task,signal){
  const body={model:c.model,max_tokens:task.maxTokens,system:task.instructions,messages:[{role:'user',content:task.message}],
   output_config:{format:{type:'json_schema',schema:task.schema}}};
  const res=await requestJson(request,'https://api.anthropic.com/v1/messages',{method:'POST',headers:{'x-api-key':c.apiKey,'anthropic-version':'2023-06-01','Content-Type':'application/json'},body:JSON.stringify(body)},15000,signal);
  if(res?.role!=='assistant'||res.stop_reason!=='end_turn'||!Array.isArray(res.content))throw new Error('No complete answer');
  if(res.content.some(item=>item.type!=='text'))throw new Error('Unexpected provider content');
  return res.content.map(item=>item.text).join('');
 }
};
const providers=Object.freeze({openai,anthropic});
export function resolveCoachProvider(env){
 const provider=String(env.LEXIPFAD_COACH_PROVIDER||'openai').trim();
 if(!Object.hasOwn(providers,provider))return null;
 const config=providers[provider].configure(env);return config?{...config,provider}:null;
}
export function coachProvider(name){if(!Object.hasOwn(providers,name))throw new Error('Unknown provider');return providers[name];}
