import {useState} from "react";
import {exportWorkbook,exportPdf} from "../services/reportExport";
const headers=["Rank","Roll number","Correct","Wrong","Invalid","Blank","Pending","Marks","Total","Percent"];
const row=r=>[r.rank??"",r.rollNumber,r.counts.correct,r.counts.wrong,r.counts.invalid,r.counts.blank,r.counts.review,r.keyMatches?r.marks??"Pending":"Pending",r.totalMarks,r.keyMatches?r.percentage??"":""];

export default function OmrReports({data,initialStudent=""}){
 const s=data.snapshot,a=s.analytics;
 const [student,setStudent]=useState(initialStudent),[busy,setBusy]=useState(false),[error,setError]=useState("");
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
 const cards=[
 {kind:"class",title:"Complete result sheet",description:"All student results, marks and answer counts.",disabled:!s.studentCount},
 {kind:"merit",title:"Merit list",description:"Ranked results for all verified students.",disabled:!!s.pending||!s.studentCount},
 {kind:"student",title:"Individual student report",description:"Marks and answer breakdown for a selected roll number.",disabled:!selected},
 {kind:"questions",title:"Question-wise performance",description:"Correct, wrong, invalid and pending responses for every question.",disabled:!a},
 {kind:"violations",title:"Marking violations report",description:"Summary of confirmed invalid marking methods.",disabled:!a}
 ];
 return <section className="ord-reports"><div className="ord-box-title"><div><h3>Reports & downloads</h3><p>Download the complete displayed snapshot, not just the currently filtered page.</p></div></div>
 <p className="ord-notice">{data.status==="published"?"Official published snapshot.":"Draft or approved snapshot. Only published snapshots are official internal results. Refresh draft results before exporting."}</p>
 {error&&<p role="alert" className="ord-notice ord-error">{error}</p>}{busy&&<p role="status" className="ord-muted">Generating report…</p>}
 <div className="ord-report-grid">{cards.map(c=><article key={c.kind} className="ord-box ord-report-card"><div className="ord-file-icon" aria-hidden="true">▤</div><h3>{c.title}</h3><p>{c.description}</p>{c.kind==="student"&&<label>Roll number<select aria-label="Report roll number" value={student} onChange={e=>setStudent(e.target.value)}><option value="">Select roll number</option>{s.rows.map(r=><option key={r.sheetId} value={r.sheetId}>{r.rollNumber}</option>)}</select></label>}<div className="ord-download-actions"><button type="button" className="ord-button ord-excel" aria-label={c.title+" Excel"} disabled={busy||c.disabled} onClick={()=>download("xlsx",c.kind)}>↓ Excel</button><button type="button" className="ord-button ord-pdf" aria-label={c.title+" PDF"} disabled={busy||c.disabled} onClick={()=>download("pdf",c.kind)}>↓ PDF</button></div></article>)}</div>
 </section>;
}
