import {useState,useEffect} from "react";
import OmrReports from "./OmrReports";
import {ResultsOverview,StudentResults,PerformanceAnalytics} from "./OmrResultDashboard";
import "./omrResultDashboard.css";
import {api,apiUrl} from "../config/api";
export default function OmrResults({exam,onFreeze,active}){
 const base="/api/omr/exams/"+exam.ExamId+"/results";
 const [data,setData]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(""),[confirmed,setConfirmed]=useState(false);
 async function refresh(){const response=await api.get(apiUrl(base));setData(response.data.data);setConfirmed(false);onFreeze?.(response.data.data.status!=="draft");}
 async function run(action){setBusy(true);setError("");try{if(action==="approve")await api.post(apiUrl(base+"/approve"),{digest:data.digest,confirmedCount:data.snapshot.studentCount});if(action==="publish")await api.post(apiUrl(base+"/publish"),{digest:data.digest});await refresh();}catch(e){setError(e.response?.data?.message||"Unable to load or update results.");}finally{setBusy(false);}}
 useEffect(()=>{if(!active)return;let live=true;api.get(apiUrl(base)).then(response=>{if(live){setData(response.data.data);setConfirmed(false);onFreeze?.(response.data.data.status!=="draft");}}).catch(e=>{if(live)setError(e.response?.data?.message||"Unable to load results.");});return()=>{live=false;};},[active,base,onFreeze]);
 const s=data?.snapshot;
 const [tab,setTab]=useState("Overview");
 const [student,setStudent]=useState("");
 const tabs=["Overview","Student results","Analytics","Reports & downloads"];
 function openStudent(id){setStudent(String(id));setTab("Reports & downloads");}

 return <section className="omr-card omr-result-card omr-dashboard">
 <header className="ord-header"><div><h2>Examination results</h2><p>{s?.title||exam.Title} · {s?.questionCount??exam.QuestionCount} MCQs</p></div><div className="ord-header-actions">{data&&<span className={"ord-status ord-"+data.status}>{data.status}</span>}<button type="button" className="ord-button" disabled={busy} onClick={()=>run("refresh")}>{busy?"Refreshing…":"Compile / refresh results"}</button></div></header>
 {error&&<p role="alert" className="ord-notice ord-error">{error}</p>}
 {!s&&!error&&<p role="status" className="ord-empty">Loading examination results…</p>}
 {s&&<>
 <div className="ord-notice">
 {data.status==="draft"?<><div><strong>Draft results</strong><p>{s.pending?s.pending+" student result(s) need verification.":s.studentCount?"All uploaded sheets verified.":"Upload student sheets to generate results."} Confirm the actual attendance before approval.</p></div>
 {data.canApprove&&<div className="ord-approval"><label><input type="checkbox" checked={confirmed} disabled={busy||!!s.pending||!s.studentCount} onChange={e=>setConfirmed(e.target.checked)}/> I confirm all {s.studentCount} expected student sheets are included and verified.</label><small>Approval freezes intake and review; reopening is not supported.</small><button type="button" className="ord-button ord-primary" disabled={busy||!confirmed||!!s.pending||!s.studentCount} onClick={()=>{if(window.confirm("Approve and freeze these results?"))run("approve");}}>Approve results</button></div>}</>:data.status==="approved"?<><div><strong>Approved results</strong><p>Results are frozen. Publish to make this the official internal snapshot.</p></div>{data.canApprove&&<button type="button" className="ord-button ord-primary" disabled={busy} onClick={()=>{if(window.confirm("Publish the approved result snapshot?"))run("publish");}}>Publish results</button>}</>:<div><strong>Official results</strong><p role="status">Published internally on {new Date(data.publishedAt).toLocaleString()}.</p></div>}
 </div>
 <nav className="ord-tabs" aria-label="Results dashboard sections">{tabs.map(t=><button type="button" key={t} aria-pressed={tab===t} onClick={()=>setTab(t)}>{t}</button>)}</nav>
 <div className="ord-panel" key={tab}>
 {tab==="Overview"&&<ResultsOverview snapshot={s} onResults={()=>setTab("Student results")} onAnalytics={()=>setTab("Analytics")}/>}
 {tab==="Student results"&&<StudentResults snapshot={s} onStudent={openStudent}/>}
 {tab==="Analytics"&&<PerformanceAnalytics snapshot={s}/>}
 {tab==="Reports & downloads"&&<OmrReports key={data.digest+"-"+data.status} data={data} initialStudent={student}/>}
 </div>
 </>}
 </section>;
}
