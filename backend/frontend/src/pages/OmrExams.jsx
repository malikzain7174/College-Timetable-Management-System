import {useEffect,useState} from "react";
import {api,apiUrl} from "../config/api";
import OmrScanKey from "./OmrScanKey";
import OmrBatch from "./OmrBatch";
import OmrResults from "./OmrResults";
const base="/api/omr/exams";
const message=e=>e.response?.data?.message||e.message||"Request failed.";
const normalized=s=>s.toUpperCase().replace(/[\s,]+/g,"");
export default function OmrExams(){
 const [assignments,setAssignments]=useState([]),[exams,setExams]=useState([]),[selected,setSelected]=useState(null),[key,setKey]=useState(null),[answers,setAnswers]=useState(""),[error,setError]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true);
 const [frozen,setFrozen]=useState(false);
 const [form,setForm]=useState({sectionSubjectId:"",title:"",examDate:"",questionCount:80,marksPerCorrect:1});
 const change=(name,value)=>setForm(f=>({...f,[name]:value}));
 async function refresh(){const {data}=await api.get(apiUrl(base));setExams(data.data);}
 useEffect(()=>{let live=true;Promise.all([api.get(apiUrl(base+"/assignments")),api.get(apiUrl(base))]).then(([a,e])=>{if(live){setAssignments(a.data.data);setExams(e.data.data);}}).catch(e=>{if(live)setError(message(e));}).finally(()=>{if(live)setLoading(false);});return()=>{live=false;};},[]);
 async function run(fn){setBusy(true);setError("");setNotice("");try{await fn();}catch(e){setError(message(e));}finally{setBusy(false);}}
 async function open(exam){setFrozen(false);setSelected(null);setKey(null);setAnswers("");const {data}=await api.get(apiUrl(base+"/"+exam.ExamId+"/key"));setSelected(exam);setKey(data.data);setAnswers(data.data.Answers||"");}
 async function create(e){e.preventDefault();await run(async()=>{const {data}=await api.post(apiUrl(base),{...form,sectionSubjectId:Number(form.sectionSubjectId),questionCount:Number(form.questionCount),marksPerCorrect:Number(form.marksPerCorrect)});await refresh();await open(data.data);setNotice("Examination created.");});}
 async function upload(e){const file=e.target.files?.[0];e.target.value="";if(!file)return;await run(async()=>{if(file.size>16000)throw Error("Answer key file is too large.");const value=normalized(await file.text());if(!/^[ABCD]+$/.test(value)||value.length!==selected.QuestionCount)throw Error("Use a TXT or CSV file containing exactly "+selected.QuestionCount+" letters A–D, in question order.");setAnswers(value);setNotice("Answer key imported. Review all answers before saving.");});}
 const letters=normalized(answers),valid=!!selected&&letters.length===selected.QuestionCount&&/^[ABCD]+$/.test(letters),locked=!!key?.LockedAt,dirty=letters!==(key?.Answers||"");
 async function save(){await run(async()=>{const {data}=await api.put(apiUrl(base+"/"+selected.ExamId+"/key"),{answers:letters});setKey(data.data);setAnswers(data.data.Answers);await refresh();setNotice("Draft saved. Verify and lock when ready.");});}
 async function lock(){if(!window.confirm("Lock this verified answer key? It cannot be edited afterwards."))return;await run(async()=>{const {data}=await api.post(apiUrl(base+"/"+selected.ExamId+"/key/lock"),{revision:key.Revision});setKey(data.data);await refresh();setNotice("Answer key locked.");});}
 return <section>
 <header className="topbar"><div><h1>Examination &amp; OMR</h1><p>Choose any active class and subject, create an examination, check OMR sheets and compile results. Teachers can manage examinations they create, regardless of teaching assignment.</p></div></header>
 {error&&<p className="app-error" role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
 <section className="panel"><h2>Create examination</h2>
 <form onSubmit={create} style={{display:"grid",gap:12,gridTemplateColumns:"repeat(auto-fit,minmax(180px,1fr))"}}>
 <label>Class and subject<select required disabled={busy||loading} value={form.sectionSubjectId} onChange={e=>change("sectionSubjectId",e.target.value)}><option value="">Select class and subject</option>{assignments.map(a=><option key={a.SectionSubjectId} value={a.SectionSubjectId}>{a.SectionCode} · {a.SubjectName}</option>)}</select></label>
 <label>Exam title<input required maxLength={150} value={form.title} onChange={e=>change("title",e.target.value)}/></label>
 <label>Exam date<input required type="date" value={form.examDate} onChange={e=>change("examDate",e.target.value)}/></label>
 <label>MCQs<input required type="number" min="1" max="300" value={form.questionCount} onChange={e=>change("questionCount",e.target.value)}/></label>
 <label>Marks per correct answer<input required type="number" min="0.001" max="99999" step="0.001" value={form.marksPerCorrect} onChange={e=>change("marksPerCorrect",e.target.value)}/></label>
 <p>Total marks: {Number((Number(form.questionCount)*Number(form.marksPerCorrect)).toFixed(3))}</p>
 <button className="primary-action" disabled={busy||loading||!assignments.length} type="submit">Create exam</button>
 </form></section>
 <section className="panel" style={{marginTop:16}}><h2>Examinations</h2>{loading?<p role="status">Loading…</p>:!exams.length?<p>No examinations yet.</p>:<div style={{overflowX:"auto"}}><table><thead><tr><th>Exam</th><th>Class / subject</th><th>Key status</th><th>Action</th></tr></thead><tbody>{exams.map(e=><tr key={e.ExamId}><td>{e.Title}</td><td>{e.SectionName} / {e.SubjectName}</td><td>{e.LockedAt?"Locked":e.Revision?"Draft":"Missing"}</td><td><button disabled={busy} type="button" onClick={()=>run(()=>open(e))}>Manage key</button></td></tr>)}</tbody></table></div>}</section>
 {selected&&key&&<section className="panel" style={{marginTop:16}}><h2>Master key: {selected.Title}</h2><p>{locked?"Locked and read-only":"Draft: enter or import answers, then verify."}</p>
 <label>Import TXT / CSV (ordered A–D letters)<input type="file" accept=".txt,.csv,text/plain,text/csv" disabled={busy||locked} onChange={upload}/></label>
 <label>Answers<textarea rows={4} style={{width:"100%"}} disabled={busy||locked} value={answers} onChange={e=>setAnswers(e.target.value)}/></label>
 <p>{letters.length} / {selected.QuestionCount} answers {valid?"· Valid":"· Check count and allowed letters"}</p>
 <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(78px,1fr))",gap:8}}>{Array.from({length:selected.QuestionCount},(_,i)=><div key={i} style={{border:"1px solid #999",borderRadius:6,padding:8}}>Q{i+1}: <strong>{letters[i]||"?"}</strong></div>)}</div>
 <p><button className="primary-action" type="button" disabled={busy||locked||!valid||!dirty} onClick={save}>Save draft</button>{" "}<button type="button" disabled={busy||locked||!valid||dirty||!key.Revision} onClick={lock}>Verify and lock</button></p>
 {!locked&&<OmrScanKey key={selected.ExamId} count={selected.QuestionCount} onImport={setAnswers}/>}<p>PDF import is not enabled yet.</p></section>}
 {selected&&locked&&<OmrResults key={"results-"+selected.ExamId} exam={selected} onFreeze={setFrozen}/>}
 {selected&&locked&&!frozen&&<OmrBatch key={selected.ExamId} exam={selected} disabled={busy}/>}
 </section>;
}
