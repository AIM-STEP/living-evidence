'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const method=require('../app/screening-ensemble.js');
const prompt=require('../app/screening-prompt.js');
const stages=require('../app/screening-stages.js');
const calibration=require('../app/screening-calibration.js');

const protocol={prompt:'Synthetic prompt',criteria:[{dimension:'Population'}]};
const quote='All participants were children.';
const records=Array.from({length:180},(_,i)=>({uid:'r'+i,title:'Synthetic record '+i,abstract:quote,
  year:'2026',authors:[],dedup:{memberIds:[]}}));
const models={gpt:'gpt-pinned',deepseek:'deepseek-pinned',jev:'jev-pinned'};
function readings(a,b,c){
  return {gpt:{decision:a,reason:quote,model:models.gpt},deepseek:{decision:b,reason:quote,model:models.deepseek},
    jev:{decision:c,independent:'no',checks:{gpt:'supported',deepseek:'supported'},model:models.jev,
      criteria:[{dimension:'Population',type:'direct_no',quote}]}};
}
const routes={include:0,human:0,exclude:0};
for(const a of method.decisions)for(const b of method.decisions)for(const c of method.decisions){
  routes[method.assess(readings(a,b,c),records[0],protocol.criteria).route]++;
}
assert.deepEqual(routes,{include:11,human:15,exclude:1});
for(const modify of [r=>{r.jev.independent='maybe';},r=>{r.jev.checks.deepseek='error';},
  r=>{r.jev.criteria[0].quote='Fabricated quote';},r=>{r.jev.criteria[0].type='inferred_no';},
  r=>{r.deepseek.invalid=true;}]){
  const r=readings('no','no','no');modify(r);
  assert.equal(method.assess(r,records[0],protocol.criteria).route,'human');
}
assert.equal(method.assess(readings('no','no','no'),{title:quote,abstract:''},protocol.criteria).route,'human');
assert.equal(method.plannedTestSize(93,5),1860);
assert.equal(method.plannedTestSize(93,2),4650);
assert.equal(method.plannedTestSize(59,3),1967);
assert.equal(method.plannedTestSize(93,0),null);
assert(method.exactLower(59,59)>=.95&&method.exactLower(58,58)<.95);
assert(method.exactLower(92,93)>=.95&&method.exactLower(91,92)<.95);
const example=method.recallAudit(1000,100);
assert.equal(example.minimum,6);
assert(method.auditProbability(example.N,example.minimum,example.required)<=.05);
assert(method.auditProbability(example.N,example.minimum,example.required-1)>.05);
assert(method.recallAudit(40,10).manual);

const html=fs.readFileSync(path.join(__dirname,'../title-abstract-screening.html'),'utf8');
const elements=new Map();
function el(id){
  if(!elements.has(id))elements.set(id,{value:'',innerHTML:'',textContent:'',hidden:id==='ensemble-size-form',dataset:{},style:{},handlers:{},attributes:{},
    setAttribute(key,value){this.attributes[key]=value;},classList:{toggle(){}},closest(){return this},focus(){this.focused=true;},
    addEventListener(type,handler){this.handlers[type]=handler;},querySelector(selector){
      if(selector==='.sr-only')return {};
      if(selector==='form'&&this.innerHTML.includes('<form'))return {};
      if(selector==='button[type="submit"]')return {};
      return null;
    }});
  return elements.get(id);
}
const context={console,URL,URLSearchParams,TextEncoder,AbortController,DOMException,structuredClone,performance,
  crypto:{getRandomValues(array){array[0]=77;return array}},document:{getElementById:el,addEventListener(){},querySelectorAll(){return []}},
  window:{addEventListener(){},AIMSTEPProjectAccess:{run:fn=>fn()}},location:{href:'http://localhost/title-abstract-screening.html',search:'',hostname:'localhost'},
  localStorage:{getItem(){return null}},sessionStorage:{getItem(){return null}},setInterval(){},
  AIMScreeningCriteriaDialog:()=>({}),AimstepScreeningEnsemble:method,AimstepScreeningPrompt:prompt,
  AimstepScreeningStages:stages,AimstepCalibration:calibration,confirm:()=>true};
const code=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(script=>script.includes('const PILOT_PROMPT'));
vm.runInNewContext(code.replace(/\ninit\(\);/, `
  globalThis.workflow={setup(records,protocol,api){
    workspace=defaults();source={records,sourceSig:'test-source',criteriaSig:'test-criteria',runs:[]};
    for(const record of records)recordById.set(record.uid,record);
    ensembleProtocol=()=>protocol;readySource=()=>true;save=async()=>{};publishSummary=()=>{};
    render=renderEnsemble;updateExportCount=()=>{};findTypesafeBackend=async()=>'/mock';
    typesafeRequest=api;
  },registerEnsemble,ensembleState,ensembleAction,ensembleAudit,ensembleTestReport,ensembleCurrent,
    finalDecision,summary,selectedExportRecords,renderEnsemble,changeSource(){source.sourceSig='new-source';}};
`),context);
const w=context.workflow;
let requests=0,main=false;
w.setup(records,protocol,async (_base,request)=>{
  if(request.action==='screening-ensemble-config')return {version:method.version,models};
  requests++;
  if(!main)return readings('maybe','maybe','maybe');
  return Number(request.record.title.split(' ').at(-1))>=120?readings('no','no','no'):readings('yes','yes','yes');
});
for(const [suffix,value] of Object.entries({'reviewer-a':'A','reviewer-b':'B',eligible:'59',prevalence:'100',development:'1-2'})){
  el('ensemble-'+suffix).value=value;
}
(async()=>{
  const toggle=el('ensemble-size-toggle'),calculator=el('ensemble-size-form'),answer=el('ensemble-size-result');
  assert.equal(calculator.hidden,true);
  toggle.handlers.click();
  assert.equal(calculator.hidden,false);
  assert.equal(toggle.attributes['aria-expanded'],'true');
  assert(el('ensemble-size-total').focused);
  el('ensemble-size-total').value='3000';
  el('ensemble-size-prevalence').value='5';
  el('ensemble-size-target').value='93';
  calculator.handlers.submit({preventDefault(){}});
  assert.equal(answer.textContent,'Recommended test set: '+(1860).toLocaleString()+' records.');
  el('ensemble-size-total').value='1000';
  calculator.handlers.submit({preventDefault(){}});
  assert.match(answer.textContent,/860 records short/);
  calculator.handlers.input();
  assert.equal(answer.textContent,'');
  assert.equal(requests,0);
  await w.registerEnsemble();
  const test=w.ensembleState().test;
  assert.equal(test.ids.length,59);
  assert(!test.ids.includes('r0')&&!test.ids.includes('r1'));
  await w.ensembleAction('main');
  assert.equal(requests,0,'Main screening requires a reference and a passing pilot');
  await w.ensembleAction('test-yes',test.ids[0]);
  assert.equal(Object.keys(test.votes.a).length,0);
  await w.ensembleAction('validate');
  assert.equal(requests,59,'The models screen the sample before human review');
  assert.equal(w.ensembleTestReport(test),null);
  assert(!el('ensemble-pilot').innerHTML.includes('Test passed'));
  assert(!el('ensemble-pilot').innerHTML.includes('Model decisions and evidence'));
  for(const id of test.ids)await w.ensembleAction('test-yes',id);
  await w.ensembleAction('reviewer-b');
  for(const id of test.ids)await w.ensembleAction(id===test.ids[0]?'test-no':'test-yes',id);
  assert(!test.gold[test.ids[0]]);
  await w.ensembleAction('main');
  assert.equal(requests,59,'A reference disagreement still blocks Main screening');
  assert.equal(w.ensembleTestReport(test),null);
  await w.ensembleAction('consensus-yes',test.ids[0]);
  const report=w.ensembleTestReport(test);
  assert.equal(report.workloadSaved,.5);
  assert.equal(report.replay.n,0);
  assert(report.passed);
  const oneMiss=structuredClone(test);
  oneMiss.results[test.ids[0]]=method.assess(readings('no','no','no'),records[0],protocol.criteria);
  assert.equal(method.report(oneMiss,new Map()).passed,false);
  main=true;
  await w.ensembleAction('main');
  assert.equal(w.summary().yes,120);
  await w.ensembleAction('repeat');
  assert.equal(w.ensembleTestReport(test).replay.n,6);
  assert(w.ensembleTestReport(test).passed);
  assert.equal(w.summary().no,0,'Pending automatic exclusions cannot be exported');
  assert.equal(w.ensembleAudit().conclusion,'sampling');
  el('export-option').value='exclude';
  assert.equal(w.selectedExportRecords().length,0);
  const beforeAudit=structuredClone(w.ensembleState().main);
  const audit=w.ensembleAudit();
  for(const id of audit.order.slice(0,audit.required)){
    el('ensemble-human-reason').value='Population excluded by the human reviewer.';
    await w.ensembleAction('audit-no',id);
  }
  assert.equal(w.ensembleAudit().conclusion,'passed');
  assert(w.summary().completed);
  assert.equal(w.selectedExportRecords().length,60);
  w.ensembleState().main=beforeAudit;
  w.renderEnsemble();
  const audited=w.ensembleAudit().order[0];
  assert(!el('ensemble-main').innerHTML.includes('Model decisions and evidence'));
  await w.ensembleAction('audit-maybe',audited);
  assert.equal(w.ensembleAudit().conclusion,'stopped-on-miss');
  assert.equal(w.finalDecision(audited),'yes');
  assert.equal(w.summary().humanCheck,59);
  for(const id of Object.keys(w.ensembleState().main.results).filter(id=>id!==audited&&w.ensembleState().main.results[id].route==='exclude')){
    el('ensemble-human-reason').value='Population excluded by the human reviewer.';
    await w.ensembleAction('human-no',id);
  }
  assert(w.summary().completed);
  assert.equal(w.selectedExportRecords().length,59);
  w.changeSource();
  assert(!w.ensembleCurrent());
  assert.equal(w.selectedExportRecords().length,0);
  console.log('PASS sample calculator, three-model routing, quotes, exact thresholds, model-first pilot with blinded reference, sensitivity-only gate, optional repeats, and Main audit failover/export');
})().catch(error=>{console.error(error);process.exitCode=1;});
