import {useState} from "react";
import OmrEvidence from "./OmrEvidence";
import {api,apiUrl} from "../config/api";
const labels={uncertain:"Pending / unclear",blank:"Unattempted",partial:"Partial fill",tick:"Tick mark",cross:"Cross mark",hollow:"Hollow bubble",multiple:"Multiple answers",correction:"Whitener / overwrite",erasure:"Erasure"};
const hints={partial_blue_or_correction:"Partial blue ink / possible correction",possible_cross:"Possible crossed strokes",faint_or_erased:"Faint ink / possible erasure",low_contrast:"Low contrast",hollow_or_edge:"Possible hollow or edge marking",partial_or_asymmetric:"Possible partial / uneven fill",irregular_dense:"Possible irregular dense marking",thin_or_irregular:"Possible thin stroke or irregular marking"};
const suspicious=o=>o.kind==="uncertain"||o.kind==="multiple";
const encode=o=>o.kind==="solid"?o.option:o.kind;
const decode=v=>["A","B","C","D"].includes(v)?{kind:"solid",option:v}:{kind:v,option:null};
export default function OmrReview({base,sheet,onSaved,onClose}){
 const [decisions,setDecisions]=useState(()=> (sheet.ReviewedObservations||sheet.Observations).map(o=>o.verified?encode(o):"uncertain"));
 const [revision,setRevision]=useState(sheet.ReviewRevision),[result,setResult]=useState(sheet.result),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const [question,setQuestion]=useState(1);
 const [filter,setFilter]=useState(sheet.ReviewRevision?"pending":"all");
 const pending=decisions.filter(x=>x==="uncertain").length;
 async function save(){
  setBusy(true);setError("");setNotice("");
  try{const {data}=await api.put(apiUrl(base+"/"+sheet.SheetId+"/review"),{revision,decisions:decisions.map(decode)});setRevision(data.data.revision);setResult(data.data.result);setNotice("Review saved.");await onSaved();}catch(e){setError(e.response?.data?.message||"Unable to save review.");}finally{setBusy(false);}
 }
 return <section className="panel" style={{marginTop:16}}>
 <h3>Review roll number {sheet.RollNumber}</h3>
 <p>Source: {sheet.FileName}. Compare each candidate against the original paper or scan before confirming. Use the saved scan evidence when available.</p>
 <label>Inspect question <select value={question} onChange={e=>setQuestion(Number(e.target.value))}>{decisions.map((_,i)=><option key={i} value={i+1}>Question {i+1}</option>)}</select></label>
 <OmrEvidence base={base} sheetId={sheet.SheetId} question={question}/>
 <p>Recognition suggestions are not confirmed violations. Inspect the original scan before accepting any marking.</p>
 <p>Pending decisions: {pending} / {decisions.length}</p>
 <label>Show <select value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">All questions</option><option value="pending">Pending only</option><option value="suspicious">Suspicious candidates</option></select></label>
 {error&&<p role="alert" className="app-error">{error}</p>}{notice&&<p role="status">{notice}</p>}
 <div style={{overflowX:"auto"}}><table><thead><tr><th>Question</th><th>Detected candidate</th><th>Verified marking</th><th>Last saved result</th></tr></thead><tbody>
 {sheet.Observations.map((o,i)=>(filter==="all"||(filter==="pending"&&decisions[i]==="uncertain")||(filter==="suspicious"&&suspicious(o)))&&<tr key={i}><td><button type="button" onClick={()=>setQuestion(i+1)}>Q{i+1}</button></td><td>{o.kind==="solid"?o.option:o.kind}{o.diagnostics&&<details><summary>Bubble diagnostics</summary>{o.diagnostics.map((b,j)=><p key={j}>{"ABCD"[j]}: {b.kind} · fill {Math.round(b.fill*100)}% · center {Math.round(b.core*100)}% · edge {Math.round(b.edge*100)}%{b.hint?" · "+hints[b.hint]:""}</p>)}</details>}</td><td><select aria-label={"Question "+(i+1)+" verified marking"} disabled={busy} value={decisions[i]} onChange={e=>setDecisions(old=>old.map((v,j)=>i===j?e.target.value:v))}>{["A","B","C","D"].map(v=><option key={v} value={v}>Solid {v}</option>)}{Object.entries(labels).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></td><td>{result.questions[i].status}</td></tr>)}
 </tbody></table></div>
 <p>Last saved: Correct {result.counts.correct} · Wrong {result.counts.wrong} · Invalid {result.counts.invalid} · Blank {result.counts.blank} · Pending {result.counts.review}</p>
 <p>Marks: {result.finalMarks===null?"Pending verification":result.finalMarks+" / "+result.totalMarks}</p>
 <button className="primary-action" type="button" disabled={busy} onClick={save}>Save verification</button>{" "}<button type="button" disabled={busy} onClick={onClose}>Close review</button>
 </section>;
}
