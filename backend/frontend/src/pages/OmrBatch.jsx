import {useState,useEffect} from "react";
import {expandSheetFiles} from "../services/omrArchive";
import OmrCalibration from "./OmrCalibration";
import OmrRollCalibration from "./OmrRollCalibration";
import OmrTextCalibration from "./OmrTextCalibration";
import {recognizePrintedRoll,supportsPrintedRoll} from "../services/omrTextRoll";
import {runOmrWorker} from "../services/omrWorkerClient";
import OmrReview from "./OmrReview";
import {api,apiUrl} from "../config/api";
import {decodeImage,validateTemplate} from "../services/omrRecognition";
const readBase64=file=>new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(",")[1]);reader.onerror=()=>reject(Error("Unable to read original scan."));reader.readAsDataURL(file);});
const err=e=>e.response?.data?.message||e.message||"Processing failed.";
export default function OmrBatch({exam,disabled}){
 const base="/api/omr/exams/"+exam.ExamId+"/sheets";
 const [template,setTemplate]=useState(null),[rows,setRows]=useState([]),[busy,setBusy]=useState(false),[error,setError]=useState(""),[saved,setSaved]=useState([]),[next,setNext]=useState(null);
 const [rollGrid,setRollGrid]=useState(null);
 const [textRegion,setTextRegion]=useState(null);
 const [ocrCapability,setOcrCapability]=useState(null);
 const serverOcr=ocrCapability?.examId===exam.ExamId&&ocrCapability.enabled;
 useEffect(()=>{let live=true;api.get(apiUrl("/api/omr/exams/"+exam.ExamId+"/ocr-capability")).then(r=>{if(live)setOcrCapability({examId:exam.ExamId,enabled:r.data.data.enabled===true});}).catch(()=>{if(live)setOcrCapability({examId:exam.ExamId,enabled:false});});return()=>{live=false;};},[exam.ExamId]);
 const serverRecognize=serverOcr?async(blob,digits,mode)=>{const r=await api.post(apiUrl("/api/omr/exams/"+exam.ExamId+"/ocr-roll"),blob,{headers:{"Content-Type":"image/png"},params:{digits,mode}});return r.data.data;}:undefined;
 const ocrAvailable=supportsPrintedRoll()||serverOcr;
 const [rollMode,setRollMode]=useState("bubble");
 const [review,setReview]=useState(null);
 async function openReview(id){setBusy(true);setError("");try{const {data}=await api.get(apiUrl(base+"/"+id));setReview(data.data);}catch(e){setError(err(e));}finally{setBusy(false);}}
 const [batch,setBatch]=useState(()=>crypto.randomUUID());
 async function load(after=0){try{const {data}=await api.get(apiUrl(base),{params:{after}});setSaved(old=>after?[...old,...data.data]:data.data);setNext(data.next);}catch(e){setError(err(e));}}
 async function chooseTemplate(e){const f=e.target.files?.[0];e.target.value="";if(!f)return;setTemplate(null);setError("");try{if(f.size>200000)throw Error("Template too large.");setTemplate(validateTemplate(JSON.parse(await f.text()),exam.QuestionCount));}catch(e){setError(err(e));}}
 async function pdfPages(file,maxSheets,maxBytes){
  if(file.size>4*1024*1024||maxSheets<1)throw Error("PDF exceeds 4 MB or batch capacity.");
  const pages=[];let count=1,total=0;
  for(let page=1;page<=count;page++){
   const {data}=await api.post(apiUrl("/api/omr/exams/"+exam.ExamId+"/pdf-page"),file,{headers:{"Content-Type":"application/pdf"},params:{page}});
   const result=data.data;
   if(!Number.isInteger(result.count)||result.count<1||result.count>maxSheets||result.page!==page||typeof result.image!=="string"||(page>1&&result.count!==count))throw Error("Invalid PDF page count or response.");
   count=result.count;
   const decoded=Uint8Array.from(atob(result.image),c=>c.charCodeAt(0));
   total+=decoded.length;if(total>maxBytes||decoded.length>20*1024*1024)throw Error("PDF expanded size exceeds batch limit.");
   pages.push(new File([decoded],file.name.slice(0,-4).slice(0,220)+"-page-"+page+".png",{type:"image/png"}));
  }
  return pages;
 }
 async function choose(e){const files=Array.from(e.target.files||[]);e.target.value="";if(!files.length)return;setError("");setBusy(true);try{const expanded=await expandSheetFiles(files,pdfPages);setBatch(crypto.randomUUID());setRows(expanded.map((file,i)=>({id:i,file,rollNumber:"",confirmed:false,status:"ready"})));}catch(e){setError(err(e));}finally{setBusy(false);}}
 function patch(id,changes){setRows(old=>old.map(r=>r.id===id?{...r,...changes}:r));}
 async function detectRolls(){
  const config=rollMode!=="bubble"?textRegion:rollGrid;
  if(!config||busy||disabled||(rollMode==="text"&&!ocrAvailable)||(rollMode==="handwritten"&&!serverOcr))return;
  setBusy(true);setError("");
  try{for(const r of rows.filter(r=>r.status!=="saved"&&!r.confirmed&&!r.sheetId)){
   try{const image=await decodeImage(r.file);
    if(Math.abs((image.width/image.height)/config.aspectRatio-1)>.025)throw Error("Scan dimensions do not match roll number calibration.");
    const result=rollMode!=="bubble"?await recognizePrintedRoll(image,config.region,config.digits,serverRecognize,rollMode==="handwritten"?"handwritten":"printed"):await runOmrWorker({operation:"roll",image,grid:config.grid});
    patch(r.id,{candidate:result.candidate,rollNumber:result.complete?result.candidate:"",confirmed:false,rollError:result.complete?"":"Unclear digit: verify manually."});
   }catch(e){patch(r.id,{candidate:"",rollError:err(e),confirmed:false});}
  }}finally{setBusy(false);}
 }
 async function process(){
  if(busy||disabled||!template)return;
  const pending=rows.filter(r=>r.status!=="saved");
  if(pending.some(r=>!r.confirmed||!/^[A-Za-z0-9_-]{1,40}$/.test(r.rollNumber))||new Set(rows.map(r=>r.rollNumber)).size!==rows.length){setError("Enter and confirm a unique roll number for each sheet.");return;}
  setBusy(true);setError("");
  try{for(const r of pending){
   patch(r.id,{status:"processing",error:""});
   try{
    const image=await decodeImage(r.file);
    const processed=await runOmrWorker({operation:"answers",image,template,count:exam.QuestionCount,registration:r.registration});
    const registration=processed.registration;
    const aligned=registration.template;
    const reliable=registration.confident||exam.QuestionCount<2;
    const observations=processed.observations.map(o=>({kind:reliable?o.kind:"uncertain",option:reliable&&o.kind==="solid"?o.option:null,diagnostics:o.bubbles.map(b=>({...b,fill:Number(b.fill.toFixed(4)),core:Number(b.core.toFixed(4)),edge:Number(b.edge.toFixed(4)),coverage:Number(b.coverage.toFixed(4)),imbalance:Number(b.imbalance.toFixed(4)),background:Number(b.background.toFixed(2))}))}));
    const hash=await crypto.subtle.digest("SHA-256",await r.file.arrayBuffer());
    const fileHash=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,"0")).join("");
    let sheetId=r.sheetId;
    if(!sheetId){
     const {data}=await api.post(apiUrl(base),{rollNumber:r.rollNumber,fileName:r.file.name,fileHash,batchId:batch,observations});
     sheetId=data.data.SheetId;patch(r.id,{sheetId,registration});
    }
    if(r.file.size<=3145728){
     try{await api.put(apiUrl(base+"/"+sheetId+"/evidence"),{image:await readBase64(r.file),mimeType:r.file.type,template:aligned});}
     catch(e){patch(r.id,{status:"failed",error:"Record saved; evidence upload failed: "+err(e)});continue;}
     patch(r.id,{status:"saved",error:reliable?"":"Alignment not confidently detected. Inspect every answer manually or use a better aligned scan."});
    }else patch(r.id,{status:"saved",error:"Original exceeds 3 MB evidence limit; retain it for manual review."});
   }catch(e){patch(r.id,{status:"failed",error:err(e)});}
  }await load();}finally{setBusy(false);}
 }
 const done=rows.filter(r=>r.status==="saved").length;
 return <section className="panel" style={{marginTop:16}}>
 <h2>Bulk student OMR sheets</h2><p>Images are analyzed locally, then unverified recognition records are saved. All answers require review before final marks. Original images up to 3 MB are retained for visual verification.</p>
 {error&&<p role="alert" className="app-error">{error}</p>}
 <OmrCalibration count={exam.QuestionCount} disabled={busy||disabled||rows.some(r=>r.status==="saved"||!!r.sheetId)} onApply={setTemplate}/>
 <p role="status">{template?"Template ready":"No template selected"}</p>
 <label>Calibrated JSON template <input type="file" accept=".json" disabled={busy||disabled||rows.some(r=>r.status==="saved"||!!r.sheetId)} onChange={chooseTemplate}/></label>
 <label>Roll number recognition method <select value={rollMode} disabled={busy||disabled} onChange={e=>{setRollMode(e.target.value);setTextRegion(null);}}><option value="bubble">Digit bubbles</option><option value="text" disabled={!ocrAvailable}>Printed number (experimental OCR)</option><option value="handwritten" disabled={!serverOcr}>Handwritten number (experimental, server required)</option></select></label>
 {rollMode==="bubble"?<OmrRollCalibration disabled={busy||disabled} onApply={setRollGrid}/>:<OmrTextCalibration key={rollMode} mode={rollMode==="handwritten"?"handwritten":"printed"} disabled={busy||disabled} onApply={setTextRegion} serverRecognize={serverRecognize}/>}
 {!ocrAvailable&&<p>Printed OCR unavailable in this browser and server. Bubble recognition and manual entry remain available.</p>}
 <label>Student images, ZIP or PDF (up to 250 sheets; PDF requires server rendering)<input type="file" multiple accept="image/png,image/jpeg,image/webp,.zip,application/zip,.pdf,application/pdf" disabled={busy||disabled} onChange={choose}/></label>
 {rows.length>0&&<><button type="button" disabled={busy||disabled||(rollMode!=="bubble"?(!textRegion||!ocrAvailable||(rollMode==="handwritten"&&!serverOcr)):!rollGrid)} onClick={detectRolls}>Detect roll numbers</button><p>{done} / {rows.length} records saved</p><progress max={rows.length} value={done}/><div style={{overflowX:"auto"}}><table><thead><tr><th>File</th><th>Roll number</th><th>Status</th></tr></thead><tbody>{rows.map(r=><tr key={r.id}><td>{r.file.name}</td><td><input aria-label={"Roll number for "+r.file.name} value={r.rollNumber} disabled={busy||r.status==="saved"||!!r.sheetId} onChange={e=>patch(r.id,{rollNumber:e.target.value,confirmed:false})}/>{r.candidate&&<small>Detected: {r.candidate}</small>}{r.rollError&&<p>{r.rollError}</p>}<label><input type="checkbox" checked={r.confirmed} disabled={busy||r.status==="saved"||!r.rollNumber} onChange={e=>patch(r.id,{confirmed:e.target.checked})}/> Confirm roll number</label></td><td>{r.status}{r.error&&<p role="alert">{r.error}</p>}</td></tr>)}</tbody></table></div><button type="button" className="primary-action" disabled={busy||disabled||!template||done===rows.length} onClick={process}>{busy?"Processing…":"Process / retry unsaved sheets"}</button></>}
 <h3>Saved student records</h3><button type="button" disabled={busy||disabled} onClick={()=>load()}>Refresh records</button>
 <div style={{overflowX:"auto"}}><table><thead><tr><th>Roll number</th><th>Review required</th><th>Correct</th><th>Wrong</th><th>Invalid</th><th>Blank</th><th>Final marks</th><th>Action</th></tr></thead><tbody>{saved.map(s=><tr key={s.SheetId}><td>{s.RollNumber}</td><td>{s.counts.review}</td><td>{s.counts.correct}</td><td>{s.counts.wrong}</td><td>{s.counts.invalid}</td><td>{s.counts.blank}</td><td>{s.finalMarks??"Pending"}</td><td><button type="button" disabled={busy||!!review} onClick={()=>openReview(s.SheetId)}>Review</button></td></tr>)}</tbody></table></div>
 {next&&<button type="button" disabled={busy||disabled} onClick={()=>load(next)}>Load more</button>}
 {review&&<OmrReview key={review.SheetId} base={base} sheet={review} onSaved={()=>load()} onClose={()=>setReview(null)}/>}
 </section>;
}
