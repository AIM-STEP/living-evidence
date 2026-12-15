'use strict';
// Every tool opened from a project shows that project's name beside the tool picker (user request, 2026-12-15).
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const code=fs.readFileSync(path.join(__dirname,'../app/project-access.js'),'utf8');
function access(projects,id='p1'){
  const listeners={},doc={documentElement:{dataset:{}},head:{appendChild(){}},createElement:()=>({}),addEventListener(type,fn){(listeners[type]??=[]).push(fn)},removeEventListener(){},querySelectorAll:()=>[],readyState:'complete'};
  const w={location:{href:'https://aimsetp.com/title-abstract-screening.html?projectId='+id,origin:'https://aimsetp.com'},history:{state:null,replaceState(){}},
    localStorage:{getItem:()=>null},document:doc,AIMSTEP:{projectController:{state:()=>({projects})}}};
  w.parent=w;w.window=w;w.URL=URL;
  vm.createContext(w);vm.runInContext(code,w);return {api:w.AIMSTEPProjectAccess,listeners};
}
assert.equal(access([{id:'p1',name:'  PTSD NMA  '},{id:'p2',name:'Other'}]).api.name(),'PTSD NMA');
assert.equal(access([{id:'p2',name:'Other'}]).api.name(),'','a project missing from the registry shows no name');
assert.equal(access(null).api.name(),'','the registry may not have loaded yet');
const {api,listeners}=access([{id:'p1',name:'A'}]);let calls=0;api.onRegistry(()=>calls++);
listeners['aimstep:project-registry'].at(-1)();listeners['aimstep:projects-ready'].at(-1)();assert.equal(calls,2,'renames and late loads re-render the name');
const shell=fs.readFileSync(path.join(__dirname,'../app/tool-shell.js'),'utf8');
for(const marker of ["projectName.className = 'tool-flow-project'","projectName.setAttribute('aria-label', (chinese ? '当前项目：' : 'Current project: ') + name)",'background:var(--brand-soft','window.AIMSTEPProjectAccess?.onRegistry?.(renderProject)','projectId && projectReady'])assert(shell.includes(marker),marker);
assert(!shell.includes("'Project: '"),'no Project: prefix');
for(const page of ['build-protocol','eligibility','search-strategy','title-abstract-screening','full-text-screening','extraction','risk-of-bias','analysis','certainty-of-evidence','drafting-manuscript']){
  const html=fs.readFileSync(path.join(__dirname,'../'+page+'.html'),'utf8');
  assert(html.includes('class="tool-flow"')&&html.includes('app/tool-shell.js')&&html.includes('app/project-access.js'),page+' carries the shared tool bar');
}
console.log('PASS project name: read from the registry, refreshed on registry events, shown as a highlighted chip (no \"Project:\" prefix) by the shared tool bar on all ten tools');
