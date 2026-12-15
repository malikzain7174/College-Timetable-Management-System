export function runOmrWorker(payload){
 return new Promise((resolve,reject)=>{
  const worker=new Worker(new URL("./omrWorker.js",import.meta.url),{type:"module"});
  const finish=(fn,value)=>{clearTimeout(timer);worker.terminate();fn(value);};
  const timer=setTimeout(()=>finish(reject,Error("OMR processing timed out. Try a smaller scan.")),60000);
  worker.onmessage=({data})=>data.error?finish(reject,Error(data.error)):finish(resolve,data.result);
  worker.onerror=()=>finish(reject,Error("OMR background processing failed."));
  worker.onmessageerror=()=>finish(reject,Error("OMR worker response could not be read."));
  try{worker.postMessage(payload,[payload.image.data.buffer]);}catch(error){finish(reject,error);}
 });
}
