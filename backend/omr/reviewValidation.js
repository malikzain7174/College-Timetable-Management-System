const {HttpError}=require('../lib/httpError');
const kinds=new Set(['solid','blank','partial','tick','cross','hollow','multiple','correction','erasure','uncertain']);
function parseReview(body,count){
 if(!Number.isInteger(body?.revision)||body.revision<0||!Array.isArray(body.decisions)||body.decisions.length!==count)throw new HttpError(400,'Invalid review revision or question count.');
 const decisions=body.decisions.map(d=>{
  if(!d||!kinds.has(d.kind)||(d.kind==='solid'?!['A','B','C','D'].includes(d.option):d.option!==null))throw new HttpError(400,'Invalid question classification.');
  return {kind:d.kind,option:d.option,verified:d.kind!=='uncertain'};
 });
 return {revision:body.revision,decisions};
}
module.exports={parseReview};
