'use strict';
// Search strategy v2: program steps and the regression cases of section 9 of the plan. Synthetic data.
const assert=require('node:assert/strict');
const P=require('../../app/search/pipeline.js');

const input={origin:'eligibility',question:'Synthetic',framework:'PICO',sources:[],criteria:[
 {id:'R-K1',field:'population',direction:'include',text:'adults with psoriatic arthritis',original:'adults with psoriatic arthritis'},
 {id:'R-K2',field:'intervention',direction:'include',text:'secukinumab or ixekizumab, each combined with methotrexate',original:''},
 {id:'R-K3',field:'outcome',direction:'include',text:'ACR20 response at week 24',original:''},
 {id:'R-K4',field:'population',direction:'exclude',text:'patients without prior biologic treatment',original:''}]};
const answer={source_language:'en',
 elements:[{element_id:'e1',field:'population',label:'Psoriatic arthritis',direction:'include',criterion_ids:['R-K1'],quote:'psoriatic arthritis'},
  {element_id:'e2',field:'intervention',label:'Secukinumab',direction:'include',criterion_ids:['R-K2'],quote:'secukinumab'},
  {element_id:'e3',field:'intervention',label:'Ixekizumab',direction:'include',criterion_ids:['R-K2'],quote:'ixekizumab'},
  {element_id:'e4',field:'intervention',label:'Methotrexate',direction:'include',criterion_ids:['R-K2'],quote:'methotrexate'},
  {element_id:'e5',field:'outcome',label:'ACR20',direction:'include',criterion_ids:['R-K3'],quote:'ACR20 response'},
  {element_id:'e9',field:'other',label:'Invented',direction:'include',criterion_ids:[],quote:'not in any criterion'}],
 terms:[
  {element_id:'e1',term:'psoriatic arthritis',language:'en',relation:'source_wording',vocabulary:'free_text',source_id:'R-K1',quote:'adults with psoriatic arthritis',ambiguity:null},
  {element_id:'e1',term:'Arthritis, Psoriatic',language:'en',relation:'synonym',vocabulary:'mesh_descriptor',source_id:'',quote:'',ambiguity:null},
  {element_id:'e1',term:'PsA',language:'en',relation:'abbreviation',vocabulary:'free_text',source_id:'',quote:'',ambiguity:{readings:['psoriatic arthritis','prostate-specific antigen']}},
  {element_id:'e2',term:'secukinumab',language:'en',relation:'source_wording',vocabulary:'free_text',source_id:'R-K2',quote:'secukinumab',ambiguity:null},
  {element_id:'e2',term:'AIN457',language:'en',relation:'code_name',vocabulary:'free_text',source_id:'',quote:'',ambiguity:null},
  {element_id:'e3',term:'ixekizumab',language:'en',relation:'source_wording',vocabulary:'free_text',source_id:'R-K2',quote:'ixekizumab',ambiguity:null},
  {element_id:'e4',term:'methotrexate',language:'en',relation:'source_wording',vocabulary:'free_text',source_id:'R-K2',quote:'methotrexate',ambiguity:null},
  {element_id:'e1',term:'biologic',language:'en',relation:'related',vocabulary:'free_text',source_id:'R-K4',quote:'without prior biologic',ambiguity:null}],
 relations:[{type:'alternatives',element_ids:['e2','e3'],quote:'secukinumab or ixekizumab'}]};

// Step 1: elements are checked against the criteria; an element quoting nothing is dropped.
const checked=P.checkAnswer(answer,input,{authorTerms:[{id:'AT1',element:'Psoriatic arthritis',term:'psoriatic arthritides'}]});
assert.deepEqual(checked.elements.map(e=>e.label),['Psoriatic arthritis','Secukinumab','Ixekizumab','Methotrexate','ACR20']);
assert.equal(checked.dropped[0].reason,'quote_not_found_anywhere');
assert.deepEqual(checked.elements.map(e=>e.use),['main','main','main','main','screening'],'outcomes are left to screening by default');
assert.equal(P.defaultUse({field:'population',label:'Adults',direction:'include'}),'screening','a demographic group alone is left to screening');
assert.equal(P.defaultUse({field:'population',label:'Adults with gout',direction:'include'}),'main');
const term=name=>checked.terms.find(t=>t.term===name);
assert.deepEqual(term('psoriatic arthritis').reasons,[]);
assert.equal(term('psoriatic arthritis').source.id,'R-K1');
assert(term('AIN457').reasons.includes('missing_source'));
assert(term('PsA').reasons.includes('ambiguous')&&term('PsA').reasons.includes('short_abbreviation'));
assert(term('biologic').reasons.includes('negated_in_source'),'a term the source negates goes to the author');
assert.equal(term('psoriatic arthritides').source.kind,'author');
assert.equal(checked.relations[0].type,'alternatives');

// Section 9, case 1: a development code with only a model suggestion (decision B: kept as a usable suggestion,
// flagged unsourced_suggestion), and a vocabulary service that timed out (an unverified heading stays held).
const project={input,scope:{platforms:['pubmed','ovid_medline','embase_com','europepmc','central']},...checked};
P.applyVocabulary(term('Arthritis, Psoriatic'),{status:'unavailable'});
P.routeAll(project);
assert.equal(term('AIN457').status,'usable');assert.deepEqual(term('AIN457').route_reasons,['missing_source','unsourced_suggestion']);
assert.equal(term('Arthritis, Psoriatic').status,'unassessed');assert(term('Arthritis, Psoriatic').route_reasons.includes('vocabulary_unavailable'));
assert.equal(term('PsA').status,'needs_author');
// Both can be continued by the author: accepting a code with its source, retrying the vocabulary.
term('AIN457').decision={action:'accept',reason:'Trial registry lists AIN457 for secukinumab',source:'registry 181352'};
P.applyVocabulary(term('Arthritis, Psoriatic'),{status:'verified',type:'mesh_descriptor',id:'D015535',label:'Arthritis, Psoriatic',entry_terms:['Psoriatic Arthritis','Psoriasis, Arthritic']});
P.routeAll(project);
assert.equal(term('AIN457').status,'usable');assert.equal(term('Arthritis, Psoriatic').status,'usable');
term('PsA').ambiguity.chosen='psoriatic arthritis';P.routeAll(project);
assert.equal(term('PsA').status,'usable','an author choice resolves the ambiguity');
term('biologic').decision={action:'discard',reason:'negated in the exclusion'};P.routeAll(project);
assert.equal(term('biologic').status,'discarded');

// Relative recall of the validation set.
const r=P.recall([{id:'V1',pmid:'1'},{id:'V2',pmid:'2'},{id:'V3',pmid:'3'}],{V1:{retrievable:true,in_range:true,found:true},V2:{retrievable:true,in_range:true,found:false,missed_blocks:['E2']},V3:{retrievable:false}});
assert.deepEqual([r.label,r.rows[1].reason,r.not_in_database],['1/2','missed_by:E2',1]);
assert.equal(P.recall([],{}).label,'Relative recall not assessed');

// Section 9, case 4: PubMed reports 10,001; one slice repeats a record and another misses one.
const ids=n=>Array.from({length:n},(_,i)=>String(i+1));
const all=ids(10001);
let rec=P.reconcile({total:10001,slices:[{range:'a',count:5000,ids:all.slice(0,5000)},{range:'b',count:5001,ids:[...all.slice(5000,10000),'5000']}],saved:all.slice(0,10000)});
assert.equal(rec.complete,false);assert.deepEqual(rec.duplicates,['5000']);assert.deepEqual(rec.incomplete_slices,[]);assert.equal(rec.unique,10000);
rec=P.reconcile({total:10001,slices:[{range:'a',count:5000,ids:all.slice(0,5000)},{range:'b',count:5001,ids:all.slice(5000)}],saved:all.slice(0,10000)});
assert.deepEqual([rec.complete,rec.missing],[false,['10001']]);
rec=P.reconcile({total:10001,slices:[{range:'a',count:5000,ids:all.slice(0,5000)},{range:'b',count:5001,ids:all.slice(5000)}],saved:all});
assert.equal(rec.complete,true,'complete only after the resumed retrieval');
assert.deepEqual(P.splitRange('2020-01-01','2020-01-10'),[['2020-01-01','2020-01-05'],['2020-01-06','2020-01-10']]);
assert.equal(P.splitRange('2020-01-01','2020-01-01'),null);

// Section 9, case 5: a late reply of an old run is not applied to a strategy the author has changed.
const state={run:{id:'run-2'},strategy:{version:'v2'}};
assert.equal(P.acceptReply(state,{runId:'run-1',strategyVersion:'v1'}),false);
assert.equal(P.acceptReply(state,{runId:'run-2',strategyVersion:'v1'}),false);
assert.equal(P.acceptReply(state,{runId:'run-2',strategyVersion:'v2'}),true);

// Spelling variants of a sourced term share its source.
const vs=[{id:'a',element_id:'E1',term:'randomised controlled trial',reasons:[],source:{id:'R1'}},{id:'b',element_id:'E1',term:'Randomized controlled trials',reasons:['term_not_in_quote']},{id:'c',element_id:'E1',term:'placebo',reasons:['missing_source']}];
P.groundOnVariants(vs);assert.deepEqual([vs[1].reasons,vs[1].source.kind,vs[2].reasons],[[],'variant',['missing_source']]);

// Truncation candidates: last word only, stem of five or more letters; no abbreviations, digits, drug names or truncated terms.
for(const [term,ok] of [['randomized trial',true],['pain',false],['HbA1c',false],['PsA',false],['secukinumab',false],['atorvastatin',false],['child*',false],['exercise',true],['IL-17 inhibitor',false]])assert.equal(P.truncatable(term),ok,term);
const tg=P.truncationGroups(['exercise','exercises','exercising','placebo','Cosentyx'].map(term=>({term,relation:term==='Cosentyx'?'brand_name':'synonym'})));
assert.equal(JSON.stringify(tg.map(g=>[g.truncated,g.covers.length])),'[["exercis*",3],["placebo*",1]]');

// Cochrane reference strategies: a term quoting a strategy line is sourced (truncation, proximity and MeSH lines
// are read as words); one word of a proximity phrase goes to the author; a term the line does not name has no source.
{
 const refInput={criteria:[{id:'R1',text:'adults with psoriatic arthritis'}]};
 const refs=[{id:'CR1',text:'1 exp Arthritis, Psoriatic/\n2 (psoria* adj5 (arthr* or oligoarthr*)).tw.\n3 (randomi?ed adj3 trial$).tw.'}];
 const line2='2 (psoria* adj5 (arthr* or oligoarthr*)).tw.';
 const ref={elements:[{element_id:'e',field:'condition',label:'PsA',direction:'include',criterion_ids:['R1'],quote:'psoriatic arthritis'}],
  terms:[['psoriatic',line2],['psoriatic oligoarthritis',line2],['Arthritis, Psoriatic','1 exp Arthritis, Psoriatic/'],['rheumatoid arthritis',line2]]
   .map(([t,q])=>({element_id:'e',term:t,relation:'synonym',vocabulary:'free_text',source_id:'CR1',quote:q}))};
 const checkedRef=P.routeAll(P.checkAnswer(ref,refInput,{references:refs}));
 // 'rheumatoid arthritis' is not in the quoted strategy line (term_not_in_quote); decision B keeps it as a usable suggestion.
 assert.deepEqual(checkedRef.terms.map(t=>[t.term,t.status,t.source.kind]),[['psoriatic','needs_author','reference'],['psoriatic oligoarthritis','usable','reference'],['Arthritis, Psoriatic','usable','reference'],['rheumatoid arthritis','usable','reference']]);
 assert(P.strategyNames('3 (randomi?ed adj3 trial$).tw.','randomised trials')&&!P.strategyNames(line2,'psoriasis vulgaris'));
}
console.log('PASS search v2 pipeline: elements, routing, vocabulary, recall, reconciliation, late replies, spelling variants, truncation, reference strategies');
