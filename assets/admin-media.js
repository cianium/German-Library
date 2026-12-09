/* Fields for independent media only; all episode access is inherited from the parent. */
(() => {
  'use strict';
  const byType={
    Film:{creator:'کارگردان یا سازنده'},Video:{creator:'سازنده'},
    Series:{creator:'سازنده',episode:true,season:true},
    Cartoon:{creator:'سازنده',episode:true,season:true},
    Podcast:{creator:'مجری یا سازنده',episode:true},
    Music:{creator:'هنرمند',album:true},Audio:{creator:'گوینده یا سازنده',album:true},
  };
  const maxEpisodes=80;
  const make=(tag,text,className)=>{
    const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(className)node.className=className;return node;
  };
  function mount(form,resource,dirty){
    const wrapper=form.querySelector('#independentMediaDetails'),note=wrapper.querySelector('#mediaDetailsNote');
    const info=wrapper.querySelector('#mediaDetailsFields'),episodes=wrapper.querySelector('#mediaEpisodeFields');
    const error=wrapper.querySelector('#mediaDetailsError'),count=wrapper.querySelector('#mediaEpisodeCount');
    const add=wrapper.querySelector('#addMediaEpisode'),empty=wrapper.querySelector('#mediaEpisodesEmpty');
    const duration=form.querySelector('#mediaParentDuration'),advancedDuration=form.querySelector('#advancedDurationSlot');
    const durationSlot=wrapper.querySelector('#mediaDurationSlot'),drafts=new Map();
    const originalType=resource.collection==='media'&&!resource.courseId?resource.type:null;
    const original=resource.mediaDetails&&typeof resource.mediaDetails==='object'&&!Array.isArray(resource.mediaDetails)?resource.mediaDetails:{};
    const hasOriginal=Object.keys(original).length>0;
    if(originalType)drafts.set(originalType,original);
    let kind=null,seq=0,fields={},items=[];
    const field=(where,label,key,inputProps={},initial)=>{
      const row=make('div',undefined,'field'),id='media-meta-'+(++seq);
      const input=make(inputProps.multiline?'textarea':'input',undefined,inputProps.multiline?'textarea':'input');
      input.id=id;
      for(const [k,v] of Object.entries(inputProps))if(k!=='multiline')input.setAttribute(k,String(v));
      input.value=initial??'';
      const text=make('label',label);text.htmlFor=id;
      row.append(text,input);where.append(row);return input;
    };
    const number=(node)=>node?.value===''||!node?undefined:Number(node.value);
    const string=node=>node?.value.trim()||undefined;
    function studyValues(model){
      const text=string(model.studyText),rights=string(model.studyRights),source=string(model.studySource);
      const raw=string(model.studyCueText);
      const cues=raw?raw.split(/\r?\n/).filter(line=>line.trim()).map(line=>{
        const match=/^\s*(\d{1,5}(?:\.\d{1,3})?)\s*\|\s*(\d{1,5}(?:\.\d{1,3})?)\s*\|\s*(.+)$/.exec(line);
        return match?{start:Number(match[1]),end:Number(match[2]),text:match[3].trim()}:{start:null,end:null,text:line};
      }):undefined;
      return text||rights||source||raw?{text:text||cues?.map(c=>c.text).join('\n')||'',rights:rights||'',source:source||'',...(cues?{cues}:{})}:undefined;
    }
    function studyFields(where,model,initial={}){
      const panel=make('details',undefined,'media-study-editor');
      panel.append(make('summary','متن آموزشی و حقوق نشر (اختیاری)'));
      panel.append(make('p','فقط متن آلمانی متعلق به خودتان، دارای مجوز انتشار عمومی یا مالکیت عمومی را درج کنید. اعلام مجوز جایگزین بررسی حقوق نشر نیست.'));
      model.studyText=field(panel,'متن آلمانی، زیرنویس متنی یا گفت‌وگو','studyText',{multiline:true,maxlength:12000,dir:'ltr',lang:'de',rows:5},initial.text);
      panel.append(make('p','زیرنویس زمان‌بندی‌شده اختیاری است. هر سطر: شروع | پایان | متن (ثانیه)، مانند 0 | 3.5 | Guten Morgen. حداکثر ۱۲۰ قطعه، بدون هم‌پوشانی.'));
      model.studyCueText=field(panel,'زیرنویس زمان‌بندی‌شده','studyCueText',{multiline:true,maxlength:40000,dir:'ltr',lang:'de',rows:5},initial.cues?.map(c=>c.start+' | '+c.end+' | '+c.text).join('\n'));
      const label=make('label','نوع حق انتشار عمومی'),select=make('select',undefined,'select');
      select.id='media-meta-'+(++seq);label.htmlFor=select.id;
      for(const [value,title] of [['','انتخاب نشده'],['owned','اثر متعلق به ما'],['licensed','دارای مجوز انتشار'],['public-domain','مالکیت عمومی']]){const option=make('option',title);option.value=value;select.append(option);}
      select.value=initial.rights||'';panel.append(label,select);model.studyRights=select;
      model.studySource=field(panel,'منبع و مدرک حقوق نشر','studySource',{type:'text',maxlength:500,dir:'auto'},initial.source);
      if(initial.text)panel.open=true;where.append(panel);
    }
    function values(){
      const spec=byType[kind];
      if(!spec)return {};
      const details={};
      const meta={year:number(fields.year),creator:string(fields.creator),album:string(fields.album)};
      for(const [key,value] of Object.entries(meta))if(value!==undefined)details[key]=value;
      const study=studyValues(fields);if(study)details.study=study;
      if(spec.episode&&items.length)details.episodes=items.map(({values:e})=>{
        const row={season:spec.season?number(e.season):1,number:number(e.number),title:string(e.title)||'',url:string(e.url)||''};
        const durationMinutes=number(e.durationMinutes),description=string(e.description);
        if(durationMinutes!==undefined)row.durationMinutes=durationMinutes;
        if(description!==undefined)row.description=description;
        const study=studyValues(e);if(study)row.study=study;
        return row;
      });
      return details;
    }
    function updateSummary(){
      episodes.querySelectorAll('legend').forEach((el,i)=>{el.textContent='قسمت '+new Intl.NumberFormat('fa-IR').format(i+1);});
      count.textContent='تعداد قسمت‌ها: '+new Intl.NumberFormat('fa-IR').format(items.length);
      empty.hidden=items.length>0;
      add.disabled=items.length>=maxEpisodes;
    }
    function appendEpisode(initial={},focus=false){
      if(!byType[kind]?.episode||items.length>=maxEpisodes)return;
      const assembly=make('fieldset',undefined,'media-episode-card');
      assembly.append(make('legend'));
      const slot=make('div',undefined,'media-episode-grid');
      assembly.append(slot);
      const current=items.map(entry=>entry.values);
      const last=current.at(-1),season=number(last?.season)??1,next=Math.min(1000,(number(last?.number)??0)+1);
      const model={};
      if(byType[kind]?.season)model.season=field(slot,'شمارهٔ فصل','season',{type:'number',min:1,max:100,step:1,required:''},initial.season??season);
      model.number=field(slot,'شمارهٔ قسمت','number',{type:'number',min:1,max:1000,step:1,required:''},initial.number??next);
      model.title=field(slot,'عنوان قسمت','title',{type:'text',maxlength:160,dir:'auto',required:''},initial.title);
      model.url=field(slot,'پیوند امن قسمت','url',{type:'url',maxlength:2048,dir:'ltr',placeholder:'https://…',required:''},initial.url);
      model.durationMinutes=field(slot,'مدت قسمت (دقیقه، اختیاری)','duration',{type:'number',min:0,max:1440,step:'any'},initial.durationMinutes);
      model.description=field(slot,'توضیح قسمت (اختیاری)','description',{multiline:true,maxlength:500,dir:'auto',rows:2},initial.description);
      studyFields(assembly,model,initial.study||{});
      const remove=make('button','حذف این قسمت','small-btn danger');
      remove.type='button';
      remove.addEventListener('click',()=>{
        const index=items.findIndex(row=>row.element===assembly);if(index<0)return;
        items.splice(index,1);assembly.remove();dirty();updateSummary();showError('');
        (items[index]?.values.title||items[index-1]?.values.title||add).focus();
      });
      assembly.append(remove);
      episodes.append(assembly);
      items.push({element:assembly,values:model});
      updateSummary();
      if(focus){dirty();model.title.focus();}
    }
    function showError(text){
      error.textContent=text||'';error.hidden=!text;
      if(text)error.focus();
    }
    function update(collection,type){
      const next=collection==='media'&&Object.hasOwn(byType,type)?type:null;
      if(kind===next){
        if(!next){wrapper.hidden=true;durationSlot.contains(duration)&&advancedDuration.append(duration);}
        return;
      }
      if(kind)drafts.set(kind,values());
      kind=next;
      fields={};items=[];info.replaceChildren();episodes.replaceChildren();showError('');
      wrapper.hidden=!kind;
      if(!kind){advancedDuration.append(duration);return;}
      const spec=byType[kind],saved=drafts.get(kind)||{};
      if(spec.episode)advancedDuration.append(duration);else durationSlot.append(duration);
      wrapper.querySelector('#mediaEpisodeEditor').hidden=!spec.episode;
      fields.year=field(info,'سال انتشار (اختیاری)','year',{type:'number',min:1888,max:2100,step:1},saved.year);
      fields.creator=field(info,spec.creator+' (اختیاری)','creator',{type:'text',maxlength:120,dir:'auto'},saved.creator);
      if(spec.album)fields.album=field(info,'آلبوم (اختیاری)','album',{type:'text',maxlength:120,dir:'auto'},saved.album);
      studyFields(info,fields,saved.study||{});
      if(spec.episode)for(const item of Array.isArray(saved.episodes)?saved.episodes:[])appendEpisode(item);
      updateSummary();
      note.textContent=hasOriginal&&originalType!==kind?'ذخیره با نوع جدید، جزئیات نوع قبلی را جایگزین می‌کند.':'';
      const parentHelp=wrapper.querySelector('#mediaParentLinkHelp');
      parentHelp.textContent=spec.episode?'همهٔ قسمت‌ها از وضعیت انتشار همین رسانه پیروی می‌کنند. با دست‌کم یک قسمت معتبر، پیوند اصلی اختیاری است.':'سال و اطلاعات سازنده اختیاری‌اند؛ برای انتشار، پیوند یا فایل خود رسانه را ثبت کن.';
    }
    add.addEventListener('click',()=>appendEpisode({},true));
    wrapper.addEventListener('input',()=>{if(!error.hidden)showError('');});
    function read(){
      if(!kind)return {};
      const out=values();
      if(!Object.keys(out).length)return {};
      if(typeof GL.mediaDetailsError!=='function'||typeof GL.normalizeMediaDetails!=='function'){
        showError('اعتبارسنجی جزئیات هنوز آماده نیست. پس از تازه‌سازی دوباره امتحان کن.');return null;
      }
      const invalid=GL.mediaDetailsError(kind,out);
      if(invalid){showError(invalid);return null;}
      return GL.normalizeMediaDetails(kind,out);
    }
    return {update,read,showError};
  }
  window.GLLexAdminMedia=Object.freeze({mount});
})();
