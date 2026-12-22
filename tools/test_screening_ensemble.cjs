'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const method=require('../app/screening-ensemble.js');
const prompt=require('../app/screening-prompt.js');
const stages=require('../app/screening-stages.js');
const calibration=require('../app/screening-calibration.js');

const protocol={prompt:'Synthetic prompt',criteria:[{dimension:'Population'}]};
const quote='All participants were children.';
const records=Array.from({length:280},(_,i)=>({uid:'r'+i,title:'Synthetic record '+i,abstract:quote,
  year:'2026',authors:[],dedup:{memberIds:[]}}));
const models={gpt:'gpt-pinned',deepseek:'deepseek-pinned',jev:'jev-pinned'};
function readings(a,b,c){
  return {gpt:{decision:a,reason:quote,model:models.gpt},deepseek:{decision:b,reason:quote,model:models.deepseek},
    jev:{decision:c,independent:'no',checks:{gpt:'supported',deepseek:'supported'},model:models.jev,
      criteria:[{dimension:'Population',type:'direct_no',quote}]}};
}
const routes={include:0,human:0,exclude:0};
for(const a of method.decisions)for(const b of method.decisions)for(const c of method.decisions){
  routes[method.assess(readings(a,b,c),records[0],protocol.criteria).route]++;
}
assert.deepEqual(routes,{include:11,human:15,exclude:1});
for(const modify of [r=>{r.jev.independent='maybe';},r=>{r.jev.checks.deepseek='error';},
  r=>{r.jev.criteria[0].quote='Fabricated quote';},r=>{r.jev.criteria[0].type='inferred_no';},
  r=>{r.deepseek.invalid=true;}]){
  const r=readings('no','no','no');modify(r);
  assert.equal(method.assess(r,records[0],protocol.criteria).route,'human');
}
assert.equal(method.assess(readings('no','no','no'),{title:quote,abstract:''},protocol.criteria).route,'human');
assert.equal(method.plannedTestSize(93,5),1860);
assert.equal(method.plannedTestSize(93,2),4650);
assert.equal(method.plannedTestSize(59,3),1967);
assert.equal(method.plannedTestSize(93,0),null);
assert(method.exactLower(59,59)>=.95&&method.exactLower(58,58)<.95);
assert.equal(method.finiteEligibleTarget(Infinity),59,'A very large library needs the binomial 59');
assert.equal(method.finiteEligibleTarget(16000),59);
assert.equal(method.finiteEligibleTarget(400),52);
assert.equal(method.finiteEligibleTarget(40),25);
assert.equal(method.finiteEligibleTarget(10),10,'A tiny library must be screened in full');
for(const E of [10,40,160,400,1600]){
  const n=method.finiteEligibleTarget(E);
  assert(method.finiteLower(n,n,E)>=.95&&method.finiteLower(n-1,n-1,E)<.95,'Target and pass bound agree at E='+E);
}
assert(method.exactLower(92,93)>=.95&&method.exactLower(91,92)<.95);
const example=method.recallAudit(1000,100);
assert.equal(example.minimum,6);
assert(method.auditProbability(example.N,example.minimum,example.required)<=.05);
assert(method.auditProbability(example.N,example.minimum,example.required-1)>.05);
assert(method.recallAudit(40,10).manual);

const html=fs.readFileSync(path.join(__dirname,'../title-abstract-screening.html'),'utf8');
const elements=new Map();
function el(id){
  if(!elements.has(id))elements.set(id,{value:'',innerHTML:'',textContent:'',hidden:id==='ensemble-size-form'||id==='ensemble-test-download',dataset:{},style:{},handlers:{},attributes:{},
    setAttribute(key,value){this.attributes[key]=value;},removeAttribute(key){delete this[key];delete this.attributes[key];},classList:{toggle(){}},closest(){return this},focus(){this.focused=true;},click(){this.clicked=true;},
    addEventListener(type,handler){this.handlers[type]=handler;},querySelector(selector){
      if(selector==='.sr-only')return {};
      if(selector==='form'&&this.innerHTML.includes('<form'))return {};
      if(selector==='button[type="submit"]')return {};
      return null;
    }});
  return elements.get(id);
}
const context={console,URL,URLSearchParams,TextEncoder,Blob,AbortController,DOMException,structuredClone,performance,
  crypto:{getRandomValues(array){array[0]=77;return array}},document:{getElementById:el,addEventListener(){},querySelectorAll(){return []}},
  window:{addEventListener(){},AIMSTEPProjectAccess:{run:fn=>fn()}},location:{href:'http://localhost/title-abstract-screening.html',search:'',hostname:'localhost'},
  localStorage:{getItem(){return null}},sessionStorage:{getItem(){return null}},setInterval(){},clearInterval(){},setTimeout,clearTimeout,
  AIMScreeningCriteriaDialog:()=>({}),AimstepScreeningEnsemble:method,AimstepScreeningPrompt:prompt,
  AimstepScreeningStages:stages,AimstepCalibration:calibration,confirm:()=>true};
const code=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(script=>script.includes('function defaults()'));
vm.runInNewContext(code.replace(/\ninit\(\);/, `
  globalThis.workflow={setup(records,protocol,api){
    workspace=defaults();source={records,sourceSig:'test-source',criteriaSig:'test-criteria',runs:[]};
    workspace.sourceSig=source.sourceSig;workspace.criteriaSig=source.criteriaSig;
    for(const record of records)recordById.set(record.uid,record);
    let modelReady=true;
    ensembleProtocol=()=>modelReady?protocol:null;
    ensembleInstructions=()=>modelReady?{protocol}:{block:'Save Screening criteria or a Screening prompt before screening.'};
    ensembleCriteria=()=>modelReady?{question:'',criteria:protocol.criteria}:null;
    readySource=()=>modelReady;save=async()=>{};publishSummary=()=>{};
    render=renderEnsemble;updateExportCount=()=>{};findTypesafeBackend=async()=>'/mock';
    typesafeRequest=api;ensembleRetryMs=1;
    this.allowModels=allowed=>{modelReady=allowed;};
    this.useRecords=available=>{source.records=available?records:[];};
    this.startRefresh=()=>{refreshPromise=Promise.resolve().then(()=>{refreshPromise=null;});};
    this.stallRefresh=()=>{refreshPromise=new Promise(()=>{});};// a background resync that never settles
    this.setBusy=value=>{busy=value;};
    this.currentBusy=()=>busy;
    this.synthesis=()=>workspace.screeningSynthesis;
    this.ensembleUnclearCursor=()=>ensembleUnclearCursor;
    this.setNotes=text=>{workspace.screeningNotes={text,updatedAt:new Date().toISOString()};};
    this.stubPrompt=saveFn=>{let text=protocol.prompt,n=1;currentScreeningPrompt=()=>({current:true,text,hash:'h'+n});
      ensembleProtocol=()=>({...protocol,prompt:text,promptHash:'h'+n});
      toast=()=>{};screeningPromptContext=()=>({signatures:{}});saveScreeningPrompt=async draft=>{saveFn(draft);text=draft.text;n++;};};
  },registerEnsemble,ensembleRequestedSize,ensembleReportSheets,showEnsembleMetric,ensembleMetrics,screeningNotesText,renderPilotDocumentLock,ensembleLegacyNotesText,ensembleState,ensembleTestSetFile,ensembleReferenceEntries,ensembleAction,ensembleAudit,ensembleTestReport,ensembleCurrent,importEnsembleReference,ensemblePassConditions,ensembleMainSheets,ensembleExclusionCheckSheets,ensembleExclusionCheckFile,ensembleExclusionSample,ensembleUnclearType,ensembleAiResultSheets,ensembleRoundHasErrors,ensembleUnclearIds,ensembleNotExcludedReasons,
    restoreLegacyResults(id){
      screeningStagesReady=()=>true;
      workspace.pilot.rounds=[{ids:[id]}];
      workspace.full.human[id]={decision:'yes'};
    },
    finalDecision,summary,selectedExportRecords,renderEnsemble,changeSource(){source.sourceSig='new-source';}};
`),context);
const w=context.workflow;
const mainProtocols=[];let requests=0,main=false,pilotProgress='',dropped=0,serverErrors=0,rejecting=false,rejectTitle=null,stopAt=0,lockedDuringRun=null;const documentButtons=['open-criteria','open-screening-criteria','open-screening-prompt','open-screening-notes'];const analysisRequests=[];let condenseRequests=0,lastProtocol=null;
w.setup(records,protocol,async (_base,request)=>{
  if(request.action==='screening-ensemble-config')return {version:method.version,models};
  if(request.action==='screening-pilot-analysis'){analysisRequests.push(request.report);return {model:'gpt-6.2-astra',summary:'Synthetic summary of the failed pilot.',
    causes:[{cause:'Missing information treated as a reason to exclude',records:2,examples:[3,7]}],recommendations:[{target:'prompt',change:'Do not exclude when the abstract does not report the design.'}],possible_reference_errors:[5]};}
  if(dropped){dropped--;throw Object.assign(new Error('The online AI service is unavailable.'),{retryable:true});}
  if(serverErrors){serverErrors--;throw Object.assign(new Error('TypeSafe returned HTTP 503. Try again later.'),{retryable:true,status:502});}
  if(rejecting&&request.record){rejectTitle??=request.record.title;if(request.record.title===rejectTitle)throw Object.assign(new Error('Invalid TypeSafe input or response.'),{retryable:false,status:400});}
  if(stopAt&&requests===stopAt){stopAt=0;throw Object.assign(new Error('Synthetic service outage.'),{fatal:true});}
  requests++;
  if(requests===1){pilotProgress=el('ensemble-pilot-results').innerHTML;w.renderPilotDocumentLock();lockedDuringRun=documentButtons.map(id=>[el(id).disabled,el(id).title]);}
  if(!main)return readings('maybe','maybe','maybe');
  mainProtocols.push(request.protocol);
  return Number(request.record.title.split(' ').at(-1))>=220?readings('no','no','no'):readings('yes','yes','yes');
});
el('ensemble-size-prevalence').value='100';
(async()=>{
  const calculator=el('ensemble-size-form'),answer=el('ensemble-size-result'),link=el('ensemble-test-download');
  const run=el('ensemble-run-pilot');
  const runPilot=()=>el('pilot-body').handlers.click({target:run});
  assert.match(html,/id="ensemble-reference-file"[^>]*>\s*<\/div>\s*<div id="ensemble-pilot-content">\s*<div class="pilot-run-row"><button[^>]+id="ensemble-run-pilot"[^>]*>Run pilot screening<\/button>/,'The run button sits directly below the Total available records row');
  assert(!html.includes('data-ensemble="round-'));
  assert(!html.includes('ensemble-size-formula'));
  assert(!html.includes('Calculate and draw'));
  const form=html.match(/<form[^>]+id="ensemble-size-form"[\s\S]*?<\/form>/)[0];
  assert.equal([...form.matchAll(/type="submit"/g)].length,1);
  assert(!form.includes('ensemble-size-target'));
  assert.match(form,/<input id="ensemble-size-prevalence" type="hidden" value="8">/,'The eligible proportion is a hidden 8% setting');
  assert(!form.includes('Estimated eligible proportion'),'The eligible proportion is not shown');
  assert.match(form,/id="ensemble-size-mode-calculated"[\s\S]*id="ensemble-size-total"[\s\S]*id="ensemble-calculate"[\s\S]*id="ensemble-size-mode-entered"[\s\S]*id="ensemble-size-custom"/,'Calculate follows Calculated size; Records to screen follows Enter size');
  assert.match(form,/id="ensemble-size-actions"[\s\S]*id="ensemble-test-download"[\s\S]*id="ensemble-reference-import"/,'Download and upload move together to the chosen option');
  const belowTestSet=form.slice(form.indexOf('</div>',form.indexOf('id="ensemble-reference-file"')));
  assert.match(form,/data-test-export="ris"[\s\S]*data-test-export="rayyan"/,'The download offers screening-tool formats');
  assert.match(form,/accept="[^"]*\.ris/,'The upload accepts RIS');
  assert.doesNotMatch(belowTestSet,/<input|<details|<label/,'Nothing but the status line sits below the Test set row');
  assert.match(html,/id="ensemble-run-pilot"[^>]*>Run pilot screening<\/button><span[^>]+id="ensemble-ai-summary"[^>]*><\/span><span[^>]+id="ensemble-pilot-timing"[^>]*><\/span><\/div>\s*<div id="ensemble-pilot-results"/,'Test results sit below the run button');
  const results=el('ensemble-pilot-results');
  assert.equal(calculator.hidden,false);
  assert.equal(link.hidden,true);
  w.restoreLegacyResults('r0');
  w.renderEnsemble();
  assert.equal(run.disabled,true,'The run button is shown but waits for a drawn test set');
  assert.equal(el('legacy-full').hidden,false);
  assert.equal(w.summary().yes,1,'A legacy Main decision is still in the project summary');
  w.useRecords(false);
  w.allowModels(false);
  el('ensemble-size-total').value='3000';
  el('ensemble-size-prevalence').value='5';
  w.setBusy('pilot');
  await calculator.handlers.submit({preventDefault(){}});
  assert.equal(answer.textContent,'Another task is still running. Try again when it finishes.','Calculate never fails silently');
  w.setBusy('');
  // Clicking into the page starts a background record resync; Calculate waits for it.
  w.startRefresh();
  await calculator.handlers.submit({preventDefault(){}});
  assert.equal(answer.textContent,'Required test set: 920 records.','3,000 records at 5% hold about 150 eligible; 46 are needed');
  assert.equal(link.hidden,false,'Download appears after Calculate');
  assert.equal(link.disabled,true,'Download waits for imported records');
  assert.equal(el('ensemble-reference-import').hidden,true,'Upload waits for a finished pilot run');
  el('ensemble-size-total').value='1000';
  await calculator.handlers.submit({preventDefault(){}});
  assert.equal(answer.textContent,'Required test set: 620 records.','A smaller library needs fewer eligible records (31 of about 50)');
  el('ensemble-size-total').value='2000';el('ensemble-size-prevalence').value='1';
  await calculator.handlers.submit({preventDefault(){}});
  assert.doesNotMatch(answer.textContent,/9,300/,'The test set never exceeds the pool');
  assert.equal(answer.textContent,'Required test set: 1,600 records.','About 20 eligible records: 16 are needed');
  el('ensemble-size-prevalence').value='5';
  calculator.handlers.input();
  assert.equal(answer.textContent,'');
  assert.equal(requests,0);
  w.useRecords(true);
  el('ensemble-size-prevalence').value='100';
  await calculator.handlers.submit({preventDefault(){}});
  const test=w.ensembleState().test;
  assert.equal(test.eligibleTarget,50,'280 records at 100% hold 280 eligible; 50 are needed');
  assert.equal(test.libraryTotal,280);
  assert.equal(test.ids.length,50);
  assert.equal(requests,0,'Drawing does not call the model service');
  assert.equal(test.models,null);
  assert.equal(test.protocol,null);
  assert.equal(w.summary().yes,1,'Drawing a new test keeps the legacy Main results available');
  assert.equal(run.disabled,false);
  assert.equal(results.hidden,true,'Nothing shows below the run button until pilot screening starts');
  assert.equal(run.textContent,'Run pilot screening');
  assert.equal(link.hidden,false);
  const upload=el('ensemble-reference-import'),fileInput=el('ensemble-reference-file');
  assert.equal(upload.hidden,true,'Upload appears only after pilot screening has run');
  upload.handlers.click();
  assert.equal(fileInput.clicked,true);
  assert.equal(link.disabled,false);
  assert.match(w.ensembleTestSetFile(test,'csv').name,/^pilot-test-set-.*\.csv$/);
  const csv=w.ensembleTestSetFile(test,'csv').text.replace(/^\uFEFF/,'');
  await calculator.handlers.submit({preventDefault(){}});
  assert.equal(w.ensembleState().test,test,'Recalculating keeps the existing sample');
  const [header,...rows]=csv.trimEnd().split('\r\n');
  assert.match(header,/reviewer_1.*reviewer_2.*gold_standard/);
  assert.equal(rows.length,50);
  assert(!csv.includes('model assessments'));
  const fill=(row,decision)=>row.replace(',"","","",',',"Include","Exclude","'+decision+'",');
  const completed=rows.map(row=>fill(row,'Include'));
  await assert.rejects(w.importEnsembleReference([header,fill(rows[0],''),...completed.slice(1)].join('\r\n')),/agreed gold-standard decision/);
  assert.equal(Object.keys(test.gold).length,0,'an invalid file saves nothing');
  // A file without one record saves the others; the full file then completes the gold standard.
  await w.importEnsembleReference([header,...completed.slice(1)].join('\r\n'));
  assert.equal(Object.keys(test.gold).length,49);
  assert.equal(run.textContent,'Run pilot screening');
  const referenceCsv=[header,...completed].join('\r\n');
  fileInput.files=[{text:async()=>referenceCsv}];
  await fileInput.handlers.change();
  assert.equal(Object.keys(test.gold).length,50);
  assert.equal(test.votes.a[test.ids[0]],'yes');
  assert.equal(test.votes.b[test.ids[0]],'no');
  assert.equal(test.gold[test.ids[0]],'yes');
  assert.equal(upload.disabled,false,'Human results can be uploaded again');
  assert.equal(upload.textContent,'Upload human screening results again');
  await runPilot();
  assert.equal(requests,0,'Gold can be uploaded before the prompt is configured');
  assert.match(el('ensemble-pilot-status').textContent,/Save Screening criteria or a Screening prompt/);
  assert.equal(results.hidden,true,'An uploaded gold standard alone shows nothing below the run button');
  w.allowModels(true);
  await w.ensembleAction('main');
  assert.equal(requests,0,'Main screening requires a passing pilot');
  // A dropped connection is retried; an outage pauses the run, and uploaded human results are reported meanwhile.
  dropped=2;stopAt=20;
  await runPilot();
  assert.equal(dropped,0,'Dropped connections are retried');
  assert.equal(run.textContent,'Resume pilot screening');
  assert.equal(results.hidden,true,'A paused run shows nothing below the run button');
  assert(!/paused|Human screening results uploaded ·/.test(results.innerHTML),'No paused or upload messages');
  // Server errors are retried for as long as they last; a record whose input is rejected is left for a later run
  // while the others are screened (user report, 2026-12-16: runs stopped by themselves).
  serverErrors=7;rejecting=true;
  await runPilot();
  assert.equal(serverErrors,0,'Server errors beyond the old two retries no longer stop the run');
  assert.equal(requests,49,'Every other record is screened');
  const refused=w.ensembleState().test.ids.find(id=>records.find(r=>r.uid===id)?.title===rejectTitle),unread=w.ensembleState().test.results[refused];
  assert.equal(unread.route,'human','A record the models cannot read goes to Unclear instead of stopping or stalling the run');
  assert.deepEqual(unread.invalid,['gpt','deepseek','jev']);assert.match(unread.raw.gpt.reason,/^Not screened by the models: Invalid TypeSafe input or response\./);
  assert.equal(el('ensemble-pilot-status').textContent,'','No error once every record has a result');
  // Cleared, it is screened normally by the next run.
  rejecting=false;delete w.ensembleState().test.results[refused];
  await runPilot();
  assert.equal(requests,50);
  assert.equal(upload.hidden,false,'Upload appears once the test set has been screened');
  assert.match(pilotProgress,/Screening the test set · 0 \/ 50 records<\/p><progress max="50" value="0">/,'Running shows test-set progress');
  assert(lockedDuringRun.every(([disabled,title])=>disabled&&title==='Locked while screening is running.'),'The four pilot documents are locked while screening runs');
  w.renderPilotDocumentLock();
  assert(['open-criteria','open-screening-notes'].every(id=>!el(id).disabled&&el(id).title===''),'They unlock when the run ends');
  assert.equal(run.textContent,'Pilot screening complete');
  const savedGold=test.gold;
  test.gold={};w.renderEnsemble();
  assert(!/Waiting for the human screening results/.test(results.innerHTML),'The wait for human results is not described');
  assert.match(el('ensemble-ai-summary').textContent,/^\d+ included · \d+ excluded · \d+ unclear$/,'The AI decisions are counted beside Pilot screening complete');
  assert.equal(el('ensemble-ai-summary').hidden,false);
  assert(!results.innerHTML.includes('verdict'),'No result before the gold standard is checked');
  assert.equal(el('ensemble-ai-results').hidden,false,'The AI results can be downloaded before the human results are uploaded');
  assert(!results.innerHTML.includes('ai-results'),'The button sits beside Download test set, not under the results');
  assert.match(html,/id="ensemble-test-download"[\s\S]*?id="ensemble-ai-results"[\s\S]*?id="ensemble-reference-import"/,'Download test set, then AI results, then Upload');
  const aiSheets=w.ensembleAiResultSheets(test);
  assert.equal(JSON.stringify(aiSheets.map(x=>x.name)),JSON.stringify(['Summary','AI results']));
  assert.equal(aiSheets[1].rows.length,51,'One row per test record');assert.equal(aiSheets[1].rows[0][0],'Record ID');
  assert(aiSheets[1].rows.slice(1).every(row=>['Include','Unclear','Exclude'].includes(row[4])),'Each record has the AI decision');
  test.gold=savedGold;w.renderEnsemble();
  assert.match(el("ensemble-overall").innerHTML,/class="verdict pass">Passed\. Main screening is open\./);
  assert.match(el('ensemble-pilot-results').innerHTML,/Test set · round \d+ \(optional\)[\s\S]*data-ensemble="next-round"/,'A passed round can still be followed by another before Main screening starts');
  assert.match(el("ensemble-overall").innerHTML,/One-sided 95% lower bound<\/span><small class="metric-target">Target ≥ 95% · met<\/small>/);
  assert.match(el("ensemble-overall").innerHTML,/Target: 95% upper bound ≤ 5% · met/);assert.match(el("ensemble-overall").innerHTML,/No preset target · higher is better \(max 1\)/);
  assert.match(el("ensemble-overall").innerHTML,/Specificity \(ineligible records excluded\)/);assert(el("ensemble-overall").innerHTML.includes('Workload saved vs double screening'),'Workload saved is shown with the evidence loss rate');assert(!/<span>Accuracy<\/span>/.test(el("ensemble-overall").innerHTML),'Accuracy is reference only and stays in the report');
  assert.equal((el("ensemble-overall").innerHTML.match(/data-ensemble-metric=/g)||[]).length,8,'Eight result tiles, each opening how it is calculated');
  assert.equal(JSON.stringify([...el("ensemble-overall").innerHTML.matchAll(/data-ensemble-metric="(\w+)" class="key-metric"/g)].map(m=>m[1])),JSON.stringify(['sensitivity','lower']),'Only sensitivity and the lower bound are highlighted');
  el('ensemble-metric-dialog').showModal=function(){this.open=true;};
  for(const key of ['sensitivity','lower','missed','specificity','workload','mcc','fnr','weighted']){
    w.showEnsembleMetric(key);
    assert(el('ensemble-metric-dialog').open,key+' opens its calculation');el('ensemble-metric-dialog').open=false;
    assert(!/undefined|NaN/.test(el('ensemble-metric-body').innerHTML),key+' shows no undefined values');
  }
  w.showEnsembleMetric('sensitivity');assert.match(el('ensemble-metric-body').innerHTML,/50 ÷ \(50 \+ 0\) = 100\.00%/);
  w.showEnsembleMetric('fnr');assert.match(el('ensemble-metric-body').innerHTML,/0 ÷ \(50 \+ 0\) = 0\.00%/);
  w.showEnsembleMetric('weighted');assert.match(el('ensemble-metric-body').innerHTML,/FN′ = 10 × 0 = 0/);
  // The validation report is an Excel workbook with the verdict, every record, misses, models and settings.
  const sheets=w.ensembleReportSheets(test,w.ensembleTestReport(test));
  assert.equal(JSON.stringify(sheets.map(s=>s.name)),JSON.stringify(['Summary','Rounds','Records','Missed','Models','Registration']));
  assert.equal(sheets[0].rows[1][1],'Passed');
  assert.equal(sheets[1].rows.length,2,'One row per round');
  assert.equal(sheets[2].rows.length,51,'One row per test record');
  assert.equal(JSON.stringify(sheets[2].rows[0].slice(0,4)),JSON.stringify(['Record ID','Title','Year','DOI']),'Record ID is the first column');
  assert.equal(sheets[2].rows[1][4],'Include');assert.equal(sheets[2].rows[1][19],'Eligible, kept');assert.equal(sheets[2].rows[1][7],'Uploaded file','the source of each human decision is named');
  // Each row's Record ID is the uploaded file's first-column ID for that same record.
  for(const [i,id] of test.ids.entries()){
    const row=sheets[2].rows[i+1],own=test.referenceOriginal?.ids?.[id]||id;
    assert.equal(row[0],own,'Record ID belongs to the record on its row');assert.equal(row[1],records.find(r=>r.uid===id).title,'Title of the same record');
  }
  assert.equal(sheets[3].rows[1][1],'No eligible record was missed.');
  assert.equal(sheets[4].rows.length,4,'One row per model');
  const xlsx=require('../app/extraction-results.js').workbook(sheets);
  assert.equal(String.fromCharCode(xlsx[0],xlsx[1]),'PK','A valid Excel (zip) file');
  assert.match(el("ensemble-overall").innerHTML,/Sensitivity \(95% CI /);
  assert.match(el("ensemble-overall").innerHTML,/0 \/ 50/);
  assert.match(results.innerHTML,/data-ensemble="report"/);
  assert.equal(run.disabled,true);
  assert.equal(test.models.jev,models.jev);
  assert.equal(test.protocol.prompt,protocol.prompt);
  const report=w.ensembleTestReport(test);
  assert.equal(report.workloadSaved,.5);
  assert.equal(report.replay.n,0);
  assert(report.passed);
  const oneMiss=structuredClone(test);
  oneMiss.results[test.ids[0]]=method.assess(readings('no','no','no'),records[0],protocol.criteria);
  assert.equal(method.report(oneMiss,new Map()).passed,false,'With 50 of 280 eligible records a single miss fails the 95% bound');
  main=true;
  // Main screening uses the prompt, criteria and Screening notes registered with the pilot, even when the
  // notes are edited after the pilot (user rule, 2026-12-14).
  const registered=JSON.stringify(test.protocol);
  w.setNotes('Notes written after the pilot passed');
  await w.ensembleAction('main');
  assert.equal(w.summary().yes,220);
  assert(mainProtocols.length&&mainProtocols.every(p=>JSON.stringify(p)===registered),'Every Main request carries the pilot protocol and notes');
  assert(!mainProtocols.some(p=>/after the pilot passed/.test(p.notes||'')),'Later notes are not used');
  assert.equal(el('legacy-full').hidden,true,'Starting the new Main run activates the new results');

  await w.ensembleAction('repeat');
  assert.equal(w.ensembleTestReport(test).replay.n,5,'The stability check reruns 10% of the 50-record test set');
  assert(w.ensembleTestReport(test).passed);
  assert.equal(w.summary().no,60,'Automatic exclusions are final without waiting for the exclusion audit');
  assert.equal(w.ensembleAudit().conclusion,'sampling');
  w.renderEnsemble();
  assert.doesNotMatch(el('ensemble-main').innerHTML,/Exclusion audit|Random exclusion audit|awaiting human review/,'The audit and its queue are not shown');
  el('export-option').value='exclude';
  assert.equal(w.selectedExportRecords().length,60);
  const beforeAudit=structuredClone(w.ensembleState().main);
  const audit=w.ensembleAudit();
  for(const id of audit.order.slice(0,audit.required)){
    el('ensemble-human-reason').value='Population excluded by the human reviewer.';
    await w.ensembleAction('audit-no',id);
  }
  assert.equal(w.ensembleAudit().conclusion,'passed');
  assert(w.summary().completed);
  assert.equal(w.selectedExportRecords().length,60);
  w.ensembleState().main=beforeAudit;
  w.renderEnsemble();
  const audited=w.ensembleAudit().order[0];
  assert(!el('ensemble-main').innerHTML.includes('Model decisions and evidence'));
  await w.ensembleAction('audit-maybe',audited);
  assert.equal(w.ensembleAudit().conclusion,'stopped-on-miss');
  assert.equal(w.finalDecision(audited),'yes');
  assert.equal(w.summary().humanCheck,59);
  for(const id of Object.keys(w.ensembleState().main.results).filter(id=>id!==audited&&w.ensembleState().main.results[id].route==='exclude')){
    el('ensemble-human-reason').value='Population excluded by the human reviewer.';
    await w.ensembleAction('human-no',id);
  }
  assert(w.summary().completed);
  assert.equal(w.selectedExportRecords().length,59);
  const archivedMain=w.ensembleState().main;
  await calculator.handlers.submit({preventDefault(){}});
  const second=w.ensembleState().test;
  assert.equal(second.ids.length,50);
  assert(second.ids.every(id=>!test.ids.includes(id)));
  assert.equal(w.ensembleState().archives[0].test,test);
  assert.equal(w.ensembleState().archives[0].main,archivedMain);
  assert.equal(run.textContent,'Run pilot screening');
  assert.doesNotMatch(el('ensemble-main').innerHTML,/Start main screening/);
  assert.equal(w.summary().yes,0,'A later modern round does not reactivate older legacy results');
  const [secondHeader,...secondRows]=w.ensembleTestSetFile(second,'csv').text.replace(/^\uFEFF/,'').trimEnd().split('\r\n');
  await w.importEnsembleReference([secondHeader,...secondRows.map(row=>fill(row,'Include'))].join('\r\n'));
  assert.equal(w.ensembleTestReport(second),null);
  assert.equal(run.textContent,'Run pilot screening');
  main=false;
  await runPilot();
  assert(w.ensembleTestReport(second).passed);
  w.changeSource();
  assert(!w.ensembleCurrent());
  w.renderEnsemble();
  assert.equal(link.disabled,true);
  assert.equal(w.selectedExportRecords().length,0);
  w.setup(records.slice(0,10),protocol,async()=>{throw new Error('The downloader must work offline.');});
  w.allowModels(false);
  el('ensemble-size-total').value='10';
  await calculator.handlers.submit({preventDefault(){}});
  assert.equal(w.ensembleState().test.ids.length,10);
  assert.equal(answer.textContent,'Required test set: 10 records.','A 10-record library is screened in full');
  assert.match(el('ensemble-size-drawn').textContent,/10/);
  assert.equal(el('ensemble-pilot-status').hidden,true,'No notes appear below the Test set row');
  assert.equal(link.hidden,false);
  assert.equal(upload.disabled,false);

  // Screening-tool formats: RIS with labels, Rayyan notes, ASReview labels, semicolon CSV.
  const small=w.ensembleState().test,smallIds=small.ids;
  const ris=w.ensembleTestSetFile(small,'ris');
  assert.match(ris.name,/\.ris$/);
  assert.match(ris.text,/N1  - AIM-STEP record ID: r\d+ \| AIM-STEP sample: /);
  const risBlocks=ris.text.trim().split(/\r\nER  -\s*/).filter(block=>block.trim());
  assert.equal(risBlocks.length,10);
  const labelled=risBlocks.map((block,i)=>block.trim()+'\r\nLB  - '+(i===0?'Exclude':'Include')+'\r\nER  - ').join('\r\n\r\n');
  await assert.rejects(w.importEnsembleReference(labelled.replace(/LB  - Include\r\nER  - $/,'ER  - ')),/No screening decision/);
  const rayyan=w.ensembleTestSetFile(small,'rayyan');
  const [rayyanHeader,...rayyanRows]=rayyan.text.replace(/^\uFEFF/,'').trimEnd().split('\r\n');
  assert.match(rayyanHeader,/^"key","title"/);
  const rayyanResult=[rayyanHeader,...rayyanRows.map((row,i)=>row.replace(/"AIM-STEP record ID[^"]*"/,
    m=>'"'+m.slice(1,-1)+' | RAYYAN-INCLUSION: {""Ana""=>""'+(i===1?'Excluded':'Included')+'"", ""Bo""=>""'+(i===1?'Included':'Included')+'""}"'))].join('\r\n');
  await assert.rejects(w.importEnsembleReference(rayyanResult),/agreed gold-standard decision/,'Rayyan conflicts need a consensus');
  const asreview=['record_id;title;included',...smallIds.map((id,i)=>id+';Synthetic record '+id.slice(1)+';'+(i===2?0:1))].join('\n');
  const entries=w.ensembleReferenceEntries(asreview);
  assert.equal(entries.length,10);
  assert.equal(entries[2].final,'no');
  await assert.rejects(w.importEnsembleReference(['title,decision','Unrelated record,Include'].join('\n')),/None of the records in the file match the current test set/);
  await assert.rejects(w.importEnsembleReference(['title,decision','Synthetic record 0,Blue'].join('\n')),/Unrecognised screening decision/);
  // A file with more records than the test set: the extra records are ignored, even with odd decisions.
  const extra=['TY  - JOUR','TI  - Synthetic record outside the test set','LB  - Blue','ER  - ','','TY  - JOUR','TI  - Another outside record','LB  - Include','ER  - '].join('\r\n');
  await w.importEnsembleReference(labelled+'\r\n\r\n'+extra);
  assert.equal(Object.keys(small.gold).length,10);
  assert.equal(el('ensemble-pilot-status').textContent,'','No message about the ignored records');
  assert.equal(small.gold[smallIds[0]],'no');
  assert.equal(small.votes.a[smallIds[0]],undefined,'Single-decision formats do not invent reviewer votes');
  assert.equal(el('ensemble-reference-import').textContent,'Upload human screening results again');
  w.setup(records.slice(0,10),protocol,async()=>{throw new Error('offline');});
  el('ensemble-size-total').value='10';
  await calculator.handlers.submit({preventDefault(){}});
  const byTitle=['Title;Decision',...w.ensembleState().test.ids.map(id=>'Synthetic record '+id.slice(1)+';Included')].join('\n');
  await w.importEnsembleReference(byTitle);
  assert.equal(Object.keys(w.ensembleState().test.gold).length,10,'Semicolon CSV matched by title');
  // Decisions are read by meaning, not only from a fixed list.
  const wording=[['Unclear','maybe'],['Perhaps','maybe'],['Include?','maybe'],['Maybe include','maybe'],['Needs full text','maybe'],['待定','maybe'],['不确定','maybe'],
    ['Exclude - wrong population','no'],['Excluded (not RCT)','no'],['Not eligible','no'],['Rejected','no'],['Does not meet criteria','no'],['剔除','no'],['不纳入','no'],
    ['Eligible','yes'],['Included for full-text','yes'],['Accept','yes'],['Not excluded','yes'],['纳入','yes'],['Final decision: Include','yes'],['Reviewer 1: Exclude','no']];
  const parsed=w.ensembleReferenceEntries(['title,decision',...wording.map(([v],i)=>'Wording '+i+',"'+v+'"')].join('\n'));
  wording.forEach(([value,expected],i)=>assert.equal(parsed[i].final,expected,'"'+value+'" reads as '+expected));
  assert.equal(w.ensembleReferenceEntries('TY  - JOUR\nTI  - Topic only\nKW  - Inclusion body myositis\nER  - \n')[0].final,'','Keywords are matched as whole words only');
  // More upload formats: BibTeX (round trip of our own export), EndNote XML, EndNote tagged, JSON and Excel rows.
  w.setup(records.slice(0,10),protocol,async()=>{throw new Error('offline');});
  el('ensemble-size-total').value='10';
  await calculator.handlers.submit({preventDefault(){}});
  const bibTest=w.ensembleState().test;
  const bib=w.ensembleTestSetFile(bibTest,'bib').text.replace(/(@article\{[^,\n]+,\n)/g,'$1  keywords = {RCT; {Included}},\n');
  await w.importEnsembleReference(bib);
  assert.equal(Object.keys(bibTest.gold).length,10,'Our BibTeX export round-trips with a keyword decision');
  assert(Object.values(bibTest.gold).every(d=>d==='yes'));
  const xml=`<?xml version="1.0"?><xml><records><record><electronic-resource-num><style>10.1/A</style></electronic-resource-num><titles><title><style>T &amp; A</style></title></titles><label>Excluded</label></record>`+
    `<record><titles><title>T B</title></titles><keywords><keyword>RCT</keyword><keyword>Include</keyword></keywords></record></records></xml>`;
  assert.equal(JSON.stringify(w.ensembleReferenceEntries(xml).map(e=>[e.title,e.doi,e.final])),JSON.stringify([['T & A','10.1/A','no'],['T B','','yes']]),'EndNote XML');
  const enw='%0 Journal Article\n%T Tagged A\n%R 10.2/A\n%K RCT\nExcluded\n\n%0 Journal Article\n%T Tagged B\n%F Include\n';
  assert.equal(JSON.stringify(w.ensembleReferenceEntries(enw).map(e=>[e.title,e.doi,e.final])),JSON.stringify([['Tagged A','10.2/A','no'],['Tagged B','','yes']]),'EndNote tagged (.enw)');
  const json=JSON.stringify({records:[{title:'Json A',doi:'10.3/A',decision:'Exclude'},{title:'Json B',decision:'Include'}]});
  assert.equal(JSON.stringify(w.ensembleReferenceEntries(json).map(e=>[e.title,e.final])),JSON.stringify([['Json A','no'],['Json B','yes']]),'JSON');
  assert.equal(JSON.stringify(w.ensembleReferenceEntries([['Title','Decision'],['Sheet A','Exclude'],['Sheet B',1]].map(r=>r)).map(e=>[e.title,e.final]).slice(0,1)),JSON.stringify([['Sheet A','no']]),'Excel rows');
  assert.throws(()=>w.ensembleReferenceEntries('[1,2]'),/list of records/);
  // A failed pilot is analysed once by GPT; the notes are kept, shown again for the next pilot, and re-pilot draws a new test set.
  w.setup(records,protocol,async (_base,request)=>{
    if(request.action==='screening-ensemble-config')return {version:method.version,models};
    if(request.action==='screening-pilot-notes'){condenseRequests++;return {model:'gpt-6.2-astra',notes:['Condensed point one.','Condensed point two.']};}
    if(request.action==='screening-pilot-analysis'){analysisRequests.push(request.report);return {model:'gpt-6.2-astra',summary:'Synthetic summary of the failed pilot.',notes:['Mark criteria the abstract does not report as Uncertain, not Exclude.','Recheck human result #5.'],
      causes:[{cause:'Missing information treated as a reason to exclude',records:2,examples:[3,7]}],recommendations:[{target:'prompt',change:'Do not exclude when the abstract does not report the design.'}],possible_reference_errors:[5]};}
    lastProtocol=request.protocol;
    return Number(request.record.title.split(' ').at(-1))>=200?readings('no','no','no'):readings('yes','yes','yes');
  });
  el('ensemble-size-total').value='';el('ensemble-size-prevalence').value='100';el('ensemble-size-mode-entered').checked=false;
  await calculator.handlers.submit({preventDefault(){}});
  const failing=w.ensembleState().test;
  const [failHeader,...failRows]=w.ensembleTestSetFile(failing,'csv').text.replace(/^﻿/,'').trimEnd().split('\r\n');
  await w.importEnsembleReference([failHeader,...failRows.map(row=>fill(row,'Include'))].join('\r\n'));
  await runPilot();
  const failedReport=w.ensembleTestReport(failing);
  assert(!failedReport.passed&&failedReport.missed.length>0&&failedReport.eligible>=failing.eligibleTarget,'A pilot with misses fails');
  await new Promise(resolve=>setTimeout(resolve,20));
  assert.equal(analysisRequests.length,1,'A failed pilot is analysed once automatically');
  assert.equal(analysisRequests[0].missed.length,failedReport.missed.length);
  assert(analysisRequests[0].missed[0].abstract&&analysisRequests[0].missed[0].gptReason,'The analysis sees each missed record with its abstract and reasons');
  assert(Array.isArray(analysisRequests[0].notExcluded),'The analysis also sees human-excluded records the models did not exclude');
  // Rounds are analysed whenever they show an error, even when they pass: misses, invalid replies or unexcluded records.
  const needs=(test,report)=>w.ensembleRoundHasErrors(test,{missed:[],invalidRecords:0,overcalled:[],...report});
  assert(needs({},{overcalled:[{id:'r1'}]})&&needs({},{invalidRecords:2})&&needs({},{missed:[{id:'r1'}]}),'Any error triggers the analysis');
  assert(!needs({},{})&&!needs({approved:true},{overcalled:[{id:'r1'}]}),'A clean or approved round is not analysed');
  assert.equal(failing.analysis.summary,'Synthetic summary of the failed pilot.');
  assert.match(w.screeningNotesText(),/^Pilot \d{4}-\d\d-\d\d · 50 records · sensitivity [\d.]+% \(lower bound [\d.]+%\) · \d+\/50 eligible missed\n- Mark criteria the abstract does not report as Uncertain, not Exclude\.\n- Recheck human result #5\.$/,'Screening notes get one results line and the key changes');
  assert(!w.screeningNotesText().includes('Synthetic summary'),'The long analysis stays in the background');
  // Screening notes open, edit and save like the other pilot dialogs.
  el('screening-notes-dialog').showModal=function(){this.open=true;};el('screening-notes-dialog').close=function(){this.open=false;};
  el('open-screening-notes').handlers.click();
  assert(el('screening-notes-dialog').open);assert.equal(el('screening-notes-text').value,w.screeningNotesText());assert.equal(el('save-screening-notes').disabled,true);
  el('screening-notes-text').value=w.screeningNotesText()+'\nReviewer note: check extension studies.';el('screening-notes-text').handlers.input();
  assert.equal(el('save-screening-notes').disabled,false);
  await el('save-screening-notes').handlers.click();
  assert.match(w.screeningNotesText(),/Reviewer note: check extension studies\.$/);assert.equal(el('screening-notes-status').textContent,'Screening notes saved.');
  el('close-screening-notes').handlers.click();assert(!el('screening-notes-dialog').open);
  w.renderEnsemble();
  assert(!results.innerHTML.includes('Synthetic summary'),'The analysis is kept in the background, not shown under the result');
  assert(!results.innerHTML.includes('then re-pilot'),'No re-pilot hint is shown');
  assert.equal(failing.analysis.inNotes,true);
  assert.match(results.innerHTML,/<h3 class="sub-head">Test set · round 2<\/h3>/,'The next round\'s Test set appears below a result that has not passed');
  assert.match(results.innerHTML,/data-ensemble="next-round"[^>]*>Draw next test set/);
  assert(!results.innerHTML.includes('Re-pilot screening'));
  assert(w.ensembleReportSheets(failing,failedReport).some(sheet=>sheet.name==='Notes'),'The Excel report has the notes');
  w.renderEnsemble();
  assert.equal(analysisRequests.length,1,'Rendering again does not repeat the analysis');
  // An analysis saved before Screening notes existed is added once when the result is shown.
  const count=()=>(w.screeningNotesText().match(/Mark criteria the abstract does not report/g)||[]).length,before=count();
  delete failing.analysis.inNotes;w.renderEnsemble();await new Promise(resolve=>setTimeout(resolve,20));
  assert.equal(count(),before+1);assert.equal(failing.analysis.inNotes,true);
  w.renderEnsemble();await new Promise(resolve=>setTimeout(resolve,20));assert.equal(count(),before+1,'Added only once');
  // A long entry from the earlier format is condensed and replaced when it was not edited.
  delete failing.analysis.notes;
  const legacy=w.ensembleLegacyNotesText(failing,w.ensembleTestReport(failing),failing.analysis);
  el('open-screening-notes').handlers.click();el('screening-notes-text').value='My own line.\n\n'+legacy;el('screening-notes-text').handlers.input();
  await el('save-screening-notes').handlers.click();el('close-screening-notes').handlers.click();
  w.renderEnsemble();await new Promise(resolve=>setTimeout(resolve,20));
  assert.equal(condenseRequests,1,'The saved analysis is condensed once');
  assert(!w.screeningNotesText().includes('Synthetic summary'),'The long entry is replaced');
  assert.match(w.screeningNotesText(),/^My own line\.\n\nPilot [^\n]+\n- Condensed point one\.\n- Condensed point two\.$/);
  w.renderEnsemble();await new Promise(resolve=>setTimeout(resolve,20));assert.equal(condenseRequests,1);
  // Approve a pilot that did not meet the criterion: Main screening opens; undo until Main starts.
  w.renderEnsemble();
  assert.equal(el('ensemble-approve-pilot').hidden,false,'Approve is offered after a round that did not pass');
  await w.ensembleAction('approve-pilot');
  assert(failing.approved&&failing.approved.criterionMet===false);w.renderEnsemble();
  assert.match(el("ensemble-overall").innerHTML,/Approved by the reviewer \(the pass criterion was not met\)\. Main screening is open\./);
  assert(!results.innerHTML.includes('Draw next test set'),'No next round after approval');assert.match(results.innerHTML,/Undo approval/);
  assert.match(el('ensemble-main').innerHTML,/Start main screening/);assert.equal(el('ensemble-approve-pilot').hidden,true);
  assert.match(w.ensembleReportSheets(failing,w.ensembleTestReport(failing))[0].rows[1][1],/^Approved by the reviewer on /);
  await w.ensembleAction('unapprove-pilot');
  assert.equal(failing.approved,undefined);w.renderEnsemble();
  assert.doesNotMatch(el('ensemble-main').innerHTML,/Start main screening/);assert.match(results.innerHTML,/Draw next test set/);
  const panelInput=el('ensemble-pilot-results').handlers.input;
  panelInput({target:{matches:sel=>sel==='[data-next-mode]',value:'entered'}});
  panelInput({target:{matches:sel=>sel==='[data-next-custom]',value:'20'}});
  await w.ensembleAction('next-round');
  const repilot=w.ensembleState().test;
  assert.equal(repilot.ids.length,20,'The size chosen in the next round\'s Test set is used');
  assert.equal(el('ensemble-test-title').textContent,'Test set · round 2');
  assert.match(el('ensemble-round-history').innerHTML,/Round 1 · 50 records · Not passed · sensitivity [\d.]+% · lower bound [\d.]+% · missed \d+ \/ 50/,'Earlier rounds are listed above');
  // The next pilot sends the Screening notes with the prompt; they are fixed when it first runs.
  assert.equal(lastProtocol.notes,undefined,'The first pilot ran before any notes existed');
  const notesAtRun=w.screeningNotesText().trim();
  await runPilot();
  assert.equal(lastProtocol.notes,notesAtRun,'Models receive the Screening notes');assert.equal(repilot.protocol.notes,notesAtRun);
  el('open-screening-notes').handlers.click();el('screening-notes-text').value=notesAtRun+'\nA later edit.';el('screening-notes-text').handlers.input();await el('save-screening-notes').handlers.click();el('close-screening-notes').handlers.click();
  assert(w.ensembleCurrent(),'Editing notes later does not invalidate the running pilot');assert.equal(repilot.protocol.notes,notesAtRun,'The pilot keeps the notes it started with');
  assert.notEqual(repilot,failing);assert(repilot.ids.every(id=>!failing.ids.includes(id)),'Re-pilot draws records not used before');
  assert.match(w.screeningNotesText(),/Condensed point one\./,'Screening notes keep the analysis for the next pilot');
  // An entered Test set size replaces the calculated size; invalid entries say so and draw nothing.
  w.setup(records,protocol,async()=>{throw new Error('offline');});
  el('ensemble-size-total').value='';el('ensemble-size-prevalence').value='8';el('ensemble-size-custom').value='25';
  el('ensemble-size-mode-entered').checked=false;
  assert.equal(w.ensembleRequestedSize(),null,'Calculated size ignores the entered field');
  el('ensemble-size-mode-entered').checked=true;calculator.handlers.change();
  assert.equal(el('ensemble-size-custom').disabled,false);assert.equal(el('ensemble-size-total').disabled,true);
  assert.equal(el('ensemble-calculate').disabled,true,'Calculate belongs to Calculated size');
  el('ensemble-size-custom').value='';
  await calculator.handlers.submit({preventDefault(){}});
  assert.equal(answer.textContent,'Enter the number of records to screen.');
  el('ensemble-size-custom').value='0';
  await calculator.handlers.submit({preventDefault(){}});
  assert.equal(answer.textContent,'Enter the number of records to screen.');
  assert(!w.ensembleState()?.test,'An invalid size draws nothing');
  el('ensemble-size-custom').value='25';
  await el('ensemble-size-custom').handlers.change();
  const custom=w.ensembleState().test;
  assert.equal(custom.ids.length,25,'The entered size is drawn');
  assert.equal(custom.requested,25,'The entered size is recorded with the test');
  assert.equal(answer.textContent,'Test set: 25 records.');
  el('ensemble-size-custom').value='';el('ensemble-size-mode-entered').checked=false;calculator.handlers.change();
  assert.equal(el('ensemble-calculate').disabled,false);assert.equal(el('ensemble-size-custom').disabled,true);
  // Pass rule: with too few eligible records, sensitivity ≥ 95% decides; identical rounds are pooled.
  {
    const inc={votes:{gpt:'yes',deepseek:'yes',jev:'yes'},route:'include',confidence:'low',evidence:[],badQuote:false,invalid:[]};
    const exc={votes:{gpt:'no',deepseek:'no',jev:'no'},route:'exclude',confidence:'high',evidence:[],badQuote:false,invalid:[]};
    const mk=(tag,n,eligible,misses,notes='')=>{const ids=Array.from({length:n},(_,i)=>tag+i);
      return {version:method.version,sourceSig:'pool-source',protocol:{prompt:'Synthetic prompt',criteria:[],...(notes?{notes}:{})},models,eligibleTarget:39,libraryTotal:100000,seed:7,cutoffs:{},replay:{},votes:{a:{},b:{}},ids,
        gold:Object.fromEntries(ids.map((id,i)=>[id,i<eligible?'yes':'no'])),results:Object.fromEntries(ids.map((id,i)=>[id,i<eligible&&i>=misses?inc:exc]))};};
    const st=w.ensembleState();st.archives=[];
    const tiny=mk('t',100,12,0);st.test=tiny;
    let r=w.ensembleTestReport(tiny);
    assert(!r.passed&&r.basis==='insufficient','12 eligible records cannot be judged yet, even with no misses');
    assert.match(w.ensembleMetrics(tiny,r).find(m=>m.key==='sensitivity').target,/Needs ≥ 29 eligible records \(12 so far\)/);
    const few=mk('f',100,30,0);st.test=few;
    r=w.ensembleTestReport(few);
    assert(r.passed&&r.basis==='sensitivity','30 eligible, none missed: passes on sensitivity');
    const items=w.ensembleMetrics(few,r);
    assert.match(items.find(m=>m.key==='lower').target,/Not used: 30 of 39 eligible records/);
    assert.match(items.find(m=>m.key==='sensitivity').target,/Target ≥ 95% while eligible records < 39 · met/);
    const fewMiss=mk('g',100,30,2);st.test=fewMiss;r=w.ensembleTestReport(fewMiss);
    assert(!r.passed&&r.basis==='sensitivity','28 of 30 (93%): sensitivity below 95% fails');
    const earlier=mk('a',300,100,0),later=mk('b',150,50,3);st.archives=[{test:earlier}];st.test=later;
    r=w.ensembleTestReport(later);
    assert.equal(r.basis,'lower');assert(r.pooled&&r.pooled.rounds===2);assert(r.passedOnAll&&r.passed&&!r.roundPassed,'Fails alone, passes on the 2 rounds combined');
    assert.equal(r.pooled.report.eligible,150);assert.equal(r.pooled.report.missed.length,3);
    const combinedRule=r.pooledAll.report;
    assert(combinedRule.lower<.95&&combinedRule.passed&&combinedRule.via==='sensitivity','Lower bound not met, so sensitivity (98%) is checked next and passes');
    const laterSensitivity=w.ensembleMetrics(later,r).find(m=>m.key==='sensitivity');
    assert.equal(laterSensitivity.value,'94.00%','Left: this round');
    assert.equal(laterSensitivity.pooledAll,'98.00%','Right: all rounds combined');
    const status=(t,rep)=>JSON.stringify(w.ensemblePassConditions(t,rep).map(c=>c.status));
    assert.equal(status(later,r),'["not-met","met"]','The lower bound fails, sensitivity is checked next; no reviewer approval row');
    st.archives=[];st.test=tiny;
    assert.equal(status(tiny,w.ensembleTestReport(tiny)),'["na","na"]','Too few eligible records: no condition applies');
    st.test=fewMiss;assert.equal(status(fewMiss,w.ensembleTestReport(fewMiss)),'["na","not-met"]','29-38 eligible: sensitivity is the condition');
    // With several rounds a round that passes on its own does not pass the pilot when the combined result fails.
    const badEarlier=mk('e',300,100,20),goodLater=mk('h',300,100,0);st.archives=[{test:badEarlier}];st.test=goodLater;
    const combined=w.ensembleTestReport(goodLater);
    assert(combined.roundPassed&&!combined.passed,'Only the combined result decides');
    st.archives=[{test:earlier}];st.test=later;
    const notesChanged=mk('c',150,50,1,'Different notes');st.test=notesChanged;
    assert.equal(w.ensembleTestReport(notesChanged).pooled?.rounds,2,'Rounds that differ only in Screening notes are pooled');
    const promptChanged=mk('d',150,50,1);promptChanged.protocol={...promptChanged.protocol,prompt:'Revised prompt'};st.test=promptChanged;
    const changedReport=w.ensembleTestReport(promptChanged);
    assert.equal(changedReport.pooled,undefined,'Rounds with a different prompt are not pooled');
    assert.equal(changedReport.pooledAll.rounds,2,'All rounds are combined whatever their prompt');
    assert(changedReport.passed&&changedReport.passedOnAll,'The combined result of all rounds can pass the pilot');
    assert.equal(w.ensembleMetrics(promptChanged,changedReport).find(m=>m.key==='sensitivity').pooledAll,'99.33%');
    w.renderEnsemble();
  }
  // A round with too few eligible records to judge is still analysed when it missed an eligible record.
  {
    const before=analysisRequests.length;
    w.setup(records,protocol,async (_base,request)=>{
      if(request.action==='screening-ensemble-config')return {version:method.version,models};
      if(request.action==='screening-pilot-analysis'){analysisRequests.push(request.report);return {model:'gpt-6.2-astra',summary:'Small round.',notes:['Small-round lesson.'],causes:[],recommendations:[]};}
      return Number(request.record.title.split(' ').at(-1))>=200?readings('no','no','no'):readings('yes','yes','yes');
    });
    el('ensemble-size-total').value='';el('ensemble-size-prevalence').value='100';el('ensemble-size-mode-entered').checked=true;el('ensemble-size-custom').value='20';
    await calculator.handlers.submit({preventDefault(){}});
    const small=w.ensembleState().test;
    const [smallHeader,...smallRows]=w.ensembleTestSetFile(small,'csv').text.replace(/^﻿/,'').trimEnd().split('\r\n');
    await runPilot();
    await w.importEnsembleReference([smallHeader,...smallRows.map(row=>fill(row,'Include'))].join('\r\n'));
    w.renderEnsemble();await new Promise(resolve=>setTimeout(resolve,20));
    const smallReport=w.ensembleTestReport(small);
    assert.equal(smallReport.basis,'insufficient');assert(smallReport.missed.length>0,'The synthetic round misses eligible records');
    assert.equal(analysisRequests.length,before+1,'A not-yet-assessable round with misses is analysed');
    assert.match(w.screeningNotesText(),/Small-round lesson\./);
    el('ensemble-size-mode-entered').checked=false;el('ensemble-size-custom').value='';
  }
  // Skip pilot screening: Main screening opens without a pilot; undo is possible until Main starts.
  {
    let mainRequests=0,mainProgress='',inFlight=0,peak=0;
    w.setup(records.slice(0,20),protocol,async (_base,request)=>{
      if(request.action==='screening-ensemble-config')return {version:method.version,models};
      if(!mainRequests++)mainProgress=el('ensemble-main').innerHTML;
      inFlight++;peak=Math.max(peak,inFlight);await new Promise(resolve=>setTimeout(resolve,2));inFlight--;
      return readings('yes','yes','yes');
    });
    w.renderEnsemble();
    assert.equal(el('ensemble-skip-pilot').hidden,false,'Skip is offered before a pilot passes');
    // Regression (user report, 2026-12-22: Start main screening / Skip did nothing). The 5 s background resync
    // runs on every tick and deduplication is quadratic; it must NOT take the global busy, or it disables the
    // action buttons (Start main, Run pilot, Skip, Approve) while it churns and clicks land on a dead button.
    w.startRefresh();
    assert.equal(w.currentBusy(),'','The background source resync never takes the global busy');
    w.renderEnsemble();
    assert.equal(el('ensemble-skip-pilot').disabled,false,'Skip stays clickable during a background source resync');
    assert.doesNotMatch(el('ensemble-main').innerHTML,/Start main screening/);
    // User rule: no pilot wanted → Skip goes straight to Main. Skip only flips local pilot state, so it must
    // complete even while a background resync is stuck and never settles (it must not await that resync).
    w.stallRefresh();
    await w.ensembleAction('skip-pilot');
    assert(w.ensembleState().test.skipped,'Skip completes without waiting on a stuck background resync');w.renderEnsemble();
    assert.match(el('ensemble-main').innerHTML,/Start main screening/,'Main screening opens after skipping');
    w.startRefresh();// restore a normal, settling resync for the rest of the flow
    assert.doesNotMatch(el('ensemble-skip-status').innerHTML,/Pilot screening skipped on/,'The skip note is not shown');assert.match(el('ensemble-skip-status').innerHTML,/Undo skip/);
    await w.ensembleAction('unskip-pilot');
    assert.equal(w.ensembleState().test,null,'Undo returns to the pilot');w.renderEnsemble();
    assert.doesNotMatch(el('ensemble-main').innerHTML,/Start main screening/);
    await w.ensembleAction('skip-pilot');
    await w.ensembleAction('main');
    assert.equal(mainRequests,20,'Main screening screens every record after skipping');
    assert.equal(peak,8,'Eight records are screened at a time');
    assert.match(mainProgress,/<button class="btn primary" type="button" data-ensemble="stop">Stop main screening · 0\/20<\/button><\/div><div class="pilot-results"><p class="hint">Screening all records · 0 \/ 20 records<\/p><progress max="20" value="0">/,'Main screening shows the same run button and progress bar as the pilot');
    assert(!/Pilot screening was skipped/.test(mainProgress+el('ensemble-main').innerHTML),'The skip note is kept for the report, not shown');
    w.renderEnsemble();
    assert.equal(el('main-summary').textContent,'20 included · 0 excluded · 0 unclear','The counts sit beside the Main screening title');
    assert.match(el('ensemble-main').innerHTML,/data-ensemble="main-excel"[^>]*>Download screening report \(Excel\)/,'A finished Main screening offers one Excel report');
    assert.equal((el('ensemble-main').innerHTML.match(/<button/g)||[]).length,2,'No unclear or excluded records: Included and the report button');
    assert.doesNotMatch(el('ensemble-main').innerHTML,/Upload/,'No upload button (user request, 2026-12-16)');
    assert.match(el('ensemble-main').innerHTML,/class="main-count included" type="button" data-ensemble="included-open"[^>]*><strong>20<\/strong><span>Included/,'Included, Excluded and Unclear are shown clearly');
    const mainSheets=w.ensembleMainSheets();
    assert.equal(JSON.stringify(mainSheets.map(x=>x.name)),JSON.stringify(['Summary','Included','Excluded','Unclear','Records','Exclusion audit','Models','Registration']));
    assert.equal(mainSheets[4].rows.length,21,'One row per record');assert.equal(mainSheets[4].rows[0][0],'Record ID');assert.equal(mainSheets[4].rows[1][4],'Include');
    assert.equal(mainSheets[1].rows.length,21,'All 20 records on the Included sheet');assert.equal(mainSheets[3].rows.length,1,'No unclear records');
    assert.match(mainSheets[0].rows.find(r=>r[0]==='Pilot screening')[1],/^Skipped/,'The skipped pilot is recorded in the report');
    assert(!/data-ensemble="show-yes"|Main screening opens once/.test(el('ensemble-main').innerHTML),'The earlier lists and hints are replaced');
    assert(w.ensembleState().test.protocol&&w.ensembleState().test.models,'The skipped registration records the prompt and models used');
    w.renderEnsemble();assert.doesNotMatch(el('ensemble-skip-status').innerHTML,/Undo skip/,'No undo after Main screening starts');
    await w.ensembleAction('unskip-pilot');assert(w.ensembleState().test.skipped);
  }
  // Earlier rounds are analysed afterwards, all analysed rounds are combined into one block at the end of
  // Screening notes, and rules missing from the prompt are saved into it when the next round is drawn.
  {
    let failAnalysis=true,savedPrompt=null;const synth=[],revise=[],backfill=[];
    w.setup(records,protocol,async (_base,request)=>{
      if(request.action==='screening-ensemble-config')return {version:method.version,models};
      if(request.action==='screening-pilot-analysis'){if(failAnalysis)throw new Error('offline');backfill.push(request.report);
        return {model:'gpt-6.2-astra',summary:'Round lesson.',notes:['Round lesson.'],causes:[{cause:'Missing design',records:1}],recommendations:[]};}
      if(request.action==='screening-pilot-synthesis'){synth.push(request);return {model:'gpt-6.2-astra',summary:'Same cause twice.',notes:['Treat an unreported design as Uncertain.'],prompt_rules:['Do not exclude when the design is not reported.']};}
      if(request.action==='screening-prompt-revise'){revise.push(request);return {model:'gpt-6.2-astra',prompt:request.prompt+'\nUnreported design is Uncertain.',changes:['Added a rule for unreported design.']};}
      return Number(request.record.title.split(' ').at(-1))>=200?readings('no','no','no'):readings('yes','yes','yes');
    });
    w.stubPrompt(draft=>{savedPrompt=draft.text;});
    const waitFor=async check=>{for(let i=0;i<100&&!check();i++)await new Promise(resolve=>setTimeout(resolve,5));};
    const round=async()=>{
      el('ensemble-size-total').value='';el('ensemble-size-prevalence').value='100';el('ensemble-size-mode-entered').checked=true;el('ensemble-size-custom').value='20';
      await calculator.handlers.submit({preventDefault(){}});
      const test=w.ensembleState().test,[header,...rows]=w.ensembleTestSetFile(test,'csv').text.replace(/^\uFEFF/,'').trimEnd().split('\r\n');
      await runPilot();await w.importEnsembleReference([header,...rows.map(row=>fill(row,'Include'))].join('\r\n'));
      w.renderEnsemble();return test;
    };
    const first=await round();await new Promise(resolve=>setTimeout(resolve,20));
    assert(w.ensembleTestReport(first).missed.length>0&&!first.analysis,'Round 1 missed records and its analysis failed');
    failAnalysis=false;
    const second=await round();
    await waitFor(()=>w.synthesis()&&!el('ensemble-pilot-results').innerHTML.includes('disabled data-ensemble="next-round"'));
    assert(second.analysis&&!second.analysis.backfilled,'Round 2 is analysed as usual');
    assert(first.analysis?.backfilled,'Round 1 is analysed afterwards');
    assert.equal(synth.length,1);assert.equal(JSON.stringify(synth[0].rounds.map(r=>r.round)),'[1,2]');
    assert.equal(synth[0].prompt,protocol.prompt,'The synthesis sees the current prompt');
    assert.match(w.screeningNotesText(),/Synthesis of 2 pilot rounds · [\d-]+\n- Treat an unreported design as Uncertain\.$/,'The synthesis is the last block of Screening notes');
    assert.equal(revise.length,1);assert.equal(revise[0].notes,'- Do not exclude when the design is not reported.');
    assert.match(el('ensemble-pilot-results').innerHTML,/The Screening prompt will gain 1 rule from earlier rounds/);
    w.renderEnsemble();await new Promise(resolve=>setTimeout(resolve,20));
    assert.equal(synth.length,1,'Rendering again does not repeat the synthesis');
    // The validation report covers both rounds.
    const multi=w.ensembleReportSheets(second,w.ensembleTestReport(second)),sheet=name=>multi.find(x=>x.name===name).rows;
    assert.equal(sheet('Rounds').length,3,'One row per round');
    assert.equal(sheet('Records').length,1+first.ids.length+second.ids.length,'Every record of every round');
    assert.equal(sheet('Records')[0][0],'Record ID','No round or numbering columns before Record ID');
    assert.equal(sheet('Registration')[0].length,3,'One settings column per round');
    assert.equal(sheet('Summary')[2][1],2,'The summary counts both rounds');
    assert(sheet('Notes').some(row=>row[0]===1)&&sheet('Notes').some(row=>row[1]==='Synthesis across rounds'),'Notes hold each round and the synthesis');
    await w.ensembleAction('next-round');
    assert.equal(savedPrompt,protocol.prompt+'\nUnreported design is Uncertain.','The rules are saved into the prompt before the next round');
    assert(w.synthesis().promptDraft.applied);assert.equal(w.ensembleState().archives.length,2,'The next round is drawn');
  }
  // Main screening: records routed to Human review go straight to full text; no title/abstract review queue.
  {
    const translateRequests=[];
    w.setup(records.slice(0,10),protocol,async (_base,request)=>{
      if(request.action==='screening-ensemble-config')return {version:method.version,models};
      if(request.action==='screening-translate'){translateRequests.push(request.texts);return {model:'gemma-local',translations:Object.fromEntries(Object.entries(request.texts).map(([k,v])=>[k,'中文：'+v]))};}
      return Number(request.record.title.split(' ').at(-1))<5?readings('maybe','maybe','maybe'):readings('yes','yes','yes');
    });
    w.renderEnsemble();await w.ensembleAction('skip-pilot');await w.ensembleAction('main');w.renderEnsemble();
    const results=w.ensembleState().main.results;
    assert.equal(Object.values(results).filter(r=>r.route==='human').length,5,'Five records are routed to Human review');
    assert.equal(el('main-summary').textContent,'5 included · 0 excluded · 5 unclear','Uncertain records are counted as unclear and need no review');
    assert.doesNotMatch(el('ensemble-main').innerHTML,/Independent human review/,'No human review queue');
    assert.match(el('ensemble-main').innerHTML,/Download screening report/,'Main screening is complete');
    // Paused part-way: only Resume and the Excel report are shown.
    {
      const main=w.ensembleState().main,kept=structuredClone(main.results),audit=main.audit;
      for(const id of Object.keys(main.results).slice(0,3))delete main.results[id];main.audit=null;w.renderEnsemble();
      const html=el('ensemble-main').innerHTML,buttons=[...html.matchAll(/data-ensemble="([\w-]+)"/g)].map(m=>m[1]);
      assert.equal(JSON.stringify(buttons),JSON.stringify(['main','included-open','unclear-open','main-excel']),'Paused: Resume, then the counts (Unclear opens the review) and Download screening report');
      assert.match(html,/main-count unclear/,'Paused: the counts are shown');
      assert.match(html,/Resume main screening/);
      main.results=kept;main.audit=audit;w.renderEnsemble();
    }
    // A run finished under the old rule has no audit yet; rendering starts it and the lone exclusion is settled.
    const legacy=w.ensembleState().main,firstId=Object.keys(legacy.results)[0];
    legacy.results[firstId]={...legacy.results[firstId],route:'exclude'};legacy.audit=null;w.renderEnsemble();
    assert(legacy.audit,'The exclusion audit starts once every record has a model result');
    assert.equal(el('main-summary').textContent,'5 included · 1 excluded · 4 unclear');
    assert.match(el('ensemble-main').innerHTML,/Download screening report/,'One automatic exclusion among many kept records needs no audit sample');
    const decided=w.ensembleMainSheets()[4].rows.slice(1).filter(row=>/sent to full text/.test(row[5])&&row[4]==='Unclear (to full text)');
    assert.equal(decided.length,4,'The report marks each unclear record as sent to full text without review');
    // A reviewer decides Unclear records one by one; each choice moves the record and goes into the report.
    const dialog=el('unclear-review-dialog');dialog.showModal=function(){this.open=true;};dialog.close=function(){this.open=false;};
    assert.match(el('ensemble-main').innerHTML,/<button class="main-count unclear" type="button" data-ensemble="unclear-open"[^>]*><strong>4<\/strong><span>Unclear<\/span><\/button><button[^>]*data-ensemble="main-excel"/,'The Unclear count shows only the number and opens the review; Download follows it');
    assert.doesNotMatch(el('ensemble-main').innerHTML,/Review unclear records \(/,'No separate review button');
    const unclearIds=Object.keys(legacy.results).filter(id=>legacy.results[id].route==='human');
    await w.ensembleAction('unclear-open');
    // The dialog opens on the unclear records sorted by type, with nothing else on it.
    assert(dialog.open);assert.equal(el('unclear-review-title').textContent,'Unclear records');
    const types=el('unclear-review-body').innerHTML;
    // One button per type in a fixed grid, with short names; types with nothing left are disabled.
    assert.equal(JSON.stringify([...types.matchAll(/<span>([^<]+)<\/span><\/button>/g)].map(m=>m[1])),JSON.stringify(['Models disagree','All three excluded','Model unsure','Unreadable reply','Reviewer unsure']));
    assert.match(types,/data-ensemble-id="uncertain" title="[^"]+"><strong>4<\/strong><span>Model unsure/,'the four synthetic records are all Model unsure');
    assert.equal((types.match(/ disabled>/g)||[]).length,4,'empty types are disabled');
    assert.doesNotMatch(types,/main-count|still to review|Download|Synthetic/,'No counts row, progress, titles or other controls');
    await w.ensembleAction('unclear-type','uncertain');
    // One complete record at a time, with the type, how many are left and no batch option for this type.
    assert.match(el('unclear-review-body').innerHTML,/data-ensemble="unclear-list"[^>]*>‹ Types<\/button><strong>Model unsure<\/strong><span>4 left<\/span><\/div>/);
    assert.doesNotMatch(el('unclear-review-body').innerHTML,/unclear-batch/,'Only All three excluded can be decided in one step');
    assert.equal(w.ensembleUnclearCursor(),unclearIds[0]);
    assert.doesNotMatch(el('unclear-review-body').innerHTML,/main-count/,'The record view has no result counts');
    assert.match(el('unclear-review-body').innerHTML,/data-ensemble="unclear-no">Exclude<\/button><span class="unclear-nav"><button[^>]*data-ensemble="unclear-prev"[^>]*disabled>‹<\/button><button[^>]*data-ensemble="unclear-next"[^>]*>›<\/button>/,'‹ › sit right of Include and Exclude');
    assert.doesNotMatch(el('unclear-review-body').innerHTML,/>Done</,'No Done button; × closes the dialog');
    await w.ensembleAction('unclear-yes',unclearIds[0]);
    el('unclear-review-reason').value='Synthetic: not an RCT';
    await w.ensembleAction('unclear-no',unclearIds[1]);
    assert.equal(legacy.human[unclearIds[0]].decision,'yes');assert.equal(legacy.human[unclearIds[1]].reason,'Synthetic: not an RCT');
    assert.equal(el('main-summary').textContent,'6 included · 2 excluded · 2 unclear','Each choice moves the record at once');
    assert.match(el('unclear-review-body').innerHTML,/<span>2 left<\/span>/,'The next undecided record follows');assert.equal(w.ensembleUnclearCursor(),unclearIds[2]);
    assert.equal(legacy.audit.R,8,'The audit is recalculated without the excluded record (9 kept, 1 now excluded)');
    const reviewed=w.ensembleMainSheets(),byName=name=>reviewed.find(x=>x.name===name).rows;
    assert(byName('Excluded').some(row=>/Human review of an Unclear record/.test(row[4])&&row[5]==='Synthetic: not an RCT'),'The reviewer exclusion is in the report');
    assert.equal(byName('Unclear').length,3,'Two records stay unclear');
    assert.equal(byName('Summary').find(r=>r[0]==='Unclear records reviewed by a human')[1],'2 of 4');
    await w.ensembleAction('unclear-prev',unclearIds[2]);await w.ensembleAction('unclear-reset',unclearIds[1]);
    assert.equal(legacy.human[unclearIds[1]],undefined,'A decision can be returned to Unclear');
    // Translate with the local model: title, abstract and model reasons are shown in Chinese, and the next
    // undecided records are translated ahead, one request at a time.
    await w.ensembleAction('unclear-translate',unclearIds[1]);
    await new Promise(resolve=>setTimeout(resolve,30));
    assert(translateRequests.length>=2,'The record on screen and the next ones are translated');
    assert(translateRequests[0].title&&translateRequests[0].abstract&&translateRequests[0].gpt,'Title, abstract and model reasons are sent');
    assert.match(el('unclear-review-body').innerHTML,/<h3>中文：Synthetic[^<]*<\/h3><p class="abstract">中文：[\s\S]*<strong>GPT<\/strong> · Uncertain · 中文：/,'Title, abstract and model reasons are shown in Chinese');
    assert.match(el('unclear-review-body').innerHTML,/Show original \(English\)[\s\S]*本地 Gemma 模型翻译/);
    const before=translateRequests.length;
    await w.ensembleAction('unclear-next',unclearIds[1]);await new Promise(resolve=>setTimeout(resolve,30));
    assert.match(el('unclear-review-body').innerHTML,/<h3>中文：/,'The next record is already translated');
    await w.ensembleAction('unclear-translate',unclearIds[2]);
    assert.doesNotMatch(el('unclear-review-body').innerHTML,/<h3>中文：/,'Show original returns to English');
    assert(translateRequests.length>=before,'No repeat translation of cached records');
    await w.ensembleAction('unclear-close');assert(!dialog.open);
    // A record left Uncertain by an earlier audit counts as Unclear and can be decided in the same dialog.
    const auditedId=Object.keys(legacy.results).find(id=>legacy.results[id].route==='include');
    legacy.auditVotes={...legacy.auditVotes,[auditedId]:{decision:'maybe',reason:'',at:'x'}};w.renderEnsemble();
    const unclearCount=()=>Number(el('main-summary').textContent.match(/(\d+) unclear/)[1]);
    const beforeCount=unclearCount();
    assert(w.ensembleUnclearIds(legacy).includes(auditedId),'An audit-Uncertain record is in the review list');
    await w.ensembleAction('unclear-open');
    assert.match(el('unclear-review-body').innerHTML,/<strong>1<\/strong><span>Reviewer unsure<\/span>/,'An audit-Uncertain record is its own type');
    await w.ensembleAction('unclear-show',auditedId);
    const typeOf=(votes,invalid=[])=>w.ensembleUnclearType({human:{},auditVotes:{},results:{x:{votes,invalid}}},'x');
    assert.equal(typeOf({gpt:'yes',deepseek:'yes',jev:'no'}),'disagree');assert.equal(typeOf({gpt:'no',deepseek:'no',jev:'no'}),'unverified');
    assert.equal(typeOf({gpt:'maybe',deepseek:'no',jev:'no'}),'uncertain');assert.equal(typeOf({gpt:'yes',deepseek:'no',jev:'no'},['gpt']),'invalid');
    assert.match(el('unclear-review-body').innerHTML,/An earlier exclusion audit marked this record Uncertain/);
    await w.ensembleAction('unclear-no',auditedId);
    assert.equal(unclearCount(),beforeCount-1,'Deciding it removes it from Unclear');
    // All three excluded can be decided in one step: the records left in that type are excluded together.
    const pendingUnclear=w.ensembleUnclearIds(legacy).filter(id=>!legacy.human[id]&&!legacy.auditVotes[id]).slice(0,2);
    const savedVotes=pendingUnclear.map(id=>legacy.results[id].votes);
    for(const id of pendingUnclear)legacy.results[id].votes={gpt:'no',deepseek:'no',jev:'no'};
    await w.ensembleAction('unclear-open');await w.ensembleAction('unclear-type','unverified');
    assert.match(el('unclear-review-body').innerHTML,/<strong>All three excluded<\/strong><span>2 left<\/span><button[^>]*data-ensemble="unclear-batch"[^>]*>Exclude all 2<\/button>/);
    // The confirmation is in the dialog, not a browser confirm() (which the workspace frame could suppress).
    await w.ensembleAction('unclear-batch');
    assert(pendingUnclear.every(id=>!legacy.human[id]),'Exclude all only asks for confirmation');
    assert.match(el('unclear-review-body').innerHTML,/class="batch-confirm"[\s\S]*data-ensemble="unclear-batch-confirm">Exclude all 2<\/button>[\s\S]*data-ensemble="unclear-batch-cancel"/);
    await w.ensembleAction('unclear-batch-cancel');
    assert.doesNotMatch(el('unclear-review-body').innerHTML,/batch-confirm/);assert(pendingUnclear.every(id=>!legacy.human[id]),'Cancel excludes nothing');
    await w.ensembleAction('unclear-batch');await w.ensembleAction('unclear-batch-confirm');
    for(const id of pendingUnclear){assert.equal(legacy.human[id].decision,'no');assert.equal(legacy.human[id].batch,true);}
    assert.match(el('unclear-review-body').innerHTML,/^<div class="unclear-types">/,'Back to the type buttons once the type is done');
    assert(w.ensembleMainSheets().find(x=>x.name==='Excluded').rows.some(r=>/Human batch exclusion \(all three models excluded\)/.test(r[4])),'The batch is in the report');
    pendingUnclear.forEach((id,i)=>{delete legacy.human[id];legacy.results[id].votes=savedVotes[i];});
    // All three models voted Exclude but the record is Unclear: the unmet automatic-exclusion conditions are shown.
    const blocked={...legacy.results[unclearIds[3]],votes:{gpt:'no',deepseek:'no',jev:'no'},confidence:'medium',badQuote:false,invalid:[],
      raw:{...legacy.results[unclearIds[3]].raw,jev:{...legacy.results[unclearIds[3]].raw.jev,independent:'maybe',checks:{gpt:'supported',deepseek:'unclear'}}}};
    // Optional check of automatic exclusions: a fixed 10% random sample, reviewed in the same dialog.
    w.renderEnsemble();
    assert.match(el('ensemble-main').innerHTML,/<button class="main-count excluded" type="button" data-ensemble="excluded-open"/,'The Excluded count opens the check');
    const excludedId=Object.keys(legacy.results).find(id=>legacy.results[id].route==='exclude');
    const beforeIncluded=Number(el('main-summary').textContent.match(/(\d+) included/)[1]);
    // Before every record is screened, the click explains why the check cannot open yet.
    const unscreened=Object.keys(legacy.results).find(id=>id!==excludedId),keptResult=legacy.results[unscreened];
    delete legacy.results[unscreened];w.renderEnsemble();
    assert.match(el('ensemble-main').innerHTML,/data-ensemble="excluded-open"/,'The Excluded count stays clickable');
    await w.ensembleAction('excluded-open');
    assert.match(el('ensemble-full-status').textContent,/opens once the models have screened every record \(9 of 10 so far\)/);assert(!legacy.exclusionCheck,'No sample is drawn yet');
    legacy.results[unscreened]=keptResult;
    await w.ensembleAction('excluded-open');
    // Only the seed of the random order is kept; the sample follows the records now Excluded.
    assert(Number.isInteger(legacy.exclusionCheck.seed)&&!legacy.exclusionCheck.ids,'The sample is not frozen');
    assert.equal(JSON.stringify(w.ensembleExclusionSample(legacy)),JSON.stringify([excludedId]),'10% of the excluded records, rounded up, from the unreviewed exclusions');
    assert(!/checked<\/small>/.test(el('ensemble-main').innerHTML),'The Excluded button does not show how many are checked');
    // The dialog: the download button, then one excluded record to judge; nothing else.
    assert(dialog.open);assert.equal(el('unclear-review-title').textContent,'Check excluded records');
    let body=el('unclear-review-body').innerHTML;
    assert.match(body,/^<div class="unclear-review-type"><button[^>]*data-ensemble="exclusion-check-formats"[^>]*>Download 10% sample \(1\) ▾<\/button><span>1 left<\/span><\/div>/);
    assert.doesNotMatch(body,/main-count|exclusion audit|random seed|still to check/i,'No counts or other information');
    assert.match(body,/data-ensemble="unclear-yes"[^>]*>Include<\/button><button[^>]*data-ensemble="unclear-no"[^>]*>Exclude/);
    assert.equal(w.ensembleUnclearCursor(),excludedId);
    await w.ensembleAction('exclusion-check-formats');
    assert.equal(JSON.stringify([...el('unclear-review-body').innerHTML.matchAll(/data-ensemble="exclusion-check-download" data-ensemble-id="(\w+)"/g)].map(m=>m[1])),JSON.stringify(['xlsx','csv','ris','rayyan','bib']));
    const csv=w.ensembleExclusionCheckFile(legacy,'csv').text,ris=w.ensembleExclusionCheckFile(legacy,'ris').text;
    assert.match(csv,/^\uFEFF"record_id","title","abstract","year","doi","import_file_id","decision","reason"\r\n/);assert.match(ris,new RegExp('ID  - '+excludedId));
    // Each file reads back through Upload screening results: CSV by its decision column, RIS and Rayyan by the record ID note.
    assert.equal(w.ensembleReferenceEntries(csv.replace(/"",""$/,'"Include",""')).filter(e=>e.final==='yes').length,1);
    assert(w.ensembleReferenceEntries(ris)[0].keys.includes(excludedId));
    const sampleSheet=w.ensembleExclusionCheckSheets(legacy)[0];
    assert.equal(JSON.stringify(sampleSheet.rows[0]),JSON.stringify(['Record ID','Title','Year','DOI','Abstract','Model evidence for exclusion','Decision','Reason']));
    assert.equal(sampleSheet.rows.length,2);assert.equal(sampleSheet.rows[1][6],'','The Decision column is left for the reviewer');
    // The sample grows with the Excluded count (shown with a larger share so 10 synthetic records are enough).
    const share=legacy.exclusionCheck.share;legacy.exclusionCheck.share=.5;
    const sizeBefore=w.ensembleExclusionSample(legacy).length,extra=Object.keys(legacy.results).find(x=>w.finalDecision(x)==='yes'&&!legacy.human[x]);
    const savedRoute=legacy.results[extra].route;legacy.results[extra].route='exclude';
    assert.equal(w.ensembleExclusionSample(legacy).length,Math.ceil((Object.keys(legacy.results).filter(x=>w.finalDecision(x)==='no').length)*.5));
    assert(w.ensembleExclusionSample(legacy).length>sizeBefore||sizeBefore===Object.keys(legacy.results).length,'more exclusions, a larger sample');
    legacy.results[extra].route=savedRoute;legacy.exclusionCheck.share=share;
    const drawn=JSON.stringify(legacy.exclusionCheck);await w.ensembleAction('excluded-open');assert.equal(JSON.stringify(legacy.exclusionCheck),drawn,'The seed is kept');
    el('unclear-review-reason').value='Synthetic: eligible RCT';
    await w.ensembleAction('unclear-yes',excludedId);
    assert.equal(legacy.human[excludedId].exclusionCheck,true);assert.equal(w.finalDecision(excludedId),'yes','A checked exclusion judged eligible is included');
    assert.equal(Number(el('main-summary').textContent.match(/(\d+) included/)[1]),beforeIncluded+1);
    assert.match(el('unclear-review-body').innerHTML,/All sampled records checked\./,'The next record follows; none is left');
    const checkedSheets=w.ensembleMainSheets(),checkRow=checkedSheets[0].rows.find(r=>r[0]==='Automatic exclusions checked by a human');
    assert.match(checkRow[1],/^1 of 1 sampled \(10% of \d+ excluded\)/);assert.match(checkRow[2],/^1 judged eligible/);
    assert(checkedSheets.find(x=>x.name==='Included').rows.some(r=>/Human check of an automatic exclusion/.test(r[4])),'The checked record is listed as included');
    await w.ensembleAction('unclear-reset',excludedId);assert.equal(w.finalDecision(excludedId),'no','Undo returns it to Excluded');
    // Included opens the same one-record check, without a download.
    w.renderEnsemble();
    assert.match(el('ensemble-main').innerHTML,/<button class="main-count included" type="button" data-ensemble="included-open"[^>]*><strong>\d+<\/strong><span>Included<\/span><\/button>/);
    await w.ensembleAction('included-open');
    assert.equal(el('unclear-review-title').textContent,'Check included records');
    const inc=el('unclear-review-body').innerHTML,left=Number(inc.match(/^<div class="unclear-review-type"><span>(\d+) left<\/span><\/div>/)[1]);
    assert.doesNotMatch(inc,/Download|main-count|still to/,'No download or other information');
    const firstIncluded=w.ensembleUnclearCursor();assert.equal(w.finalDecision(firstIncluded),'yes');
    await w.ensembleAction('unclear-no',firstIncluded);
    assert.equal(legacy.human[firstIncluded].includedCheck,true);assert.equal(w.finalDecision(firstIncluded),'no','Judged ineligible, it moves to Excluded');
    assert.notEqual(w.ensembleUnclearCursor(),firstIncluded,'The next included record follows');
    assert.match(el('unclear-review-body').innerHTML,new RegExp('<span>'+(left-1)+' left</span>'));
    assert(w.ensembleMainSheets().find(x=>x.name==='Excluded').rows.some(r=>/Human check of an included record/.test(r[4])));
    assert(!w.ensembleExclusionSample(legacy).includes(firstIncluded),'A record a reviewer has judged is not sampled for the exclusion check');
    await w.ensembleAction('unclear-prev',w.ensembleUnclearCursor());await w.ensembleAction('unclear-reset',firstIncluded);
    assert.equal(legacy.human[firstIncluded],undefined);assert.equal(w.finalDecision(firstIncluded),'yes','Undo returns it to Included');
    await w.ensembleAction('unclear-close');
    await w.ensembleAction('unclear-open');assert.equal(el('unclear-review-title').textContent,'Unclear records','The Unclear count opens the Unclear review again');
    assert.match(el('unclear-review-body').innerHTML,/unclear-type|No unclear records/,'on the list of types');
    await w.ensembleAction('unclear-close');
    const why=w.ensembleNotExcludedReasons(blocked).join(' | ');
    assert.match(why,/JEV's independent decision was Uncertain/);assert.match(why,/No verbatim sentence/);assert.match(why,/could not confirm DeepSeek/);
    assert.equal(w.ensembleNotExcludedReasons(legacy.results[unclearIds[3]]).length,0,'No note when the models did not all vote Exclude');
    await w.ensembleAction('unclear-close');
  }
  console.log('PASS sample calculator, three-model routing, quotes, exact thresholds, offline test-set draw, export and gold-standard import, round history for existing projects, sensitivity gate, optional repeats, and Main audit failover/export');
})().catch(error=>{console.error(error);process.exitCode=1;});
