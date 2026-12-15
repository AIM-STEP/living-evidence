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
assert.deepEqual(P.missingCore(input,checked.elements),[]);
assert.equal(P.defaultUse({field:'population',label:'Adults',direction:'include'}),'screening','a demographic group alone is left to screening');
assert.equal(P.defaultUse({field:'population',label:'Adults with gout',direction:'include'}),'main');
assert.deepEqual(P.missingCore({criteria:[{field:'population',direction:'include'}]},[{field:'condition',use:'main'},{field:'population',use:'screening'}]),[],'a condition element covers the population');
const term=name=>checked.terms.find(t=>t.term===name);
assert.deepEqual(term('psoriatic arthritis').reasons,[]);
assert.equal(term('psoriatic arthritis').source.id,'R-K1');
assert(term('AIN457').reasons.includes('missing_source'));
assert(term('PsA').reasons.includes('ambiguous')&&term('PsA').reasons.includes('short_abbreviation'));
assert(term('biologic').reasons.includes('negated_in_source'),'a term the source negates goes to the author');
assert.equal(term('psoriatic arthritides').source.kind,'author');
assert.equal(checked.relations[0].type,'alternatives');

// Section 9, case 1: a development code with only a model suggestion, and a vocabulary service that timed out.
const project={input,scope:{platforms:['pubmed','ovid_medline','embase_com','europepmc','central']},...checked};
P.applyVocabulary(term('Arthritis, Psoriatic'),{status:'unavailable'});
P.routeAll(project);
assert.equal(term('AIN457').status,'pending_source');assert.deepEqual(term('AIN457').route_reasons,['missing_source']);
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

// Section 9, case 2: "A or B, each combined with C" gives (A OR B) AND C; a platform that cannot express C keeps a draft.
const strategy=P.compileAll(project);
const pubmed=strategy.platforms.pubmed;
assert.equal(pubmed.query,'("psoriatic arthritis"[tiab] OR "Arthritis, Psoriatic"[mh] OR "psoriatic arthritides"[tiab]) AND (("secukinumab"[tiab] OR "AIN457"[tiab]) OR ("ixekizumab"[tiab])) AND ("methotrexate"[tiab])');
assert(pubmed.query.includes('"Arthritis, Psoriatic"[mh]'));
assert(pubmed.query.includes('"psoriatic arthritis"[tiab]')&&!pubmed.query.includes('"PsA"'),'the chosen reading replaces the ambiguous abbreviation');
assert.equal(pubmed.runnable,true);
assert.equal(P.compile({type:'AND',children:[{type:'OR',element_id:'E1',label:'X',terms:[{kind:'free_text',text:'Psoriatic arthritis'},{kind:'free_text',text:'psoriatic arthritis'}]}]},'pubmed',{}).query,'"Psoriatic arthritis"[tiab]','terms differing only in case are searched once');
const ovid=strategy.platforms.ovid_medline;
assert(ovid.lines.some(l=>l.text==='exp Arthritis, Psoriatic/'));assert(ovid.lines.some(l=>/^or\/\d+-\d+$/.test(l.text)));assert(/ and /.test(ovid.lines.at(-1).text));
assert(strategy.platforms.embase_com.warnings.some(w=>/no verified Emtree term/.test(w)));
const onlyHeading={...project,terms:project.terms.map(t=>t.element_id==='E4'?{...t,vocabulary:{status:'verified',type:'mesh_supplementary',label:'methotrexate'}}:t)};
const draft=P.compile(P.buildTree(onlyHeading),'embase_com',project.scope);
assert.equal(draft.runnable,false);assert(draft.blocked.includes('core_block_missing:E4'),'a platform that loses C may only save a draft');
assert.equal(P.compile(P.buildTree(onlyHeading),'pubmed',project.scope).runnable,true);
// Limits need a recorded basis; design filters follow the platform; CENTRAL takes none.
const limited={...project,scope:{...project.scope,coverage:{start:'2010-01-01',end:'2024-12-31'},language:'english',basis:''}};
assert.equal(P.compile(P.buildTree(limited),'pubmed',limited.scope).runnable,false);
limited.scope.basis='Protocol section 3.2';
const pl=P.compile(P.buildTree(limited),'pubmed',limited.scope);
assert(pl.runnable&&pl.query.includes('"2010/01/01"[dp] : "2024/12/31"[dp]')&&pl.query.includes('english[la]'));
assert(P.compile(P.buildTree(limited),'ovid_medline',limited.scope).lines.some(l=>/^limit \d+ to yr="2010-2024"$/.test(l.text)));
project.elements.push({id:'E9',field:'study_design',label:'Randomized controlled trials',direction:'include',criterion_ids:[],quote:'randomized',use:'filter',use_by:'author'});
const tree=P.buildTree(project);
assert(P.compile(tree,'pubmed',project.scope).query.includes('randomized controlled trial[pt]'));
assert(!P.compile(tree,'central',project.scope).query.includes('randomized controlled trial'));
assert(P.compile(tree,'central',project.scope).warnings.some(w=>/CENTRAL holds trial reports/.test(w)));
project.elements.pop();

// Step 2 trial search: Q0 versus Q1 with one candidate added to the frozen strategy.
const trial=P.trialQueries(project,term('AIN457').id);
assert(!trial.q0.includes('AIN457')&&trial.q1.includes('"AIN457"[tiab]'));
const diff=P.trialDiff({ids:['1','2'],total:2,complete:true},{ids:['1','2','3','4'],total:4,complete:true},{3:'eligible'});
assert.deepEqual([diff.added_count,diff.eligible,diff.ineligible,diff.pending,diff.verified],[2,1,0,1,'verified']);
assert.equal(P.trialDiff({ids:['1'],total:500,complete:false},{ids:['1'],total:520,complete:false}).verified,'unverified');

// Section 9, case 3: the main and follow-up report of one trial in different sets is blocked.
const issues=P.leakage([{id:'S1',pmid:'11',study:'FUTURE 4'}],[{id:'V1',pmid:'22',study:'future 4'},{id:'V2',pmid:'11',study:'Other'},{id:'V3',pmid:'33',study:'B'}]);
assert.deepEqual(issues.map(i=>[i.ref,i.reason]),[['V1','same_study_in_both_sets'],['V2','same_report_in_both_sets']]);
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

// De-duplication by report; reports of one study linked, not merged.
const d=P.dedupe([{uid:'a',pmid:'1',title:'Trial A main report NCT01234567',year:'2020',provenance:[{db:'pubmed',runId:'r1'}]},
 {uid:'b',doi:'10.1/x',pmid:'1',title:'Trial A main report',year:'2020',provenance:[{db:'europepmc',runId:'r2'}]},
 {uid:'c',pmid:'2',title:'Trial A 2-year follow-up',abstract:'Registered as NCT01234567.',year:'2022',provenance:[{db:'pubmed',runId:'r1'}]}]);
assert.equal(d.records.length,2);assert.equal(d.merged,1);assert.equal(d.records[0].provenance.length,2);assert.deepEqual(d.records[0].study_links,['c']);

// Author input and the Eligibility record as input.
const author=P.inputFromAuthor('Inclusion\nAdults with psoriatic arthritis\nRandomised trials\nExclusion\nHealthy volunteers');
assert.deepEqual(author.criteria.map(c=>[c.direction,c.field]),[['include','population'],['include','study_design'],['exclude','other']]);
const eli=P.inputFromEligibility({revision:3,framework:'pico',input:{question:'Q',sources:[{id:'D001',version:1,text:'Adults with PsA'}]},
 candidates:[{id:'K1',wording:'Adults with PsA',span:{source:'D001',version:1,start:0,end:15,text:'Adults with PsA'}}]},
 {effective:()=>[{criterion_id:'R-K1',field:'population',disposition:'include',text:'Adults with psoriatic arthritis',source_candidate_ids:['K1']}]});
assert.deepEqual([eli.criteria[0].id,eli.criteria[0].quote,eli.criteria[0].source.id],['R-K1','Adults with PsA','D001']);
assert.ok(eli.version);
assert(P.prismaS({...project,strategy},[{platform:'pubmed',db:'pubmed',startedAt:'2026-12-15T00:00:00Z',status:'complete',total:10,downloaded:10}]).includes('Database: PubMed'));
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
 assert.deepEqual(checkedRef.terms.map(t=>[t.term,t.status,t.source.kind]),[['psoriatic','needs_author','reference'],['psoriatic oligoarthritis','usable','reference'],['Arthritis, Psoriatic','usable','reference'],['rheumatoid arthritis','pending_source','reference']]);
 assert(P.strategyNames('3 (randomi?ed adj3 trial$).tw.','randomised trials')&&!P.strategyNames(line2,'psoriasis vulgaris'));
}
console.log('PASS search v2 pipeline: elements, routing, vocabulary, Boolean plan, platforms, limits, filters, trial search, leakage, recall, reconciliation, late replies, de-duplication');
