// Search strategy (synthetic): English search words are auto-translated to Chinese for the Chinese databases.
// fillChineseTerms translates only when a Chinese database is selected and stores concept.zh; compileQuery renders
// the Chinese term OR'd with the English term for an advanced-rows (Chinese) database. Added 2026-12-18.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const html=fs.readFileSync(require('node:path').join(__dirname,'../search-strategy.html'),'utf8');
const P=require('../app/search/pipeline.js'),B=require('../app/search/background.js');

// 1) compileQuery renders Chinese + English for a Chinese database (CNKI), and names the machine translation.
const db=html.slice(html.indexOf('const DB={'),html.indexOf('\nconst params=',html.indexOf('const DB={')));
const compiler=html.slice(html.indexOf('const PROXIMITY='),html.indexOf('\nconst wait='));
const ctx1={SP:P,state:{limits:{apply:false,start:'',end:'',language:'',other:''}},lines:v=>String(v||'').split('\n').filter(Boolean),dq:v=>'"'+v.replace(/"/g,'')+'"',isRctDesign:()=>false,now:()=>'',draftHash:()=>''};
vm.createContext(ctx1);vm.runInContext(db+compiler+'\nglobalThis.databases=DB;',ctx1);
const concept={label:'Population',role:'population',terms:'hypertension\nheart failure',mesh:'',zh:{hypertension:'高血压','heart failure':'心力衰竭'}};
const q=ctx1.compileQuery('cnki',[concept]);
assert.ok(q.text.includes('高血压')&&q.text.includes('心力衰竭'),'Chinese translations appear in the CNKI query');
assert.ok(q.text.includes('hypertension')&&q.text.includes('heart failure'),'the English term is kept alongside the Chinese');
assert.ok(q.notes.some(n=>/machine-translated to Chinese/.test(n)),'the note states the terms were machine-translated');
// With no translation stored, the English term is still searched (no regression, no false Chinese claim).
const plain=ctx1.compileQuery('cnki',[{label:'Population',role:'population',terms:'hypertension',mesh:'',zh:{}}]);
assert.ok(plain.text.includes('hypertension')&&!plain.text.includes('高血压'),'without zh the English term is searched');
assert.ok(plain.notes.some(n=>/Add Chinese synonyms/.test(n)),'without zh the note asks the author to add Chinese');

// 2) fillChineseTerms: translates via the (mocked local) model only when a Chinese database is selected.
const fill=html.slice(html.indexOf('/* Search strategy v2 (technical plan of 2026-12-15), steps 1 and 2.'),html.indexOf('// Deletes one search.'));
let calls=0;
const state={concepts:[{label:'Population',terms:'hypertension\nstroke',zh:{}}],databases:['cnki'],criteriaSnapshot:{question:'Synthetic'}};
const ctx2=vm.createContext({window:{AIMSTEPSearchPipeline:P,AIMSTEPSearchSources:{},AIMSTEPSearchBackground:B},
 DB:{cnki:{chinese:true},pubmed:{chinese:false}},lines:v=>String(v||'').split('\n').filter(Boolean),state,
 fingerprint:v=>JSON.stringify(v),now:()=>'',currentFramework:()=>'PICO',lastModel:null,DOMException,mwStatus(){},strategyProgress(){},saveDraft(){},
 requestModelJSON:async()=>{calls++;return {items:[{en:'hypertension',zh:'高血压'},{en:'stroke',zh:'卒中'}]};}});
vm.runInContext(fill,ctx2);
(async()=>{
 await ctx2.fillChineseTerms(new AbortController().signal);
 assert.equal(calls,1,'one translation call when a Chinese database is selected');
 assert.equal(JSON.stringify(state.concepts[0].zh),JSON.stringify({hypertension:'高血压',stroke:'卒中'}),'concept.zh is filled from the model');
 // Re-running does not re-translate words already stored.
 await ctx2.fillChineseTerms(new AbortController().signal);
 assert.equal(calls,1,'stored translations are reused, not re-requested');
 // No Chinese database selected: no translation call at all.
 state.databases=['pubmed'];state.concepts=[{label:'Population',terms:'asthma',zh:{}}];
 await ctx2.fillChineseTerms(new AbortController().signal);
 assert.equal(calls,1,'no translation when only non-Chinese databases are selected');
 assert.equal(JSON.stringify(state.concepts[0].zh),'{}','no Chinese stored for a non-Chinese-database run');
 console.log('PASS: English search words translate to Chinese for Chinese databases and render OR’d with English; gated and idempotent');
})().catch(e=>{console.error(e);process.exitCode=1});
