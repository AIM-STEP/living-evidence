// The decision rule for readings saved by the earlier single-model screening, still used to show those results.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../title-abstract-screening.html'),'utf8');
const context=vm.createContext({structuredClone,source:{criteria:{rows:[{title:'Population'}]}},activeScreeningCriteria:()=>context.source.criteria,text:(s,n)=>String(s??'').slice(0,n)});
vm.runInContext(html.slice(html.indexOf('const squash='),html.indexOf('function exclusionReasonField(')),context);
const value={decision:'exclude',criteria:[{dimension:'Population',judgment:'not met',quote:'Children only.',probabilities:{met:0,not_met:1,unclear:0}}]};
context.value=value;context.record={title:'Trial',abstract:'Children only.'};
assert.equal(vm.runInContext('pilotDecision(value,record).decision',context),'no');
context.record.abstract='';assert.equal(vm.runInContext('pilotDecision(value,record).decision',context),'maybe');
context.record.abstract='Adults only.';assert.equal(vm.runInContext('pilotDecision(value,record).decision',context),'maybe');
context.record.title='Children only.';context.record.abstract='';assert.equal(vm.runInContext('pilotDecision(value,record).decision',context),'no');
console.log('PASS: explicit title evidence suffices; absent or unsupported evidence cannot exclude');
