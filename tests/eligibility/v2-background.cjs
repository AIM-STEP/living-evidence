'use strict';
// Eligibility criteria v2 orchestrator, author decisions, handoff gate and project-server copy. Synthetic; no network.
const assert=require('node:assert/strict'),{test}=require('node:test');
const B=require('../../app/eligibility/background.js');
const Library=require('../../app/eligibility-library.js');
const Cloud=require('../../app/eligibility/cloud.js');
const config=require('../../config/eligibility-frameworks.json');

function memory(){const m=new Map();return {map:m,getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)};}
const TEXT='We will include randomised controlled trials of supervised exercise in adults aged 65 years or older with hip fracture. Exclusion criteria:\n- Nursing home residents\n- Studies published before 2000\nParticipants with or without prior falls are eligible.';
const cand=(field,direction,wording,quote,extra={})=>({field,direction,role:'eligibility',wording,quote,verbatim:false,ambiguity:null,...extra});
const ANSWER={framework:'pico',review_topic:'Supervised exercise for older adults after hip fracture',source_language:'en',candidates:[
 cand('population','include','Adults aged 65 years or older with hip fracture','adults aged 65 years or older with hip fracture'),
 cand('intervention','include','Supervised exercise','supervised exercise'),
 cand('study_design','include','Randomised controlled trials','randomised controlled trials'),
 cand('population','exclude','Nursing home residents','Nursing home residents'),
 cand('publication_date','exclude','Studies published before 1990','Studies published before 2000'),
 cand('outcome','include','Falls','falls',{role:'focus'}),
 cand('population','include','Lunar residents','people living on the moon')]};
function client(answers,translations={}){
 const calls=[];
 return {calls,async extract(payload){calls.push(payload);const answer=answers[calls.length-1]||{framework:'pico',review_topic:'',source_language:'en',candidates:[]};
  return {provider:'gpt',model:'gpt-6-luna',answer,ms:1,usage:{}};},
  async request(step,record,payload){calls.push({step,payload});return {items:payload.items.map(i=>({id:i.id,text:translations[i.text]??i.text}))};}};
}
async function generated(storage=memory(),answers=[ANSWER],options={}){
 storage.setItem('aimstep-eligibility:p1',JSON.stringify({}));
 const service=await B.create({projectId:'p1',storage,frameworkConfig:config,...options});
 const model=client(answers,options.translations);
 const stage=await service.generate({legacy:{},question:TEXT,reviewType:'Systematic Review',sources:[{name:'Question / voice input',text:TEXT}],modelClient:model,...options.generate});
 return {storage,service,model,stage};
}

test('one extraction, a targeted supplement for an unexpressed clause, then routing',async()=>{
 const {model,stage}=await generated();
 assert.deepEqual(model.calls.map(c=>c.mode),['full','supplement']);
 assert.equal(model.calls[0].sources[0].text,TEXT);
 assert.deepEqual(model.calls[1].clauses.map(c=>c.quote),['Participants with or without prior falls are eligible.']);
 const r=stage.project;
 assert.deepEqual(r.dropped.map(d=>d.quote),['people living on the moon'],'only an invented quote is dropped, and it is logged');
 assert.deepEqual(r.candidates.filter(c=>c.status==='pending').map(c=>[c.id,c.route_reason]),[['K5','check_failed'],['K7','missing']]);
 assert.equal(r.model.id,'gpt-6-luna');assert.equal(r.calls.length,2);
 assert.deepEqual(stage.classic.rows,[{dimension:'Population',include:['Adults aged 65 years or older with hip fracture'],exclude:['Nursing home residents']},
  {dimension:'Intervention',include:['Supervised exercise'],exclude:[]},{dimension:'Study design',include:['Randomised controlled trials'],exclude:[]}]);
 assert.equal(stage.classic.snapshot.status,'needs_clarification');
 assert.equal(stage.inputLanguage,'en');
});

test('a non-English source keeps its wording; the English criteria come from the local translation',async()=>{
 const zh='纳入标准：\n1. 65岁及以上的老年患者；\n排除标准：\n1. 居住在养老院的患者。';
 const answer={framework:'pico',review_topic:'老年患者的运动干预',source_language:'zh',candidates:[
  cand('population','include','65岁及以上的老年患者','65岁及以上的老年患者'),cand('population','exclude','居住在养老院的患者','居住在养老院的患者')]};
 const translations={'65岁及以上的老年患者':'Older patients aged 65 years or older','居住在养老院的患者':'Patients living in nursing homes','老年患者的运动干预':'Exercise interventions for older patients'};
 const storage=memory();storage.setItem('aimstep-eligibility:p1',JSON.stringify({}));
 const service=await B.create({projectId:'p1',storage,frameworkConfig:config});
 const model=client([answer],translations);
 const stage=await service.generate({legacy:{},question:zh,sources:[{name:'Q',text:zh}],modelClient:model});
 assert.equal(model.calls[1].step,'translate_criteria','translation is a separate local step');
 assert.deepEqual(stage.classic.rows,[{dimension:'Population',include:['Older patients aged 65 years or older'],exclude:['Patients living in nursing homes']}]);
 assert.equal(stage.classic.reviewTopic,'Exercise interventions for older patients');
 assert.equal(stage.project.candidates[0].wording,'65岁及以上的老年患者');assert.equal(stage.inputLanguage,'zh-Hans','the Chinese script is kept for the original-language copy');
});

test('author decisions: omit, rewrite (translated locally), choose a reading, settle a conflict',async()=>{
 const {storage,service,stage}=await generated(memory(),[ANSWER],{translate:async texts=>Object.fromEntries(texts.map(t=>[t,'Community-dwelling adults']))});
 service.transaction(stage,()=>storage.setItem('aimstep-eligibility:p1',JSON.stringify({})));
 const omit=await service.decide({issue_id:'I-K5',option_id:'omit',criteriaEpoch:null});
 assert.equal(omit.project.candidates.find(c=>c.id==='K5').status,'omitted');
 service.transaction(omit,()=>{});
 const rewrite=await service.decide({issue_id:'I-K7',answer_text:'居住在社区的成年人',criteriaEpoch:null});
 const decision=rewrite.project.decisions.at(-1);
 assert.deepEqual(rewrite.project.criteria.filter(c=>c.source_decision_ids.includes(decision.decision_id)).map(c=>c.text),['Community-dwelling adults']);
 assert.equal(decision.answer_text,'居住在社区的成年人');
 assert.equal(rewrite.classic.snapshot.status,'final');assert.equal(rewrite.classic.snapshot.validation.completeness.eligibility.incomplete,false);
 await assert.rejects(service.decide({issue_id:'I-K5',option_id:'omit',criteriaEpoch:null}),/already changed/);
 // Ambiguity and conflict.
 const twoWay={...ANSWER,candidates:[cand('population','include','Older adults or frail adults','Older adults or frail adults',{ambiguity:{readings:['Older adults, or adults with frailty','Older adults with frailty']}}),
  cand('comparator','include','Usual care','usual care'),cand('comparator','exclude','Usual care','Usual care')]};
 const text='Older adults or frail adults are eligible. Compare with usual care. Exclusion criteria:\n- Usual care';
 const s2=memory();s2.setItem('aimstep-eligibility:p2',JSON.stringify({}));
 const svc=await B.create({projectId:'p2',storage:s2,frameworkConfig:config});
 const g=await svc.generate({legacy:{},question:text,sources:[{name:'Q',text}],modelClient:client([twoWay])});
 assert.deepEqual(g.classic.sourceConfirmations.map(c=>c.options.map(o=>o.option_id).join()),['reading:0,reading:1,omit','accept,use:K3,omit']);
 svc.transaction(g,()=>{});
 const reading=await svc.decide({issue_id:'I-K1',option_id:'reading:1',criteriaEpoch:null});svc.transaction(reading,()=>{});
 const conflict=await svc.decide({issue_id:'I-K2',option_id:'use:K3',criteriaEpoch:null});
 assert.deepEqual(conflict.classic.rows,[{dimension:'Population',include:['Older adults with frailty'],exclude:[]},{dimension:'Comparison',include:[],exclude:['Usual care']}]);
 assert.equal(conflict.classic.snapshot.status,'final');
});

test('handoff gate: missing clause, pending check, validation failure and changed question all block; resolved criteria pass',async()=>{
 const {stage}=await generated();
 const legacy=(classic,extra={})=>({activeGenerator:'machine',generationMethodChoice:'machine',question:TEXT,reviewType:'Systematic Review',machineSourceRevision:0,
  machineRun:{question:TEXT,reviewType:'Systematic Review',sourceRevision:0},eligibilityV3Snapshot:classic.snapshot,
  machineCriteria:classic.rows.map(r=>({title:r.dimension,condition:r.include.join('\n'),uncertain:r.exclude.join('\n')})),
  machineRefinement:{sourceConfirmations:classic.sourceConfirmations},...extra});
 assert.match(Library.criteriaHandoffBlock(legacy(stage.classic)),/incomplete/,'a missing clause blocks');
 const onlyCheck={...stage.classic,snapshot:{...stage.classic.snapshot,validation:{...stage.classic.snapshot.validation,completeness:{eligibility:{incomplete:false}}}}};
 assert.match(Library.criteriaHandoffBlock(legacy(onlyCheck)),/unresolved author checks/,'a pending check blocks');
 assert.match(Library.criteriaHandoffBlock(legacy(stage.classic,{eligibilityV3Snapshot:{status:'validation_error'}})),/could not be validated/,'a validation failure blocks');
 assert.match(Library.criteriaHandoffBlock(legacy(stage.classic,{question:TEXT+' Changed.'})),/input has changed/,'a changed question blocks');
 const settled={...stage.classic,sourceConfirmations:[],snapshot:{status:'final',validation:{blocking_issues:[],completeness:{eligibility:{incomplete:false}}},issues:[]}};
 assert.equal(Library.criteriaHandoffBlock(legacy(settled)),'');
});

test('an author edit is recorded and a stale background result cannot overwrite it',async()=>{
 const {storage,service,stage}=await generated();
 const before={activeGenerator:'machine',machineCriteria:[{title:'Population',condition:'Adults'}],machineRefinement:{reviewTopic:'T'}};
 service.transaction(stage,()=>storage.setItem('aimstep-eligibility:p1',JSON.stringify(before)));
 const after={...before,machineCriteria:[{title:'Population',condition:'Adults with hip fracture'}]};
 const edit=service.recordEdit(before,after);
 assert.equal(edit.project.author_edits.at(-1).after.rows[0].condition,'Adults with hip fracture');
 service.transaction(edit,()=>storage.setItem('aimstep-eligibility:p1',JSON.stringify(after)));
 // The decision staged against the earlier revision is refused.
 assert.throws(()=>service.transaction(stage,()=>{}),/changed while this request was running/);
});

test('a failed extraction keeps the saved criteria and reports the cause',async()=>{
 const storage=memory();storage.setItem('aimstep-eligibility:p1',JSON.stringify({}));
 const service=await B.create({projectId:'p1',storage,frameworkConfig:config});
 const broken={async extract(){throw Object.assign(new Error('The model returned an invalid structure.'),{code:'MODEL_SCHEMA_ERROR'});}};
 await assert.rejects(service.generate({legacy:{},question:TEXT,sources:[{name:'Q',text:TEXT}],modelClient:broken}),/invalid structure/);
 assert.equal(storage.getItem('aimstep-eligibility-v3:p1'),null);
 assert.match(storage.getItem('aimstep-eligibility-lessons:p1'),/service_availability/);
});

test('project server copy: saved after a change, adopted on another device, never overwritten by an older copy',async()=>{
 const docs=new Map();let clock=1000;
 const fs={doc:(db,...path)=>path.join('/'),serverTimestamp:()=>({ts:true}),
  async updateDoc(ref,fields){if(!docs.has(ref))throw Object.assign(new Error('missing'),{code:'not-found'});docs.set(ref,{...docs.get(ref),...fields,updated_at:{toMillis:()=>clock}});},
  async setDoc(ref,fields){docs.set(ref,{...fields,updated_at:{toMillis:()=>clock}});},
  async getDoc(ref){const d=docs.get(ref);return {exists:()=>!!d,data:()=>d};}};
 const connection={fs,db:{},uid:'u1'};
 const a=memory(),b=memory();
 a.setItem('aimstep-eligibility:p1',JSON.stringify({question:'Q',criteria_epoch:'E1'}));a.setItem('aimstep-eligibility-v3:p1',JSON.stringify({revision:4}));
 assert.deepEqual(await Cloud.save('p1',{storage:a,connection}),{saved:true});
 const stored=docs.get('projects/p1/eligibility/current');
 assert.equal(stored.revision,4);assert.equal(stored.criteria_epoch,'E1');assert.equal(stored.created_by,'u1');
 // Device B has nothing: it takes the server copy, including the criteria epoch.
 clock=2000;
 assert.equal(await Cloud.sync('p1',{storage:b,connection}),'adopted');
 assert.equal(JSON.parse(b.getItem('aimstep-eligibility:p1')).question,'Q');assert.equal(b.getItem('aimstep-eligibility-epoch:p1'),'E1');
 // B changes the criteria; A, unchanged since its save, takes B's newer copy on opening.
 b.setItem('aimstep-eligibility:p1',JSON.stringify({question:'Q2',criteria_epoch:'E1'}));
 Cloud.changed('p1',{storage:b,connection,delay:0});await new Promise(r=>setTimeout(r,20));
 clock=3000;
 assert.equal(await Cloud.sync('p1',{storage:a,connection}),'adopted');
 assert.equal(JSON.parse(a.getItem('aimstep-eligibility:p1')).question,'Q2');
 // A's own newer change is not replaced by the older server copy; it is saved instead.
 a.setItem('aimstep-eligibility:p1',JSON.stringify({question:'Q3',criteria_epoch:'E1'}));
 Cloud.changed('p1',{storage:a,connection,delay:60000});clock=2500;
 assert.equal(await Cloud.sync('p1',{storage:a,connection}),'kept');
 assert.equal(JSON.parse(docs.get('projects/p1/eligibility/current').legacy).question,'Q3');
 // Signed out: nothing is sent.
 assert.deepEqual(await Cloud.save('p1',{storage:a}),{saved:false,reason:'signed_out'});
});
