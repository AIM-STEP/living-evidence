// The English/中文 criteria switch is offered in every case (user decision, 2026-12-18): a non-English machine-run
// input language keeps its own target; English input and manual entry (no machineRun) fall back to Chinese, so the
// translation plan is never suppressed just because the criteria are in English. Guards criteriaTargetLanguage.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const html=fs.readFileSync(require('node:path').join(__dirname,'../eligibility.html'),'utf8');
const i=html.indexOf('function criteriaTargetLanguage(){'),j=html.indexOf('function criteriaTranslationPlan(',i);
assert(i>=0&&j>i,'criteriaTargetLanguage is present');
const code=html.slice(i,j);
const ctx=vm.createContext({state:{}});
vm.runInContext(code,ctx);

// 1) Non-English machine-run input language keeps its own target (the localized copy is that language).
ctx.state.machineRun={inputLanguage:'zh-Hans'};
assert.equal(ctx.criteriaTargetLanguage(),'zh-Hans','Chinese input stays Chinese');
ctx.state.machineRun={inputLanguage:'fr'};
assert.equal(ctx.criteriaTargetLanguage(),'fr','French input stays French');

// 2) English input falls back to Chinese so the switch is still offered.
ctx.state.machineRun={inputLanguage:'en'};
assert.equal(ctx.criteriaTargetLanguage(),'zh-Hans','English input targets Chinese');
ctx.state.machineRun={inputLanguage:'en-US'};
assert.equal(ctx.criteriaTargetLanguage(),'zh-Hans','English (regional) input targets Chinese');

// 3) Manual entry has no machineRun: still targets Chinese.
ctx.state.machineRun=null;
assert.equal(ctx.criteriaTargetLanguage(),'zh-Hans','manual criteria target Chinese');
ctx.state={};
assert.equal(ctx.criteriaTargetLanguage(),'zh-Hans','no run at all targets Chinese');

console.log('PASS: criteria translation target is offered in every case (non-English kept, English/manual fall back to Chinese)');
