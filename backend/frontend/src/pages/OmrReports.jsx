import {useState} from "react";
import {exportWorkbook,exportPdf} from "../services/reportExport";
const headers=["Rank","Roll number","Correct","Wrong","Invalid","Blank","Pending","Marks","Total","Percent"];
const row=r=>[r.rank??"",r.rollNumber,r.counts.correct,r.counts.wrong,r.counts.invalid,r.counts.blank,r.counts.review,r.keyMatches?r.marks??"Pending":"Pending",r.totalMarks,r.keyMatches?r.percentage??"":""];

export default function OmrReports({data}){
 const s=data.snapshot,a=s.analytics;
 const [student,setStudent]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const selected=s.rows.find(r=>String(r.sheetId)===student);
 const prefix="omr-"+s.examId+"-"+data.status;
 const subtitle=s.title+" | "+data.status.toUpperCase()+" | "+s.studentCount+" uploaded students";
 const questionHeaders=["Question","Correct","Wrong","Invalid","Blank","Pending","Correct %"];
 const questionRows=a?.questions.map(q=>[q.question,q.correct,q.wrong,q.invalid,q.blank,q.review,q.correctPercentage??""])||[];
 const violationRows=Object.entries(a?.violations||{}).map(([k,v])=>[k,v]);
 async function download(format,kind){
 setBusy(true);setError("");
 try{
 let h=headers,rows=s.rows.map(row),title="Class examination results";
 if(kind==="merit"){title="Merit list";rows=s.rows.filter(r=>r.rank!==null).map(row);}
 if(kind==="student"){if(!selected)throw Error("Select a student.");title="Individual result card";h=["Field","Value"];rows=headers.map((k,i)=>[k,row(selected)[i]]);}
 if(kind==="questions"){title="Question performance";h=questionHeaders;rows=questionRows;}
 if(kind==="violations"){title="Rule violation summary";h=["Violation","Count"];rows=violationRows;}
 if(format==="xlsx")exportWorkbook(h,rows,prefix+"-"+kind,"OMR "+data.status);
 else await exportPdf(h,rows,title,subtitle,prefix+"-"+kind,"FCSC | OMR examination report");
 }catch(e){setError(e.message||"Export failed.");}finally{setBusy(false);}
 }
 const buttons=(kind,disabled=false)=><><button type="button" disabled={busy||disabled} onClick={()=>download("xlsx",kind)}>Excel</button>{" "}<button type="button" disabled={busy||disabled} onClick={()=>download("pdf",kind)}>PDF</button></>;
 return <section style={{marginTop:20}}><h3>Reports and analytics</h3><p>Exports reflect the displayed snapshot. Refresh draft results before exporting. Only published snapshots are official internal results.</p>
 {error&&<p role="alert">{error}</p>}{busy&&<p role="status">Generating report…</p>}
 <p>Class result sheet: {buttons("class",!s.studentCount)}</p><p>Merit list: {buttons("merit",!!s.pending||!s.studentCount)}</p>
 <label>Individual student <select value={student} onChange={e=>setStudent(e.target.value)}><option value="">Select roll number</option>{s.rows.map(r=><option key={r.sheetId} value={r.sheetId}>{r.rollNumber}</option>)}</select></label><p>Individual result card: {buttons("student",!selected)}</p>
 {a?<><h4>Examination performance</h4><p>Fully verified: {a.verified} / {a.studentCount} · Average: {a.averagePercentage??"—"}% · Highest: {a.highestPercentage??"—"}% · Lowest: {a.lowestPercentage??"—"}%</p><details className="omr-report-details"><summary>Confirmed rule violations</summary><p>{buttons("violations")}</p><table><thead><tr><th>Violation</th><th>Count</th></tr></thead><tbody>{violationRows.map(([k,v])=><tr key={k}><td>{k}</td><td>{v}</td></tr>)}</tbody></table></details>
 <details className="omr-report-details"><summary>Question-wise performance</summary><p>Correct percentage excludes unresolved decisions; pending counts remain visible.</p><p>{buttons("questions")}</p><div className="omr-data-table"><table><thead><tr>{questionHeaders.map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{questionRows.map((r,i)=><tr key={i}>{r.map((v,j)=><td key={j}>{v}</td>)}</tr>)}</tbody></table></div></details></>:<p>Analytics unavailable for older approved snapshots.</p>}
 </section>;
}
