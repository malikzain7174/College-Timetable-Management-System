const {createHash}=require('node:crypto');
const {HttpError}=require('../lib/httpError');
function parseEvidence(body,count,expectedHash){
 const {image,mimeType,template}=body||{};
 if(typeof image!=='string'||image.length>4194304||!(/^[A-Za-z0-9+/]+={0,2}$/.test(image))||image.length%4!==0)throw new HttpError(400,'Invalid scan encoding or size.');
 const bytes=Buffer.from(image,'base64');
 if(bytes.length<12||bytes.length>3145728||bytes.toString('base64')!==image)throw new HttpError(400,'Invalid scan encoding or size.');
 const valid=mimeType==='image/png'&&bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||mimeType==='image/jpeg'&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255||mimeType==='image/webp'&&bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP';
 if(!valid)throw new HttpError(400,'Unsupported scan format.');
 if(createHash('sha256').update(bytes).digest('hex')!==expectedHash)throw new HttpError(409,'Original scan does not match saved sheet hash.');
 if(!Array.isArray(template?.questions)||template.questions.length!==count)throw new HttpError(400,'Invalid scan template.');
 const questions=template.questions.map(q=>{
 if(!Array.isArray(q)||q.length!==4)throw new HttpError(400,'Invalid bubble count.');
 return q.map(b=>{if(!b||![b.x,b.y,b.r].every(Number.isFinite)||b.r<.002||b.r>.04||b.x-b.r<0||b.y-b.r<0||b.x+b.r>1||b.y+b.r>1)throw new HttpError(400,'Invalid bubble geometry.');return {x:b.x,y:b.y,r:b.r};});
 });
 return {bytes,mimeType,template:{questions}};
}
module.exports={parseEvidence};
