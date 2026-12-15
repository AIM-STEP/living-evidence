'use strict';
// Search strategy v2: orchestration with a fixed model and vocabulary service. Synthetic.
const assert=require('node:assert/strict');
global.AIMSTEPSearchPipeline=require('../../app/search/pipeline.js');
const B=require('../../app/search/background.js');

const criteria=[{id:'R-K1',field:'population',direction:'include',text:'adults with psoriatic arthritis'},
 {id:'R-K2',field:'intervention',direction:'include',text:'secukinumab'},
 {id:'R-K3',field:'outcome',direction:'include',text:'ACR20 response'}];
const full={source_language:'en',relations:[],
 elements:[{element_id:'e1',field:'population',label:'Psoriatic arthritis',direction:'include',criterion_ids:['R-K1'],quote:'psoriatic arthritis'}],
 terms:[{element_id:'e1',term:'psoriatic arthritis',language:'en',relation:'source_wording',vocabulary:'free_text',source_id:'R-K1',quote:'adults with psoriatic arthritis',ambiguity:null},
  {element_id:'e1',term:'psoriasis, arthritic',language:'en',relation:'synonym',vocabulary:'free_text',source_id:'',quote:'',ambiguity:null}]};
const supplement={source_language:'en',relations:[],
 elements:[{element_id:'x1',field:'intervention',label:'Secukinumab',direction:'include',criterion_ids:['R-K2'],quote:'secukinumab'}],
 terms:[{element_id:'x1',term:'secukinumab',language:'en',relation:'source_wording',vocabulary:'free_text',source_id:'R-K2',quote:'secukinumab',ambiguity:null}]};

(async()=>{
 const project=B.blankProject();
 project.input={version:'v1',question:'',framework:'PICO',criteria,sources:[]};
 const calls=[];
 const modelClient={async extract(payload){calls.push(payload);return {provider:'gpt',model:'gpt-6-luna',requested_model:'gpt-6-luna',ms:5,answer:payload.mode==='full'?full:supplement};}};
 const sources={async meshLookup(term){
  if(term==='psoriatic arthritis')return {status:'verified',type:'mesh_descriptor',id:'D015535',label:'Arthritis, Psoriatic',entry_terms:['Psoriatic Arthritis','Psoriasis, Arthritic']};
  if(term==='secukinumab')return {status:'unavailable'};
  return {status:'not_found'};}};
 await B.generate(project,{modelClient,sources});
 assert.deepEqual(calls.map(c=>c.mode),['full','supplement'],'one extraction and one targeted pass');
 assert.deepEqual(calls[1].targets,['R-K2']);
 assert(!('validation' in calls[0])&&!JSON.stringify(calls).includes('validation'),'validation reports never reach the model');
 assert.deepEqual(project.elements.map(e=>[e.id,e.label,e.use]),[['E1','Psoriatic arthritis','main'],['E2','Secukinumab','main']]);
 const heading=project.terms.find(t=>t.vocabulary?.type==='mesh_descriptor');
 assert.equal(heading.term,'Arthritis, Psoriatic','the heading of the source wording is added as its own term');
 assert.equal(project.terms.find(t=>t.term==='psoriatic arthritis').vocabulary.claimed,'free_text','the source wording stays free text');
 const entry=project.terms.find(t=>t.term==='psoriasis, arthritic');
 assert.deepEqual([entry.vocabulary.type,entry.status],['entry_term','usable'],'an entry term of the verified heading has a source');
 assert.equal(project.terms.find(t=>t.term==='secukinumab').status,'usable');
 assert.equal(project.run.model.id,'gpt-6-luna');assert.equal(project.runs_history.length,1);

 // Decisions: discarding needs a reason; an element's use changes and the strategy must be compiled again.
 assert.throws(()=>B.decide(project,{target:entry.id,action:'discard'}),/reason/);
 B.decide(project,{target:entry.id,action:'discard',reason:'Not used in titles',by:'author'});
 assert.equal(entry.status,'discarded');assert.equal(project.decisions.at(-1).reason,'Not used in titles');
 const tid=B.addTerm(project,{element_id:'E2',term:'AIN457'});
 assert.equal(project.terms.find(t=>t.id===tid).status,'usable');
 const strategy=B.freeze(project);
 assert(strategy.platforms.pubmed.query.includes('"AIN457"[tiab]')&&strategy.platforms.pubmed.runnable);
 assert(strategy.frozen_at&&strategy.snapshot.terms.length>=4);
 B.decide(project,{target:'E2',action:'use',value:'screening'});
 assert.equal(project.strategy,null,'a decision unfreezes the strategy');
 assert(B.freeze(project).missing_core.includes('intervention'));
 assert.equal(project.strategy.platforms.pubmed.runnable,false,'a core concept left out keeps the strategy a draft');

 // Section 9, case 5: the author changes the terms while an old request is still running; its late reply is
 // attached to its own run and does not replace the author's strategy.
 let release;const slow={extract:()=>new Promise(resolve=>{release=()=>resolve({provider:'gpt',model:'gpt-6-luna',answer:full});})};
 const pending=B.generate(project,{modelClient:slow,sources});
 const oldRun=project.run.id;
 project.run={id:'run-author-edit'};
 B.decide(project,{target:'E2',action:'use',value:'main'});
 release();
 assert.deepEqual(await pending,{late:true});
 assert.notEqual(project.run.id,oldRun);assert.equal(project.elements.find(e=>e.id==='E2').use,'main');

 // A seed and a validation report from the same study stop generation before any model call.
 const leak=B.blankProject();leak.input=project.input;leak.seeds=[{id:'S1',pmid:'1',study:'Trial A'}];leak.validation.refs=[{id:'V1',pmid:'2',study:'Trial A'}];
 let called=false;
 await assert.rejects(B.generate(leak,{modelClient:{extract:async()=>{called=true;}},sources}),e=>e.code==='LEAKAGE');
 assert.equal(called,false);
 console.log('PASS search v2 background: one extraction and one targeted pass, vocabulary headings and entry terms, decisions, freezing, late replies, leakage guard');
})().catch(e=>{console.error(e);process.exit(1);});
