'use strict';
// Pilot screening needs saved Screening criteria or a saved Screening prompt; either one is enough.
const assert=require('assert'),fs=require('fs'),path=require('path'),vm=require('vm');
const html=fs.readFileSync(path.join(__dirname,'..','title-abstract-screening.html'),'utf8');
const start=html.indexOf('const ENSEMBLE_CRITERIA_ONLY_PROMPT'),end=html.indexOf('function ensembleProtocol()');
assert(start>0&&end>start);
const context={criteria:null,prompt:null};
vm.createContext(context);
vm.runInContext('ensembleCriteria=()=>criteria;currentScreeningPrompt=()=>prompt;'+html.slice(start,end),context);
const run=()=>vm.runInContext('ensembleInstructions()',context);
const rows={question:'Q',criteria:[{dimension:'Population',inclusionRule:'Adults',exclusionRule:'Children'}]};
const saved={text:'Synthetic prompt text',hash:'h1',current:true};

assert.match(run().block,/Save Screening criteria or a Screening prompt/,'Neither saved: blocked');

context.criteria=rows;
let r=run();
assert(!r.block,'Criteria alone are enough');
assert.equal(r.protocol.criteria.length,1);assert.equal(r.protocol.promptHash,null);
assert.match(r.protocol.prompt,/eligibility criteria below/,'Criteria alone get a fixed instruction for the model service');

context.criteria=null;context.prompt={...saved,current:false};
r=run();
assert(!r.block,'A prompt alone is enough, even though it is not tied to criteria');
assert.equal(r.protocol.prompt,'Synthetic prompt text');
assert.deepEqual(r.protocol.criteria.map(c=>c.dimension),['Screening prompt'],'A prompt alone becomes the single checked criterion');

context.criteria={question:'',criteria:[]};
assert(!run().block,'Empty saved criteria with a prompt still run on the prompt');

context.criteria=rows;context.prompt={...saved,current:true};
r=run();
assert.equal(r.protocol.prompt,'Synthetic prompt text');assert.equal(r.protocol.criteria[0].dimension,'Population','Both saved: both are used');

context.prompt={...saved,current:false};
assert.match(run().block,/Review and save Screening prompt/,'A prompt saved for older criteria is not silently ignored');
console.log('PASS pilot screening runs on Screening criteria or a Screening prompt; either one is enough');
