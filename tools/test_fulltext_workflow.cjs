const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const html=fs.readFileSync(require('node:path').join(__dirname,'../full-text-screening.html'),'utf8');
const elements=new Map();
function el(id){if(!elements.has(id))elements.set(id,{value:'',textContent:'',innerHTML:'',hidden:false,disabled:false,style:{},dataset:{},handlers:{},parentElement:{classList:{toggle(){}}},classList:{toggle(){}},setAttribute(){},removeAttribute(name){delete this[name]},querySelector(){return {textContent:''}},querySelectorAll(){return []},closest(){return {classList:{toggle(){}}}},addEventListener(k,fn){this.handlers[k]=fn},replaceChildren(){},showModal(){},close(){},checkValidity(){return true}});return elements.get(id);}
const sandbox={AIMScreeningCriteriaDialog:()=>({}),AimstepScreeningStages:require('../app/screening-stages.js'),AimstepFulltextEnsemble:require('../app/fulltext-ensemble.js'),AimstepFulltextEnsembleAssess:require('../app/fulltext-ensemble-assess.js'),AimstepExtractionResults:require('../app/extraction-results.js'),TextDecoder,console:{...console,error(e){throw e;}},URL,URLSearchParams,AbortController,DOMException,structuredClone,TextEncoder,Blob,Map,Set,performance,
 setTimeout(){return 1},clearTimeout(){},localStorage:{getItem(){return null},setItem(){}},navigator:{},location:{href:'http://127.0.0.1:8765/full-text-screening.html',search:'',hostname:'127.0.0.1'},document:{addEventListener(){},getElementById:el,querySelectorAll(){return []},body:{dataset:{}}},window:{addEventListener(){}},confirm(){return true},AimstepCalibration:require('../app/screening-calibration.js')};
let code=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(x=>x[1]).find(x=>x.includes('const FT_PROMPT'));
code=code.replace(/\ninit\(\);/,`\nglobalThis.ft={ready(){manualEditorReady=true},set(w){workspace=w;indexRecords();},get(){return workspace},defaults,renderSource,pdfDownloadState(){return {running:pdfDownloading,busy}},removeSourceRecord,isLocalSourceRecord,allowedReturnedRecord,downloadFulltextPdfs,realRetrieveReadable:retrieveReadable,bindTransport(fn){localFetch=fn},parseCriteriaFile,importLocalCriteria,closeCriteriaEditor,importFile,mergeLocalRecords,openFulltextManager,closeFulltextManager,saveManagedLink,uploadManagedPdf,removeManagedItem,manageOperation,safeFulltextLink,realStoreText:storeText,bindManagerStorage(){storeText=this.realStoreText;loadDoc=async id=>docCache.get(id)||null;saveDoc=async d=>docCache.set(d.uid,d);deleteKey=async()=>{};},bindPdf(fn){pdfPages=fn;},manager(){return {id:manageId,busy,working:manageWorking}},bindSave(fn){save=fn},newPilot,newFull,ftDecision,aiPair,finalOf,needsCheck,fulltextPreflight,approvalsValid,currentCalibration,ftPrompt,evidenceChunks,chunkParagraphs,savePilotReview,fullDecide,pilotReviewSignature,validPilotReview,approvePilot,readReport,saveCriteria,archiveRun,checkCalibration,setHuman,exportResults,render,renderPilot,renderFull,summary,firstAuthorGivenName,openReader,releaseReaderPdf,fulltextPrimaryBadge,sourceRecordCard,sourceDetailsOpen,findOpenAccess,retrieveReadable,retrievalDue,importFromScreening,clearSource,restoreSource,bindRetrieval(fn){findTypesafeBackend=async()=>'/backend';retrieveReadable=fn;storeText=async(id,got)=>{workspace.docs[id]={kind:got.kind,source:got.source};};},bindHandoff(h){readHandoff=async()=>h;},setBusy(v){busy=v;},\n stub(){save=async()=>{};render=()=>{};log=()=>{};showNotice=()=>{};toast=()=>{};},setDoc(id,d){docCache.set(id,d)},setReason(id,s){reasonDrafts.set(id,s)},view(i){pilotView=i},bindModel(fn){pilotModelJSON=fn;resolvePilotModel=async()=>({name:'test',provider:'backend',base:'/backend'});evidenceFor=async id=>docCache.get(id)},downloads(fn){download=fn}};`);
sandbox.window.AIMSTEPProjectAccess={run:fn=>fn()};
vm.runInNewContext(code,sandbox);const ft=sandbox.ft;ft.stub();
let editorSnapshot;
el('crit-manual-frame').contentWindow={aimstepManualEditor:{load(s){editorSnapshot=s},read(){return structuredClone(editorSnapshot)},stop(){}}};
function editRows(rows){editorSnapshot={rows};ft.ready();}

const rec={uid:'r',title:'Example report',abstract:'Participants received treatment.',authors:['Reviewer'],doi:'10.1234/test'};
// Full-size chunk text so the report passes P1/P2 preflight (a real full text, not a scanned stub).
const filler=' This report describes the methods, participants, randomisation, outcomes and statistical analysis in detail across several paragraphs of the full text.'.repeat(6);
const doc={fullText:'All participants were children. The design was randomized.',chunks:[{id:'C1',text:'All participants were children.'+filler,section:'Methods',page:2},{id:'C2',text:'The design was randomized.'+filler,section:'Methods',page:3}],evidence:{method:'test',byCriterion:{Population:[{id:'C1',score:-1}],Design:[{id:'C2',score:1}]}}};
function setup(){const w=ft.defaults();w.records=[rec];w.criteria={rows:[{title:'Population',condition:'Adults'},{title:'Design',condition:'Randomized trials'}]};w.criteriaSig='criteria';w.screeningStages={version:2,sourceSig:w.criteriaSig,elements:sandbox.AimstepScreeningStages.seed(w.criteria)};w.docs.r={kind:'pdf',hash:'doc'};ft.set(w);ft.setDoc('r',doc);return w;}
function value(criteria){return ft.ftDecision({criteria},doc)}
const unmet={dimension:'Population',judgment:'not met',passage:'C1',quote:'All participants were children.'};
let w=setup();ft.render();assert.equal(value([unmet]).decision,'exclude');assert.equal(value([{...unmet,passage:'C2'}]).decision,'unclear');assert.equal(value([{...unmet,quote:'Invented'}]).decision,'unclear');assert.equal(value([{...unmet,dimension:'Invented'}]).decision,'unclear');assert.equal(value([unmet,{...unmet,judgment:'met'}]).decision,'unclear');
// The ensemble reading's 29-path destination is authoritative (include/exclude decide; human → reviewer).
const baseMeta={criteriaSig:'criteria',stageSig:sandbox.AimstepScreeningStages.signature(w.screeningStages),documentHash:'doc',calibrationHash:'hash',prompt:'fulltext-v2-calibrated'};
const reading=(destination,o={})=>({decision:destination==='human'?'unclear':destination,destination,path:o.path||(destination==='exclude'?'8a':destination==='include'?'1':'11'),confidence:destination==='human'?'':'high',reviewKind:o.reviewKind||'unclear',primaryReason:destination==='exclude'?(o.primaryReason||'Population'):'',criteria:o.criteria||[],models:o.models||{gpt:[],deepseek:[],jev:null},jevDecision:'',...baseMeta});
const result=(criteria)=>({...value(criteria),criteriaSig:'criteria',stageSig:sandbox.AimstepScreeningStages.signature(w.screeningStages),documentHash:'doc',calibrationHash:'hash',prompt:'fulltext-v2-calibrated'});
const excludeReading=reading('exclude',{criteria:[{dimension:'Population',known:true,judgment:'not met',quote:'All participants were children.',passage:'C1'}]});
w.pilot.approved={calibration:{hash:'hash'}};w.full.ai.r=excludeReading;assert.equal(ft.aiPair('r'),'exclude');assert.equal(ft.needsCheck('r'),false);assert.match(ft.finalOf('r').reason,/children/);
w.full.ai.r=reading('human',{reviewKind:'conflict'});assert.equal(ft.aiPair('r'),'conflict');assert.equal(ft.needsCheck('r'),true);assert.equal(ft.finalOf('r').decision,'');
w.full.ai.r=reading('human',{reviewKind:'unclear'});w.full.check='all';assert.equal(ft.needsCheck('r'),true);w.full.check='sample';assert.equal(ft.needsCheck('r'),true);w.full.check='unresolved';
w.full.ai.r=excludeReading;
w.full.human.r={decision:'include'};assert.equal(ft.finalOf('r').decision,'include');delete w.full.human.r;
w.docs.r.hash='changed';assert.equal(ft.aiPair('r'),'');w.docs.r.hash='doc';
// All export formats retain the actual exclusion reason.
let downloads=[];ft.downloads((name,type,data)=>downloads.push({name,data}));for(const fmt of ['csv','ris','revman','bib','json'])ft.exportResults('exclude',fmt);assert.equal(downloads.length,5);for(const d of downloads)assert.match(d.data,/All participants were children/);
// The formal screening report is one multi-sheet Excel workbook (a ZIP).
downloads=[];ft.exportResults('all','xlsx');assert.equal(downloads.length,1);assert.match(downloads[0].name,/\.xlsx$/);assert.equal(downloads[0].data[0],0x50);assert.equal(downloads[0].data[1],0x4b);
// Full-text quote calibration validates full text, not just abstract.
w=setup();w.pilot.rounds=[{ids:['r'],criteriaSig:'criteria',revealedAt:'done',prompt:'fulltext-v2-calibrated'}];w.pilot.ai.r={...result([unmet]),round:0,model:'test'};w.pilot.human.r={decision:'include',reviewMode:'ai-first-v1',review:'mistake',round:0,reviewedAI:ft.pilotReviewSignature(w.pilot.ai.r),calibrationCriterion:'Population',note:'Apply the prespecified exception.',calibrationQuote:'The design was randomized.'};let c=ft.currentCalibration();assert.equal(c.pending.length,0);assert.equal(c.lessons.length,1);assert.match(c.lessons[0].fullTextExcerpt,/children/);ft.view(0);
(async()=>{
 await ft.approvePilot();assert.equal(ft.approvalsValid(),true);const approvedHash=w.pilot.approved.calibration.hash;
 let sent;ft.bindModel(async()=>({}));
 const notMetQuote={dimension:'Population',judgment:'not_met',quote:'All participants were children.',page:'2'};
 ft.bindTransport(async(url,opt)=>{const body=JSON.parse(opt.body);
   if(body.action==='fulltext-ensemble-config')return {ok:true,json:async()=>({version:'fulltext-ensemble-v1',models:{gpt:'gpt-6-luna',deepseek:'deepseek-flash',jev:'jev-1.14.0'}})};
   sent=body;return {ok:true,json:async()=>({gpt:{criteria:[notMetQuote]},deepseek:{criteria:[notMetQuote]},jev:{independent:'exclude',confirm:'exclude',criteria:[]},version:'fulltext-ensemble-v1',models:{gpt:'gpt-6-luna',deepseek:'deepseek-flash',jev:'jev-1.14.0'}})};});
 const read=await ft.readReport('r',1,new AbortController().signal);assert.equal(sent.action,'fulltext-ensemble-run');assert.equal(sent.record.passages[0].id,'C1');assert.equal(sent.protocol.reviewerCalibration.hash,approvedHash);assert.equal(read.calibrationHash,approvedHash);assert.equal(read.decision,'exclude');assert.equal(read.path,'8a');
 // P1/P2 preflight routes unreadable / thin full text to the reviewer without a model call.
 assert.equal(ft.fulltextPreflight({chunks:[]}).code,'P1');assert.equal(ft.fulltextPreflight({chunks:[{text:'x'.repeat(60),page:1}]}).code,'P1');
 assert.equal(ft.fulltextPreflight({chunks:[{text:'a'.repeat(300),page:1},{text:'b'.repeat(300),page:1}]}).code,'P2');assert.equal(ft.fulltextPreflight(doc).code,'');
 let pfCalled=false;ft.bindTransport(async(url,opt)=>{const body=JSON.parse(opt.body);if(body.action==='fulltext-ensemble-config')return {ok:true,json:async()=>({version:'fulltext-ensemble-v1',models:{gpt:'gpt-6-luna',deepseek:'deepseek-flash',jev:'jev-1.14.0'}})};pfCalled=true;return {ok:true,json:async()=>({})};});
 ft.setDoc('r',{...doc,chunks:[{id:'C1',text:'tiny',page:1}]});const pfRead=await ft.readReport('r',1,new AbortController().signal);assert.equal(pfRead.path,'P1');assert.equal(pfRead.decision,'unclear');assert.match(pfRead.note,/scanned/);assert.equal(pfCalled,false,'no model call on preflight failure');ft.setDoc('r',doc);
 w.pilot.human.r.note+=' Clarified.';assert.equal(ft.approvalsValid(),false);
 w.full.ai.r={decision:'exclude',calibrationHash:approvedHash};await ft.approvePilot();assert.equal(w.modelArchives.length,1);assert.equal(Object.keys(w.full.ai).length,0);
 const pageChunks=ft.chunkParagraphs([{text:'First page sentence with sufficient original text.',section:'Methods',page:1},{text:'Second page sentence with different original text.',section:'Methods',page:2}]);assert.equal(pageChunks.length,2);assert(!pageChunks[0].text.includes('Second'));assert.equal(pageChunks[1].page,2);
 const original=JSON.stringify(w.pilot.ai);await ft.checkCalibration();assert.equal(JSON.stringify(w.pilot.ai),original);assert.equal(w.pilot.calibrationCheck.completed,true);
 ft.setHuman(w.pilot.human,'r',{decision:'unclear'});assert.equal(w.pilot.human.r.calibrationCriterion,'Population');
 // Unexplained human exclusions are rejected.
 w.pilot.human={};await ft.fullDecide('r','exclude');assert.equal(w.full.human.r,undefined);ft.setReason('fvote|r','Population: children');await ft.fullDecide('r','exclude');assert.equal(w.full.human.r.reason,'Population: children');
 // Bounds and opposing evidence selection for long reports.
 const many={chunks:Array.from({length:200},(_,i)=>({id:'C'+i,text:'x'.repeat(2000)})),evidence:{byCriterion:{Population:Array.from({length:8},(_,i)=>({id:'C'+i}))}}};assert(ft.evidenceChunks(many).some(c=>c.id==='C7'));assert(ft.evidenceChunks(many).reduce((n,c)=>n+c.text.length,0)<=42000);
 const long='x'.repeat(5000)+' final token here.';const chunks=ft.chunkParagraphs([{text:long,section:'Methods',page:1}]);assert(chunks.some(c=>c.text.includes('final token')));
 const archives=w.modelArchives.length;el('crit-question').value='Edited question';editRows([{title:'Population',condition:'Adults aged 18 or older',uncertain:'Children',definition:''}]);await ft.saveCriteria();assert.equal(w.criteriaEdited,true);assert.equal(w.pilot.rounds.length,0);assert.equal(w.criteria.rows[0].condition,'Adults aged 18 or older');assert.equal(w.modelArchives.length,archives+1);assert.equal(w.docs.r.kind,'pdf');
 // XML evidence must not prevent a PDF retry, and a failed retry must preserve it.
 w=setup();w.docs.r={kind:'xml',source:'Synthetic XML',url:'https://example.org/fulltext'};ft.setDoc('r',{...doc,pdf:null});assert.equal(ft.retrievalDue(rec),true);
 ft.bindRetrieval(async()=>({got:null,attempts:[]}));await ft.findOpenAccess();assert.equal(w.docs.r.kind,'xml');assert.equal(w.docs.r.url,'https://example.org/fulltext');assert.equal(ft.retrievalDue(rec),false,'Respect retry cooldown after a failed PDF lookup');
 // Auto handoff: additions preserve valid work, removal/metadata changes invalidate it.
 w=setup();let incoming={criteria:w.criteria,criteriaSig:'criteria',records:[rec,{...rec,uid:'r2'}],updatedAt:'now'};
 ft.bindHandoff(incoming);await ft.importFromScreening();assert.equal(w.records.length,2);
 w.full.human.r={decision:'include'};await ft.importFromScreening();assert.equal(w.full.human.r.decision,'include');
 const beforeCancel=JSON.stringify(w);sandbox.confirm=()=>false;await ft.clearSource();assert.equal(JSON.stringify(w),beforeCancel,'Cancelling Clear must preserve all workspace state');sandbox.confirm=()=>true;
 await ft.clearSource();assert.equal(w.records.length,0);assert.equal(w.sourceCleared,true);assert.equal(incoming.records.length,2);assert.equal(w.docs.r.kind,'pdf');assert.equal(w.modelArchives.at(-1).records.length,2);
 await ft.importFromScreening();assert.equal(w.records.length,0);
 w=structuredClone(w);ft.set(w);await ft.importFromScreening();assert.equal(w.records.length,0,'Clear persists across reload');
 await ft.restoreSource();assert.equal(w.records.length,2);assert.equal(w.sourceCleared,false);assert.equal(Object.keys(w.full.human).length,0);
 w.criteriaEdited=true;w.criteria={rows:[{title:'Population',condition:'Local custom rule'}]};w.criteriaSig='custom';
 incoming={...incoming,criteriaSig:'new-upstream',records:[{...rec,title:'Updated title'}]};ft.bindHandoff(incoming);await ft.importFromScreening();assert.equal(w.criteriaSig,'custom');assert.equal(w.records[0].title,'Updated title');
 ft.bindHandoff({...incoming,records:[]});ft.setBusy('full');await ft.importFromScreening();assert.equal(w.records.length,1);ft.setBusy('');await ft.importFromScreening();assert.equal(w.records.length,0,'Empty upstream results remove old records');
 assert(!html.includes('id="import-ta"'));
 // Background retrieval runs without a manual button, skips existing files and backs off failures.
 w=setup();w.docs={};ft.set(w);let lookups=0;
 ft.bindRetrieval(async()=>{lookups++;return {got:{kind:'xml',source:'Synthetic OA'},attempts:[]};});
 await ft.findOpenAccess();assert.equal(lookups,1);assert.equal(w.docs.r.kind,'xml');await ft.findOpenAccess();assert.equal(lookups,1);
 w.docs={};ft.bindRetrieval(async()=>{lookups++;return {got:null,attempts:[{source:'OA',status:'unavailable'}]};});
 await ft.findOpenAccess();assert.equal(w.docs.r.kind,'none');assert(Date.parse(w.docs.r.retryAt)>Date.now());const failedCount=lookups;await ft.findOpenAccess();assert.equal(lookups,failedCount);
 w.docs.r.retryAt=new Date(0).toISOString();await ft.findOpenAccess();assert.equal(lookups,failedCount+1);
 w.docs={};ft.setBusy('full');await ft.findOpenAccess();assert.equal(lookups,failedCount+1);ft.setBusy('');
 let release;ft.bindRetrieval(()=>new Promise(resolve=>{release=resolve;}));const pending=ft.findOpenAccess();await Promise.resolve();await Promise.resolve();
 await ft.clearSource();release({got:{kind:'pdf',source:'Synthetic'},attempts:[]});await pending;assert.equal(w.records.length,0);assert.equal(w.docs.r,undefined,'Cancelled download must not revive cleared results');
 assert(!html.includes('id="find-oa"'));assert(!html.includes('id="stop-find"'));
 const cardRecord={...rec,title:'A complete title <with markup>',authors:['First Author','Second Author'],journal:'Example Journal',year:'2024',volume:'12',issue:'3',pages:'45–51',abstract:'Abstract <content>'};
 w=setup();let card=ft.sourceRecordCard(cardRecord,30);assert(card.includes('#'+w.sourceNumbers.byUid['uid:r']));assert(card.includes('A complete title &lt;with markup&gt;'));assert(card.includes('First Author, Second Author'));assert(card.includes('12(3): 45–51'));assert(card.includes('aria-expanded="false"'));assert(card.includes('Abstract &lt;content&gt;'));
 ft.sourceDetailsOpen.add('r|abstract');card=ft.sourceRecordCard(cardRecord,30);assert(card.includes('aria-expanded="true" aria-controls="source-abstract-30"'));assert(card.includes('id="source-abstract-30" aria-label="Abstract">'));assert(!html.includes('<tbody id="doc-rows">'));

 assert.equal(ft.firstAuthorGivenName({authors:['Smith, John A.']}),'John');
 assert.equal(ft.firstAuthorGivenName({authors:['John Smith']}),'John');
 assert.equal(ft.firstAuthorGivenName({authors:['Smith JA']}),'JA');
 assert.equal(ft.firstAuthorGivenName({authors:[]}),'');
 assert(card.includes(' · First 2024</div>'));assert(card.indexOf(' · First 2024')<card.indexOf('<h3'));
 const fullPanel=card.match(/id="source-fulltext-30"[^>]*>([\s\S]*?)<\/section>/)[1];
 const abstractPanel=card.match(/id="source-abstract-30"[^>]*>([\s\S]*?)<\/section>/)[1];
 assert(abstractPanel.includes('<div class="source-abstract-fulltext">'+fullPanel+'</div>'));
 const cardIds=[...card.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);assert.equal(new Set(cardIds).size,cardIds.length,'Shared full-text content must not duplicate IDs');

 assert.equal(ft.fulltextPrimaryBadge([{kind:'xml'},{kind:'pdf'}]),'');
 assert.equal(ft.fulltextPrimaryBadge([{kind:'pdf'}]),'');
 assert(ft.fulltextPrimaryBadge([{kind:'pdf'},{kind:'pdf'}]).includes('Primary'));
 // Full-text links use real source metadata and reject executable URL schemes.
 w=setup();w.docs.r={kind:'pdf',source:'Synthetic repository',url:'https://example.org/synthetic-report.pdf'};ft.setDoc('r',{...doc,pdf:new Blob(['%PDF-1.7 synthetic'])});
 card=ft.sourceRecordCard(rec,0);assert(card.includes('data-original-pdf="r" aria-haspopup="dialog" aria-controls="reader-dialog"'));assert(card.includes('synthetic-report.pdf'));assert(card.includes('Full text retrieved from Synthetic repository'));assert(!card.includes('>Primary</span>'));assert(card.includes('data-manage="r" aria-haspopup="dialog" aria-controls="manage-dialog"'));
 w.docs.r.url='javascript:alert(1)';card=ft.sourceRecordCard(rec,0);assert(!card.includes('javascript:'));assert(card.includes('class="source-file-link" type="button" data-original-pdf="r"'));
 w.docs={};ft.setDoc('r',{...doc,pdf:null});card=ft.sourceRecordCard(rec,0);assert(!card.includes('>Primary</span>'));assert(card.includes('No PDF saved yet.'));
 // Uploaded names are shown verbatim; legacy File names are recovered from saved content.
 w=setup();w.docs.r={kind:'pdf',filename:'Original full title 2026.pdf'};ft.setDoc('r',{...doc,pdf:new Blob(['%PDF synthetic'])});assert(ft.sourceRecordCard(rec,0).includes('Original full title 2026.pdf'));
 delete w.docs.r.filename;ft.setDoc('r',{...doc,pdf:{name:'Legacy original name.pdf'}});assert(ft.sourceRecordCard(rec,0).includes('Legacy original name.pdf'));
 w.docs.r={kind:'xml'};ft.setDoc('r',{...doc,pdf:null});card=ft.sourceRecordCard(rec,0);assert(!card.includes('Full text (XML)'));assert(!card.includes('data-original-pdf='));assert(card.includes('No PDF saved yet.'));
 // Both import dialogs expose equivalent inputs and compatible file formats.
 const ta=fs.readFileSync(require('node:path').join(__dirname,'../title-abstract-screening.html'),'utf8');
 const between=(s,a,b)=>s.slice(s.indexOf(a),s.indexOf(b,s.indexOf(a)));
 const dialog=page=>between(page,'<dialog id="import-dialog"','</dialog>');
 const extensions=page=>dialog(page).match(/id="import-file"[^>]*accept="([^"]+)"/)[1].split(',').sort();
 assert.deepEqual(extensions(html),extensions(ta));
 for(const page of [html,ta])for(const control of ['import-database','import-file','confirm-import','close-import','import-message']){
  assert(dialog(page).includes('id="'+control+'"'));
 }
 assert(html.indexOf('id="open-import"')<html.indexOf('id="clear-source"'));
 const file=(name,contents)=>({name,size:contents.length,text:async()=>contents});
 const fixtures=[['ris','TY  - JOUR\nTI  - Synthetic RIS\nAB  - Synthetic abstract\nER  -'],['nbib','PMID- 123456\nTI  - Synthetic NBIB\nAB  - Synthetic abstract\n'],['csv','Title,Abstract,DOI\n"Synthetic, CSV","Two lines\nof abstract",10.1234/csv'],['tsv','Title\tAbstract\nSynthetic TSV\tSynthetic abstract'],['json',JSON.stringify({source:{records:[{title:'Synthetic JSON',abstract:'Synthetic abstract'}]}})],['txt','%0 Journal Article\n%T Synthetic EndNote\n%X Synthetic abstract\n'],['ciw','FN Clarivate\nPT J\nTI Synthetic WoS\nAB Synthetic abstract\nER\nEF']];
 for(const [ext,contents] of fixtures){w=ft.defaults();ft.set(w);const run=await ft.importFile(file('synthetic.'+ext,contents),'Synthetic source');assert.equal(run.added,1,ext);assert(w.records[0].abstract,ext);assert.equal(w.imports[0].records[0].provenance[0].db,'Synthetic source');}
 w=setup();const prior=w.records.length;
 await assert.rejects(ft.importFile(file('invalid.csv','Title\n"Unclosed'),'Synthetic'),/unclosed/);
 await assert.rejects(ft.importFile({name:'big.ris',size:81*1024*1024},'Synthetic'),/80 MB/);
 await assert.rejects(ft.importFile(file('empty.json','[]'),'Synthetic'),/No bibliographic/);
 assert.equal(w.records.length,prior);
 const local=file('synthetic.json',JSON.stringify([{title:'Duplicate',doi:'https://doi.org/10.1234/test'},{title:'Synthetic local',doi:'10.1234/local',abstract:'Synthetic abstract'}]));
 w.full.human.r={decision:'include'};let run=await ft.importFile(local,'Synthetic');assert.equal(run.added,1);assert.equal(w.full.human.r.decision,'include');
 const localId=w.records[1].uid;assert.equal((await ft.importFile(local,'Synthetic')).added,0);
 w=structuredClone(w);ft.set(w);ft.bindHandoff({records:[rec],criteria:w.criteria,criteriaSig:w.criteriaSig,updatedAt:'import-test'});await ft.importFromScreening();assert.equal(w.records.length,2);assert.equal(w.records[1].uid,localId);
 ft.bindHandoff({records:[],criteria:w.criteria,criteriaSig:w.criteriaSig,updatedAt:'empty-test'});await ft.importFromScreening();assert.equal(w.records.length,2,'Local imports remain when upstream is empty');assert(w.records.some(r=>r.uid===localId));
 await ft.clearSource();assert.equal(w.imports.length,0);assert.equal(w.records.length,0);
 await ft.importFile(file('after-clear.json',JSON.stringify([{title:'Synthetic after clear',doi:'10.1234/after'}])),'Synthetic');assert.equal(w.sourceCleared,true);
 await ft.importFromScreening();assert.equal(w.records.length,1,'Import does not restore cleared upstream');
 let retrieved=0;ft.bindRetrieval(async()=>{retrieved++;return {got:{kind:'xml',source:'Synthetic'},attempts:[]}});await ft.findOpenAccess();assert.equal(retrieved,1,'Locally imported records retrieve even after Clear');
 const beforeFailure=JSON.stringify(w);ft.bindSave(async()=>{throw Error('Synthetic storage failure')});
 await assert.rejects(ft.importFile(file('failed.json','[{"title":"Synthetic failure"}]'),'Synthetic'),/storage failure/);assert.equal(JSON.stringify(ft.get()),beforeFailure,'Failed saves roll back the import');ft.bindSave(async()=>{});


 // The manager locks background work, persists one safe link without making it AI evidence,
 // validates matching PDFs, and archives replaced/removed screening decisions.
 ft.bindManagerStorage();w=setup();ft.setDoc('r',{...doc,uid:'r'});ft.openFulltextManager('r');assert.equal(ft.manager().busy,'manage');
 assert.equal(el('manage-report').textContent,rec.title);
 await ft.saveManagedLink('https://example.org/first');await ft.saveManagedLink('https://example.org/second');assert.equal(Object.keys(w.fulltextLinks).length,1);assert.equal(w.fulltextLinks.r.url,'https://example.org/second');
 await assert.rejects(ft.saveManagedLink('javascript:alert(1)'),/valid/);assert.equal(ft.safeFulltextLink('https://user:password@example.org'), '');
 const syntheticPdf=new Blob(['%PDF-1.7 synthetic test fixture'],{type:'application/pdf'});syntheticPdf.name='synthetic.pdf';
 await assert.rejects(ft.uploadManagedPdf(new Blob(['not a PDF'])),/valid PDF/);
 await assert.rejects(ft.uploadManagedPdf({size:41*1024*1024}),/40 MB/);
 ft.bindPdf(async()=>[{page:1,text:'Completely unrelated synthetic report'}]);await assert.rejects(ft.uploadManagedPdf(syntheticPdf),/does not match/);
 ft.bindPdf(async()=>[{page:1,text:'10.1234/test'}]);await assert.rejects(ft.uploadManagedPdf(syntheticPdf),/too little readable/);
 const pages=[1,2,3].map(page=>({page,text:'Synthetic report DOI: 10.1234/test. These are synthetic full text sentences for testing document replacement. Each page contains readable text with more than five words.'}));
 ft.bindPdf(async()=>pages);w.full.human.r={decision:'include'};await ft.uploadManagedPdf(syntheticPdf);assert.equal(w.docs.r.filename,'synthetic.pdf');assert.equal(w.docs.r.source,'Uploaded locally');assert(!w.full.human.r);assert(w.modelArchives.length);
 const beforeUploadFailure=JSON.stringify(w);ft.bindSave(async()=>{throw Error('Synthetic quota exceeded')});await assert.rejects(ft.uploadManagedPdf(syntheticPdf),/quota/);assert.equal(JSON.stringify(ft.get()),beforeUploadFailure);ft.bindSave(async()=>{});w=ft.get();
 await ft.removeManagedItem('file');assert.equal(w.docs.r.kind,'none');assert.equal(w.fulltextLinks.r.url,'https://example.org/second');assert.equal(ft.summary().retrieved,0,'A link alone is not readable evidence');
 await ft.removeManagedItem('link');assert(!w.fulltextLinks.r);ft.closeFulltextManager();assert.equal(ft.manager().busy,'');assert.equal(ft.manager().id,'');

 // Saved original PDF bytes are embedded, while XML stays clearly labelled as extracted text.
 await Promise.resolve();await Promise.resolve();
 w=setup();ft.bindManagerStorage();const originalPdf=new Blob(['%PDF-1.7 synthetic original bytes'],{type:'application/pdf'});
 ft.setDoc('r',{...doc,uid:'r',kind:'pdf',pdf:originalPdf});await ft.openReader('r',true);
 assert.equal(el('reader-original').hidden,false);assert.equal(el('reader-body').hidden,true);assert.match(el('reader-original').src,/^blob:/);assert.equal(el('reader-original').src,el('reader-pdf').href);
 assert.equal(await (await fetch(el('reader-original').src)).text(),await originalPdf.text(),'Viewer must use the original PDF bytes');
 const oldPdfUrl=el('reader-original').src;ft.setDoc('r',{...doc,uid:'r',kind:'xml',pdf:null});await ft.openReader('r');
 assert.equal(el('reader-original').hidden,true);assert.equal(el('reader-body').hidden,false);assert.match(el('reader-meta').textContent,/Only XML full text is saved/);assert(el('reader-body').innerHTML.includes('All participants were children'));
 await assert.rejects(fetch(oldPdfUrl));ft.releaseReaderPdf();
 el('reader-body').innerHTML='unchanged';await ft.openReader('r',true);assert.equal(el('reader-body').innerHTML,'unchanged','Original PDF action must never fall back to XML');

 // Local criteria import is a reviewable draft; applying it uses the existing reset/archive flow.
 w=setup();const originalCriteria=JSON.stringify(w.criteria);let snapshot=await ft.parseCriteriaFile(file('criteria.csv','Dimension,Inclusion,Exclusion\nPopulation,Adults,Children'));
 assert.equal(snapshot.rows[0].condition,'Adults');assert.equal(snapshot.rows[0].uncertain,'Children');
 snapshot=await ft.parseCriteriaFile(file('criteria.json',JSON.stringify({rows:[{title:'Population',condition:'Adults'}]})));assert.equal(snapshot.rows[0].title,'Population');
 snapshot=await ft.parseCriteriaFile(file('criteria.txt','Inclusion criteria\nPopulation: Adults'));assert.equal(snapshot.rows[0].condition,'Adults');
 await assert.rejects(ft.parseCriteriaFile({name:'huge.docx',size:16*1024*1024}),/15 MB/);
 await assert.rejects(ft.parseCriteriaFile(file('empty.txt','')),/empty/);
 await ft.importLocalCriteria(file('local-criteria.csv','Dimension,Inclusion\nPopulation,Adults over 21'));
 assert.equal(JSON.stringify(w.criteria),originalCriteria,'Selecting a file must not activate criteria before Save');assert.equal(el('criteria-editor').hidden,false);el('crit-manual-frame').handlers.load();assert.equal(editorSnapshot.rows[0].condition,'Adults over 21');
 w.full.human.r={decision:'include'};editRows([{title:'Population',condition:'Adults over 21',uncertain:'Children',definition:''}]);
 await ft.saveCriteria();assert.equal(w.criteriaImportName,'local-criteria.csv');assert.equal(w.criteriaEdited,true);assert.equal(w.criteria.rows[0].condition,'Adults over 21');assert.equal(Object.keys(w.full.human).length,0);assert(w.modelArchives.length);
 assert(html.indexOf('id="crit-restore"')<html.indexOf('id="crit-import"'));
 assert.equal(between(html,'/* Reading a criteria file.','let pendingCriteriaImport=').trim(),between(ta,'/* Reading a criteria file.','function validCriteriaUpload(').trim());

 // Manual Download retries missing PDFs despite XML/backoff/not-retrievable, retaining original PDFs.
 w=setup();w.records.push({...rec,uid:'missing',doi:'10.1234/missing'},{...rec,uid:'saved',doi:'10.1234/saved'});w.docs.r={kind:'xml',hash:'xml',retryAt:'2999-01-01'};w.docs.missing={kind:'not-retrievable',source:'Marked not retrievable'};w.docs.saved={kind:'pdf'};ft.set(w);
 ft.setDoc('r',{...doc,uid:'r',kind:'xml',pdf:null});ft.setDoc('missing',null);ft.setDoc('saved',{...doc,uid:'saved',pdf:originalPdf});
 let manualLookups=[];ft.bindRetrieval(async(r,base,signal,email,options)=>{assert.equal(options.pdfOnly,true);manualLookups.push(r.uid);return r.uid==='r'?{got:{kind:'pdf',file:originalPdf,source:'Synthetic PDF provider',url:'https://example.org/report.pdf',paras:pages.map(p=>({...p,section:'Body'}))},attempts:[]}:{got:null,attempts:[{source:'Synthetic',status:'unavailable'}]};});ft.bindManagerStorage();
 await ft.downloadFulltextPdfs();assert.equal(manualLookups.join(','),'r,missing');assert.equal(w.docs.r.kind,'pdf');assert.equal(w.docs.saved.kind,'pdf');assert.equal(w.docs.missing.kind,'not-retrievable');
 await ft.downloadFulltextPdfs();assert.equal(manualLookups.join(','),'r,missing,missing','Manual retry ignores prior failed attempt');
 ft.bindRetrieval(async()=>({got:null,attempts:[]}));w.docs.r={kind:'xml',source:'Existing XML'};ft.setDoc('r',{...doc,uid:'r',kind:'xml',pdf:null});await ft.downloadFulltextPdfs();assert.equal(w.docs.r.kind,'xml','Failed PDF download must preserve XML evidence');
 // Retrieval uses the browser module, without model/local-backend discovery.
 assert(!between(html,'async function downloadFulltextPdfs(){','// A PDF is matched').includes('findTypesafeBackend'));
 assert(!between(html,'async function findOpenAccess(){','async function downloadFulltextPdfs(){').includes('findTypesafeBackend'));
 assert(html.indexOf('id="download-source"')<html.indexOf('id="doc-rows"'));assert(html.indexOf('id="clear-source"')>html.indexOf('id="doc-rows"'));

 // Record actions respect local provenance and suppress stale handoffs after a return.
 w=setup();w.records[0]={...rec,taDecision:'yes'};ft.set(w);await ft.removeSourceRecord('r');assert.equal(w.records.length,0,'Upstream reports can be deleted');
 ft.bindHandoff({records:[{...rec,taDecision:'yes'}],criteria:w.criteria,criteriaSig:w.criteriaSig,updatedAt:'deleted'});await ft.importFromScreening();assert.equal(w.records.length,0,'Deleted upstream record must stay deleted on sync');
 w=setup();w.records[0]={...rec,taDecision:'yes'};ft.set(w);
 w.imports=[{id:'local',records:[{...rec,uid:'local',doi:'10.1234/local',title:'Local synthetic report'}]}];w.records.push(w.imports[0].records[0]);ft.set(w);
 assert.equal(ft.isLocalSourceRecord(w.records[1]),true);assert(ft.sourceRecordCard(w.records[1],1).includes('data-move-screening="local" disabled'));await ft.removeSourceRecord('local',true);assert.equal(w.records.length,2,'Local imports cannot move upstream');assert(!w.returnedRecords);await ft.removeSourceRecord('local');assert.equal(w.records.length,1);assert.equal(w.imports[0].records.length,0);
 w.full.human.r={decision:'include'};await ft.removeSourceRecord('r',true);assert.equal(w.records.length,0);assert.equal(w.returnedRecords.length,1);assert.equal(w.returnedRecords[0].record.title,rec.title);assert(w.modelArchives.length);
 const returnId=w.returnedRecords[0].id;assert.equal(ft.allowedReturnedRecord({...rec,taDecision:'yes'}),false);assert.equal(ft.allowedReturnedRecord({...rec,taDecision:'yes',returnId}),true);
 ft.bindHandoff({records:[{...rec,taDecision:'yes'}],criteria:w.criteria,criteriaSig:w.criteriaSig,updatedAt:'stale'});await ft.importFromScreening();assert.equal(w.records.length,0);
 ft.bindHandoff({records:[{...rec,taDecision:'yes',returnId}],criteria:w.criteria,criteriaSig:w.criteriaSig,updatedAt:'new'});await ft.importFromScreening();assert.equal(w.records.length,1);
 ft.bindSave(async()=>{throw Error('Synthetic save failure')});await ft.removeSourceRecord('r',true);assert.equal(ft.get().records.length,1,'Failed return must restore source');assert.equal(ft.get().returnedRecords[0].id,returnId);ft.bindSave(async()=>{});

 // Download has its own state; it does not lock other operations or clear model state.
 w=setup();w.docs.r={kind:'xml'};ft.setDoc('r',{...doc,uid:'r',kind:'xml',pdf:null});let started,releaseDownload;
 const began=new Promise(resolve=>{started=resolve});
 ft.bindRetrieval(async()=>{started();return new Promise(resolve=>{releaseDownload=resolve})});
 const downloading=ft.downloadFulltextPdfs();await began;
 assert.equal(ft.pdfDownloadState().busy,'');assert.equal(ft.pdfDownloadState().running,true);ft.renderSource();assert.equal(el('clear-source').disabled,true);assert.equal(el('open-import').disabled,false);
 assert(ft.sourceRecordCard(rec,0).includes('aria-controls="manage-dialog" disabled'));
 await ft.clearSource();assert.equal(w.records.length,1);ft.openFulltextManager('r');assert.equal(ft.manager().id,'');
 await ft.removeSourceRecord('r',true);assert.equal(w.records.length,1,'Return is disabled during download');
 assert(ft.sourceRecordCard(rec,0).includes('data-move-screening="r" disabled'));
 // Simulate an independent upstream removal while the request is in flight.
 w.records=[];ft.set(w);
 releaseDownload({got:{kind:'pdf',file:originalPdf,paras:pages,source:'Synthetic'},attempts:[]});await downloading;assert.equal(w.records.length,0,'Completed download must not restore a returned record');
 w=setup();w.docs.r={kind:'xml'};ft.setDoc('r',{...doc,uid:'r',kind:'xml',pdf:null});let startedAgain;const beganAgain=new Promise(resolve=>startedAgain=resolve);
 ft.bindRetrieval(async(rec,base,signal)=>{startedAgain();return new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(new DOMException('Stopped','AbortError')),{once:true}))});
 const pendingStop=ft.downloadFulltextPdfs();await beganAgain;ft.setBusy('full');await ft.downloadFulltextPdfs();await pendingStop;assert.equal(ft.pdfDownloadState().busy,'full','Stopping download must not stop or unlock model screening');ft.setBusy('');

 // Permanent numbers survive removal, reordering, reload and return/re-import; new records append.
 w=setup();w.records=[{...rec,uid:'one',doi:'10.1234/one',title:'One'},{...rec,uid:'two',doi:'10.1234/two',title:'Two'},{...rec,uid:'three',doi:'10.1234/three',title:'Three'}];w.sourceNumbers=undefined;ft.set(w);
 const originalNumbers=structuredClone(w.sourceNumbers.byUid);assert.equal(originalNumbers['uid:three'],3);
 w.records=w.records.filter(r=>r.uid!=='two').reverse();ft.set(w);assert.equal(w.sourceNumbers.byUid['uid:three'],3);assert.equal(w.sourceNumbers.byUid['uid:one'],1);assert(ft.sourceRecordCard(w.records[0],0).includes('#3'));
 w=structuredClone(w);w.records.push({...rec,uid:'four',doi:'10.1234/four',title:'Four'});ft.set(w);assert.equal(w.sourceNumbers.byUid['uid:four'],4);
 w.records.push({...rec,uid:'two-returned',doi:'10.1234/two',title:'Two'});ft.set(w);assert.equal(w.sourceNumbers.byUid['uid:two-returned'],2);
 await ft.clearSource();w.records=[{...rec,uid:'five',doi:'10.1234/five',title:'Five'}];ft.set(w);assert.equal(w.sourceNumbers.byUid['uid:five'],5);

 // Exercise the actual Save criteria click handler, including visible failures and retry.
 w=setup();const upstreamCriteria=structuredClone(w.criteria);let savedCriteriaState;
 let formRow={'.crit-title':'','.crit-condition':'Adults aged 21 or older','.crit-uncertain':'','.crit-definition':''};
 el('crit-question').value='Synthetic edited review';el('criteria-editor').hidden=false;
 el('crit-manual-frame').contentWindow.aimstepManualEditor.read=()=>({rows:[{title:formRow['.crit-title'],condition:formRow['.crit-condition'],uncertain:formRow['.crit-uncertain'],definition:formRow['.crit-definition']}]});ft.ready();
 ft.bindSave(async()=>{savedCriteriaState=structuredClone(ft.get())});
 await el('crit-save').handlers.click();assert.equal(el('crit-error').hidden,false);assert.match(el('crit-error').textContent,/needs a name/);assert.equal(savedCriteriaState,undefined);
 formRow['.crit-title']='Population';ft.setBusy('full');await el('crit-save').handlers.click();assert.match(el('crit-error').textContent,/still running/);ft.setBusy('');
 const beforeFailedSave=JSON.stringify(ft.get());ft.bindSave(async()=>{throw Error('Synthetic storage failure')});
 await el('crit-save').handlers.click();assert.equal(JSON.stringify(ft.get()),beforeFailedSave);assert.match(el('crit-error').textContent,/Synthetic storage failure/);assert.equal(el('criteria-editor').hidden,false);assert.equal(el('crit-save').disabled,false);
 ft.bindSave(async()=>{savedCriteriaState=structuredClone(ft.get())});
 await el('crit-save').handlers.click();assert.equal(savedCriteriaState.criteriaEdited,true);assert.equal(savedCriteriaState.criteria.rows[0].condition,'Adults aged 21 or older');assert.equal(el('crit-error').hidden,true);
 w=structuredClone(savedCriteriaState);ft.set(w);ft.bindHandoff({records:[rec],criteria:upstreamCriteria,criteriaSig:'upstream-changed',updatedAt:'after-save'});await ft.importFromScreening();assert.equal(w.criteria.rows[0].condition,'Adults aged 21 or older','Upstream sync must not replace edited criteria');
 assert.equal(JSON.parse(ft.ftPrompt(rec,doc,0)).criteria.length,0,'Editing criteria invalidates the previously saved screening stages');
 w.screeningStages={version:2,sourceSig:w.criteriaSig,elements:sandbox.AimstepScreeningStages.seed(w.criteria)};
 assert.equal(JSON.parse(ft.ftPrompt(rec,doc,0)).criteria[0].inclusionRule,'Adults aged 21 or older');
 ft.ready();formRow['.crit-condition']='';formRow['.crit-uncertain']='Children under 21';await el('crit-save').handlers.click();assert.equal(ft.get().criteria.rows[0].uncertain,'Children under 21','An exclusion-only criterion is valid');
 // Saved limits must reach the actual model request alongside domain rules.
 el('crit-manual-frame').contentWindow.aimstepManualEditor.read=()=>({framework:'PICO',rows:[{title:'Population',condition:'Adults',uncertain:'',definition:''},{title:'Limits',condition:'Language: English\nPublication date: From 2020-01-01',uncertain:'',definition:''}],manualEditor:{language:'English'}});ft.ready();
 await ft.saveCriteria();
 w.screeningStages={version:2,sourceSig:w.criteriaSig,elements:sandbox.AimstepScreeningStages.seed(w.criteria)};
 assert.equal(JSON.parse(ft.ftPrompt(rec,doc,0)).criteria[1].inclusionRule,'Language: English\nPublication date: From 2020-01-01');assert.equal(ft.get().criteria.manualEditor.language,'English');
 const known=new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]));for(const id of elements.keys())assert(known.has(id),'Missing UI element: '+id);
 console.log('PASS: full-text startup bindings, evidence validation, criterion conflicts, review scopes, five exports, calibration, snapshots, model requests, reason gating and bounded retrieval');
})().catch(e=>{console.error(e);process.exitCode=1});
