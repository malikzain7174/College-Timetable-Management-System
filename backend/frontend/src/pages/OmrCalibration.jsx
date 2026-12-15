import {useRef,useState,useEffect} from "react";
import {decodeImage} from "../services/omrRecognition";
import {buildBlock,makeTemplate} from "../services/omrCalibration";
export default function OmrCalibration({count,onApply,disabled}){
 const [image,setImage]=useState(null),[anchors,setAnchors]=useState([]),[questions,setQuestions]=useState([]),[rows,setRows]=useState(20),[radius,setRadius]=useState(.008),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 const canvas=useRef(null);
 useEffect(()=>{if(!image||!canvas.current)return;const c=canvas.current;c.width=image.width;c.height=image.height;const ctx=c.getContext("2d");ctx.putImageData(image,0,0);
 ctx.lineWidth=Math.max(2,image.width/600);ctx.font=Math.max(14,image.width/65)+"px sans-serif";
 questions.forEach((q,i)=>q.forEach((b,j)=>{ctx.strokeStyle="#16a34a";ctx.beginPath();ctx.arc(b.x*c.width,b.y*c.height,b.r*Math.min(c.width,c.height),0,Math.PI*2);ctx.stroke();if(j===0){ctx.fillStyle="#15803d";ctx.fillText(String(i+1),b.x*c.width-35,b.y*c.height);}}));
 anchors.forEach((a,i)=>{ctx.fillStyle="#2563eb";ctx.beginPath();ctx.arc(a.x*c.width,a.y*c.height,Math.max(4,c.width/350),0,Math.PI*2);ctx.fill();ctx.fillText(String(i+1),a.x*c.width+8,a.y*c.height-8);});
 },[image,anchors,questions]);
 async function read(e){const f=e.target.files?.[0];e.target.value="";if(!f)return;setBusy(true);setError("");try{setImage(await decodeImage(f));setAnchors([]);setQuestions([]);}catch(e){setError(e.message);}finally{setBusy(false);}}
 function click(e){if(disabled||busy||anchors.length===3)return;const r=e.currentTarget.getBoundingClientRect();setAnchors(old=>[...old,{x:(e.clientX-r.left)/r.width,y:(e.clientY-r.top)/r.height}]);}
 function add(){setError("");try{const block=buildBlock({first:anchors[0],optionEnd:anchors[1],last:anchors[2],rows:Number(rows),r:Number(radius)});const q=[...questions,...block];if(q.length>count)throw Error("Block exceeds exam question count.");makeTemplate(q,image.width,image.height,q.length);setQuestions(q);setAnchors([]);}catch(e){setError(e.message);}}
 function apply(download){setError("");try{const t=makeTemplate(questions,image.width,image.height,count);if(download){const url=URL.createObjectURL(new Blob([JSON.stringify(t,null,2)],{type:"application/json"}));const a=document.createElement("a");a.href=url;a.download="omr-template.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}else onApply(t);}catch(e){setError(e.message);}}
 return <details style={{margin:"12px 0"}}><summary>Build template from blank sheet</summary>
 <p>Upload a straight blank scan. For each rectangular question block, click the A bubble of its first row, D bubble of its first row, then A bubble of its last row. Add blocks in question order.</p>
 <label>Blank reference image<input type="file" accept="image/png,image/jpeg,image/webp" disabled={disabled||busy} onChange={read}/></label>
 {error&&<p role="alert">{error}</p>}
 {image&&<><p>Next anchor: {["First row A","First row D","Last row A","Ready to add"][anchors.length]}</p>
 <canvas ref={canvas} onClick={click} aria-label="Blank OMR sheet calibration canvas" style={{width:"100%",height:"auto",cursor:"crosshair",display:"block"}}/>
 <label>Rows in block<input type="number" min="1" max={count} value={rows} disabled={disabled} onChange={e=>setRows(e.target.value)}/></label>
 <label>Bubble radius (fraction of shorter page edge)<input type="number" min=".002" max=".04" step=".001" value={radius} disabled={disabled} onChange={e=>setRadius(e.target.value)}/></label>
 <p><button type="button" disabled={disabled||anchors.length!==3} onClick={add}>Add block</button>{" "}<button type="button" disabled={disabled} onClick={()=>setAnchors([])}>Reset anchors</button>{" "}<button type="button" disabled={disabled} onClick={()=>{setQuestions([]);setAnchors([]);}}>Clear all blocks</button></p>
 <p>{questions.length} / {count} questions mapped. Inspect every green outline before applying.</p>
 <button type="button" disabled={disabled||questions.length!==count} onClick={()=>apply(false)}>Use template</button>{" "}<button type="button" disabled={disabled||questions.length!==count} onClick={()=>apply(true)}>Download reusable template</button></>}
 </details>;
}
