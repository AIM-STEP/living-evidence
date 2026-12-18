// Search strategy (synthetic): proactive truncation (decision C, 2026-12-18). Variants merge to one stem; a stem
// confirmed to over-broaden (>3x) is held; when PubMed counts are unavailable the truncation is applied anyway and
// marked unconfirmed, rather than dropped. Guards applyTruncation in search-strategy.html.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const html=fs.readFileSync(require('node:path').join(__dirname,'../search-strategy.html'),'utf8');
const P=require('../app/search/pipeline.js'),B=require('../app/search/background.js');
const fill=html.slice(html.indexOf('/* Search strategy v2 (technical plan of 2026-12-15), steps 1 and 2.'),html.indexOf('// Deletes one search.'));

function ctxWith(esearch){return vm.createContext({window:{AIMSTEPSearchPipeline:P,AIMSTEPSearchSources:{esearch},AIMSTEPSearchBackground:B},
 lines:v=>String(v||'').split('\n').filter(Boolean),fingerprint:v=>JSON.stringify(v),now:()=>'',currentFramework:()=>'PICO',lastModel:null,DOMException,mwStatus(){},state:{},requestModelJSON:async()=>({})});}

(async()=>{
 // 1) Variants merge into one stem when counts confirm it is not too broad.
 let ctx=ctxWith(async term=>({count:/exercis\*/.test(term)?1200:900,ids:[]}));vm.runInContext(fill,ctx);
 let r=await ctx.applyTruncation([{term:'exercise',relation:'synonym'},{term:'exercises',relation:'synonym'},{term:'exercising',relation:'synonym'}],['exercise','exercises','exercising'],new AbortController().signal);
 assert.equal(JSON.stringify(r.words),JSON.stringify(['exercis*']),'variants merge into one truncated stem');
 assert.equal(r.applied[0].confirmed,true,'merge is confirmed against PubMed');

 // 2) A stem confirmed to find more than 3x the records it replaces is held, not applied.
 ctx=ctxWith(async term=>({count:/arthritis\*/.test(term)?5000:1000,ids:[]}));vm.runInContext(fill,ctx);
 r=await ctx.applyTruncation([{term:'arthritis',relation:'source_wording'}],['arthritis'],new AbortController().signal);
 assert.equal(JSON.stringify(r.words),JSON.stringify(['arthritis']),'an over-broad truncation is not applied');
 assert.equal(r.held.length,1,'the over-broad truncation is held and named');

 // 3) PubMed unavailable: truncate anyway, marked unconfirmed (decision C) rather than dropped.
 ctx=ctxWith(async()=>{throw new Error('PubMed unreachable')});vm.runInContext(fill,ctx);
 r=await ctx.applyTruncation([{term:'training',relation:'synonym'},{term:'trainings',relation:'synonym'}],['training','trainings'],new AbortController().signal);
 assert.equal(JSON.stringify(r.words),JSON.stringify(['training*']),'truncation is applied when counts are unavailable');
 assert.equal(r.applied[0].confirmed,false,'the unconfirmed truncation is flagged for verification');
 assert.equal(r.held.length,0,'nothing is dropped when counts are unavailable');

 console.log('PASS: proactive truncation merges variants, holds over-broad stems, and applies unconfirmed when PubMed is unavailable');
})().catch(e=>{console.error(e);process.exitCode=1});
