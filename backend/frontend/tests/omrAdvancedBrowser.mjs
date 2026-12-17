import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage();
 await page.goto("http://127.0.0.1:5173");
 const result=await page.evaluate(async()=>{
  const {renderBrowserPdf}=await import("/src/services/omrBrowserPdf.js");
  const {recognizePrintedRoll}=await import("/src/services/omrTextRoll.js");
  const {correctSheetPerspective}=await import("/src/services/omrPerspective.js");
  const {runOmrWorker}=await import("/src/services/omrWorkerClient.js");
  const encode=new TextEncoder();
  let pdf="%PDF-1.4\n";
  const offsets=[0];
  const stream="0 0 0 rg 20 20 60 60 re f\n";
  const objects=["<< /Type /Catalog /Pages 2 0 R >>","<< /Type /Pages /Kids [3 0 R] /Count 1 >>","<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 140] /Resources << >> /Contents 4 0 R >>","<< /Length "+stream.length+" >>\nstream\n"+stream+"endstream"];
  for(let i=0;i<objects.length;i++){offsets.push(encode.encode(pdf).length);pdf+=(i+1)+" 0 obj\n"+objects[i]+"\nendobj\n";}
  const xref=encode.encode(pdf).length;
  pdf+="xref\n0 5\n0000000000 65535 f \n"+offsets.slice(1).map(n=>String(n).padStart(10,"0")+" 00000 n \n").join("")+"trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n"+xref+"\n%%EOF\n";
  const pages=await renderBrowserPdf(new File([pdf],"fixture.pdf",{type:"application/pdf"}));
  if(pages.length!==1||pages[0].type!=="image/png"||!pages[0].size)throw Error("PDF page extraction failed");
  const canvas=document.createElement("canvas");canvas.width=800;canvas.height=300;
  let ctx=canvas.getContext("2d");ctx.fillStyle="white";ctx.fillRect(0,0,800,300);ctx.fillStyle="black";ctx.font="bold 110px monospace";ctx.fillText("0026112",40,190);
  const ocr=await recognizePrintedRoll(ctx.getImageData(0,0,800,300),{x:0,y:0,w:1,h:1},7,undefined,"handwritten");
  if(!ocr.complete||ocr.candidate!=="0026112"||!ocr.requiresConfirmation)throw Error("OCR fixture failed: "+JSON.stringify(ocr));
  canvas.width=800;canvas.height=1000;ctx=canvas.getContext("2d");ctx.fillStyle="#333";ctx.fillRect(0,0,800,1000);ctx.fillStyle="white";ctx.beginPath();ctx.moveTo(70,50);ctx.lineTo(730,75);ctx.lineTo(750,940);ctx.lineTo(55,920);ctx.closePath();ctx.fill();
  const corrected=await correctSheetPerspective(ctx.getImageData(0,0,800,1000),.8);
  if(Math.abs(corrected.width/corrected.height-.8)>.01||corrected.data.length!==corrected.width*corrected.height*4)throw Error("Perspective fixture failed");
  let rejected=false;try{await runOmrWorker({operation:"invalid",image:new ImageData(10,10)});}catch(e){rejected=e.message.includes("Unknown OMR operation");}
  if(!rejected)throw Error("Worker error propagation failed");
  return {pdfPages:pages.length,ocr:ocr.candidate,corrected:[corrected.width,corrected.height],worker:true};
 });
 assert.equal(result.pdfPages,1);console.log("Advanced browser functional fixtures passed",result);
}finally{await browser.close();}
