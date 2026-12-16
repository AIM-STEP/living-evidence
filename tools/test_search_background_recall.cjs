const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const html=fs.readFileSync('search-strategy.html','utf8');
const code=html.slice(html.indexOf('function recallInputs(){'),html.indexOf('// Keyword inputs and expanded output are separate;'));
let calls=0,saves=0;
// Search strategy v2: the check runs through the shared validation (AIMSTEPSearchSources) and reports the block that misses a report.
const SP=require('../app/search/pipeline.js');
const fetchFor=()=>async (url,init)=>{calls++;const term=(init?.body?new URLSearchParams(init.body):new URL(url).searchParams).get('term');const ids=term.startsWith('(pain)')?['123']:term.startsWith('("pain"')?['123']:['123','456'];return {ok:true,status:200,json:async()=>({esearchresult:{count:String(ids.length),idlist:ids}}),headers:{get:()=>null}};};
global.AIMSTEPSearchPipeline=SP;const SSreal=require('../app/search/sources.js');
let fetchImpl=fetchFor();
const SS={validatePubmed:(refs,q)=>SSreal.validatePubmed(refs,q,{fetch:(u,o)=>fetchImpl(u,o),gap:0,retryDelay:1})};
const lineCode=html.slice(html.indexOf('function executableQuery('),html.indexOf('function compileBooleanPlan('));
const ctx=vm.createContext({state:{knownPmids:'',queries:{pubmed:{text:'pain'}},concepts:[{label:'Pain',terms:'pain',mesh:''}]},now:()=> 'synthetic',saveDraft:()=>saves++,SP,SS,isRctDesign:()=>false,compileQuery:()=>({text:'"pain"[tiab]'})});
vm.runInContext(lineCode+code,ctx);
(async()=>{
 await ctx.checkRecall();assert.equal(ctx.state.recallCheck.status,'unavailable');assert.equal(calls,0);
 ctx.state.knownPmids='123, 456, 789, 123';await ctx.checkRecall();assert.equal(ctx.state.recallCheck.percent,50);assert.equal(ctx.state.recallCheck.missing.join(','),'456');assert.equal(ctx.state.recallCheck.unknown.join(','),'789');
 const before=calls;await ctx.checkRecall();assert.equal(calls,before,'the same inputs are not checked again');assert.equal(ctx.state.recallCheck.label,'1/2');
 ctx.state.queries.pubmed.text='changed';fetchImpl=async()=>({ok:true,status:200,json:async()=>({}),headers:{get:()=>null}});await ctx.checkRecall();assert.equal(ctx.state.recallCheck.status,'error');
 let release;fetchImpl=()=>new Promise(r=>release=r);const pending=ctx.checkRecall();await new Promise(r=>setTimeout(r,20));ctx.state.queries.pubmed.text='newer';release({ok:true,status:200,json:async()=>({}),headers:{get:()=>null}});await pending;assert(!ctx.state.recallCheck.key.includes('newer'));
 assert(html.includes("d.recordLimit='all'"));assert(!html.includes('id="record-limit"'));assert(!html.includes('id="known-pmids"'));
 console.log('PASS: background recall missing references, match/miss/unknown, deduplication, malformed responses, stale responses and automatic retrieval migration');
})().catch(e=>{console.error(e);process.exitCode=1});
