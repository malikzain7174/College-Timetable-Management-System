const {execFile}=require('node:child_process');
const {promisify}=require('node:util');
const {mkdtemp,writeFile,rm}=require('node:fs/promises');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const {HttpError}=require('../lib/httpError');
const run=promisify(execFile);
let active=false;
function validateCrop(bytes){
 if(!Buffer.isBuffer(bytes)||bytes.length<33||bytes.length>1024*1024||!bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||bytes.readUInt32BE(8)!==13||bytes.toString('ascii',12,16)!=='IHDR')throw new HttpError(400,'Provide a PNG roll number crop up to 1 MB.');
 const w=bytes.readUInt32BE(16),h=bytes.readUInt32BE(20);
 if(w<20||h<10||w>2400||h>1200||w*h>2000000)throw new HttpError(400,'Roll number crop dimensions exceed limits.');
}
function parseDigits(text,digits){
 if(!Number.isInteger(digits)||digits<1||digits>20)throw new HttpError(400,'Invalid expected roll number length.');
 const tokens=String(text).match(/[0-9]+/g)||[];
 const matches=tokens.filter(t=>t.length===digits);
 return {candidate:matches.length===1?matches[0]:'',complete:matches.length===1,requiresConfirmation:true};
}
function agreeCandidates(results,digits){
 const candidates=results.map(text=>parseDigits(text,digits));
 const first=candidates[0];
 return first?.complete&&candidates.length>=2&&candidates.every(r=>r.complete&&r.candidate===first.candidate)?first:{candidate:'',complete:false,requiresConfirmation:true};
}
async function recognizeCrop(bytes,digits,mode='printed'){
 if(process.env.OMR_ENABLE_TESSERACT!=='YES')throw new HttpError(503,'Server OCR is not configured.');
 if(!['printed','handwritten'].includes(mode))throw new HttpError(400,'Invalid recognition mode.');
 validateCrop(bytes);
 parseDigits('',digits);
 if(active)throw new HttpError(429,'OCR is busy. Retry shortly.');
 active=true;let dir;
 try{
  dir=await mkdtemp(join(tmpdir(),'omr-ocr-'));
  const file=join(dir,'crop.png');await writeFile(file,bytes,{mode:0o600});
  const read=async psm=>(await run('tesseract',[file,'stdout','-l','eng','--psm',psm,'-c','tessedit_char_whitelist=0123456789'],{timeout:8000,maxBuffer:16384,windowsHide:true,env:{...process.env,OMP_THREAD_LIMIT:'1'}})).stdout;
  if(mode==='handwritten')return agreeCandidates([await read('7'),await read('8'),await read('13')],digits);
  return parseDigits(await read('7'),digits);
 }catch(e){if(e.code==='ENOENT')throw new HttpError(503,'Tesseract is not installed.');throw new HttpError(422,'OCR could not read this crop. Enter the number manually.');}
 finally{try{if(dir)await rm(dir,{recursive:true,force:true});}finally{active=false;}}
}
module.exports={validateCrop,parseDigits,agreeCandidates,recognizeCrop};
