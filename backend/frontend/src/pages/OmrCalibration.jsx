import {useRef,useState,useEffect} from "react";
import {decodeImage,attachBlankProfiles} from "../services/omrRecognition";
import {buildBlock,buildPerspectiveBlock,makeTemplate,hsscBlockAt} from "../services/omrCalibration";
export default function OmrCalibration({count,onApply,disabled,sourceImage=null,geometryOnly=false,sourceLabel="key"}){
 const [image,setImage]=useState(sourceImage),[anchors,setAnchors]=useState([]),[questions,setQuestions]=useState([]),[rows,setRows]=useState(Math.min(20,count)),[radius,setRadius]=useState(.008),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 const [perspective,setPerspective]=useState(false);
 const [preset,setPreset]=useState(false);
 const [blankProfile,setBlankProfile]=useState(false);
 const block=preset?hsscBlockAt(questions.length):null;
 const needed=perspective?4:3;
 const canvas=useRef(null);
 useEffect(()=>{if(!image||!canvas.current)return;const c=canvas.current;c.width=image.width;c.height=image.height;const ctx=c.getContext("2d");ctx.putImageData(image,0,0);
 ctx.lineWidth=Math.max(2,image.width/600);ctx.font=Math.max(14,image.width/65)+"px sans-serif";
 questions.forEach((q,i)=>q.forEach((b,j)=>{ctx.strokeStyle="#16a34a";ctx.beginPath();ctx.arc(b.x*c.width,b.y*c.height,b.r*Math.min(c.width,c.height),0,Math.PI*2);ctx.stroke();if(j===0){ctx.fillStyle="#15803d";ctx.fillText(String(i+1),b.x*c.width-35,b.y*c.height);}}));
 anchors.forEach((a,i)=>{ctx.fillStyle="#2563eb";ctx.beginPath();ctx.arc(a.x*c.width,a.y*c.height,Math.max(4,c.width/350),0,Math.PI*2);ctx.fill();ctx.fillText(String(i+1),a.x*c.width+8,a.y*c.height-8);});
 },[image,anchors,questions]);
 async function read(e){const f=e.target.files?.[0];e.target.value="";if(!f)return;setBusy(true);setError("");try{setImage(await decodeImage(f));setAnchors([]);setQuestions([]);}catch(e){setError(e.message);}finally{setBusy(false);}}
 function click(e){if(disabled||busy||anchors.length===needed)return;const r=e.currentTarget.getBoundingClientRect();setAnchors(old=>[...old,{x:(e.clientX-r.left)/r.width,y:(e.clientY-r.top)/r.height}]);}
 function add(){setError("");try{const block=(perspective?buildPerspectiveBlock:buildBlock)({first:anchors[0],optionEnd:anchors[1],last:anchors[2],lastEnd:anchors[3],rows:preset?hsscBlockAt(questions.length)?.rows:Number(rows),r:Number(radius)});const q=[...questions,...block];if(q.length>count)throw Error("Block exceeds exam question count.");makeTemplate(q,image.width,image.height,q.length);setQuestions(q);setAnchors([]);}catch(e){setError(e.message);}}
 function apply(download){setError("");try{const geometry=makeTemplate(questions,image.width,image.height,count);const t=blankProfile?attachBlankProfiles(image,geometry,count):geometry;if(download){const url=URL.createObjectURL(new Blob([JSON.stringify(t,null,2)],{type:"application/json"}));const a=document.createElement("a");a.href=url;a.download="omr-template.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}else onApply(t);}catch(e){setError(e.message);}}
 return <details className="omr-calibration" style={{margin:"12px 0"}} open={geometryOnly?true:undefined}><summary>{geometryOnly?"Map bubbles on uploaded "+(sourceLabel==="student"?"student sheet":"key"):"Build template from blank sheet"}</summary>
 <p>{geometryOnly?"Select the center of each indicated bubble on your uploaded scan. Add blocks in printed question order. This maps geometry only, not blank-reference shading.":"Upload a reference scan. For each question block, click first-row A, first-row D, then last-row A. In perspective mode also click last-row D. Add blocks in question order. Use aligned scans with the resulting template."}</p>
 {!geometryOnly&&<label>Blank reference image<input type="file" accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp" disabled={disabled||busy} onChange={read}/></label>}
 {error&&<p role="alert">{error}</p>}
 {image&&<>{!geometryOnly&&<><label><input type="checkbox" checked={blankProfile} disabled={disabled||busy} onChange={e=>setBlankProfile(e.target.checked)}/> Compare printed letters against this clean blank reference</label><p>Enable only when the reference is completely unattempted and matches the student sheet printing. All recognition remains subject to review.</p></>}{count===80&&<label><input type="checkbox" checked={preset} disabled={disabled||busy||questions.length>0} onChange={e=>{setPreset(e.target.checked);setAnchors([]);}}/> HSSC-I 80 MCQ layout preset</label>}{block&&<p>Map Q{block.start}–Q{block.end} ({block.rows} rows), then continue to the next printed block.</p>}<label><input type="checkbox" checked={perspective} disabled={disabled||busy} onChange={e=>{setPerspective(e.target.checked);setAnchors([]);}}/> Four-corner perspective calibration</label><p>Next anchor: {anchors.length===needed?"Ready to add":["First row A","First row D","Last row A","Last row D"][anchors.length]}</p>
 <canvas ref={canvas} onClick={click} aria-label={geometryOnly?(sourceLabel==="student"?"Student sheet calibration canvas":"Answer key calibration canvas"):"Blank OMR sheet calibration canvas"} className="omr-calibration-canvas" style={{width:"100%",height:"auto",cursor:"crosshair",display:"block"}}/>
 <label>Rows in block<input type="number" min="1" max={count} value={block?.rows??rows} disabled={disabled||preset} onChange={e=>setRows(e.target.value)}/></label>
 <label>Bubble radius (fraction of shorter page edge)<input type="number" min=".002" max=".04" step=".001" value={radius} disabled={disabled} onChange={e=>setRadius(e.target.value)}/></label>
 <p><button type="button" disabled={disabled||anchors.length!==needed||(preset&&!block)} onClick={add}>Add block</button>{" "}<button type="button" disabled={disabled} onClick={()=>setAnchors([])}>Reset anchors</button>{" "}<button type="button" disabled={disabled} onClick={()=>{setQuestions([]);setAnchors([]);}}>Clear all blocks</button></p>
 <p>{questions.length} / {count} questions mapped. Inspect every green outline before applying.</p>
 <button type="button" disabled={disabled||questions.length!==count} onClick={()=>apply(false)}>{geometryOnly?"Use mapped layout":"Use template"}</button>{" "}<button type="button" disabled={disabled||questions.length!==count} onClick={()=>apply(true)}>Download reusable template</button></>}
 </details>;
}
