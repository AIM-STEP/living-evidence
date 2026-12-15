'use strict';
// A test set whose records or screening rules changed after it was drawn loses its run, AI results and human
// upload; the pilot panel must say why and what to do (user report, 2026-12-15). Synthetic, no network.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../title-abstract-screening.html'),'utf8');
const part=(start,end)=>{const a=html.indexOf(start),b=html.indexOf(end,a);assert(a>=0&&b>a,start);return html.slice(a,b);};
const c={source:{sourceSig:'records-1'},test:null,current:false,instructions:{protocol:{prompt:'Prompt v1',criteria:['Adults']}}};
c.ensembleState=()=>({test:c.test});c.ensembleCurrent=()=>c.current;c.ensembleInstructions=()=>c.instructions;
vm.createContext(c);vm.runInContext(part('function ensembleStaleReason()','function renderEnsemblePilot('),c);
assert.equal(c.ensembleStaleReason(),'','no test set, no notice');
c.test={sourceSig:'records-1',protocol:{prompt:'Prompt v1',criteria:['Adults']}};c.current=true;
assert.equal(c.ensembleStaleReason(),'','a current test set needs no notice');
c.current=false;c.instructions={protocol:{prompt:'Prompt v2',criteria:['Adults']}};
assert.match(c.ensembleStaleReason(),/^Screening prompt changed after this test set was drawn\. .*draw a new test set/);
c.instructions={protocol:{prompt:'Prompt v1',criteria:['Adults aged 65 or older']}};
assert.match(c.ensembleStaleReason(),/^Screening criteria changed/);
c.instructions={block:'Screening criteria changed. Review and save Screening prompt before screening.'};
assert.match(c.ensembleStaleReason(),/^Screening criteria changed\. Review and save Screening prompt before screening\. The current test set was drawn under the earlier version\./);
c.source.sourceSig='records-2';
assert.match(c.ensembleStaleReason(),/^The screening records changed/);
c.test.skipped=true;assert.equal(c.ensembleStaleReason(),'','a skipped pilot has no test set to explain');
assert(html.includes("ensemblePilotNotice(ensembleStatus.pilot||ensembleStaleReason()||"),'the notice is shown in the pilot panel');
console.log('PASS stale pilot round: records, prompt, criteria and blocked-prompt changes are explained with the way forward');
