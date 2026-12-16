/* Hashes for the criteria audit trail, and the decision list read by saved drafts. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.AIMSTEPCriteriaGrounding=api;})(typeof window!=='undefined'?window:globalThis,function(){
  'use strict';
  // Generation produces an editable draft, never a compulsory decision workflow.
  // Keep the compatibility API for saved drafts; their diagnostics remain in the audit.
  function decisions(){return [];}
  async function hashText(text){
    if(!globalThis.crypto?.subtle)return null;
    const bytes=await globalThis.crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
    return Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
  }
  return {decisions,hashText};
});
