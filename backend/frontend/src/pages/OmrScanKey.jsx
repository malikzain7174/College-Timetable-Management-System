import {useState} from "react";
import OmrCalibration from "./OmrCalibration";
import {analyzeImage,decodeImage,validateTemplate} from "../services/omrRecognition";
export default function OmrScanKey({count,onImport}){
 const [template,setTemplate]=useState(null),[image,setImage]=useState(null),[observations,setObservations]=useState(null),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 async function read(e,type){
  const file=e.target.files?.[0];e.target.value="";if(!file)return;
  setBusy(true);setError("");setObservations(null);
  if(type==="template")setTemplate(null);else setImage(null);
  try{
   if(type==="template"){if(file.size>200000)throw Error("Template too large.");setTemplate(validateTemplate(JSON.parse(await file.text()),count));}
   else setImage(await decodeImage(file));
  }catch(e){setError(e.message);}finally{setBusy(false);}
 }
 function scan(){setError("");try{setObservations(analyzeImage(image,template,count));}catch(e){setError(e.message);}}
 return <div style={{border:"1px solid #999",padding:12,borderRadius:8,margin:"12px 0"}}>
 <h3>Import scanned master key (experimental)</h3>
 <p>Use a straight, tightly cropped scan matching the calibrated template. Review every answer before locking. Unclear marks will appear as question marks.</p>
 <OmrCalibration count={count} disabled={busy} onApply={t=>{setTemplate(t);setObservations(null);}}/>
 <p role="status">{template?"Template ready":"No template selected"}</p>
 <label>Calibrated template JSON<input type="file" accept=".json" disabled={busy} onChange={e=>read(e,"template")}/></label>
 <label>Key image<input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={e=>read(e,"image")}/></label>
 {error&&<p role="alert">{error}</p>}
 <button type="button" disabled={busy||!template||!image} onClick={scan}>Analyze image</button>
 {observations&&<><p>{observations.filter(o=>o.kind==="solid").length} single filled candidates of {count}. No marks are automatically verified.</p>
 <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(100px,1fr))",gap:8}}>{observations.map((o,i)=><div key={i}>Q{i+1}: {o.kind==="solid"?o.option:"?"} ({o.kind})</div>)}</div>
 <button type="button" onClick={()=>onImport(observations.map(o=>o.kind==="solid"?o.option:"?").join(""))}>Copy candidates to editable key</button></>}
 </div>;
}
