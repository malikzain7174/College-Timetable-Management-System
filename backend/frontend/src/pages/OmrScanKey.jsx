import {useEffect,useRef,useState} from "react";
import OmrCalibration from "./OmrCalibration";
import {analyzeImage,decodeImage,validateTemplate} from "../services/omrRecognition";

const accept=".txt,.csv,.png,.jpg,.jpeg,.webp,.pdf,text/plain,text/csv,image/png,image/jpeg,image/webp,application/pdf";
const formats={png:"image/png",jpg:"image/jpeg",jpeg:"image/jpeg",webp:"image/webp",pdf:"application/pdf"};
const knownImageTypes=new Set(["image/png","image/jpeg","image/webp"]);
export default function OmrScanKey({count,onImport,onTextImport,disabled=false}){
 const [template,setTemplate]=useState(null),[image,setImage]=useState(null),[observations,setObservations]=useState(null),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 const [fileName,setFileName]=useState(""),[fileInfo,setFileInfo]=useState(""),[templateName,setTemplateName]=useState(""),[generation,setGeneration]=useState(0),[dragging,setDragging]=useState(false);
 const preview=useRef(null),picker=useRef(null),active=useRef(false);
 useEffect(()=>{if(!image||!template||!preview.current)return;const c=preview.current;c.width=image.width;c.height=image.height;c.getContext("2d").putImageData(image,0,0);},[image,template]);
 async function choose(file){
  if(!file||disabled||active.current)return;
  active.current=true;setBusy(true);setError("");setObservations(null);setFileName("");setFileInfo("");setImage(null);setGeneration(v=>v+1);
  try{
   const ext=file.name.split(".").at(-1).toLowerCase();
   if(ext==="txt"||ext==="csv"||["text/plain","text/csv"].includes(file.type)){
    await onTextImport(file);setFileName(file.name);setFileInfo("Answer key imported. Review the answers below.");return;
   }
   const type=knownImageTypes.has(file.type)||file.type==="application/pdf"?file.type:formats[ext];
   if(!type)throw Error("Choose a JPG, JPEG, PNG, WebP, single-page PDF, TXT or CSV file.");
   if(file.size>20*1024*1024)throw Error("Choose an image or PDF under 20 MB.");
   const input=file.type===type?file:new File([file],file.name,{type});
   let scan=input;
   if(type==="application/pdf"){
    const {renderBrowserPdf}=await import("../services/omrBrowserPdf");
    const [page]=await renderBrowserPdf(input,1,20*1024*1024);scan=page;
   }
   const decoded=await decodeImage(scan);
   setImage(decoded);setFileName(file.name);setFileInfo(decoded.width+" × "+decoded.height+" pixels · "+(file.size/1024/1024).toFixed(2)+" MB");
  }catch(e){setError(e.message||"Unable to read this file.");}
  finally{active.current=false;setBusy(false);}
 }
 async function readTemplate(e){
  const file=e.target.files?.[0];e.target.value="";if(!file||disabled||active.current)return;
  active.current=true;setBusy(true);setError("");setObservations(null);
  try{if(file.size>200000)throw Error("Template too large.");setTemplate(validateTemplate(JSON.parse(await file.text()),count));setTemplateName(file.name);}
  catch(e){setError(e.message||"Unable to read template.");}finally{active.current=false;setBusy(false);}
 }
 function scan(){
  setError("");setObservations(null);
  try{setObservations(analyzeImage(image,template,count));}catch(e){setError(e.message);}
 }
 const blocked=disabled||busy,detected=observations?.filter(o=>o.kind==="solid").length??0;
 return <section className="omr-key-import" aria-label="Master key upload">
  <div className="omr-import-heading"><div><h3>Upload master key</h3><p>Upload an answer-key photo, a single-page PDF or an ordered TXT/CSV file.</p></div><span className="omr-import-local">Processed in browser</span></div>
  <div className={"omr-dropzone"+(dragging?" is-dragging":"")+(blocked?" is-disabled":"")} onDragOver={e=>{e.preventDefault();if(!blocked)setDragging(true);}} onDragLeave={()=>setDragging(false)} onDrop={e=>{e.preventDefault();setDragging(false);if(!blocked){if(e.dataTransfer.files.length!==1)setError("Choose one answer key file.");else choose(e.dataTransfer.files[0]);}}}>
   <div className="omr-upload-icon" aria-hidden="true">↑</div><strong>{busy?"Reading file…":"Drag and drop your master key"}</strong><p>JPG, PNG, WebP, PDF, TXT or CSV</p>
   <input ref={picker} id="omr-master-key-file" className="omr-file-picker" aria-label="Upload master key file" type="file" accept={accept} disabled={blocked} onChange={e=>{const file=e.target.files?.[0];e.target.value="";choose(file);}}/>
   <button type="button" className="omr-button omr-primary" disabled={blocked} onClick={()=>picker.current?.click()}>{fileName?"Choose another file":"Choose file"}</button>
  </div>
  {error&&<div className="omr-alert omr-alert-error" role="alert">{error}</div>}
  {fileName&&<div className="omr-uploaded-file" role="status"><span className="omr-file-check" aria-hidden="true">✓</span><div><strong>{fileName}</strong><small>{fileInfo}</small></div><button type="button" className="omr-button omr-secondary" disabled={blocked} onClick={()=>{setImage(null);setFileName("");setFileInfo("");setObservations(null);setError("");}}>Remove file</button></div>}
  {image&&<div className="omr-scan-workflow">
   <div className="omr-scan-layout"><div><h3>Prepare image for recognition</h3><p>{template?"Layout selected. Check preview before analyzing.":"Map the bubble layout directly on your uploaded image or reuse an existing JSON template."}</p></div><span className={"omr-status "+(template?"omr-status-ready":"omr-status-draft")}>{template?"Template ready":"Layout needed"}</span></div>
   <div className="omr-template-controls"><label className="omr-field"><span>Reusable template (optional)</span><input aria-label="Answer key template JSON" type="file" accept=".json,application/json" disabled={blocked} onChange={readTemplate}/>{templateName&&<small>{templateName}</small>}</label>
    {template&&<button className="omr-button omr-secondary" type="button" disabled={blocked} onClick={()=>{setTemplate(null);setTemplateName("");setObservations(null);}}>Map layout instead</button>}</div>
   {template?<div className="omr-scan-preview"><canvas ref={preview} aria-label="Uploaded answer key image preview"/></div>:<OmrCalibration key={generation} count={count} sourceImage={image} geometryOnly disabled={blocked} onApply={t=>{setTemplate(t);setTemplateName("Mapped from uploaded key");setObservations(null);}}/>}
   <div className="omr-actions"><button type="button" className="omr-button omr-primary" disabled={blocked||!template} onClick={scan}>Analyze image</button></div>
   {observations&&<div className="omr-scan-results"><div className="omr-scan-layout"><div><h3>Detected answers</h3><p>{detected} of {count} single filled candidates · {count-detected} need review</p></div><button className="omr-button omr-secondary" type="button" onClick={()=>onImport(observations.map(o=>o.kind==="solid"?o.option:"?").join(""))}>Copy to editable answers</button></div><div className="omr-answer-grid">{observations.map((o,i)=><div key={i} className={"omr-answer"+(o.kind!=="solid"?" omr-answer-uncertain":"")}><small>Q{i+1}</small><strong>{o.kind==="solid"?o.option:"?"}</strong></div>)}</div><p>Check each answer against the original key before saving and locking.</p></div>}
  </div>}
 </section>;
}
