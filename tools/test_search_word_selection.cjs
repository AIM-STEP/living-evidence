// Search words are chosen like databases (synthetic): tick the elements to search; their words are generated
// by Generate in Search strategies, and words of an unchanged element are reused.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const html=fs.readFileSync('search-strategy.html','utf8');
const between=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i);assert(i>=0&&j>i,a);return html.slice(i,j);};
const code=between('const frameworkElements={','function currentFramework(){')+between('function wordElementChoices(){','function renderFrameworkOptions(){')
 +between('// Search words are chosen like databases','function safeState(')+between('function searchWordsReady(){','function renderStrategies(){')
 +between("const wordRuleKey=",'async function fillConceptWords(')+between('async function generate(){','function normalizedDoi(')+between('// Notes on words left out','function recallInputs(');
const el={};const $=id=>el[id]||={innerHTML:'',textContent:''};const notices=[];let fills=0;
const ctx=vm.createContext({$,state:{concepts:[],dismissedCriteria:['INC-02'],queries:{pubmed:{text:'#1 old'}},databases:['pubmed'],
  criteriaSnapshot:{rows:[{id:'INC-01',title:'Population',condition:'Adults with psoriatic arthritis'},{id:'INC-02',title:'Intervention',condition:'Exercise therapy'},{id:'INC-05',title:'Study design',condition:'Randomised controlled trials'}]}},
 norm:v=>String(v||'').trim().toLowerCase(),esc:v=>String(v).replace(/</g,'&lt;'),uid:()=> 'c'+Math.random().toString(36).slice(2),roleFor:t=>/design/i.test(t)?'design':/outcome/i.test(t)?'outcomes':/population/i.test(t)?'population':/intervention/i.test(t)?'intervention':'other',
 currentFramework:()=> 'PICO',renderFrameworkOptions(){},renderStrategies(){},saveDraft(){},toast(){},fingerprint:v=>JSON.stringify(v),lines:v=>String(v||'').split('\n').filter(Boolean),
 globalThis:{},localStorage:{},scope:'synthetic',busy:false,generating:false,strategyStartedAt:null,modelController:null,AbortController,Date,
 notice:(id,text,kind)=>notices.push([id,text,kind]),checkUpstream(){},validateLimits(){},setGenerating(){},renderStrategyTiming(){},strategyProgress(){},checkRecall:async()=>{},
 isUnreachable:()=>false,explainUnreachable:async()=>'',now:()=> 'synthetic',SP:{VERSION:'v2'},countQueries:async()=>[],machineStrategies:async()=>({pubmed:{text:'#1 new'}}),fillChineseTerms:async()=>{},

 fillConceptWords:async()=>{fills++;for(const c of ctx.state.concepts){c.terms=c.label==='Study design'?'':'word';c.expansionStale=false;c.wordAudit={ruleKey:ctx.wordRuleKey(c),version:ctx.SP.VERSION};}return {notes:new Map([['x','Adults is left to screening.']])};}});
vm.runInContext(code.replace(/^const frameworkElements=/,'var frameworkElements=').replace('const wordRuleKey=','var wordRuleKey='),ctx);
(async()=>{
 ctx.renderConcepts();
 const boxes=el['word-elements'].innerHTML;
 assert.equal((boxes.match(/type="checkbox"/g)||[]).length,5,'every PICO element is listed');
 assert(!/checked/.test(boxes)&&boxes.includes('Adults with psoriatic arthritis'),'the eligibility rule is shown under the element');
 assert.match(boxes,/value="Comparison"  disabled/,'an element without an eligibility rule cannot be ticked');
 assert(!ctx.searchWordsReady(),'nothing ticked: Generate is off');
 ctx.selectWordElement('Study design',true);ctx.selectWordElement('Population',true);ctx.selectWordElement('Intervention',true);
 assert.deepEqual(ctx.state.concepts.map(c=>c.label),['Population','Intervention','Study design'],'elements keep the framework order');
 assert.equal(ctx.state.concepts[1].sourceRule,'Exercise therapy');assert.deepEqual([...ctx.state.dismissedCriteria],[]);
 assert(ctx.state.queries.pubmed.wordsChanged,'a changed selection marks the strategy for regeneration');
 assert.equal((el['word-elements'].innerHTML.match(/checked/g)||[]).length,3);
 assert(ctx.searchWordsReady());
 // Generate: words first, then the strategies. An element without words stops with its name.
 await ctx.generate();assert.equal(fills,1);
 assert(notices.some(n=>n[2]==='error'&&/No search words could be generated for Study design/.test(n[1])),JSON.stringify(notices));
 assert.equal(ctx.state.queries.pubmed.text,'#1 old','strategies are kept when words fail');
 ctx.selectWordElement('Study design',false);assert.deepEqual([...ctx.state.dismissedCriteria],['INC-05']);
 notices.length=0;await ctx.generate();assert.equal(fills,1,'the remaining elements already have words');assert.equal(ctx.state.queries.pubmed.text,'#1 new');
 // Unchanged elements reuse their words; a changed eligibility rule generates them again.
 await ctx.generate();assert.equal(fills,1,'no new word generation for unchanged elements');
 ctx.state.concepts[0].terms='word\npsoriatic arthritis[tiab]';await ctx.generate();assert.equal(fills,2,'stored words with database syntax are generated again');
 ctx.state.concepts[0].sourceRule='Adults with active psoriatic arthritis';notices.length=0;await ctx.generate();assert.equal(fills,3,'a changed rule generates the words again');assert(!notices.some(n=>n[0]==='generation-message'&&/left to screening/.test(n[1])),'notes are not shown');
 // A criterion whose ID is the framework's ID for another element (INC-04 is Outcomes in PICO) belongs to its own
 // kind: ticking Study design does not tick Outcomes (reported 2026-12-15).
 ctx.state.concepts=[];ctx.state.criteriaSnapshot={rows:[{id:'INC-01',title:'Population',condition:'Adults with psoriatic arthritis'},{id:'INC-02',title:'Intervention',condition:'Exercise therapy'},{id:'INC-04',title:'Study design',condition:'Randomised controlled trials'}]};
 ctx.selectWordElement('Study design',true);ctx.renderConcepts();
 const ticked=[...el['word-elements'].innerHTML.matchAll(/value="([^"]+)" (checked)?/g)].filter(m=>m[2]).map(m=>m[1]);
 assert.deepEqual(ticked,['Study design'],el['word-elements'].innerHTML);
 assert.equal(ctx.state.concepts[0].criterionId,'INC-04');
 assert.match(el['word-elements'].innerHTML,/value="Outcomes"  disabled/,'Outcomes has no criterion of its own');
 ctx.state.criteriaSnapshot.rows.push({id:'X9',title:'Primary outcome',condition:'ACR20 response'});ctx.renderConcepts();
 assert.match(el['word-elements'].innerHTML,/<small>ACR20 response<\/small>[^]*?<\/label>/);assert(/value="Outcomes"  ><span>Outcomes<small>ACR20/.test(el['word-elements'].innerHTML),'a differently titled outcome criterion is matched by its kind');
 // The author's own strategy: Generate keeps it for its own database, translates it for the others and adds the
 // limits, with no model call, even with no element ticked.
 ctx.state.concepts=[];fills=0;ctx.state.databases=['pubmed','europepmc'];
 ctx.ownStrategy=(id,text,from)=>({text:(from===id?text:'translated('+text+')')+' +limits('+id+')',notes:[],userStrategy:true});
 ctx.state.userStrategy={text:'#1 "own"[tiab]',db:'pubmed'};
 assert(ctx.canGenerate()&&!ctx.searchWordsReady());
 await ctx.generate();assert.equal(fills,0,'no model call for an author strategy');
 assert.deepEqual([ctx.state.queries.pubmed.text,ctx.state.queries.europepmc.text],['#1 "own"[tiab] +limits(pubmed)','translated(#1 "own"[tiab]) +limits(europepmc)']);
 await ctx.generate();assert.equal(ctx.state.queries.pubmed.text,'#1 "own"[tiab] +limits(pubmed)','limits are added to the original strategy, never twice');
 ctx.state.userStrategy=null;
 for(const id of ['add-concept','mw-start','mw-stop','word-element-picker','selected-words','expanded-words-panel'])assert(!html.includes('id="'+id+'"'),id+' is removed');
 for(const fn of ['extractElementKeywords','startMachineWords','renderWordTerms','uploadWords'])assert(!html.includes('function '+fn+'('),fn+' is removed');
 const renderer=html.slice(html.indexOf('function renderStrategies(){'),html.indexOf('function setBusy('));assert(renderer.includes("qn.textContent='';qn.hidden=true"));
 console.log('PASS: elements ticked like databases, rules shown, framework order, words generated by Generate and reused when unchanged, failed elements named, old word controls removed');
})().catch(e=>{console.error(e);process.exitCode=1});
