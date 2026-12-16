import {useState,useEffect} from "react";
import OmrReports from "./OmrReports";
import {api,apiUrl} from "../config/api";
export default function OmrResults({exam,onFreeze,active}){
 const base="/api/omr/exams/"+exam.ExamId+"/results";
 const [data,setData]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(""),[confirmed,setConfirmed]=useState(false);
 async function refresh(){const response=await api.get(apiUrl(base));setData(response.data.data);setConfirmed(false);onFreeze?.(response.data.data.status!=="draft");}
 async function run(action){setBusy(true);setError("");try{if(action==="approve")await api.post(apiUrl(base+"/approve"),{digest:data.digest,confirmedCount:data.snapshot.studentCount});if(action==="publish")await api.post(apiUrl(base+"/publish"),{digest:data.digest});await refresh();}catch(e){setError(e.response?.data?.message||"Unable to load or update results.");}finally{setBusy(false);}}
 useEffect(()=>{if(!active)return;let live=true;api.get(apiUrl(base)).then(response=>{if(live){setData(response.data.data);setConfirmed(false);onFreeze?.(response.data.data.status!=="draft");}}).catch(e=>{if(live)setError(e.response?.data?.message||"Unable to load results.");});return()=>{live=false;};},[active,base,onFreeze]);
 const s=data?.snapshot;
 return <section className="omr-card omr-result-card"><h2>Examination results</h2><p>Compiled from uploaded student sheets. Verify that the uploaded count matches the actual examination attendance before approval.</p>
 <button type="button" disabled={busy} onClick={()=>run("refresh")}>Compile / refresh results</button>
 {error&&<p role="alert" className="app-error">{error}</p>}
 {s&&<><p>Status: <strong>{data.status}</strong> · Uploaded students: {s.studentCount} · Pending: {s.pending}</p>
 <div className="omr-data-table"><table><thead><tr><th>Rank</th><th>Roll number</th><th>Correct</th><th>Wrong</th><th>Invalid</th><th>Blank</th><th>Pending</th><th>Marks</th><th>Percentage</th></tr></thead><tbody>{s.rows.map(r=><tr key={r.sheetId}><td>{r.rank??"—"}</td><td>{r.rollNumber}</td><td>{r.counts.correct}</td><td>{r.counts.wrong}</td><td>{r.counts.invalid}</td><td>{r.counts.blank}</td><td>{r.counts.review}</td><td>{r.marks===null||!r.keyMatches?"Pending":r.marks+" / "+r.totalMarks}</td><td>{r.percentage===null||!r.keyMatches?"—":r.percentage+"%"}</td></tr>)}</tbody></table></div>
 {data.status==="draft"&&data.canApprove&&<><label><input type="checkbox" checked={confirmed} disabled={busy||!!s.pending||!s.studentCount} onChange={e=>setConfirmed(e.target.checked)}/> I confirm all {s.studentCount} expected student sheets are included and verified.</label><p>Approval freezes intake and review. This version does not support reopening approved results.</p><button type="button" className="primary-action" disabled={busy||!confirmed||!!s.pending||!s.studentCount} onClick={()=>{if(window.confirm("Approve and freeze these results?"))run("approve");}}>Approve results</button></>}
 {data.status==="approved"&&data.canApprove&&<button type="button" className="primary-action" disabled={busy} onClick={()=>{if(window.confirm("Publish the approved result snapshot?"))run("publish");}}>Publish results</button>}
 {data.status==="published"&&<p role="status">Published internally on {new Date(data.publishedAt).toLocaleString()}.</p>}
 <OmrReports key={data.digest+"-"+data.status} data={data}/>
 </>}
 </section>;
}
