/* Render the original PDF (PDF.js) and overlay highlight rectangles on the passages the AI assessment relied on.
   The highlights sit on top of the rendered page canvas, so the PDF keeps its original layout; the AI judgement
   for each highlighted passage is shown in a side panel the host builds. No dependency on the PDF.js text-layer
   CSS: highlight rectangles are placed from each text item's own transform. */
(function(root){
'use strict';
// NFKC matches how the stored chunk text was normalised (extraction-sources.readPdf), so long passages still match.
const squash=s=>String(s==null?'':s).normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();
let libPromise=null;
function loadLib(){
  if(libPromise)return libPromise;
  const self=new URL('app/rob-pdf-evidence.js',root.location.href);
  libPromise=import(new URL('../vendor/pdfjs/pdf.min.mjs',self).href).then(lib=>{
    lib.GlobalWorkerOptions.workerSrc=new URL('vendor/pdfjs/pdf.worker.min.mjs',root.location.href).href;
    return lib;
  });
  return libPromise;
}
// One text item's box in viewport pixels (horizontal text assumed; good enough for a highlight band).
function itemRect(lib,item,viewport){
  const tx=lib.Util.transform(viewport.transform,item.transform);
  const fontHeight=Math.hypot(tx[2],tx[3])||Math.hypot(tx[0],tx[1])||10;
  const width=(item.width||0)*viewport.scale||fontHeight;
  return {left:tx[4],top:tx[5]-fontHeight,width,height:fontHeight*1.18};
}
// container: element to render pages into. pdfBlob: the stored File/Blob. pageRegions: Map<pageNumber,
// [{k, text, tooltip}]>. opts.onClick(k): called when a highlight is clicked. opts.signal: AbortSignal.
async function render(container,pdfBlob,pageRegions,opts){
  opts=opts||{};
  const lib=await loadLib();
  const data=new Uint8Array(await pdfBlob.arrayBuffer());
  const task=lib.getDocument({data});
  const pdf=await task.promise;
  container.innerHTML='';
  const dpr=root.devicePixelRatio||1;
  const avail=Math.max(320,(container.clientWidth||720)-8);
  for(let n=1;n<=pdf.numPages;n++){
    if(opts.signal&&opts.signal.aborted){pdf.destroy&&pdf.destroy();return;}
    const page=await pdf.getPage(n);
    const unit=page.getViewport({scale:1});
    const scale=Math.min(2,Math.max(0.6,avail/unit.width));
    const viewport=page.getViewport({scale});
    const pageDiv=document.createElement('div');
    pageDiv.className='pdfev-page';pageDiv.style.width=viewport.width+'px';pageDiv.style.height=viewport.height+'px';
    const canvas=document.createElement('canvas');
    canvas.width=Math.floor(viewport.width*dpr);canvas.height=Math.floor(viewport.height*dpr);
    canvas.style.width=viewport.width+'px';canvas.style.height=viewport.height+'px';
    const ctx=canvas.getContext('2d');ctx.scale(dpr,dpr);
    pageDiv.appendChild(canvas);container.appendChild(pageDiv);
    await page.render({canvasContext:ctx,viewport}).promise;
    const regions=pageRegions.get(n)||[];
    if(regions.length){
      const content=await page.getTextContent();
      const items=content.items.filter(it=>typeof it.str==='string');
      // Normalised page string with a byte-range for each item, so an evidence passage can be located and
      // mapped back to the items (and their rectangles) that make it up.
      let str='';const map=[];
      for(const it of items){const norm=squash(it.str);if(!norm){str+=' ';continue;}const start=str.length;str+=norm+' ';map.push({it,start,end:start+norm.length,norm});}
      for(const region of regions){
        const needle=squash(region.text);if(needle.length<10)continue;
        // Prefer an exact span of the passage; if the long string does not match verbatim, fall back to the
        // substantive word-items that occur inside the passage, so a highlight still appears.
        const at=str.indexOf(needle),end=at+needle.length;
        let first=true;
        for(const m of map){
          const inRange=at>=0&&!(m.end<=at||m.start>=end);
          const inChunk=at<0&&m.norm.length>=14&&needle.includes(m.norm);
          if(!inRange&&!inChunk)continue;
          const rect=itemRect(lib,m.it,viewport);
          const hl=document.createElement('div');hl.className='pdfev-hl';
          hl.style.left=rect.left+'px';hl.style.top=rect.top+'px';hl.style.width=rect.width+'px';hl.style.height=rect.height+'px';
          if(region.tooltip)hl.title=region.tooltip;
          if(first){hl.dataset.ev=region.k;first=false;}
          if(opts.onClick)hl.addEventListener('click',()=>opts.onClick(region.k,hl));
          pageDiv.appendChild(hl);
        }
      }
    }
    page.cleanup();
  }
}
root.AimstepRobPdfEvidence={render};
})(globalThis);
