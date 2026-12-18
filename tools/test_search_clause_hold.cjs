// Search strategy (synthetic): a clause-like search WORD from the model — an eligibility clause rather than one
// searchable concept — is held for the author and named, not emitted as a doomed exact phrase; a clean concept
// word from the same element is kept. Guards the clauseLikeTerm hold added on 2026-12-18 (criteria-release-121).
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const html=fs.readFileSync(require('node:path').join(__dirname,'../search-strategy.html'),'utf8');
const fill=html.slice(html.indexOf('/* Search strategy v2 (technical plan of 2026-12-15), steps 1 and 2.'),html.indexOf('// Deletes one search.'));
const P=require('../app/search/pipeline.js');global.AIMSTEPSearchPipeline=P;const B=require('../app/search/background.js');

// One context element (so it enters the main search, not screening). Its criterion names both a clean concept and
// an age/residence clause; the model returns both as sourced terms.
const concept={id:'p',criterionId:'p',label:'Setting',role:'context',keywords:'',
 sourceRule:'Community-dwelling older adults aged 65 years and above',sourceExclusion:'',sourceOther:'',terms:'',mesh:''};
const answer={source_language:'en',relations:[],
 elements:[{element_id:'e0',field:'context',label:'Community',direction:'include',criterion_ids:['p'],quote:'Community-dwelling'}],
 terms:[
  {element_id:'e0',term:'community-dwelling',language:'en',relation:'source_wording',vocabulary:'free_text',source_id:'p',quote:'Community-dwelling',ambiguity:null},
  {element_id:'e0',term:'older adults aged 65 years and above',language:'en',relation:'source_wording',vocabulary:'free_text',source_id:'p',quote:'older adults aged 65 years and above',ambiguity:null}]};

const esearch=async()=>({count:100,ids:[]}); // flat counts: no truncation is applied
const ctx=vm.createContext({window:{AIMSTEPSearchPipeline:P,AIMSTEPSearchSources:{esearch,meshLookup:async()=>({status:'not_found'})},AIMSTEPSearchBackground:B},
 lines:v=>String(v||'').split('\n').filter(Boolean),state:{concepts:[concept],criteriaSnapshot:{question:'Synthetic'}},
 machineWordKey:()=>'test',fingerprint:v=>JSON.stringify(v),now:()=>'',currentFramework:()=>'PICO',lastModel:null,DOMException,mwStatus(){},
 requestModelJSON:async()=>{throw Error('no translation for English input')}});
vm.runInContext(fill,ctx);
ctx.extractSearchWords=async()=>({provider:'gpt',model:'gpt-6-luna',answer});
ctx.cochraneStrategies=async()=>({query:'',reviews:[]});

(async()=>{
 const result=await ctx.fillConceptWords(new AbortController().signal);
 assert.equal(concept.terms,'community-dwelling','the clean concept word is kept');
 assert.ok(!concept.terms.includes('older adults aged 65 years and above'),'the clause-like word is not emitted as a search term');
 const note=result.notes.get('p')||'';
 assert.match(note,/reads like an eligibility clause/,'the held clause-like word is named for the author');
 assert.ok(note.includes('older adults aged 65 years and above'),'the note lists the held clause');
 // The audit still records the clause-like term (held, not discarded), so the reviewer can see what was proposed.
 assert.ok(concept.wordAudit.terms.some(t=>t.term==='older adults aged 65 years and above'),'the clause-like term stays in the audit');
 console.log('PASS: a clause-like model word is held and named; a clean concept word from the same element is kept');
})().catch(e=>{console.error(e);process.exitCode=1});
