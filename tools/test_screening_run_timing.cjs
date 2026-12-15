'use strict';
// Pilot and Main screening show the model screening time like Eligibility criteria (user request, 2026-12-15):
// Working while a run is going, Elapsed time after it, summed over resumed runs. Synthetic.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../title-abstract-screening.html'),'utf8');
const part=(start,end)=>{const a=html.indexOf(start),b=html.indexOf(end,a);assert(a>=0&&b>a,start);return html.slice(a,b);};
const c={esc:s=>String(s),Date:{now:()=>c.clock},clock:100000,document:{querySelectorAll:()=>[]}};vm.createContext(c);
vm.runInContext(part('let ensembleRunClock=null;','function tickEnsembleRunClock(){'),c);
assert.equal(c.ensembleDuration(0),'0:00');assert.equal(c.ensembleDuration(65000),'1:05');assert.equal(c.ensembleDuration(3725000),'1:02:05');
const test={},main={runMs:90000};
assert.equal(c.ensembleRunTimingText('pilot',test),'','nothing shown before a run');
assert.equal(c.ensembleRunTimingText('full',main),'Elapsed time · 1:30');
vm.runInContext('ensembleRunClock={kind:"full",started:clock-15000,target:()=>globalThis.mainRef}',Object.assign(c,{mainRef:main}));
assert.equal(c.ensembleRunTimingText('full',main),'Working · 1:45','a resumed run adds to the saved total');
assert.equal(c.ensembleRunTimingText('pilot',test),'','another stage is not counted');
assert(html.includes("if(target)target[field]=(target[field]||0)+(Date.now()-clock.started);"),'each run is added to the saved total when it ends');
assert(html.includes("['Model screening time',main.runMs?ensembleDuration(main.runMs)"),'the Main screening report records the time');
assert(html.includes("setting('Model screening time',t=>t.runMs?ensembleDuration(t.runMs):'')"),'the validation report records the time');
console.log('PASS run timing: Working while running, Elapsed time after, summed over resumed runs, recorded in both reports');
