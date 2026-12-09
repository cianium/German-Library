import vm from 'node:vm';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const ctx={URL,URLSearchParams,Intl,document:{addEventListener(){}},location:{search:''}};
ctx.window=ctx;
vm.runInNewContext(await fs.readFile(new URL('../assets/app.js',import.meta.url),'utf8'),ctx);
const {GL}=ctx,json=x=>JSON.parse(JSON.stringify(x));
const ep={season:2,number:4,title:' Folgenname ',url:'https://videos.example.test/item',durationMinutes:24.5};
assert.equal(GL.mediaDetailsError('Series',{episodes:[ep]}),'');
assert.deepEqual(json(GL.normalizeMediaDetails('Series',{episodes:[ep,{...ep,season:1}]})).episodes.map(e=>e.season),[1,2]);
assert.deepEqual(json(GL.normalizeMediaDetails('Podcast',{episodes:[ep]})),{});
assert.deepEqual(json(GL.normalizeMediaDetails('Music',{creator:'  Band ',album:'Album',year:1999})),{year:1999,creator:'Band',album:'Album'});
for(const data of [{episodes:[ep,ep]},{episodes:[{...ep,description:'x'.repeat(501)}]},{episodes:[{...ep,url:'http://videos.example.test/item'}]},
 {episodes:[{...ep,url:'https://user:secret@videos.example.test/item'}]},{episodes:[{...ep,url:'https://videos.example.test/item raw'}]},
 {episodes:[{...ep,title:'  '}]},{episodes:[{...ep,durationMinutes:1441}]},{episodes:[{...ep,season:1.5}]},{album:'Album'},{year:'2000'},{unknown:'x'},null,false]){
  assert.notEqual(GL.mediaDetailsError('Series',data),'');
}
assert.notEqual(GL.mediaDetailsError('Film',{episodes:[ep]}),'');
const base={id:'fixture-show',title:'Fixture show',description:'Synthetic QA only',type:'Series',collection:'media',status:'published'};
assert.equal(GL.validateContent({resources:[{...base,mediaDetails:{episodes:[ep]}}]}).ok,true);
assert.equal(GL.validateContent({resources:[base]}).ok,false);
assert.equal(GL.validateContent({resources:[{...base,mediaDetails:{episodes:[ep,ep]}}]}).ok,false);
assert.equal(GL.validateContent({resources:[{...base,mediaDetails:null}]}).ok,false);
assert.equal(GL.validateContent({resources:[{...base,collection:'level',level:'A1',mediaDetails:{episodes:[ep]}}]}).ok,false);
const c=GL.normalizeContent({resources:[{...base,mediaDetails:{episodes:[ep]}},{...base,id:'fixture-draft',status:'draft',mediaDetails:{episodes:[ep]}}]});
assert.equal(GL.getMedia(c).length,1);
const card=GL.resourceCard(c.resources[0],{content:c});
assert.match(card,/href="resource\.html\?id=fixture-show"/);
assert.doesNotMatch(card,/href="https:\/\/videos/);
console.log('Typed media QA: year/album/episode rules, unique ordering, safe HTTPS, public parent gate, and detail routes passed.');

const study={text:'Ich lese ein Buch.\nIch lerne Deutsch.',rights:'owned',source:'Eigener Lerntext / QA'};
assert.equal(GL.mediaDetailsError('Film',{study}),'');
assert.deepEqual(json(GL.normalizeMediaDetails('Film',{study})).study,study);
assert.deepEqual(json(GL.normalizeMediaDetails('Series',{episodes:[{...ep,study}]})).episodes[0].study,study);
for(const bad of [{...study,rights:'unknown'},{...study,source:''},{...study,text:'x'.repeat(12001)},{text:study.text},{...study,hidden:true}]){assert.notEqual(GL.mediaDetailsError('Film',{study:bad}),'');assert.notEqual(GL.mediaDetailsError('Series',{episodes:[{...ep,study:bad}]}),'');}
console.log('Media study text validation, rights and preservation PASS');
