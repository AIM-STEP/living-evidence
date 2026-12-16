const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
test('proposal document survives tool, dashboard and project navigation without reloading',()=>{
 const node=()=>({hidden:false,dataset:{},attrs:{},classList:{toggle(){}},setAttribute(k,v){this.attrs[k]=v;},getAttribute(k){return this.attrs[k]||null;},removeAttribute(k){delete this.attrs[k];},appendChild(){},loads:0,set src(value){this.attrs.src=value;this.loads++;}});
 const nodes=new Map(),get=id=>{if(!nodes.has(id))nodes.set(id,node());return nodes.get(id);};
 const defaultFrame=node(),proposalFrames=new Map(),otherPage=node();let bound=0;
 const ctx={toolFiles:["eligibility.html","build-protocol.html"],renderTaskStatuses(){},URL,Map,defaultFrame,frame:defaultFrame,proposalFrames,otherPage,activeProject:{id:'first'},page:node(),toolset:node(),home:new URL('https://aimsetp.com/index.html'),isToolsetPage:()=>false,rememberProject(id){ctx.activeProject={id};defaultFrame.removeAttribute('src');},bindToolFrame(){bound++;},syncFrameLanguage(){},renderSetupStatus(){},renderProjectSummary(){},document:{body:node(),getElementById:get,createElement:node,querySelectorAll:()=>[]},window:{AIMSTEP:{t:x=>x},scrollTo(){},addEventListener(){}},runningFrames:new Map(),history:{pushState(){}},routeUrl:()=>new URL('https://aimsetp.com/')};
 vm.createContext(ctx);vm.runInContext(html.slice(html.indexOf('function setView(view, target, push)'),html.indexOf('function sitePage(value)')),ctx);
 const open=(file,project='first')=>ctx.setView('page',new URL('https://aimsetp.com/'+file+'?projectId='+project),false);
 open('build-protocol.html');const original=ctx.frame;original.runningTask={progress:35};assert.equal(original.loads,1);
 open('eligibility.html');assert.equal(original.hidden,true);assert.equal(original.loads,1);assert.equal(ctx.frame,defaultFrame);
 ctx.setView('toolset',null,false);open('build-protocol.html');assert.equal(ctx.frame,original);assert.equal(original.hidden,false);assert.equal(original.runningTask.progress,35);assert.equal(original.loads,1);
 open('build-protocol.html','second');assert.notEqual(ctx.frame,original);assert.equal(original.loads,1);
 open('build-protocol.html');assert.equal(ctx.frame,original);assert.equal(original.loads,1);assert.equal(bound,2);
});
test('title/abstract screening keeps one document per project, so a run continues across projects and tools',()=>{
 const node=()=>({hidden:false,dataset:{},attrs:{},classList:{toggle(){}},setAttribute(k,v){this.attrs[k]=v;},getAttribute(k){return this.attrs[k]||null;},removeAttribute(k){delete this.attrs[k];},appendChild(){},loads:0,shown:0,
   remove(){this.removed=true;},contentWindow:{AIMSTEPTasks:{running(){return !!this.owner.runningTask;}},dispatchEvent(event){if(event.type==='aimstep:frame-shown')this.owner.shown++;}},set src(value){this.attrs.src=value;this.loads++;}});
 const make=()=>{const n=node();n.contentWindow.owner=n;n.contentWindow.AIMSTEPTasks.owner=n;return n;};
 const nodes=new Map(),get=id=>{if(!nodes.has(id))nodes.set(id,make());return nodes.get(id);};
 const defaultFrame=make(),proposalFrames=new Map(),otherPage=make();
 const ctx={toolFiles:["eligibility.html","title-abstract-screening.html"],renderTaskStatuses(){},URL,Map,Event:class{constructor(type){this.type=type;}},defaultFrame,frame:defaultFrame,proposalFrames,otherPage,activeProject:{id:'first'},page:make(),toolset:make(),home:new URL('https://aimsetp.com/index.html'),isToolsetPage:()=>false,rememberProject(id){ctx.activeProject={id};defaultFrame.removeAttribute('src');},bindToolFrame(){},syncFrameLanguage(){},renderSetupStatus(){},renderProjectSummary(){},document:{body:make(),getElementById:get,createElement:make,querySelectorAll:()=>[]},window:{AIMSTEP:{t:x=>x},scrollTo(){},addEventListener(){}},runningFrames:new Map(),history:{pushState(){}},routeUrl:()=>new URL('https://aimsetp.com/')};
 vm.createContext(ctx);vm.runInContext(html.slice(html.indexOf('function setView(view, target, push)'),html.indexOf('function sitePage(value)'))+html.slice(html.indexOf('function keepFrame(key, title)'),html.indexOf('function sitePage(value)')),ctx);
 const open=(file,project='first')=>ctx.setView('page',new URL('https://aimsetp.com/'+file+'?projectId='+project),false);
 open('title-abstract-screening.html');const first=ctx.frame;first.runningTask={done:120};assert.equal(first.loads,1);assert.notEqual(first,defaultFrame);
 open('title-abstract-screening.html','second');const second=ctx.frame;assert.notEqual(second,first);assert.equal(first.hidden,true);assert.equal(first.loads,1,'Opening another project does not reload the running one');
 open('eligibility.html','second');assert.equal(ctx.frame,defaultFrame);assert.equal(first.loads,1);assert.equal(second.loads,1);
 ctx.setView('toolset',null,false);
 open('title-abstract-screening.html');assert.equal(ctx.frame,first);assert.equal(first.hidden,false);assert.equal(first.loads,1);assert.equal(first.runningTask.done,120);
 assert.equal(first.shown,1,'The kept document is told it is shown again');
 // Once its run has finished, a kept document from an older release is reloaded when shown again (user report,
 // 2026-12-16: the screening page stayed on the old release); a running one is never reloaded.
 first.runningTask=null;first.attrs.src=first.attrs.src.replace(/appVersion=[^&]*/,'appVersion=20261101-criteria-release-1');
 open('eligibility.html');open('title-abstract-screening.html');assert.equal(ctx.frame,first);assert.equal(first.loads,2,'The idle stale document is reloaded');
 assert.match(first.attrs.src,/appVersion=20261120-workflow-time-1/);
 open('eligibility.html');open('title-abstract-screening.html');assert.equal(first.loads,2,'A current idle document is not reloaded again');
});
test('all classic inline scripts parse',()=>{for(const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)){if(/src=|type\s*=/.test(match[1]))continue;new vm.Script(match[2]);}});
