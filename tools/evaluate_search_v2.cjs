#!/usr/bin/env node
'use strict';
/* Search strategy v2, section 8: metrics for an evaluation topic, from a filled evaluation file.
 * Usage: node tools/evaluate_search_v2.cjs <topic.json> [...more topics] > metrics.json
 * Topic file: {"topic": "...", "set": "development" | "frozen", "platforms": {"pubmed": {
 *   "reference": [{"id": "V1", "study": "Trial A", "availability": "indexed" | "not_indexed" | "out_of_range" | "unknown", "found": true}],
 *   "retrieved": 1234, "seconds": 80, "logic_errors": 0, "field_errors": 0, "core_lost": 0, "incomplete_batches": 0}},
 *   "after_dedup": 2100, "screening": {"sampled": 200, "eligible": 3, "method": "random 200 of the new records"}}
 * The reference list must be set by two assessors who checked each report independently and resolved disagreements;
 * this script never judges eligibility. */
const fs=require('node:fs');
function platformMetrics(p){
 const ref=p.reference||[],indexed=ref.filter(r=>r.availability==='indexed');
 const n=indexed.filter(r=>r.found).length,N=indexed.length;
 return {relative_recall:N?{n,N,value:n/N,label:n+'/'+N}:{n:0,N:0,value:null,label:'not assessed'},
  not_indexed:ref.filter(r=>r.availability==='not_indexed').length,out_of_range:ref.filter(r=>r.availability==='out_of_range').length,unknown:ref.filter(r=>r.availability==='unknown').length,
  missed:indexed.filter(r=>!r.found).map(r=>({id:r.id,study:r.study||'',reason:r.reason||''})),
  workload:{retrieved:p.retrieved??null,seconds:p.seconds??null},
  integrity:{logic_errors:p.logic_errors||0,field_errors:p.field_errors||0,core_lost:p.core_lost||0,incomplete_batches:p.incomplete_batches||0}};
}
function topicMetrics(t){
 const platforms=Object.fromEntries(Object.entries(t.platforms||{}).map(([k,v])=>[k,platformMetrics(v)]));
 return {topic:t.topic,set:t.set||'',platforms,after_dedup:t.after_dedup??null,screening:t.screening||null};
}
if(require.main===module){
 const files=process.argv.slice(2);
 if(!files.length){console.error('Usage: node tools/evaluate_search_v2.cjs <topic.json> [...]');process.exit(2);}
 const topics=files.map(f=>topicMetrics(JSON.parse(fs.readFileSync(f,'utf8'))));
 const byPlatform={};
 for(const t of topics)for(const [k,m] of Object.entries(t.platforms)){const a=byPlatform[k]||={n:0,N:0,topics:0};a.n+=m.relative_recall.n;a.N+=m.relative_recall.N;a.topics++;}
 process.stdout.write(JSON.stringify({generated_at:new Date().toISOString(),topics,by_platform:byPlatform},null,1)+'\n');
}
module.exports={platformMetrics,topicMetrics};
