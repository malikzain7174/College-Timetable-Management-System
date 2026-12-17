import {useState,useEffect} from "react";
import {decodeImage} from "../services/omrRecognition";
export default function OmrPerspective({template,disabled}){
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[result,setResult]=useState(null);
 useEffect(()=>()=>{if(result)URL.revokeObjectURL(result.url);},[result]);
 async function choose(event){
  const file=event.target.files?.[0];event.target.value="";if(!file)return;
  setBusy(true);setError("");setResult(null);
  try{
   const image=await decodeImage(file);
   const {correctSheetPerspective}=await import("../services/omrPerspective");
   const corrected=await correctSheetPerspective(image,template.aspectRatio);
   const canvas=document.createElement("canvas");canvas.width=corrected.width;canvas.height=corrected.height;
   canvas.getContext("2d").putImageData(corrected,0,0);
   const blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error("Cannot encode corrected image.")),"image/png"));
   canvas.width=0;canvas.height=0;
   if(blob.size>20*1024*1024)throw Error("Corrected image exceeds sheet size limit.");
   setResult({url:URL.createObjectURL(blob),name:file.name.replace(/\.[^.]+$/,"")+"-corrected.png"});
  }catch(e){setError(e.message);}finally{setBusy(false);}
 }
 return <details style={{margin:"12px 0"}}><summary>Correct tilted sheet (experimental OpenCV)</summary>
 <p>Use a template made from a straight, full-page reference. Select a scan with all paper edges visible. Inspect the corrected preview, then download and upload that copy only if no answers are cropped. Retain the original separately. Correction does not validate answers or roll numbers.</p>
 <label>Scan to correct <input type="file" accept="image/png,image/jpeg,image/webp" disabled={disabled||busy||!template?.aspectRatio} onChange={choose}/></label>
 {busy&&<p role="status">Correcting scan…</p>}{error&&<p role="alert">{error}</p>}
 {result&&<><img src={result.url} alt="Corrected sheet preview" style={{display:"block",maxWidth:"100%",maxHeight:600}}/><a href={result.url} download={result.name}>Download corrected copy</a></>}
 </details>;
}
