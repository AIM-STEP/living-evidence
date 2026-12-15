// Search strategy v2 word expansion inside the Search words cards (synthetic): one extraction for the selected
// elements, the author's keywords kept as terms, unsourced suggestions held back and named, author edits kept.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const html=fs.readFileSync('search-strategy.html','utf8');
const fill=html.slice(html.indexOf('/* Search strategy v2 (technical plan of 2026-12-15), steps 1 and 2.'),html.indexOf('function draftEmptyConcepts('));
const P=require('../app/search/pipeline.js');global.AIMSTEPSearchPipeline=P;const B=require('../app/search/background.js');
const concept={id:'p',criterionId:'p',label:'Population',keywords:'user edited keyword',sourceRule:'Adults with psoriatic arthritis',sourceExclusion:'excluded condition',terms:'previous output',mesh:''};
const second={id:'i',criterionId:'i',label:'Intervention',keywords:'secukinumab',sourceRule:'Secukinumab or ixekizumab',terms:'',mesh:''};
let payloads=[];
const answer={source_language:'en',relations:[{type:'alternatives',element_ids:['e2','e3'],quote:'Secukinumab or ixekizumab'}],
 elements:[{element_id:'e0',field:'population',label:'Adults',direction:'include',criterion_ids:['p'],quote:'Adults'},
  {element_id:'e1',field:'condition',label:'Psoriatic arthritis',direction:'include',criterion_ids:['p'],quote:'psoriatic arthritis'},
  {element_id:'e2',field:'intervention',label:'Secukinumab',direction:'include',criterion_ids:['i'],quote:'Secukinumab'},
  {element_id:'e3',field:'intervention',label:'Ixekizumab',direction:'include',criterion_ids:['i'],quote:'ixekizumab'}],
 terms:[{element_id:'e0',term:'adults',language:'en',relation:'source_wording',vocabulary:'free_text',source_id:'p',quote:'Adults',ambiguity:null},
  {element_id:'e1',term:'psoriatic arthritis',language:'en',relation:'source_wording',vocabulary:'free_text',source_id:'p',quote:'Adults with psoriatic arthritis',ambiguity:null},
  {element_id:'e1',term:'PsA',language:'en',relation:'abbreviation',vocabulary:'free_text',source_id:'',quote:'',ambiguity:{readings:['psoriatic arthritis','prostate-specific antigen']}},
  {element_id:'e1',term:'Arthritis, Psoriatic',language:'en',relation:'synonym',vocabulary:'mesh_descriptor',source_id:'',quote:'',ambiguity:null},
  {element_id:'e2',term:'Cosentyx',language:'en',relation:'brand_name',vocabulary:'free_text',source_id:'',quote:'',ambiguity:null},
  {element_id:'e3',term:'ixekizumab',language:'en',relation:'source_wording',vocabulary:'free_text',source_id:'i',quote:'ixekizumab',ambiguity:null}]};
// PubMed counts for the truncation check: secukinumab* gains a little and is used; psoriatic arthritis* triples and is held.
const counts={'"secukinumab"[tiab]':1000,'"secukinumab*"[tiab]':1010,'"psoriatic arthritis"[tiab]':1000,'"psoriatic arthritis*"[tiab]':5000,'"ixekizumab"[tiab]':300,'"ixekizumab*"[tiab]':300,'"user edited keyword"[tiab]':5,'"user edited keyword*"[tiab]':5};
const esearch=async term=>({count:counts[term]??0,ids:[]});
const ctx=vm.createContext({window:{AIMSTEPSearchPipeline:P,AIMSTEPSearchSources:{esearch,meshLookup:async term=>/arthritis, psoriatic|psoriatic arthritis/i.test(term)?{status:'verified',type:'mesh_descriptor',id:'D015535',label:'Arthritis, Psoriatic',entry_terms:['Psoriatic Arthritis']}:{status:'not_found'}},AIMSTEPSearchBackground:B},
 lines:v=>String(v||'').split('\n').filter(Boolean),state:{concepts:[concept,second],criteriaSnapshot:{question:'Synthetic'}},machineWordKey:()=> 'test',now:()=>'',currentFramework:()=> 'PICO',lastModel:null,DOMException,mwStatus(){},
 requestModelJSON:async()=>{throw Error('no translation for English input')}});
vm.runInContext(fill,ctx);
ctx.extractSearchWords=async payload=>{payloads.push(payload);return {provider:'gpt',model:'gpt-6-luna',answer};};
(async()=>{
 const result=await ctx.fillConceptWords(new AbortController().signal);
 assert.equal(payloads.length,1,'one extraction for all selected elements');
 assert.equal(JSON.stringify(payloads[0].criteria.map(c=>c.id)),JSON.stringify(['p','i']));
 assert.equal(JSON.stringify(payloads[0].author_terms.map(t=>t.term)),JSON.stringify(['user edited keyword','secukinumab']));
 assert.equal(concept.keywords,'user edited keyword','Keywords are never overwritten');
 assert.equal(JSON.stringify(concept.terms.split('\n')),JSON.stringify(['user edited keyword','psoriatic arthritis']));
 assert.equal(concept.mesh,'Arthritis, Psoriatic','a verified MeSH heading goes to the MeSH list');
 assert.match(result.notes.get('p'),/Adults is left to screening/);
 assert.match(result.notes.get('p'),/PsA \(.*more than one meaning/);
 assert.equal(JSON.stringify(second.terms.split('\n')),JSON.stringify(['secukinumab','ixekizumab']));
 assert.match(result.notes.get('i'),/Cosentyx \(no source/);
 assert.equal(JSON.stringify(ctx.state.wordRelations.map(r=>r.concepts)),'[]','alternatives inside one element need no group');
 assert.equal(concept.wordAudit.model,'gpt-6-luna');assert.equal(JSON.stringify(concept.wordAudit.finalHeadings),'["Arthritis, Psoriatic"]','verified headings are not marked Unverified');assert(concept.wordAudit.terms.some(t=>t.term==='PsA'&&t.status==='needs_author'));
 // Truncation: drug names are not truncated; a truncation tripling the PubMed records is held and named.
 assert.match(result.notes.get('p'),/Truncation not used: psoriatic arthritis\* \(PubMed 5,000 records vs 1,000/);
 assert.equal(concept.wordAudit.truncation.held[0].term,'psoriatic arthritis*');
 counts['"exercise"[tiab] OR "exercises"[tiab] OR "exercising"[tiab]']=900;counts['"exercis*"[tiab]']=1000;counts['"trial"[tiab]']=50;counts['"trial*"[tiab]']=80;
 const tr=await ctx.applyTruncation(['exercise','exercises','exercising','trial','HbA1c'].map(term=>({term,relation:'synonym'})),['exercise','exercises','HbA1c','exercising','trial'],new AbortController().signal);
 assert.equal(JSON.stringify(tr.words),JSON.stringify(['exercis*','HbA1c','trial*']),'variants merge into one truncated term in place; codes stay');
 assert.equal(tr.applied.length,2);
 // An edit made while the request runs is kept.
 ctx.extractSearchWords=async()=>{concept.terms='edited during request';return {provider:'gpt',model:'gpt-6-luna',answer};};
 await ctx.fillConceptWords(new AbortController().signal);
 assert.equal(concept.terms,'edited during request');assert.equal(concept.keywords,'user edited keyword');
 console.log('PASS: one extraction for the selected elements, keywords kept, MeSH headings verified, held-back terms named, edits during a request kept');
})().catch(e=>{console.error(e);process.exitCode=1});
