'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const {t,el}=require('./fixtures/screening-page.cjs')();
const criteria={rows:[{title:'Population',condition:'Adults only'},{title:'Design',condition:'Original randomized controlled trials only'}]};
const records=[
 {uid:'children',title:'Pediatric randomized trial',abstract:'Children aged 6 to 12 years were randomly assigned.'},
 {uid:'review',title:'Systematic review of randomized trials',abstract:'We systematically reviewed 15 randomized controlled trials in adults.'},
 {uid:'nonrandom',title:'Adult cohort',abstract:'Adults entered a non-randomized observational cohort.'},
 {uid:'rct',title:'Adult randomized controlled trial',abstract:'Adults aged 20 to 60 years were randomly assigned to two groups.'},
 {uid:'unknown',title:'Treatment outcomes',abstract:'Outcomes improved after treatment.'},
 ...Array.from({length:4},(_,i)=>({uid:'extra'+i,title:'Adult randomized trial '+i,abstract:'Adults were randomly assigned.'}))
].map(r=>({...r,authors:[],year:'2026',journal:''}));
t.setup(records,criteria);let saved;
t.bindSave(async()=>{saved=structuredClone(t.get())});
const judgments=(p,d,pq,dq)=>({decision:'include',criteria:[{dimension:'Population',judgment:p,quote:pq},{dimension:'Design',judgment:d,quote:dq}]});
const assess=(id,a)=>t.pilotDecision(a,records.find(r=>r.uid===id));
assert.equal(assess('children',judgments('not met','met',records[0].abstract,records[0].abstract)).decision,'no');
assert.equal(assess('review',judgments('met','not met',records[1].abstract,'Systematic review of randomized trials')).decision,'no');
assert.equal(assess('nonrandom',judgments('met','not met',records[2].abstract,records[2].abstract)).decision,'no');
assert.equal(assess('rct',judgments('met','met',records[3].abstract,records[3].abstract)).decision,'yes');
for(const a of [judgments('met','met','',''),judgments('not met','met','fabricated quotation',''),{decision:'include',criteria:[]},judgments('met','unclear',records[3].abstract,'')])assert.equal(assess('rct',a).decision,'maybe');
let a=judgments('met','met',records[3].abstract,records[3].abstract);a.criteria.push({dimension:'Design',judgment:'not met',quote:records[3].abstract});assert.equal(assess('rct',a).decision,'maybe');
assert.equal(assess('rct',{criteria:[{dimension:'Deleted criterion',judgment:'not met',quote:records[3].abstract}]}).decision,'maybe');
// A supported exclusion survives an unsupported inclusion; supported contradiction remains a conflict.
const result=(a)=>({...a,stageSig:t.stageSig(),criteriaSig:'synthetic-criteria'}),w=t.get();
w.full.ai.review=result(assess('review',judgments('met','not met',records[1].abstract,records[1].title)));
w.full.ai2.review=result(judgments('met','met','',''));assert.equal(t.aiPair('review'),'no');
w.full.ai2.review=result(judgments('met','met',records[1].abstract,records[1].title));assert.equal(t.aiPair('review'),'conflict');
w.full.ai2.review=result(judgments('unclear','unclear','',''));assert.equal(t.aiPair('review'),'no');
w.full.ai.rct=result(judgments('met','met','',''));w.full.ai2.rct=result(judgments('met','met','',''));assert.equal(t.aiPair('rct'),'maybe');
console.log('PASS evidence normalization: population mismatch, systematic review, non-RCT, eligible RCT, absent/invented evidence, omitted/duplicate/deleted criteria and two-reading aggregation');
(async()=>{
 // A change of decision policy archives earlier single-model results and resets them; a failed save rolls back.
 t.setup(records,criteria);t.bindSave(async()=>{saved=structuredClone(t.get())});
 await t.saveScreeningPrompt({text:'Apply the current population and study-design rules.',mode:'edited'},{criteriaSig:'synthetic-criteria',stageSig:t.stageSig()});
 const state=t.get(),ids=records.slice(0,3).map(r=>r.uid);
 state.pilot.rounds=[{ids,revealedAt:'synthetic'}];state.pilot.approved={round:0};
 for(const id of ids){state.pilot.ai[id]={round:0,decision:'yes',originalDecision:'maybe',reviewMode:'ai-first-v1'};state.pilot.human[id]={round:0,decision:'yes',review:'agree',reviewMode:'ai-first-v1'};}
 state.decisionPolicyVersion='legacy';
 const old=structuredClone(state);t.bindSave(async()=>{throw Error('Migration storage failure')});
 await assert.rejects(t.syncDecisionPolicy(),/Migration storage failure/);assert.equal(JSON.stringify(t.get()),JSON.stringify(old));
 t.bindSave(async()=>{saved=structuredClone(t.get())});assert.equal(await t.syncDecisionPolicy(),true);
 const after=t.get();assert.equal(after.pilot.rounds.length,0);assert(!after.pilot.approved);assert.equal(after.decisionPolicyArchives.length,1);
 assert.equal(after.decisionPolicyArchives[0].pilot.rounds.length,1,'The earlier results are archived');assert(after.screeningPrompt,'The saved prompt is kept');
 assert.equal(await t.syncDecisionPolicy(),false,'Running again changes nothing');
 console.log('PASS policy migration rollback, durable archive, reset of earlier results, kept prompt and idempotence');
})().catch(e=>{console.error(e);process.exitCode=1});
