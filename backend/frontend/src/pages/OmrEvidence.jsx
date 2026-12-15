import {useEffect,useRef,useState} from "react";
import {api,apiUrl} from "../config/api";
export default function OmrEvidence({base,sheetId,question}){
 const [evidence,setEvidence]=useState(null),[error,setError]=useState(""),[loading,setLoading]=useState(true),[zoom,setZoom]=useState(1);
 const crop=useRef(null);
 useEffect(()=>{let live=true;api.get(apiUrl(base+"/"+sheetId+"/evidence")).then(({data})=>{if(live)setEvidence(data.data);}).catch(e=>{if(live)setError(e.response?.data?.message||"Unable to load scan evidence.");}).finally(()=>{if(live)setLoading(false);});return()=>{live=false;};},[base,sheetId]);
 const src=evidence?"data:"+evidence.mimeType+";base64,"+evidence.image:"";
 useEffect(()=>{if(!evidence||!crop.current)return;let active=true;const image=new Image();
 image.onload=()=>{if(!active||!crop.current)return;const points=evidence.template.questions[question-1];if(!points)return;
 const w=image.naturalWidth,h=image.naturalHeight,pad=Math.max(...points.map(b=>b.r))*Math.min(w,h)*1.8;
 const x=Math.max(0,Math.min(...points.map(b=>b.x*w))-pad),y=Math.max(0,Math.min(...points.map(b=>b.y*h))-pad);
 const right=Math.min(w,Math.max(...points.map(b=>b.x*w))+pad),bottom=Math.min(h,Math.max(...points.map(b=>b.y*h))+pad);
 const c=crop.current,cw=right-x,ch=bottom-y,scale=Math.min(4,800/cw,300/ch);
 c.width=Math.max(1,Math.round(cw*scale));c.height=Math.max(1,Math.round(ch*scale));const ctx=c.getContext("2d");ctx.drawImage(image,x,y,cw,ch,0,0,c.width,c.height);
 };image.src=src;return()=>{active=false;};},[evidence,question,src]);
 if(loading)return <p role="status">Loading original scan…</p>;
 if(error)return <p role="status">{error} Compare against the retained original paper or image.</p>;
 if(!evidence)return null;
 return <section><h4>Original scan evidence</h4><p>Question {question}: inspect the original bubble markings before confirming.</p><canvas ref={crop} aria-label={"Original bubbles for question "+question} style={{maxWidth:"100%",border:"1px solid #999",display:"block"}}/><details><summary>View full original sheet</summary><label>Zoom <select value={zoom} onChange={e=>setZoom(Number(e.target.value))}><option value={1}>100%</option><option value={1.5}>150%</option><option value={2}>200%</option></select></label><div style={{overflow:"auto",maxHeight:600}}><img src={src} alt="Original student OMR scan" style={{width:(zoom*100)+"%",maxWidth:"none"}}/></div></details></section>;
}
