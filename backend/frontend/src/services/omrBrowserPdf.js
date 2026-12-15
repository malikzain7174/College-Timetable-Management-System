import {getDocument,GlobalWorkerOptions} from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
GlobalWorkerOptions.workerSrc=workerUrl;
const MB=1024*1024;
export async function renderBrowserPdf(file,maxSheets=250,maxBytes=250*MB){
 if(file.size>100*MB||maxSheets<1)throw Error("PDF exceeds 100 MB or batch capacity.");
 const task=getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,enableXfa:false,stopAtErrors:true});
 const pages=[];let total=0;
 try{
  const doc=await task.promise;
  if(doc.numPages<1||doc.numPages>maxSheets)throw Error("PDF exceeds available sheet capacity.");
  for(let n=1;n<=doc.numPages;n++){
   const page=await doc.getPage(n);let canvas;
   try{
    const base=page.getViewport({scale:1});
    if(!Number.isFinite(base.width)||!Number.isFinite(base.height)||base.width<=0||base.height<=0)throw Error("Invalid PDF page dimensions.");
    const viewport=page.getViewport({scale:Math.min(2800/Math.max(base.width,base.height),Math.sqrt(8000000/(base.width*base.height)))});
    canvas=document.createElement("canvas");canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
    const context=canvas.getContext("2d",{alpha:false});
    await page.render({canvas,canvasContext:context,viewport,background:"white"}).promise;
    const blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error("PDF page encoding failed.")),"image/png"));
    total+=blob.size;if(blob.size>20*MB||total>maxBytes)throw Error("PDF expanded size exceeds batch limit.");
    pages.push(new File([blob],file.name.slice(0,-4).slice(0,220)+"-page-"+n+".png",{type:"image/png"}));
   }finally{page.cleanup();if(canvas){canvas.width=0;canvas.height=0;}}
  }
  return pages;
 }finally{await task.destroy();}
}
