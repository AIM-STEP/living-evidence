'use strict';
// NCBI refusals without CORS headers (rate limit) look like network failures: the request is sent again while
// online, and ends only when the connection is lost. All NCBI calls share one pace. Synthetic, no network.
const assert=require('node:assert/strict');
global.AIMSTEPSearchPipeline=require('../../app/search/pipeline.js');
const S=require('../../app/search/sources.js');
(async()=>{
 let calls=0;
 const flaky=async()=>{calls++;if(calls<4)throw new TypeError('Failed to fetch');return {ok:true,status:200,json:async()=>({esearchresult:{count:'7',idlist:[]}}),headers:{get:()=>null}};};
 const r=await S.esearch('x',{fetch:flaky,retryDelay:1,gap:0});
 assert.equal(r.count,7);assert.equal(calls,4,'three refusals, then the answer');
 const saved=Object.getOwnPropertyDescriptor(globalThis,'navigator');Object.defineProperty(globalThis,'navigator',{value:{onLine:false},configurable:true});
 await assert.rejects(S.esearch('x',{fetch:async()=>{throw new TypeError('Failed to fetch');},retryDelay:1,gap:0}),e=>e.code==='OFFLINE');
 if(saved)Object.defineProperty(globalThis,'navigator',saved);else delete globalThis.navigator;
 // MeSH checks can do without the service: after three retries the heading is marked unavailable.
 assert.equal((await S.meshLookup('x',{fetch:async()=>{throw new TypeError('Failed to fetch');},retryDelay:1,gap:0})).status,'unavailable');
 // Two callers at once take turns: their requests are at least one gap apart.
 const times=[];await Promise.all([1,2,3,4].map(()=>S.ncbiSlot(undefined,100).then(()=>times.push(Date.now()))));
 times.sort((a,b)=>a-b);for(let i=1;i<times.length;i++)assert(times[i]-times[i-1]>=90,'paced: '+times.join(','));
 console.log('PASS search v2 NCBI pacing: refusals retried while online, offline ends the run, MeSH bounded, one shared pace');
})().catch(e=>{console.error(e);process.exit(1);});
