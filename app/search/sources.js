/* Search strategy v2: the database services. PubMed (NCBI E-utilities) and Europe PMC run in the browser;
 * MeSH is checked through the NCBI MeSH database. Every function takes {fetch, signal, parseXML, onProgress}
 * so tests can replay fixed service responses. Section 4 of the plan: ESearch for counts and PMIDs, EFetch in
 * batches of 200, exhaustive date slices above 10,000, Europe PMC cursor pages, and reconciliation. */
(function(root,factory){const api=factory(root);if(typeof module==='object'&&module.exports)module.exports=api;else root.AIMSTEPSearchSources=api;})(typeof window==='object'?window:globalThis,function(root){
'use strict';
const EUTILS='https://eutils.ncbi.nlm.nih.gov/entrez/eutils/',EPMC='https://www.ebi.ac.uk/europepmc/webservices/rest/search';
const TOOL='aimstep_search_strategy',BATCH=200,ESEARCH_MAX=9999,NCBI_GAP=400;
const wait=(ms,signal)=>new Promise((resolve,reject)=>{const t=setTimeout(resolve,ms);signal?.addEventListener('abort',()=>{clearTimeout(t);reject(new DOMException('Stopped','AbortError'));},{once:true});});
let lastNcbi=0;
// One NCBI request slot for the whole page: the retrieval, counts, MeSH checks and the recall check all take turns,
// so together they stay under NCBI's 3 requests per second. (Each used to keep its own pace; together they went
// over, and NCBI's refusals carry no CORS header, so the browser reported them as an unreachable service.)
async function ncbiSlot(signal,gap=NCBI_GAP){
 const at=Math.max(Date.now(),lastNcbi+gap);lastNcbi=at;
 if(at>Date.now())await wait(at-Date.now(),signal);
}
// One request with retries for rate limits and server errors; NCBI requests are spaced to stay under 3 per second.
async function request(url,{fetch=root.fetch.bind(root),signal,method='GET',body,ncbi=false,timeout=60000,gap=NCBI_GAP,retryDelay=1500,retries=Infinity}={}){
 for(let attempt=0;;attempt++){
  if(signal?.aborted)throw new DOMException('Stopped','AbortError');
  if(ncbi)await ncbiSlot(signal,gap);
  const controller=new AbortController(),stop=()=>controller.abort();signal?.addEventListener('abort',stop,{once:true});
  const timer=setTimeout(stop,timeout);
  let response;
  try{response=await fetch(url,{method,body,headers:body?{'Content-Type':'application/x-www-form-urlencoded'}:undefined,signal:controller.signal,credentials:'omit',cache:'no-store'});}
  catch(error){
   if(signal?.aborted)throw new DOMException('Stopped','AbortError');
   // A request that timed out or failed is sent again: a running retrieval ends only on Stop, a lost network or an
   // unavailable service (user rule, 2026-12-15).
   // A refusal without CORS headers (NCBI's rate limit) looks like a network failure to the browser, so while the
   // computer is online the request is sent again; only a lost connection ends the retrieval.
   if(root.navigator?.onLine===false)throw Object.assign(new Error('The network connection was lost. Retrieved records are kept; continue when the connection is back.'),{code:'OFFLINE'});
   // A lookup that can do without the service (MeSH checks are marked unavailable) tries a few times only.
   if(attempt>=retries)throw Object.assign(new Error('The database service could not be reached.'),{code:'SERVICE_UNAVAILABLE'});
   await wait(Math.min(30000,retryDelay*(attempt+1)),signal);continue;
  }finally{clearTimeout(timer);signal?.removeEventListener('abort',stop);}
  if(response.ok)return response;
  // A busy service (429, 5xx) is asked again until it answers.
  if([429,500,502,503,504].includes(response.status)){await wait(Math.min(30000,Math.max(retryDelay*(attempt+1),Number(response.headers?.get?.('Retry-After'))*1000||0)),signal);continue;}
  throw Object.assign(new Error('The database service returned HTTP '+response.status+'.'),{code:response.status===429?'SERVICE_BUSY':'SERVICE_ERROR',status:response.status});
 }
}
function eutilsURL(path,params){const u=new URL(path,EUTILS);for(const [k,v] of Object.entries({...params,tool:TOOL}))u.searchParams.set(k,v);return u.href;}
async function esearch(term,{retmax=0,...options}={}){
 const url=eutilsURL('esearch.fcgi',{db:'pubmed',term,retmax:String(retmax),retmode:'json'});
 const data=await (await request(url,{...options,ncbi:true})).json(),r=data.esearchresult;
 if(data.error||r?.ERROR||!/^\d+$/.test(String(r?.count??'')))throw Object.assign(new Error('PubMed did not accept the query: '+(r?.ERROR||data.error||'no count')),{code:'QUERY_ERROR'});
 return {count:Number(r.count),ids:(r.idlist||[]).filter(id=>/^\d+$/.test(id)),translation:r.querytranslation||'',warnings:r.warninglist||null,errors:r.errorlist||null};
}

// ---------------------------------------------------------------- vocabulary
const key=t=>String(t||'').toLowerCase().normalize('NFKC').replace(/[^a-z0-9]+/g,' ').trim();
// Look a term up in MeSH. Returns {status:'verified', type, id, label, entry_terms, scope} for an exact heading or
// supplementary concept name (or one of its entry terms), {status:'not_found'}, or {status:'unavailable', error}.
async function meshLookup(term,options={}){
 try{
  const found=await (await request(eutilsURL('esearch.fcgi',{db:'mesh',term:'"'+term+'"',retmax:'8',retmode:'json'}),{retries:3,...options,ncbi:true})).json();
  const ids=found.esearchresult?.idlist||[];
  if(!ids.length)return {status:'not_found',checked_at:new Date().toISOString()};
  const sum=await (await request(eutilsURL('esummary.fcgi',{db:'mesh',id:ids.join(','),retmode:'json'}),{retries:3,...options,ncbi:true})).json();
  for(const id of sum.result?.uids||[]){
   const r=sum.result[id],terms=Array.isArray(r?.ds_meshterms)?r.ds_meshterms:[],ui=String(r?.ds_meshui||'');
   if(!terms.some(t=>key(t)===key(term)))continue;
   const type=/^D\d+$/.test(ui)&&r.ds_recordtype==='descriptor'?'mesh_descriptor':/^C\d+$/.test(ui)?'mesh_supplementary':null;
   if(!type)continue;
   return {status:'verified',type,id:ui,label:terms[0],entry_terms:terms.slice(1,40),scope:String(r.ds_scopenote||'').slice(0,1500),
    uri:'https://id.nlm.nih.gov/mesh/'+ui,checked_at:new Date().toISOString()};
  }
  return {status:'not_found',checked_at:new Date().toISOString()};
 }catch(error){
  if(error.name==='AbortError')throw error;
  return {status:'unavailable',error:error.message,checked_at:new Date().toISOString()};
 }
}

// ---------------------------------------------------------------- PubMed records
const text=(node,sel)=>node.querySelector(sel)?.textContent.replace(/\s+/g,' ').trim()||'';
function pubmedRecords(xml,{parseXML}={}){
 const doc=(parseXML||(s=>new root.DOMParser().parseFromString(s,'application/xml')))(xml);
 if(doc.querySelector('parsererror'))throw Object.assign(new Error('PubMed returned invalid XML.'),{code:'SERVICE_ERROR'});
 return [...doc.querySelectorAll('PubmedArticle,PubmedBookArticle')].map(a=>{
  const pmid=text(a,'MedlineCitation > PMID')||text(a,'BookDocument > PMID')||text(a,'PMID');
  const dateNode=a.querySelector('Journal > JournalIssue > PubDate')||a.querySelector('Book > PubDate');
  const ids=[...a.querySelectorAll('ArticleIdList > ArticleId')];
  const id=type=>ids.find(x=>x.getAttribute('IdType')===type)?.textContent.trim()||'';
  return {pmid,title:text(a,'ArticleTitle')||text(a,'BookTitle'),
   abstract:[...a.querySelectorAll('Abstract > AbstractText')].map(x=>(x.getAttribute('Label')?x.getAttribute('Label')+': ':'')+x.textContent.trim()).join('\n\n'),
   authors:[...a.querySelectorAll('AuthorList > Author')].map(x=>text(x,'CollectiveName')||[text(x,'LastName'),text(x,'ForeName')||text(x,'Initials')].filter(Boolean).join(', ')).filter(Boolean),
   doi:id('doi'),pmcid:id('pmc'),journal:text(a,'Journal > Title')||text(a,'Journal > ISOAbbreviation'),
   year:dateNode?(text(dateNode,'Year')||text(dateNode,'MedlineDate').slice(0,4)):'',volume:text(a,'JournalIssue > Volume'),issue:text(a,'JournalIssue > Issue'),
   pages:text(a,'Pagination > MedlinePgn'),language:text(a,'Language'),
   keywords:[...a.querySelectorAll('MeshHeading > DescriptorName, KeywordList > Keyword')].map(x=>x.textContent.trim()).filter(Boolean),
   registrations:[...a.querySelectorAll('DataBankList AccessionNumber')].map(x=>x.textContent.trim()),
   url:pmid?'https://pubmed.ncbi.nlm.nih.gov/'+pmid+'/':''};
 }).filter(r=>r.pmid);
}
async function efetch(ids,options={}){
 const body=new URLSearchParams({db:'pubmed',id:ids.join(','),retmode:'xml',tool:TOOL}).toString();
 const xml=await (await request(EUTILS+'efetch.fcgi',{...options,method:'POST',body,ncbi:true})).text();
 return pubmedRecords(xml,options);
}
// The exhaustive date slices of a PubMed query: each slice has at most 9,999 records, and the slices do not overlap.
async function pubmedSlices(query,total,options={}){
 if(total<=ESEARCH_MAX)return [{range:'all',term:query}];
 const out=[];const queue=[['1800-01-01','2100-12-31']];
 const P=root.AIMSTEPSearchPipeline||require('./pipeline.js');
 while(queue.length){
  const [a,b]=queue.shift(),term='('+query+') AND ("'+a.replace(/-/g,'/')+'"[dp] : "'+b.replace(/-/g,'/')+'"[dp])';
  const {count}=await esearch(term,options);
  if(!count)continue;
  if(count<=ESEARCH_MAX){out.push({range:a+'..'+b,term,count});continue;}
  const halves=P.splitRange(a,b);
  if(!halves)throw Object.assign(new Error('One publication day holds more than 9,999 records; split the query by another field or use EDirect.'),{code:'SLICE_TOO_LARGE'});
  queue.unshift(...halves);
  options.onProgress?.({stage:'slicing',slices:out.length});
 }
 return out;
}
// Run, or resume, a PubMed retrieval. state = {query, total, slices, saved:[pmid], status}. saveRecords(list) stores
// records; saveState(state) checkpoints after every batch so a stopped run continues from where it stopped.
async function runPubmed(state,{saveRecords,saveState,limit=Infinity,...options}){
 const P=root.AIMSTEPSearchPipeline||require('./pipeline.js');
 if(state.total==null){
  const first=await esearch(state.query,options);
  state.total=first.count;state.translation=first.translation;state.service_warnings=first.warnings;
  await saveState?.(state);
 }
 if(!state.slices){
  const slices=await pubmedSlices(state.query,state.total,options);
  state.slices=slices.map(s=>({...s,ids:null}));
  await saveState?.(state);
 }
 // After an incomplete reconciliation every slice is searched again; otherwise only unfinished slices.
 const recheck=!!state.reconciliation&&!state.reconciliation.complete;
 for(const slice of state.slices){
  if(!recheck&&slice.ids&&slice.ids.length>=slice.count)continue;
  const r=await esearch(slice.term,{...options,retmax:ESEARCH_MAX});
  slice.count=r.count;slice.ids=r.ids;
  await saveState?.(state);
 }
 const saved=new Set(state.saved||[]);
 const wanted=[...new Set(state.slices.flatMap(s=>s.ids||[]))].filter(id=>!saved.has(id));
 // An optional retrieval limit (the page's "records per run" setting) stops early; Continue fetches the rest.
 for(let i=0;i<wanted.length&&saved.size<limit;i+=BATCH){
  const ids=wanted.slice(i,Math.min(i+BATCH,i+Math.max(1,limit-saved.size))),records=await efetch(ids,options);
  const got=records.filter(r=>ids.includes(r.pmid));
  await saveRecords?.(got);
  for(const r of got)saved.add(r.pmid);
  state.saved=[...saved];state.updated_at=new Date().toISOString();
  await saveState?.(state);
  options.onProgress?.({stage:'fetching',saved:saved.size,total:state.total});
 }
 state.reconciliation=P.reconcile({total:state.total,slices:state.slices,saved:state.saved||[]});
 state.status=state.reconciliation.complete?'complete':'partial';
 state.limited=!state.reconciliation.complete&&(state.saved||[]).length>=limit;
 await saveState?.(state);
 return state;
}

// ---------------------------------------------------------------- Europe PMC
function epmcRecord(r){
 const journal=r.journalInfo?.journal||{},list=r.authorList?.author;
 return {epmc_id:String(r.id||''),epmc_source:String(r.source||''),title:r.title||'',abstract:r.abstractText||'',
  authors:Array.isArray(list)?list.map(a=>a.fullName||[a.lastName,a.firstName].filter(Boolean).join(', ')):String(r.authorString||'').split(/,\s*/).filter(Boolean),
  doi:r.doi||'',pmid:r.pmid||(r.source==='MED'&&/^\d+$/.test(r.id)?r.id:''),pmcid:r.pmcid||'',journal:journal.title||r.journalTitle||'',year:r.pubYear||'',
  date:r.firstPublicationDate||'',volume:r.journalInfo?.volume||'',issue:r.journalInfo?.issue||'',pages:r.pageInfo||'',language:r.language||'',
  keywords:r.keywordList?.keyword||[],url:r.source&&r.id?'https://europepmc.org/article/'+encodeURIComponent(r.source)+'/'+encodeURIComponent(r.id):''};
}
// Run, or resume, a Europe PMC retrieval by cursor. state = {query, cursor, total, saved:[source:id], status}.
async function runEuropePmc(state,{saveRecords,saveState,pageSize=500,limit=Infinity,...options}){
 const saved=new Set(state.saved||[]);state.cursor=state.cursor||'*';
 while(true){
  const u=new URL(EPMC);
  for(const [k,v] of Object.entries({query:state.query,format:'json',resultType:'core',pageSize:String(pageSize),cursorMark:state.cursor,synonym:'false'}))u.searchParams.set(k,v);
  const data=await (await request(u.href,options)).json();
  if(!data.resultList||!Array.isArray(data.resultList.result))throw Object.assign(new Error('Europe PMC returned no result list.'),{code:'SERVICE_ERROR'});
  const total=Number(data.hitCount);
  if(state.total==null)state.total=total;else if(total!==state.total)state.count_changed=total;
  const fresh=data.resultList.result.filter(r=>r.id&&!saved.has(r.source+':'+r.id));
  await saveRecords?.(fresh.map(epmcRecord));
  for(const r of fresh)saved.add(r.source+':'+r.id);
  state.saved=[...saved];
  const next=data.nextCursorMark,stalled=!next||next===state.cursor;
  state.cursor=stalled?state.cursor:next;state.updated_at=new Date().toISOString();
  await saveState?.(state);
  options.onProgress?.({stage:'fetching',saved:saved.size,total:state.total});
  if(saved.size>=state.total){state.status='complete';break;}
  if(saved.size>=limit){state.status='partial';state.limited=true;break;}
  if(stalled||!data.resultList.result.length){state.status='partial';state.stalled=true;break;}
 }
 state.reconciliation={total:state.total,unique:saved.size,complete:state.status==='complete'};
 await saveState?.(state);
 return state;
}

// ---------------------------------------------------------------- validation and trial searches
const uidTerm=ids=>ids.map(id=>id+'[uid]').join(' OR ');
// PMIDs for validation reports that carry only a DOI.
async function resolvePmids(refs,options={}){
 for(const ref of refs)if(!ref.pmid&&ref.doi){
  const r=await esearch('"'+ref.doi+'"[aid]',{...options,retmax:2});
  if(r.ids.length===1)ref.pmid=r.ids[0];
 }
 return refs;
}
// For each validation report: is it in PubMed, inside the coverage, found by the strategy, and if not, which
// element blocks missed it. blocks: [{element_id, query}].
async function validatePubmed(refs,{query,limitQuery='',blocks=[]},options={}){
 await resolvePmids(refs,options);
 const out={},ids=refs.map(r=>r.pmid).filter(Boolean);
 for(const r of refs)if(!r.pmid)out[r.id]={retrievable:false};
 if(!ids.length)return out;
 const present=new Set((await esearch(uidTerm(ids),{...options,retmax:ids.length})).ids);
 const inRange=limitQuery?new Set((await esearch('('+uidTerm(ids)+') AND '+limitQuery,{...options,retmax:ids.length})).ids):present;
 const found=new Set((await esearch('('+query+') AND ('+uidTerm(ids)+')',{...options,retmax:ids.length})).ids);
 const missed=ids.filter(id=>present.has(id)&&inRange.has(id)&&!found.has(id)),missedBy={};
 for(const b of blocks){
  if(!missed.length)break;
  const hit=new Set((await esearch('('+b.query+') AND ('+uidTerm(missed)+')',{...options,retmax:missed.length})).ids);
  for(const id of missed)if(!hit.has(id))(missedBy[id]||=[]).push(b.element_id);
 }
 for(const r of refs)if(r.pmid)out[r.id]={retrievable:present.has(r.pmid),in_range:inRange.has(r.pmid),found:found.has(r.pmid),missed_blocks:missedBy[r.pmid]||[]};
 return out;
}
// One side of a trial search: its count and, up to 9,999 records, every PMID.
async function trialSide(query,options={}){
 const first=await esearch(query,options);
 if(first.count>ESEARCH_MAX)return {total:first.count,ids:[],complete:false};
 const all=first.count?await esearch(query,{...options,retmax:ESEARCH_MAX}):{ids:[]};
 return {total:first.count,ids:all.ids,complete:all.ids.length===first.count};
}
async function summaries(ids,options={}){
 if(!ids.length)return [];
 const records=[];
 for(let i=0;i<ids.length;i+=BATCH)records.push(...await efetch(ids.slice(i,i+BATCH),options));
 return records;
}

// ---------------------------------------------------------------- import of exports from other platforms
function risRecords(source,nbib=false){
 const out=[];let tags={},last='';
 const add=(k,v)=>{(tags[k]||=[]).push(v);last=k;};
 const flush=()=>{
  if(!Object.keys(tags).length)return;
  const one=k=>tags[k]?.[0]||'',many=(...ks)=>ks.flatMap(k=>tags[k]||[]);
  const doi=nbib?(many('AID','LID').find(x=>/\[doi\]/i.test(x))||'').replace(/\s*\[doi\].*$/i,''):one('DO');
  const pmid=nbib?one('PMID'):(many('N1','AN').map(x=>x.match(/(?:PMID\s*[:=]\s*)?(\d{5,9})/i)?.[1]).find(Boolean)||'');
  const date=one(nbib?'DP':'PY')||one('Y1')||one('DA');
  out.push({title:one('TI')||one('T1'),abstract:many('AB',...(nbib?[]:['N2'])).join('\n'),authors:many(...(nbib?(tags.FAU?['FAU']:['AU']):(tags.AU?['AU']:['A1']))),
   doi,pmid,journal:one(nbib?'JT':'JO')||one('JF')||one('T2')||one('TA'),year:(date.match(/\d{4}/)||[''])[0],date,volume:one(nbib?'VI':'VL'),issue:one(nbib?'IP':'IS'),
   pages:one(nbib?'PG':'SP')+(one('EP')?'-'+one('EP'):''),language:one('LA'),keywords:many('KW','MH'),url:one('UR'),native_id:one('ID')||one('AN')||one('UT')});
  tags={};last='';
 };
 for(const line of String(source).replace(/\r\n?/g,'\n').split('\n')){
  if(nbib){const m=line.match(/^([A-Z0-9]{2,4})\s*-\s?(.*)$/);if(m){if(m[1]==='PMID'&&tags.PMID)flush();add(m[1],m[2]);}else if(!line.trim())flush();else if(last&&/^\s/.test(line))tags[last][tags[last].length-1]+=' '+line.trim();}
  else{const m=line.match(/^([A-Z][A-Z0-9])\s{1,2}-\s?(.*)$/);if(m){if(m[1]==='TY'&&Object.keys(tags).length)flush();if(m[1]==='ER')flush();else add(m[1],m[2]);}else if(last&&line.trim())tags[last][tags[last].length-1]+=' '+line.trim();}
 }
 flush();
 return out.filter(r=>r.title||r.pmid||r.doi);
}
function csvRows(source){
 const rows=[];let row=[],cell='',quoted=false;const s=String(source).replace(/^﻿/,'');
 const sep=(s.split('\n')[0].match(/\t/g)||[]).length>(s.split('\n')[0].match(/,/g)||[]).length?'\t':',';
 for(let i=0;i<s.length;i++){
  const c=s[i];
  if(quoted){if(c==='"'&&s[i+1]==='"'){cell+='"';i++;}else if(c==='"')quoted=false;else cell+=c;continue;}
  if(c==='"')quoted=true;else if(c===sep){row.push(cell);cell='';}else if(c==='\n'||c==='\r'){if(c==='\r'&&s[i+1]==='\n')i++;row.push(cell);rows.push(row);row=[];cell='';}else cell+=c;
 }
 if(cell||row.length){row.push(cell);rows.push(row);}
 return rows.filter(r=>r.some(x=>x.trim()));
}
function csvRecords(source){
 const rows=csvRows(source);if(!rows.length)return [];
 const heads=rows.shift().map(h=>h.toLowerCase().replace(/[^a-z0-9]/g,''));
 const pick=(r,...ks)=>{const i=heads.findIndex(h=>ks.includes(h));return i<0?'':String(r[i]||'').trim();};
 if(!heads.some(h=>['title','articletitle','documenttitle'].includes(h)))throw new Error('The CSV file needs a Title column.');
 return rows.map(r=>({title:pick(r,'title','articletitle','documenttitle'),abstract:pick(r,'abstract'),authors:pick(r,'authors','author','authorfullnames').split(/;\s*/).filter(Boolean),
  doi:pick(r,'doi'),pmid:pick(r,'pmid','pubmedid'),journal:pick(r,'journal','sourcetitle','journaltitle','publicationtitle'),year:pick(r,'year','publicationyear'),
  volume:pick(r,'volume'),issue:pick(r,'issue'),pages:pick(r,'pages'),language:pick(r,'language'),native_id:pick(r,'accessionnumber','eid','ut','id','cochraneid')})).filter(r=>r.title||r.doi||r.pmid);
}
function importFile(name,source){
 const ext=String(name).toLowerCase().split('.').pop();
 if(ext==='nbib'||/^PMID-\s/m.test(source))return risRecords(source,true);
 if(['ris','txt'].includes(ext)||/^TY\s{1,2}-/m.test(source))return risRecords(source,false);
 if(['csv','tsv'].includes(ext))return csvRecords(source);
 throw new Error('Use a RIS, PubMed (.nbib), CSV or TSV export.');
}
return {EUTILS,EPMC,BATCH,ESEARCH_MAX,request,ncbiSlot,esearch,meshLookup,pubmedRecords,efetch,pubmedSlices,runPubmed,epmcRecord,runEuropePmc,
 resolvePmids,validatePubmed,trialSide,summaries,risRecords,csvRecords,importFile};
});
