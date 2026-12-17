const {execFile}=require('node:child_process');
const {promisify}=require('node:util');
const {mkdtemp,writeFile,rm}=require('node:fs/promises');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const {HttpError}=require('../lib/httpError');
const run=promisify(execFile);
let active=false;
async function renderPdf(bytes,page){
 if(process.env.OMR_ENABLE_POPPLER!=='YES')throw new HttpError(503,'PDF rendering is not configured on this server.');
 if(!Buffer.isBuffer(bytes)||bytes.length<8||bytes.length>4*1024*1024||bytes.toString('ascii',0,5)!=='%PDF-')throw new HttpError(400,'Select a PDF up to 4 MB.');
 if(!Number.isInteger(page)||page<1||page>250)throw new HttpError(400,'Invalid PDF page.');
 if(active)throw new HttpError(429,'PDF renderer is busy. Retry shortly.');
 active=true;let dir;
 try{
  dir=await mkdtemp(join(tmpdir(),'omr-pdf-'));
  const file=join(dir,'input.pdf');await writeFile(file,bytes,{mode:0o600});
  const options={timeout:12000,maxBuffer:65536,windowsHide:true,env:{...process.env,LC_ALL:'C'}};
  const {stdout}=await run('pdfinfo',[file],options);
  const count=Number(/^Pages:\s+(\d+)\s*$/m.exec(stdout)?.[1]);
  if(!Number.isInteger(count)||count<1||count>250||page>count)throw new HttpError(400,'Invalid page or PDF exceeds 250 pages.');
  const rendered=await run('pdftoppm',['-f',String(page),'-l',String(page),'-singlefile','-scale-to','2800','-png',file],{...options,encoding:'buffer',maxBuffer:20*1024*1024});
  if(!rendered.stdout.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))throw new Error('Invalid rendered page');
  return {count,bytes:rendered.stdout};
 }catch(e){if(e instanceof HttpError)throw e;if(e.code==='ENOENT')throw new HttpError(503,'Poppler PDF renderer is unavailable.');throw new HttpError(400,'PDF could not be rendered within resource limits. Check encryption or file integrity.');}
 finally{try{if(dir)await rm(dir,{recursive:true,force:true});}finally{active=false;}}
}
module.exports={renderPdf};
