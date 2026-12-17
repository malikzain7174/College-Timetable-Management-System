export function parsePrintedRoll(text,digits){
 if(!Number.isInteger(digits)||digits<1||digits>20)throw Error("Invalid roll number length.");
 const tokens=String(text??"").match(/[0-9]+/g)||[];
 const matches=tokens.filter(t=>t.length===digits);
 return matches.length===1?{candidate:matches[0],complete:true,requiresConfirmation:true}:{candidate:"",complete:false,requiresConfirmation:true};
}
export function supportsPrintedRoll(){return typeof globalThis.Worker==="function" && typeof globalThis.WebAssembly==="object";}
export async function recognizePrintedRoll(image,region,digits,serverRecognize,mode="printed"){

 if(!supportsPrintedRoll()&&!serverRecognize)throw Error("Local text recognition is unavailable in this browser. Use digit bubbles or enter the roll number manually.");
 if(!region||![region.x,region.y,region.w,region.h].every(Number.isFinite)||region.x<0||region.y<0||region.w<=0||region.h<=0||region.x+region.w>1||region.y+region.h>1)throw Error("Invalid printed roll number crop.");
 const x=Math.floor(region.x*image.width),y=Math.floor(region.y*image.height),w=Math.floor(region.w*image.width),h=Math.floor(region.h*image.height);
 if(w<20||h<10)throw Error("Printed roll number crop is too small.");
 const source=document.createElement("canvas");source.width=image.width;source.height=image.height;source.getContext("2d").putImageData(image,0,0);
 const crop=document.createElement("canvas");crop.width=w;crop.height=h;crop.getContext("2d").drawImage(source,x,y,w,h,0,0,w,h);
 if(mode!=="handwritten"&&typeof globalThis.TextDetector==="function"){
  try{const detector=new globalThis.TextDetector();const results=await detector.detect(crop);const local=parsePrintedRoll(results.map(r=>r.rawValue).join(" "),digits);if(local.complete)return local;}catch{ /* use browser OCR fallback */ }
 }
 const scale=Math.min(1,2400/w,1200/h,Math.sqrt(2000000/(w*h)));
 const output=document.createElement("canvas");output.width=Math.max(1,Math.floor(w*scale));output.height=Math.max(1,Math.floor(h*scale));output.getContext("2d").drawImage(crop,0,0,output.width,output.height);
 const blob=await new Promise((resolve,reject)=>output.toBlob(b=>b?resolve(b):reject(Error("Unable to encode roll number crop.")),"image/png"));
 if(blob.size>1024*1024)throw Error("Roll number crop exceeds 1 MB.");
 let worker;
 let timer;
 try{
  const {createWorker,PSM}=await import("tesseract.js");
  let expired=false;
  const work=(async()=>{
   worker=await createWorker("eng",1);
   if(expired){await worker.terminate();throw Error("OCR timed out.");}
   await worker.setParameters({tessedit_char_whitelist:"0123456789",tessedit_pageseg_mode:PSM.SINGLE_LINE});
   const {data}=await worker.recognize(blob);
   return parsePrintedRoll(data.text,digits);
  })();
  const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>{expired=true;reject(Error("OCR timed out. Confirm roll number manually."));},60000);});
  const result=await Promise.race([work,timeout]);
  if(result.complete||!serverRecognize)return result;
 }catch(error){if(!serverRecognize)throw error;}
 finally{clearTimeout(timer);if(worker)await worker.terminate().catch(()=>{});source.width=0;crop.width=0;output.width=0;}
 return serverRecognize(blob,digits,mode);
}
