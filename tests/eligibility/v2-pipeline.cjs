'use strict';
// Eligibility criteria v2 (plan of 2026-12-15), steps 1, 2, 4 and 6: program steps without a model. Synthetic.
const assert=require('node:assert/strict'),{test}=require('node:test');
const P=require('../../app/eligibility/pipeline.js');
const SCOPE=['population','intervention','comparator','outcome','study_design','language','publication_date','other'];

test('step 1: quotes are located in the original despite PDF ligatures, hyphenation and line wraps',()=>{
 const src=[{id:'D001',version:2,text:'We include supervised exer-\ncise for adults. The ﬁnal visit is at 12 months.\nStudies of “usual care”\ncontrols only.'}];
 const wrapped=P.locate('supervised exercise for adults',src);
 assert.equal(wrapped.text,'supervised exer-\ncise for adults');assert.equal(wrapped.version,2);
 assert.equal(P.locate('The final visit is at 12 months',src).text,'The ﬁnal visit is at 12 months');
 assert.equal(P.locate('"usual care" controls only',src).text,'“usual care”\ncontrols only');
 const exact=P.locate('for adults',src);
 assert.equal(exact.match,'exact');assert.equal([...src[0].text].slice(exact.start,exact.end).join(''),'for adults');
 assert.equal(P.locate('adults living on the moon',src),null);
 // Offsets are Unicode code points, not UTF-16 units.
 const astral=[{id:'D001',text:'𝛼 trial: adults aged 18 years or older'}];
 assert.deepEqual([P.locate('adults',astral).start,P.locate('adults',astral).end],[9,15]);
});

test('step 2: inclusion, exclusion, alternatives and waivers are registered from the original',()=>{
 const src=[{id:'D001',text:'Inclusion criteria:\n- Adults aged 65 years or older\n- Randomised controlled trials\nExclusion criteria:\n- Nursing home residents\nCluster trials may also be eligible.\nParticipants with or without prior falls are eligible.\nThe review will be updated yearly.'}];
 const clauses=P.registerClauses(src);
 const kinds=clauses.map(c=>[c.kind,c.quote.replace(/^- /,'')]);
 assert.deepEqual(kinds,[['include','Adults aged 65 years or older'],['include','Randomised controlled trials'],['exclude','Nursing home residents'],
  ['allow','Cluster trials may also be eligible.'],['waiver','Participants with or without prior falls are eligible.']]);
 assert.equal(clauses[0].field,'population');assert.equal(clauses[1].field,'study_design');
 const zh=P.registerClauses([{id:'D001',text:'纳入标准：\n1. 65岁及以上的老年患者；\n排除标准：\n1. 居住在养老院的患者。\n不限语言。\n与常规护理相比，运动能否降低跌倒率？'}]);
 assert.deepEqual(zh.map(c=>c.kind),['include','exclude','waiver','question']);
});

test('step 4: the program check rejects changed numbers, bounds, units, negation and dropped exceptions',()=>{
 const src=[{id:'D001',text:'Adults aged 65 years or older. Exclusion criteria:\n- Nursing home residents\nStudies of any exercise except yoga.'}];
 const clauses=P.registerClauses(src),check=(wording,quote,extra={})=>P.checkCandidate({wording,field:'population',direction:'include',...extra},P.locate(quote,src),SCOPE,clauses);
 assert.deepEqual(check('Adults aged 65 years or older','Adults aged 65 years or older'),{check:'passed',reasons:[]});
 assert.deepEqual(check('Adults aged 60 years or older','Adults aged 65 years or older').reasons,['number_changed']);
 assert.deepEqual(check('Adults','Adults aged 65 years or older').reasons,['number_missing','comparator_changed','unit_changed']);
 assert.deepEqual(check('Adults older than 65 years','Adults aged 65 years or older').reasons,['comparator_changed']);
 assert.deepEqual(check('Adults aged 65 months or older','Adults aged 65 years or older').reasons,['unit_changed']);
 assert.deepEqual(check('Nursing home residents','Nursing home residents',{direction:'exclude'}).reasons,[]);
 assert.deepEqual(check('People not living in nursing homes','Nursing home residents').reasons,[],'an exclusion restated as an inclusion keeps its meaning');
 assert.deepEqual(check('Not nursing home residents','Nursing home residents',{direction:'exclude'}).reasons,['negation_changed']);
 assert.deepEqual(check('Any exercise','Studies of any exercise except yoga',{field:'intervention'}).reasons,['exception_dropped']);
 assert.deepEqual(check('Adults aged 65 years or older','Adults aged 65 years or older',{field:'setting'}).reasons,['field_outside_framework']);
 assert.deepEqual(P.checkCandidate({wording:'x',field:'population',direction:'include'},null,SCOPE).reasons,['quote_not_found']);
 // A wording change with no number, unit, bound or negation is beyond the program check (plan, section 12).
 assert.equal(P.checkCandidate({wording:'Older adults',field:'population',direction:'include',verbatim:true},P.locate('Adults',src),SCOPE).check,'repaired');
 const corrected={wording:'adults aged 65 years or older',field:'population',direction:'include',verbatim:false};
 assert.equal(P.checkCandidate({...corrected,verbatim:true,wording:'Adults aged 65 years or older people'},P.locate('Adults aged 65 years or older',src),SCOPE).check,'repaired','a wrong verbatim flag is corrected, not failed');
});

test('step 5: a clause counts as expressed only when candidate quotes cover enough of it',()=>{
 const clause={source:'D001',start:0,end:50};
 assert.equal(P.covered(clause,[{span:{source:'D001',start:10,end:15}}]),false);
 assert.equal(P.covered(clause,[{span:{source:'D001',start:0,end:12}},{span:{source:'D001',start:30,end:40}}]),true);
 assert.equal(P.covered(clause,[{span:{source:'D002',start:0,end:50}}]),false);
});

test('step 6: every row of the routing table',()=>{
 const base={role:'eligibility',check:'passed',check_reasons:[],span:{text:'Adults aged 65 years or older'}};
 const cases=[
  [{...base,id:'A',field:'population',direction:'include',wording:'Adults aged 65 years or older'},'active',null],
  [{...base,id:'B',field:'population',direction:'include',wording:'Adults',check:'repaired'},'active',null],
  [{...base,id:'C',field:'intervention',direction:'include',wording:'Exercise',ambiguity:{readings:['Any exercise','Supervised exercise']}},'author','ambiguity'],
  [{...base,id:'D',field:'comparator',direction:'include',wording:'Usual care',span:{text:'Usual care (to be determined)'}},'author','conflict'],
  [{...base,id:'D2',field:'context',direction:'include',wording:'Primary care',span:{text:'primary care',context:'The setting (primary care) is to be decided.'}},'author','conflict'],
  [{...base,id:'E',field:'outcome',direction:'include',wording:'Falls'},'author','conflict'],
  [{...base,id:'F',field:'outcome',direction:'exclude',wording:'Falls'},'author','conflict'],
  [{...base,id:'G',field:'study_design',direction:'include',wording:'Trials',check:'check_failed',check_reasons:['number_missing']},'author','check_failed'],
  [{...base,id:'H',field:'other',direction:'include',wording:'',route_reason:'missing',check:'check_failed'},'author','missing']
 ];
 const routed=P.route(cases.map(c=>c[0]),[]);
 for(const [c,route,reason] of cases){
  const r=routed.find(x=>x.id===c.id);
  assert.equal(r.route,route,c.id);assert.equal(r.route_reason,reason,c.id);
  assert.equal(r.status,route==='active'?'active':'pending',c.id);
 }
 // Two incompatible numeric bounds in one field conflict.
 const bounds=P.route([{...base,id:'X',field:'population',direction:'include',wording:'Aged 18 years or older'},{...base,id:'Y',field:'population',direction:'include',wording:'Aged 65 years or older'}],[]);
 assert(bounds.every(c=>c.route_reason==='conflict'));
});

test('no candidate disappears: every non-active candidate is an author check with its original',()=>{
 const record={revision:3,framework:'pico',review_topic_text:'Exercise for older adults',candidates:P.route([
  {id:'K1',role:'eligibility',field:'population',direction:'include',wording:'Adults aged 65 years or older',text:'Adults aged 65 years or older',check:'passed',check_reasons:[],span:{source:'D001',start:0,end:10,text:'Adults aged 65 years or older'}},
  {id:'K2',role:'eligibility',field:'intervention',direction:'include',wording:'Exercise',text:'Exercise',check:'check_failed',check_reasons:['number_missing'],span:{source:'D001',start:11,end:20,text:'Exercise 3 times a week'}},
  {id:'K3',role:'eligibility',field:'comparator',direction:'include',wording:'',text:'',route_reason:'missing',check:'check_failed',check_reasons:['not_extracted'],span:{source:'D001',start:21,end:30,text:'Usual care or placebo'}},
  {id:'K4',role:'focus',field:'outcome',direction:'include',wording:'Falls',text:'Falls',check:'passed',check_reasons:[],span:{source:'D001',start:31,end:36,text:'falls'}}],[])};
 const k=P.projection(record);
 assert.deepEqual(k.rows,[{dimension:'Population',include:['Adults aged 65 years or older'],exclude:[]}]);
 assert.deepEqual(k.sourceConfirmations.map(c=>[c.issue_id,c.domain,c.evidence[0].quote,c.options.map(o=>o.option_id).join()]),
  [['I-K2','Intervention','Exercise 3 times a week','accept,omit'],['I-K3','Comparison','Usual care or placebo','omit']]);
 assert(k.sourceConfirmations.every(c=>c.backgroundIssue&&!c.reviewOnly&&c.status==='suggested'));
 assert.equal(k.snapshot.status,'needs_clarification');assert.equal(k.snapshot.validation.completeness.eligibility.incomplete,true);
 assert.equal(k.manuscriptParagraph,'Eligible participants were adults aged 65 years or older. Outcomes of interest were falls.');
 assert.deepEqual(k.frameworkSlots,['Population','Intervention','Comparison','Outcomes']);
});

test('Description is built from the criteria in effect, without a model',()=>{
 assert.equal(P.renderDescription([{dimension:'Population',include:['Adults with fibromyalgia'],exclude:['Children']},
  {dimension:'Intervention',include:['Aerobic exercise','Resistance training','Yoga'],exclude:[]},{dimension:'Study design',include:['Randomised controlled trials'],exclude:[]}],
  {outcome_groups:[{items:['Pain','Function']}],limits:['Language: English']}),
  'Eligible participants were adults with fibromyalgia. Eligible interventions were aerobic exercise; resistance training; and yoga. Eligible study designs were randomised controlled trials. We excluded studies by population (children). Outcomes of interest were pain and function. Language: English.');
 assert.equal(P.renderDescription([{dimension:'Outcomes',include:['Report falls at 12 weeks'],exclude:[]},{dimension:'Publication date',include:[],exclude:['Published before 2000']},{dimension:'Population',include:[],exclude:['Nursing home residents']}]),
  'Studies had to report falls at 12 weeks. We excluded studies by publication date (published before 2000) and by population (nursing home residents).');
});
