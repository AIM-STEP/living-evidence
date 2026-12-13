// Small static entry points support direct links and refresh on GitHub Pages.
const fs=require('node:fs'),vm=require('node:vm');
const window={};window.top={};window.self={};
vm.runInNewContext(fs.readFileSync('app/secure-origin.js','utf8'),{window,URL,location:{href:'https://aimsetp.com/'}});
const entryVersions=Object.fromEntries(Object.keys(window.AIMSTEP_ROUTES).map(file=>[file,'20261117-projects-1']));
const release=require('../app/eligibility-release.js');
for(const [file,slug]of Object.entries(window.AIMSTEP_ROUTES)){
 const toolRelease=file==='title-abstract-screening.html'?release.newest(release.current,'20261214-criteria-release-118'):release.current;
 const requested=release.tool(file)?'('+release.newest.toString()+')('+JSON.stringify(toolRelease)+",target.searchParams.get('appVersion'))":JSON.stringify(entryVersions[file]);
 fs.mkdirSync(slug,{recursive:true});
 fs.writeFileSync(slug+'/index.html',`<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>AIM-STEP</title><script>const target=new URL('../',location.href);target.search=location.search;target.searchParams.set('view','page');target.searchParams.set('page',${JSON.stringify(file)});target.searchParams.set('appVersion',${requested});target.hash=location.hash;location.replace(target.href);</script></head><body><a href="../?view=page&amp;page=${file}">Open tool</a></body></html>\n`);
}
