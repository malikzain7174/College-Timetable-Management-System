const {HttpError}=require('../lib/httpError');
function parseSheet(body,count){
 const {rollNumber,fileHash,fileName,batchId,observations}=body||{};
 if(typeof rollNumber!=='string'||!/^[A-Za-z0-9_-]{1,40}$/.test(rollNumber)||typeof fileHash!=='string'||!/^[a-f0-9]{64}$/.test(fileHash)||typeof fileName!=='string'||!fileName.length||fileName.length>255||typeof batchId!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(batchId)||!Array.isArray(observations)||observations.length!==count)throw new HttpError(400,'Invalid sheet metadata or observation count.');
 const clean=observations.map(o=>{
  if(!o||!['solid','blank','multiple','uncertain'].includes(o.kind)|| (o.kind==='solid'?!['A','B','C','D'].includes(o.option):o.option!==null))throw new HttpError(400,'Invalid recognition observation.');
  return {kind:o.kind,option:o.option,verified:false};
 });
 return {rollNumber,fileHash,fileName,batchId,observations:clean};
}
module.exports={parseSheet};
