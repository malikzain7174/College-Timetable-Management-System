import {useEffect,useState} from "react";
import "./OmrExams.css";
import {api,apiUrl} from "../config/api";
import OmrScanKey from "./OmrScanKey";
import OmrBatch from "./OmrBatch";
import OmrResults from "./OmrResults";
const base="/api/omr/exams";
const message=e=>e.response?.data?.message||e.message||"Request failed.";
const normalized=s=>s.toUpperCase().replace(/[\s,]+/g,"");
export default function OmrExams(){
 const [assignments,setAssignments]=useState([]),[exams,setExams]=useState([]),[selected,setSelected]=useState(null),[key,setKey]=useState(null),[answers,setAnswers]=useState(""),[error,setError]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true);
 const [tab,setTab]=useState("exams"),[frozen,setFrozen]=useState(false),[search,setSearch]=useState(""),[loadVersion,setLoadVersion]=useState(0),[listError,setListError]=useState(""),[assignmentError,setAssignmentError]=useState("");
 const [form,setForm]=useState({sectionSubjectId:"",title:"",examDate:"",questionCount:80,marksPerCorrect:1});
 const change=(name,value)=>setForm(f=>({...f,[name]:value}));
 async function refresh(){const {data}=await api.get(apiUrl(base));setExams(data.data);}
 useEffect(()=>{
  let live=true;
  Promise.allSettled([api.get(apiUrl(base+"/assignments")),api.get(apiUrl(base))]).then(([a,e])=>{
   if(!live)return;
   if(a.status==="fulfilled"){setAssignments(a.value.data.data);setAssignmentError("");}else setAssignmentError(message(a.reason));
   if(e.status==="fulfilled"){setExams(e.value.data.data);setListError("");}else setListError(message(e.reason));
  }).finally(()=>{if(live)setLoading(false);});
  return()=>{live=false;};
 },[loadVersion]);
 function retry(){setLoading(true);setLoadVersion(v=>v+1);}
 async function run(fn){setBusy(true);setError("");setNotice("");try{await fn();}catch(e){setError(message(e));}finally{setBusy(false);}}
 async function open(exam){const {data}=await api.get(apiUrl(base+"/"+exam.ExamId+"/key"));const status=data.data.LockedAt?await api.get(apiUrl(base+"/"+exam.ExamId+"/results")):null;const approved=!!status&&status.data.data.status!=="draft";setFrozen(approved);setSelected(exam);setKey(data.data);setAnswers(data.data.Answers||"");setTab(approved?"results":data.data.LockedAt?"sheets":"key");}
 async function create(e){e.preventDefault();await run(async()=>{const {data}=await api.post(apiUrl(base),{...form,sectionSubjectId:form.sectionSubjectId?Number(form.sectionSubjectId):null,questionCount:Number(form.questionCount),marksPerCorrect:Number(form.marksPerCorrect)});setExams(previous=>[data.data,...previous]);setNotice("Examination created.");await open(data.data);});}
 async function importText(file){if(file.size>16000)throw Error("Answer key file is too large (16 KB limit).");const value=normalized(await file.text());if(!/^[ABCD]+$/.test(value)||value.length!==selected.QuestionCount)throw Error("Use exactly "+selected.QuestionCount+" letters A–D in question order.");setAnswers(value);setNotice("Answer key imported. Review all answers before saving.");}
 const letters=normalized(answers),valid=!!selected&&letters.length===selected.QuestionCount&&/^[ABCD]+$/.test(letters),locked=!!key?.LockedAt,dirty=letters!==(key?.Answers||"");
 async function save(){await run(async()=>{const {data}=await api.put(apiUrl(base+"/"+selected.ExamId+"/key"),{answers:letters});setKey(data.data);setAnswers(data.data.Answers);await refresh();setNotice("Draft saved. Verify and lock when ready.");});}
 async function lock(){if(!window.confirm("Lock this verified answer key? It cannot be edited afterwards."))return;await run(async()=>{const {data}=await api.post(apiUrl(base+"/"+selected.ExamId+"/key/lock"),{revision:key.Revision});setKey(data.data);await refresh();setNotice("Answer key locked.");setTab("sheets");});}
 const total=Number((Number(form.questionCount)*Number(form.marksPerCorrect)).toFixed(3));
 const filtered=exams.filter(e=>[e.Title,e.SectionName,e.SubjectName].some(v=>String(v||"").toLowerCase().includes(search.trim().toLowerCase())));
 const dateLabel=value=>value?String(value).slice(0,10):"—";
 const tabs=[["exams","Exams",true],["key","Master key",!!selected],["sheets","Student sheets",!!selected&&locked&&!frozen],["review","Review sheets",!!selected&&locked&&!frozen],["results","Results & reports",!!selected&&locked]];
 const activeTab=tabs.some(([id,,enabled])=>id===tab&&enabled)?tab:(selected&&locked&&frozen?"results":"exams");
 return <section className="omr-workspace">
  <header className="omr-header">
   <div><h1>Examination &amp; OMR</h1><p>Check student answer sheets and generate roll-number-wise results.</p></div>
   <button type="button" className="omr-button omr-secondary" disabled={loading||busy} onClick={retry}>Refresh examinations</button>
  </header>
  {error&&<div className="omr-alert omr-alert-error" role="alert"><strong>Unable to complete action</strong><span>{error}</span><button type="button" onClick={()=>setError("")}>Dismiss</button></div>}
  {notice&&<div className="omr-alert omr-alert-success" role="status">{notice}</div>}
  <nav className="omr-workflow-tabs" aria-label="Examination workflow">{tabs.map(([id,label,enabled])=><button key={id} type="button" aria-current={activeTab===id?"page":undefined} disabled={!enabled||busy} onClick={()=>{setTab(id);setError("");}}>{label}</button>)}</nav>
  {selected&&<div className="omr-active-exam"><div><strong>{selected.Title}</strong><small>{selected.QuestionCount} MCQs · {Number((Number(selected.QuestionCount)*Number(selected.MarksPerCorrect)).toFixed(3))} marks</small></div><span className={"omr-status "+(locked?"omr-status-ready":"omr-status-draft")}>{frozen?"Results approved":locked?"Key locked":"Key pending"}</span></div>}
  <div hidden={activeTab!=="exams"} className="omr-tab-panel">
  <div className="omr-overview" aria-label="Examination summary">
   <div className="omr-stat"><span>Examinations</span><strong>{loading||listError?"—":exams.length}</strong></div>
   <div className="omr-stat"><span>Ready for sheet checking</span><strong>{loading||listError?"—":exams.filter(e=>e.LockedAt).length}</strong></div>
   <div className="omr-stat"><span>Answer keys pending</span><strong>{loading||listError?"—":exams.filter(e=>!e.LockedAt).length}</strong></div>
  </div>
  <section className="omr-card">
   <div className="omr-card-heading"><h2>Create examination</h2><p>Set up your exam and marking scheme. Class and subject are not required.</p></div>
   <form className="omr-create-form" onSubmit={create}>
    <div className="omr-fields">
     <label className="omr-field omr-field-title"><span>Exam title</span><input required maxLength={150} placeholder="e.g. Physics Send-Up" value={form.title} onChange={e=>change("title",e.target.value)}/></label>
     <label className="omr-field"><span>Exam date</span><input required type="date" value={form.examDate} onChange={e=>change("examDate",e.target.value)}/></label>
     <label className="omr-field"><span>MCQs</span><input required type="number" min="1" max="300" value={form.questionCount} onChange={e=>change("questionCount",e.target.value)}/></label>
     <label className="omr-field"><span>Marks per correct answer</span><input required type="number" min="0.001" max="99999" step="0.001" value={form.marksPerCorrect} onChange={e=>change("marksPerCorrect",e.target.value)}/></label>
     <details className="omr-association" open><summary>Class and subject (optional)</summary><label className="omr-field"><span>Class and subject</span><select disabled={busy||loading||!!assignmentError} value={form.sectionSubjectId} onChange={e=>change("sectionSubjectId",e.target.value)}><option value="">No class or subject required</option>{assignments.map(a=><option key={a.SectionSubjectId} value={a.SectionSubjectId}>{a.SectionCode} · {a.SubjectName}</option>)}</select></label>{assignmentError&&<p role="status">Class list unavailable. You can still create a standalone examination.</p>}</details>
    </div>
    <aside className="omr-mark-summary"><span>Total marks</span><strong>{Number.isFinite(total)?total:"—"}</strong><p>{form.questionCount||0} questions × {form.marksPerCorrect||0} marks</p><button className="omr-button omr-primary" disabled={busy||loading} type="submit">{busy?"Please wait…":"Create exam"}</button></aside>
   </form>
  </section>
  <section className="omr-card">
   <div className="omr-list-header"><div className="omr-card-heading"><h2>Your examinations</h2><p>Open an examination to manage its key, sheets and results.</p></div><label className="omr-search"><span>Search exams</span><input type="search" placeholder="Search by exam title" value={search} onChange={e=>setSearch(e.target.value)}/></label></div>
   {loading?<div className="omr-empty" role="status">Loading examinations…</div>:listError?<div className="omr-empty" role="alert"><strong>Could not load examinations</strong><p>{listError}</p><button type="button" className="omr-button omr-secondary" onClick={retry}>Try again</button></div>:!filtered.length?<div className="omr-empty"><div className="omr-empty-icon" aria-hidden="true">▤</div><strong>{exams.length?"No matching examinations":"No examinations yet"}</strong><p>{exams.length?"Try a different search.":"Create an exam to upload your master key and student sheets."}</p></div>:<div className="omr-table-wrap"><table className="omr-exam-table"><thead><tr><th>Examination</th><th>Questions / marks</th><th>Answer key</th><th>Action</th></tr></thead><tbody>{filtered.map(e=><tr key={e.ExamId} className={selected?.ExamId===e.ExamId?"omr-selected-row":""}><td><strong>{e.Title}</strong><small>{dateLabel(e.ExamDate)} · {e.SectionName&&e.SubjectName?e.SectionName+" / "+e.SubjectName:"Standalone OMR"}</small></td><td>{e.QuestionCount} MCQs<small>{Number((Number(e.QuestionCount)*Number(e.MarksPerCorrect)).toFixed(3))} marks</small></td><td><span className={"omr-status "+(e.LockedAt?"omr-status-ready":e.Revision?"omr-status-draft":"omr-status-missing")}>{e.LockedAt?"Locked":e.Revision?"Draft":"Not uploaded"}</span></td><td><button className="omr-button omr-secondary" disabled={busy||selected?.ExamId===e.ExamId} type="button" onClick={()=>run(()=>open(e))}>{selected?.ExamId===e.ExamId?"Selected":e.LockedAt?"Open exam":"Manage key"}</button></td></tr>)}</tbody></table></div>}
  </section>
  </div>
  {selected&&key&&<section hidden={activeTab!=="key"} className="omr-card omr-key omr-tab-panel">
   <div className="omr-list-header"><div className="omr-card-heading"><h2>Master key: {selected.Title}</h2><p>Master answer key · {selected.QuestionCount} questions</p></div><span className={"omr-status "+(locked?"omr-status-ready":"omr-status-draft")}>{locked?"Locked":"Draft key"}</span></div>

   {!locked&&<OmrScanKey key={selected.ExamId} count={selected.QuestionCount} disabled={busy} onTextImport={importText} onImport={value=>{setAnswers(value);setNotice("Scanned candidates copied. Review and correct every answer before saving.");}}/>}
   <label className="omr-field"><span>Answers</span><textarea aria-label="Answers" rows={4} disabled={busy||locked} value={answers} onChange={e=>setAnswers(e.target.value)} placeholder="Enter your master key here"/></label>
   <div className="omr-key-count"><span>{letters.length} / {selected.QuestionCount} answers</span><span className={valid?"omr-valid":"omr-muted"}>{valid?"Valid answer key":"Check count and allowed letters"}</span></div>
   <div className="omr-answer-grid">{Array.from({length:selected.QuestionCount},(_,i)=><div key={i} className="omr-answer"><small>Q{i+1}</small><strong>{letters[i]||"?"}</strong></div>)}</div>
   {!locked&&<div className="omr-actions"><button className="omr-button omr-primary" type="button" disabled={busy||!valid||!dirty} onClick={save}>Save draft</button><button className="omr-button omr-secondary" type="button" disabled={busy||!valid||dirty||!key.Revision} onClick={lock}>Verify and lock</button></div>}
   {locked&&!frozen&&<button type="button" className="omr-button omr-primary" onClick={()=>setTab("sheets")}>Continue to student sheets</button>}

  </section>}
  {selected&&locked&&!frozen&&<OmrBatch key={selected.ExamId} exam={selected} disabled={busy} tab={activeTab} onTab={setTab}/>}
  {selected&&locked&&<div hidden={activeTab!=="results"} className="omr-tab-panel"><OmrResults key={"results-"+selected.ExamId} exam={selected} onFreeze={setFrozen} active={activeTab==="results"}/></div>}
 </section>;
}
