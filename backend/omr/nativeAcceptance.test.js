const {test}=require('node:test');
const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const {renderPdf}=require('./pdfImport');
const {recognizeCrop}=require('./textRecognition');
function pdf(){
 const stream='BT /F1 48 Tf 60 100 Td (0012345) Tj ET';
 const objs=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 180] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>','<< /Length '+Buffer.byteLength(stream)+' >>\nstream\n'+stream+'\nendstream'];
 let s='%PDF-1.4\n',offsets=[0];
 objs.forEach((o,i)=>{offsets.push(Buffer.byteLength(s));s+=(i+1)+' 0 obj\n'+o+'\nendobj\n';});
 const x=Buffer.byteLength(s);s+='xref\n0 6\n0000000000 65535 f \n'+offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+x+'\n%%EOF\n';
 return Buffer.from(s);
}
test('native PDF and OCR smoke', {skip:process.env.OMR_NATIVE_ACCEPTANCE!=='YES'},async()=>{
 for(const tool of ['pdfinfo','pdftoppm','tesseract'])assert.equal(spawnSync(tool,['-v']).error,undefined);
 process.env.OMR_ENABLE_POPPLER='YES';process.env.OMR_ENABLE_TESSERACT='YES';
 const result=await renderPdf(pdf(),1);
 assert.equal(result.count,1);
 assert.equal(result.bytes.toString('hex',0,8),'89504e470d0a1a0a');
 const crop=spawnSync('pdftoppm',['-f','1','-l','1','-singlefile','-scale-to','1000','-png'],{input:pdf(),maxBuffer:1024*1024});
 assert.equal(crop.status,0,crop.stderr?.toString());
 const recognized=await recognizeCrop(crop.stdout,7);
 assert.equal(recognized.candidate,'0012345');
 assert.equal(recognized.requiresConfirmation,true);
 await assert.rejects(renderPdf(pdf(),2));
});
