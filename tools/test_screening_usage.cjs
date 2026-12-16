'use strict';
// Model token use is summed per run from the server's per-record usage and shown beside the screening time and in the
// reports (user request, 2026-12-16). The per-record usage is not stored with each result. Synthetic.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../title-abstract-screening.html'),'utf8');
const part=(start,end)=>{const a=html.indexOf(start),b=html.indexOf(end,a);assert(a>=0&&b>a,start);return html.slice(a,b);};
const c={esc:s=>String(s),Date:{now:()=>0},document:{querySelectorAll:()=>[]},
  ensembleMethod:{roles:['gpt','deepseek','jev']},ensembleNames:{gpt:'GPT',deepseek:'DeepSeek',jev:'JEV'}};vm.createContext(c);
vm.runInContext(part('let ensembleRunClock=null;','function tickEnsembleRunClock(){'),c);
const main={runMs:60000};
const spent={gpt:{input:1500,cached:500,output:100},deepseek:{input:1400,cached:0,output:90},jev:{input:0,cached:0,output:0,calls:4},cost:0.01};
for(let i=0;i<1000;i++)c.ensembleAddUsage(main,spent);
assert.equal(main.usage.records,1000);assert.equal(main.usage.gpt.input,1500000);
assert.equal(c.ensembleRunTimingText('full',main),'Elapsed time · 1:00 · Tokens 2.90M in / 190.0k out · US$10.00');
c.ensembleAddUsage(main,{...spent,cost:null});
assert.match(c.ensembleRunTimingText('full',main),/\(1000 of 1001 records priced\)$/,'unpriced records are counted, not costed');
assert.match(c.ensembleUsageDetail(main.usage),/^GPT: 1501500 input \(500500 cached\), 100100 output; DeepSeek: /);
c.ensembleAddUsage(main,undefined);assert.equal(main.usage.records,1001,'a reply without usage (older server) changes nothing');
assert.equal(c.ensembleRunTimingText('full',{runMs:1000}),'Elapsed time · 0:01','no tokens shown before any are recorded');
assert(html.includes('const {usage,unread,...reply}=raw;'),'usage is taken out of the reply before the result is stored');
assert(html.includes("['Model tokens',ensembleUsageDetail(main.usage)"),'the Main screening report records the tokens');
assert(html.includes("setting('Model tokens',t=>ensembleUsageDetail(t.usage))"),'the validation report records the tokens');
console.log('PASS screening usage: tokens and cost summed per run, shown with the time and recorded in both reports');
