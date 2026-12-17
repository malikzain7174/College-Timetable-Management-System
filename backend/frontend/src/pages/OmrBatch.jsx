import {useState,useEffect,useRef} from "react";
import {expandSheetFiles} from "../services/omrArchive";
import OmrCalibration from "./OmrCalibration";
import OmrPerspective from "./OmrPerspective";
import OmrRollCalibration from "./OmrRollCalibration";
import OmrTextCalibration from "./OmrTextCalibration";
import {recognizePrintedRoll,supportsPrintedRoll} from "../services/omrTextRoll";
import {runOmrWorker} from "../services/omrWorkerClient";
import OmrReview from "./OmrReview";
import {api,apiUrl} from "../config/api";
import {rollFromFileName} from "../services/omrHssc";
import {decodeImage,validateTemplate} from "../services/omrRecognition";
const readBase64=file=>new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(",")[1]);reader.onerror=()=>reject(Error("Unable to read original scan."));reader.readAsDataURL(file);});
const err=e=>e.response?.data?.message||e.message||"Processing failed.";
export default function OmrBatch({exam,disabled,tab,onTab}){
 const base="/api/omr/exams/"+exam.ExamId+"/sheets";
 const [template,setTemplate]=useState(null),[rows,setRows]=useState([]),[busy,setBusy]=useState(false),[error,setError]=useState(""),[saved,setSaved]=useState([]),[next,setNext]=useState(null);
 const [rollGrid,setRollGrid]=useState(null);
 const [textRegion,setTextRegion]=useState(null);
 const [ocrCapability,setOcrCapability]=useState(null);
 const serverOcr=ocrCapability?.examId===exam.ExamId&&ocrCapability.enabled;
 useEffect(()=>{let live=true;api.get(apiUrl("/api/omr/exams/"+exam.ExamId+"/ocr-capability")).then(r=>{if(live)setOcrCapability({examId:exam.ExamId,enabled:r.data.data.enabled===true});}).catch(()=>{if(live)setOcrCapability({examId:exam.ExamId,enabled:false});});return()=>{live=false;};},[exam.ExamId]);
 const serverRecognize=serverOcr?async(blob,digits,mode)=>{const r=await api.post(apiUrl("/api/omr/exams/"+exam.ExamId+"/ocr-roll"),blob,{headers:{"Content-Type":"image/png"},params:{digits,mode}});return r.data.data;}:undefined;
 const ocrAvailable=supportsPrintedRoll()||serverOcr;
 const [rollMode,setRollMode]=useState("manual");
 const automatic=exam.QuestionCount===80&&!template;
 const ConfigWrapper=automatic?"details":"div";
 const [review,setReview]=useState(null),[sample,setSample]=useState(null),[sampleName,setSampleName]=useState(''),[sampleVersion,setSampleVersion]=useState(0),[drag,setDrag]=useState(false);
 const picker=useRef(null);
 useEffect(()=>{if(tab!=="review")return;let live=true;api.get(apiUrl(base),{params:{after:0}}).then(({data})=>{if(live){setSaved(data.data);setNext(data.next);}}).catch(e=>{if(live)setError(err(e));});return()=>{live=false;};},[base,tab]);
 async function openReview(id){setBusy(true);setError("");try{const {data}=await api.get(apiUrl(base+"/"+id));setReview(data.data);}catch(e){setError(err(e));}finally{setBusy(false);}}
 const [batch,setBatch]=useState(()=>crypto.randomUUID());
 async function load(after=0){try{const {data}=await api.get(apiUrl(base),{params:{after}});setSaved(old=>after?[...old,...data.data]:data.data);setNext(data.next);}catch(e){setError(err(e));}}
 async function chooseTemplate(e){const f=e.target.files?.[0];e.target.value="";if(!f)return;setTemplate(null);setError("");try{if(f.size>200000)throw Error("Template too large.");setTemplate(validateTemplate(JSON.parse(await f.text()),exam.QuestionCount));}catch(e){setError(err(e));}}
 async function pdfPages(file,maxSheets,maxBytes){
  const {renderBrowserPdf}=await import("../services/omrBrowserPdf");
  return renderBrowserPdf(file,maxSheets,maxBytes);
 }
 async function selectSample(file){try{const image=await decodeImage(file);setSample(image);setSampleName(file.name);setSampleVersion(v=>v+1);}catch(e){setError("Unable to preview "+file.name+": "+err(e));}}
 async function chooseFiles(files){if(!files.length||busy||disabled)return;setError("");setBusy(true);try{const expanded=await expandSheetFiles(files,pdfPages);if(!expanded.length)throw Error("No student sheets found.");if(rows.length+expanded.length>250||[...rows.map(r=>r.file),...expanded].reduce((n,f)=>n+f.size,0)>250*1024*1024)throw Error("A batch can contain at most 250 sheets and 250 MB. Start a new batch after saving the current one.");setRows(old=>[...old,...expanded.map(file=>({id:crypto.randomUUID(),file,rollNumber:"",confirmed:false,status:"ready"}))]);if(!sample&&!template&&exam.QuestionCount!==80)await selectSample(expanded[0]);}catch(e){setError(err(e));}finally{setBusy(false);}}
 async function choose(e){const files=Array.from(e.target.files||[]);e.target.value="";await chooseFiles(files);}
 function patch(id,changes){setRows(old=>old.map(r=>r.id===id?{...r,...changes}:r));}
 async function detectRolls(){
  const config=rollMode!=="bubble"?textRegion:rollGrid;
  if(rollMode==="manual"||!config||busy||disabled||(rollMode==="text"&&!ocrAvailable)||(rollMode==="handwritten"&&!ocrAvailable))return;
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
  if(busy||disabled||(!template&&!automatic))return;
  const pending=rows.filter(r=>r.status!=="saved");
  if(!automatic&&(pending.some(r=>!r.confirmed||!/^[A-Za-z0-9_-]{1,40}$/.test(r.rollNumber))||new Set(rows.map(r=>r.rollNumber)).size!==rows.length)){setError("Enter and confirm a unique roll number for each sheet.");return;}
  setBusy(true);setError("");
  const used=new Set(rows.filter(r=>r.status==="saved"||r.sheetId).map(r=>r.rollNumber));
  try{for(const r of pending){
   patch(r.id,{status:"processing",error:""});
   try{
    const image=await decodeImage(r.file);
    const processed=await runOmrWorker({operation:automatic?"hssc":"answers",image,template,count:exam.QuestionCount,registration:r.registration});
    const registration=processed.registration;
    const aligned=registration.template;
    let rollNumber=r.rollNumber,rollSource=r.rollSource||((r.confirmed&&r.rollNumber)?"Manual":"");
    if(automatic&&!r.sheetId&&!r.confirmed){
     const named=rollFromFileName(r.file.name);
     if(named){rollNumber=named;rollSource="Filename";}else{const result=await recognizePrintedRoll(await decodeImage(r.file),registration.rollRegion,7,serverRecognize,"handwritten");if(!result.complete)throw Error("Roll number unreadable. Enter the seven digits in Advanced settings and retry.");rollNumber=result.candidate;rollSource="OCR";}
    }
    if(!/^[A-Za-z0-9_-]{1,40}$/.test(rollNumber)||(!r.sheetId&&used.has(rollNumber)))throw Error("Duplicate or unreadable roll number. Correct it in Advanced settings.");
    used.add(rollNumber);patch(r.id,{rollNumber,rollSource});
    const reliable=registration.confident||exam.QuestionCount<2;
    const observations=processed.observations.map(o=>({kind:reliable?o.kind:"uncertain",option:reliable&&o.kind==="solid"?o.option:null,diagnostics:o.bubbles.map(b=>({...b,fill:Number(b.fill.toFixed(4)),core:Number(b.core.toFixed(4)),edge:Number(b.edge.toFixed(4)),coverage:Number(b.coverage.toFixed(4)),imbalance:Number(b.imbalance.toFixed(4)),background:Number(b.background.toFixed(2))}))}));
    const hash=await crypto.subtle.digest("SHA-256",await r.file.arrayBuffer());
    const fileHash=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,"0")).join("");
    let sheetId=r.sheetId,recheck=false;
    if(!sheetId){
     try{
      const {data}=await api.post(apiUrl(base),{rollNumber,fileName:r.file.name,fileHash,batchId:batch,observations});
      sheetId=data.data.SheetId;
     }catch(e){
      if(!automatic||e.response?.status!==409||!reliable)throw e;
      let after=0,existing;
      do{
       const {data}=await api.get(apiUrl(base),{params:{after}});
       existing=data.data.find(s=>s.RollNumber===rollNumber&&s.FileHash===fileHash);
       after=data.next;
      }while(!existing&&after);
      if(!existing)throw e;
      if(!window.confirm("This exact scan already has a saved result. Recheck and replace its draft review using the updated recognition rules?"))throw Error("Recheck cancelled. Existing result preserved.",{cause:e});
      sheetId=existing.SheetId;recheck=true;
     }
     if(!recheck)patch(r.id,{sheetId,registration});
    }
    if(automatic){
     const {data:record}=await api.get(apiUrl(base+"/"+sheetId));
     const detail=record.data;
     const decisions=observations.map((o,i)=>{
      const invalid=reliable?processed.observations[i].invalidReason:null;
      return {kind:invalid||o.kind,option:!invalid&&o.kind==="solid"?o.option:null};
     });
     if(recheck&&(detail.FileHash!==fileHash||detail.RollNumber!==rollNumber))throw Error("Saved sheet identity changed. Reupload to retry.");
     if(Number(detail.ReviewRevision??0)===0||recheck){
      const {data:checked}=await api.put(apiUrl(base+"/"+sheetId+"/review"),{revision:Number(detail.ReviewRevision??0),decisions});
      patch(r.id,{result:checked.data.result,sheetId,registration});
     }else patch(r.id,{result:detail.result});
    }
    if(recheck){patch(r.id,{status:"saved",error:"Rechecked existing sheet; previous review retained in audit history."});}
    else if(r.file.size<=3145728){
     try{await api.put(apiUrl(base+"/"+sheetId+"/evidence"),{image:await readBase64(r.file),mimeType:r.file.type,template:aligned});}
     catch(e){patch(r.id,{status:"failed",error:"Record saved; evidence upload failed: "+err(e)});continue;}
     patch(r.id,{status:"saved",error:reliable?"":"Alignment not confidently detected. Inspect every answer manually or use a better aligned scan."});
    }else patch(r.id,{status:"saved",error:"Original exceeds 3 MB evidence limit; retain it for manual review."});
   }catch(e){patch(r.id,{status:"failed",error:err(e)});}
  }await load();}finally{setBusy(false);}
 }
 const done=rows.filter(r=>r.status==="saved").length;
 const immutable=rows.some(r=>r.status==="saved"||!!r.sheetId);
 const rollsReady=rows.every(r=>r.confirmed&&/^[A-Za-z0-9_-]{1,40}$/.test(r.rollNumber))&&new Set(rows.map(r=>r.rollNumber)).size===rows.length;
 const reason=!rows.length?"Choose student sheets first.":!template?"Set up the sheet layout before checking.":!rollsReady?"Confirm a unique roll number for every sheet.":done===rows.length?"All sheets in this batch are saved.":"Ready to check.";
 const blocked=busy||disabled||(!automatic&&(!template||!rollsReady))||done===rows.length;
 const button=(label,action,off=false)=><button type="button" className="omr-button omr-secondary" disabled={off} onClick={action}>{label}</button>;
 return <>
 <section hidden={tab!=="sheets"} className="omr-card omr-tab-panel omr-student">
 <div className="omr-card-heading"><h2>Bulk student OMR sheets</h2><p>{automatic?"Upload standard HSSC-I sheets, then choose Start Checking. Layout and roll number are detected automatically.":"Upload scans, set the layout once, confirm roll numbers and check the batch."}</p></div>
 {error&&<div role="alert" className="omr-alert omr-alert-error">{error}</div>}
 <div className="omr-step"><h3>1. Upload student sheets</h3>
 <div className={"omr-dropzone"+(drag?" is-dragging":"")} onDragOver={e=>{e.preventDefault();if(!busy&&!disabled)setDrag(true);}} onDragLeave={()=>setDrag(false)} onDrop={e=>{e.preventDefault();setDrag(false);chooseFiles(Array.from(e.dataTransfer.files));}}>
 <span className="omr-upload-icon" aria-hidden="true">↑</span><strong>Drop student sheets here</strong><p>JPG, PNG, WEBP, PDF or ZIP · Up to 250 sheets</p>
 <input ref={picker} aria-label="Student images, ZIP or PDF" className="omr-file-picker" type="file" multiple accept=".png,.jpg,.jpeg,.webp,.zip,.pdf,image/png,image/jpeg,image/webp,application/zip,application/pdf" disabled={busy||disabled} onChange={choose}/>
 <button type="button" className="omr-button omr-primary" disabled={busy||disabled} onClick={()=>picker.current?.click()}>{busy?"Please wait…":rows.length?"Add more sheets":"Choose student sheets"}</button></div>
 {rows.length>0&&<div className="omr-uploaded-file"><span className="omr-file-check" aria-hidden="true">✓</span><div><strong>{rows.length} sheet{rows.length===1?"":"s"} selected</strong><small>Files are processed locally; checked records are saved to the exam.</small></div>{done===rows.length&&button("Start new batch",()=>{setRows([]);setBatch(crypto.randomUUID());setError("");},busy||disabled)}</div>}
 </div>
 {rows.length>0&&<>
 {automatic&&<div className="omr-step omr-process"><h3>Check student sheets</h3><p>HSSC-I standard 80-MCQ layout · Automatic bubble detection</p><button type="button" className="omr-button omr-primary" disabled={blocked} onClick={process}>{busy?"Checking sheets…":"Start Checking"}</button><p>{done} / {rows.length} records saved</p><progress max={rows.length} value={done}/><div className="omr-data-table"><table><thead><tr><th>Sheet</th><th>Roll number</th><th>Status</th><th>Correct</th><th>Wrong</th><th>Invalid</th><th>Pending</th><th>Marks</th></tr></thead><tbody>{rows.map(r=><tr key={r.id}><td>{r.file.name}</td><td>{r.rollNumber||"—"}{r.rollSource&&<small>From {r.rollSource}</small>}</td><td>{r.status}{r.error&&<p role="alert">{r.error}</p>}</td><td>{r.result?.counts.correct??"—"}</td><td>{r.result?.counts.wrong??"—"}</td><td>{r.result?.counts.invalid??"—"}</td><td>{r.result?.counts.review??"—"}</td><td>{r.result?r.result.finalMarks===null?r.result.provisionalMarks+" / "+r.result.totalMarks+" (provisional)":r.result.finalMarks+" / "+r.result.totalMarks:"—"}</td></tr>)}</tbody></table></div>{done>0&&<div className="omr-actions">{button("View results",()=>onTab("results"),busy)}{button("Review unclear answers",()=>onTab("review"),busy)}</div>}</div>}
 <ConfigWrapper className={automatic?"omr-advanced":"omr-tab-panel"}>{automatic&&<><summary>Advanced settings (optional)</summary><p>Use these only if a sheet or roll number cannot be detected.</p>{!sample&&button("Load reference scan",()=>selectSample(rows[0].file),busy||disabled||immutable)}</>}
 <div className="omr-step"><div className="omr-list-header"><h3>2. Set the answer layout</h3><span className={"omr-status "+(template?"omr-status-ready":"omr-status-draft")}>{template?"Template ready":"Layout needed"}</span></div>
 {!template&&<><p>Use the first uploaded sheet to mark the bubble positions. A separate blank sheet or JSON file is not required.</p>{sample&&<><p className="omr-reference-name">Reference: {sampleName}</p><OmrCalibration key={sampleVersion} count={exam.QuestionCount} sourceImage={sample} geometryOnly sourceLabel="student" disabled={busy||disabled||immutable} onApply={setTemplate}/></>}</>}
 {template&&<p>Layout is ready. Use scans with the same printed layout.</p>}
 <details className="omr-advanced"><summary>Advanced layout options</summary><OmrCalibration count={exam.QuestionCount} disabled={busy||disabled||immutable} onApply={setTemplate}/><label className="omr-field">Calibrated JSON template <input type="file" accept=".json" disabled={busy||disabled||immutable} onChange={chooseTemplate}/></label><OmrPerspective template={template} disabled={busy||disabled}/>{template&&!immutable&&button("Change layout",()=>setTemplate(null),busy||disabled)}</details>
 </div>
 <div className="omr-step"><h3>3. Confirm roll numbers</h3><p>Enter the number printed on each sheet, or use automatic detection from the advanced options. Leading zeros are preserved.</p>
 <details className="omr-advanced"><summary>Automatic roll number detection (optional)</summary>
 <label className="omr-field">Roll number recognition method <select value={rollMode} disabled={busy||disabled} onChange={e=>{setRollMode(e.target.value);setTextRegion(null);}}><option value="manual">Manual entry</option><option value="bubble">Digit bubbles</option><option value="text" disabled={!ocrAvailable}>Printed number (OCR)</option><option value="handwritten" disabled={!ocrAvailable}>Handwritten number (OCR)</option></select></label>
 {rollMode==="bubble"?<OmrRollCalibration key={sampleVersion} sourceImage={sample} disabled={busy||disabled} onApply={setRollGrid}/>:rollMode!=="manual"?<OmrTextCalibration key={rollMode+sampleVersion} sourceImage={sample} mode={rollMode==="handwritten"?"handwritten":"printed"} disabled={busy||disabled} onApply={setTextRegion} serverRecognize={serverRecognize}/>:null}
 {button("Detect roll numbers",detectRolls,busy||disabled||rollMode==="manual"||(rollMode==="bubble"?!rollGrid:!textRegion||!ocrAvailable))}</details>
 <div className="omr-data-table"><table><thead><tr><th>File</th><th>Roll number</th><th>Status</th><th>Action</th></tr></thead><tbody>{rows.map(r=><tr key={r.id}><td>{r.file.name}</td><td><input aria-label={"Roll number for "+r.file.name} placeholder="e.g. 0026112" value={r.rollNumber} disabled={busy||r.status==="saved"||!!r.sheetId} onChange={e=>patch(r.id,{rollNumber:e.target.value,confirmed:false})}/>{r.candidate&&<small>Detected: {r.candidate}</small>}{r.rollError&&<p>{r.rollError}</p>}<label className="omr-check"><input type="checkbox" checked={r.confirmed} disabled={busy||r.status==="saved"||!r.rollNumber||!!r.sheetId} onChange={e=>patch(r.id,{confirmed:e.target.checked})}/> Confirm roll number</label></td><td><span className={"omr-status "+(r.status==="saved"?"omr-status-ready":"omr-status-missing")}>{r.status==="ready"?"Selected":r.status}</span>{r.error&&<p role="alert">{r.error}</p>}</td><td>{!r.sheetId&&r.status!=="saved"&&<>{button("Use as reference",()=>selectSample(r.file),busy||disabled||immutable||!!template)} {button("Remove",()=>setRows(old=>old.filter(x=>x.id!==r.id)),busy||disabled)}</>}</td></tr>)}</tbody></table></div>
 </div></ConfigWrapper>{!automatic&&<div className="omr-step omr-process"><h3>4. Check student sheets</h3><p role="status">{reason}</p><p>{done} / {rows.length} records saved</p><progress max={rows.length} value={done}/><div className="omr-actions"><button type="button" className="omr-button omr-primary" disabled={blocked} onClick={process}>{busy?"Processing…":"Process / retry unsaved sheets"}</button>{done>0&&button("Continue to review",()=>onTab("review"),busy)}</div></div>}
 </>}
 </section>
 <section hidden={tab!=="review"} className="omr-card omr-tab-panel omr-student">
 <div className="omr-card-heading"><h2>Saved student records</h2><p>Verify uncertain marks and confirm each sheet before compiling results.</p></div>
 {error&&<div role="alert" className="omr-alert omr-alert-error">{error}</div>}
 <div className="omr-actions">{button("Refresh records",()=>load(),busy||disabled)}{button("Back to student sheets",()=>onTab("sheets"),busy)}</div>
 {!saved.length?<div className="omr-empty">No saved student sheets yet.</div>:<div className="omr-data-table"><table><thead><tr><th>Roll number</th><th>Review required</th><th>Correct</th><th>Wrong</th><th>Invalid</th><th>Blank</th><th>Final marks</th><th>Action</th></tr></thead><tbody>{saved.map(s=><tr key={s.SheetId}><td>{s.RollNumber}</td><td>{s.counts.review}</td><td>{s.counts.correct}</td><td>{s.counts.wrong}</td><td>{s.counts.invalid}</td><td>{s.counts.blank}</td><td>{s.finalMarks??"Pending"}</td><td>{button("Review",()=>openReview(s.SheetId),busy||!!review)}</td></tr>)}</tbody></table></div>}
 {next&&button("Load more",()=>load(next),busy||disabled)}
 {review&&<OmrReview key={review.SheetId} base={base} sheet={review} onSaved={()=>load()} onClose={()=>setReview(null)}/>}
 {saved.length>0&&button("Continue to results",()=>onTab("results"),busy||!!review)}
 </section></>;
}
