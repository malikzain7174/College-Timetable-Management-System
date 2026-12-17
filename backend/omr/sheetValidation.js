const {HttpError}=require('../lib/httpError');
function parseSheet(body,count){
 const {rollNumber,fileHash,fileName,batchId,observations}=body||{};
 if(typeof rollNumber!=='string'||!/^[A-Za-z0-9_-]{1,40}$/.test(rollNumber)||typeof fileHash!=='string'||!/^[a-f0-9]{64}$/.test(fileHash)||typeof fileName!=='string'||!fileName.length||fileName.length>255||typeof batchId!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(batchId)||!Array.isArray(observations)||observations.length!==count)throw new HttpError(400,'Invalid sheet metadata or observation count.');
 const clean=observations.map(o=>{
  if(!o||!['solid','blank','multiple','uncertain'].includes(o.kind)|| (o.kind==='solid'?!['A','B','C','D'].includes(o.option):o.option!==null))throw new HttpError(400,'Invalid recognition observation.');
  const clean={kind:o.kind,option:o.option,verified:false};
  if(o.diagnostics!==undefined){
   if(!Array.isArray(o.diagnostics)||o.diagnostics.length!==4)throw new HttpError(400,'Invalid bubble diagnostics.');
   clean.diagnostics=o.diagnostics.map(b=>{
    if(!b||!['solid','blank','uncertain'].includes(b.kind)||![null,'low_contrast','hollow_or_edge','partial_or_asymmetric','irregular_dense','thin_or_irregular','possible_cross','faint_or_erased','partial_blue_or_correction'].includes(b.hint)||!['fill','core','edge','coverage','imbalance'].every(k=>Number.isFinite(b[k])&&b[k]>=0&&b[k]<=1)||!Number.isFinite(b.background)||b.background<0||b.background>255)throw new HttpError(400,'Invalid bubble diagnostic metrics.');
    return {kind:b.kind,hint:b.hint,fill:b.fill,core:b.core,edge:b.edge,coverage:b.coverage,imbalance:b.imbalance,background:b.background};
   });
  }
  return clean;
 });
 return {rollNumber,fileHash,fileName,batchId,observations:clean};
}
module.exports={parseSheet};
