const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const html=fs.readFileSync(require('node:path').join(__dirname,'../search-strategy.html'),'utf8');
const compiler=html.slice(html.indexOf('const PROXIMITY='),html.indexOf('\nconst wait='));
const planner=html.slice(html.indexOf('function booleanInventory('),html.indexOf('// Query validation'));
const db=html.slice(html.indexOf('const DB={'),html.indexOf('\nconst params='));
const concepts=[{id:'a',label:'Population',terms:'asthma\nwheeze\nchildren',mesh:'Asthma',sourceRule:'Children with asthma'},{id:'b',label:'Intervention',terms:'drug A',mesh:''},{id:'c',label:'Intervention alternative',terms:'drug B',mesh:''}];
const plan={root:'root',nodes:[{id:'same',op:'OR',args:['c0t0','c0t1','c0m0'],reason:'Alternative disease terms'},{id:'population',op:'AND',args:['same','c0t2'],reason:'Both disease and age required'},{id:'treatment',op:'OR',args:['c1t0','c2t0'],reason:'Either eligible treatment'},{id:'root',op:'AND',args:['population','treatment'],reason:'Population with eligible treatment'}]};
let revision='v1';
const ctx={state:{concepts,criteriaSnapshot:{rows:[{condition:'Children with asthma receiving either drug A or drug B',uncertain:'Adults only'}]},limits:{apply:true,start:'2020-01-01',end:'',language:'',other:''},databases:['pubmed','scopus','ovid']},lines:v=>String(v||'').split('\n').filter(Boolean),dq:v=>'"'+v.replace(/"/g,'')+'"',isRctDesign:()=>false,now:()=>'',draftHash:()=>revision,clone:structuredClone,lastModel:{name:'synthetic'},validateConcepts:()=>concepts,searchWordsReady:()=>true,DOMException,requestModelJSON:async(prompt)=>{assert(prompt.includes('Adults only'));return structuredClone(plan)}};
ctx.SP=require('../app/search/pipeline.js');vm.createContext(ctx);vm.runInContext(db+compiler+planner+'\nglobalThis.databases=DB;',ctx);
(async()=>{
 const atoms=ctx.booleanInventory(concepts);ctx.validateBooleanPlan(plan,atoms);
 for(const id of Object.keys(ctx.databases)){const q=ctx.compileBooleanPlan(id,concepts,atoms,plan);assert(/\bAND\b/i.test(q.text));assert(/\bOR\b/i.test(q.text));assert(q.booleanAudit.plan===plan);assert(q.text.includes('children'));if(!['pubmed','europepmc','ovid'].includes(id))assert(!q.text.includes('MeSH Terms'));}
 const q=ctx.compileBooleanPlan('pubmed',concepts,atoms,plan);assert.equal((q.text.match(/Date - Publication/g)||[]).length,2);assert(q.text.includes('"drug A"[tiab]')&&q.text.includes('"drug B"[tiab]'));
 for(const mutate of [p=>p.nodes[0].args.push('invented'),p=>p.nodes[0].args.pop(),p=>p.nodes[0].args.push('c0t0'),p=>p.nodes[0].args.push('root'),p=>p.nodes[0].op='NOT']){const bad=structuredClone(plan);mutate(bad);assert.throws(()=>ctx.validateBooleanPlan(bad,atoms));}
 // Search strategy v2: the Boolean plan follows the criteria, without a model call. Without a relation every
 // element is required (AND); "drug A or drug B" in the criteria makes the two intervention elements one OR group.
 ctx.requestModelJSON=async()=>{throw Error('no model call for the Boolean plan')};
 let result=await ctx.machineStrategies(new AbortController().signal);
 assert.equal(result.pubmed.booleanAudit.plan.nodes.find(n=>n.id==='root').args.length,3);
 assert.match(result.pubmed.source,/Boolean plan from the criteria/);
 ctx.state.wordRelations=[{type:'alternatives',quote:'either drug A or drug B',concepts:['b','c']}];
 result=await ctx.machineStrategies(new AbortController().signal);
 const root=result.pubmed.booleanAudit.plan.nodes.find(n=>n.id==='root');assert.equal(JSON.stringify(root.args),'["e0","g0"]');
 // Numbered search lines: one per word or heading, one per group, the limit on its own line, the last line combining.
 const rows=result.pubmed.text.split('\n');
 assert.deepEqual(rows.map(r=>r.match(/^#(\d+) /)?.[1]),rows.map((_,i)=>String(i+1)),result.pubmed.text);
 assert(rows.includes('#6 "drug A"[tiab]')&&rows.includes('#8 #6 OR #7')&&rows.at(-1)==='#11 #9 AND #10',result.pubmed.text);
 const exec=ctx.executableQuery(result.pubmed.text);
 assert(exec.includes('(("drug A"[tiab]) OR ("drug B"[tiab]))')&&!/#\d/.test(exec)&&exec.includes('[Date - Publication]'),exec);
 assert.equal(ctx.executableQuery('"pain"[tiab]'),'"pain"[tiab]','text without numbered lines is the query itself');
 assert.equal(ctx.executableQuery('#1 "#2 trial"[tiab]\n#2 #1'),'"#2 trial"[tiab]','a reference inside a quoted phrase is text');
 assert.throws(()=>ctx.executableQuery('#1 "a"[tiab]\n#2 #1 OR #3'),/not an earlier line/);
 assert.throws(()=>ctx.executableQuery('#1 "a"[tiab]\n#1 "b"[tiab]'),/appears twice/);
 assert(result.ovid.text.split('\n').every((r,i)=>r.startsWith(i+1+' ')),result.ovid.text);
 assert(result.scopus.notes.some(n=>/Single query: .*TITLE-ABS-KEY/.test(n)&&!/#\d/.test(n)));
 const ac=new AbortController();ac.abort();await assert.rejects(()=>ctx.machineStrategies(ac.signal),/Stopped/);
 // The author's own strategy: kept as written, the selected limits added after it without a model.
 const own='#1 "psoriatic arthritis"[tiab]\n#2 "exercise"[tiab]\n#3 #1 AND #2';
 const lim=ctx.withLimits('pubmed',own,'pubmed');
 assert(lim.text.startsWith(own+'\n#4 (')&&lim.text.endsWith('\n#5 #3 AND #4'),lim.text);
 assert.equal(ctx.executableQuery(lim.text),'(("psoriatic arthritis"[tiab]) AND ("exercise"[tiab])) AND (("2020/01/01"[Date - Publication] : "3000/12/31"[Date - Publication]))');
 assert(lim.userStrategy&&!lim.manualEdited&&!lim.wordsChanged&&!lim.notes.some(n=>/written for/.test(n)));
 const single=ctx.withLimits('pubmed','"a"[tiab] OR "b"[tiab]','pubmed');
 assert(single.text.startsWith('("a"[tiab] OR "b"[tiab])\nAND ('),single.text);
 assert.match(ctx.withLimits('europepmc',own,'pubmed').notes[0],/written for PubMed and is used here as written/);
 ctx.state.limits={apply:true,start:'',end:'',language:'',other:''};
 assert.equal(ctx.withLimits('pubmed',own,'pubmed').text,own,'without limits the strategy is unchanged');
 ctx.state.limits={apply:true,start:'2020-01-01',end:'',language:'',other:''};
 console.log('PASS: Boolean plan from the criteria (OR within elements, AND between, OR for alternatives named in the criteria), 13 database compilers, one limits clause, audits, rejection of missing/invented/duplicate/cyclic/NOT plans, stale input and abort guards');
})().catch(e=>{console.error(e);process.exitCode=1});
