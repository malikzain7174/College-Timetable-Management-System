import {useEffect,useState} from "react";
import {api,apiUrl} from "../config/api";
import {getSectionLookups} from "../services/sectionService";
import {getAllTeachers} from "../services/teacherService";
const root=apiUrl("/api/academic-operations");
const initial={EventDate:"",EventType:"Event",Title:"",TeacherId:""};
export default function AcademicOperations(){
 const [sessions,setSessions]=useState([]),[teachers,setTeachers]=useState([]),[session,setSession]=useState("");
 const [events,setEvents]=useState([]),[duties,setDuties]=useState([]),[form,setForm]=useState(initial),[date,setDate]=useState(""),[teacher,setTeacher]=useState("");
 const [suggestions,setSuggestions]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState(""),[rev,setRev]=useState(0);
 useEffect(()=>{let live=true;Promise.all([getSectionLookups(),getAllTeachers()]).then(([lookups,rows])=>{
   if(!live)return;const items=lookups.academicSessions||[];setSessions(items);setTeachers(rows.filter(row=>row.IsActive));setSession(String((items.find(row=>row.IsCurrent)||items[0])?.AcademicSessionId||""));
 }).catch(()=>{if(live)setError("Unable to load academic setup.");});return()=>{live=false;};},[]);
 useEffect(()=>{let live=true;if(session)Promise.all([api.get(root+"/events/"+session),api.get(root+"/duties/"+session)]).then(([eventsResponse,dutyResponse])=>{if(live){setEvents(eventsResponse.data.data);setDuties(dutyResponse.data.data);}}).catch(err=>{if(live)setError(err.response?.data?.message||"Unable to load calendar.");});return()=>{live=false;};},[session,rev]);
 const field=(key,value)=>setForm(old=>({...old,[key]:value}));
 async function save(e){e.preventDefault();setBusy(true);setError("");setNotice("");try{await api.post(root+"/events",{...form,AcademicSessionId:Number(session),TeacherId:form.EventType==="TeacherLeave"?Number(form.TeacherId):null});setForm(initial);setRev(n=>n+1);setNotice("Event saved.");setSuggestions(null);}catch(err){setError(err.response?.data?.message||"Unable to save event.");}finally{setBusy(false);}}
 async function cancel(event){if(!window.confirm("Cancel this calendar event?"))return;setBusy(true);setError("");try{await api.patch(root+"/events/"+event.EventId+"/cancel");setRev(n=>n+1);setSuggestions(null);}catch(err){setError(err.response?.data?.message||"Unable to cancel.");}finally{setBusy(false);}}
 async function suggest(e){e.preventDefault();setBusy(true);setError("");setSuggestions(null);try{const {data}=await api.get(root+"/substitutes/"+session,{params:{date,teacherId:teacher}});setSuggestions(data.data);}catch(err){setError(err.response?.data?.message||"Unable to find candidates.");}finally{setBusy(false);}}
 async function assign(lesson,teacherId=null){
   if(!window.confirm("Assign this substitute for "+suggestions.date+"? The weekly timetable remains unchanged."))return;
   setBusy(true);setError("");setNotice("");
   try{const {data}=await api.post(root+"/duties",{AcademicSessionId:Number(session),DutyDate:suggestions.date,OriginalTeacherId:Number(teacher),EntryId:lesson.entryId,SubstituteTeacherId:teacherId});
     setNotice("Substitute assigned: "+data.data.teacherName);setSuggestions(null);setRev(n=>n+1);}
   catch(err){setError(err.response?.data?.message||"Unable to assign substitute.");}
   finally{setBusy(false);}
 }
 async function cancelDuty(duty){
   if(!window.confirm("Cancel this substitute duty?"))return;
   setBusy(true);setError("");try{await api.patch(root+"/duties/"+duty.DutyId+"/cancel");setRev(n=>n+1);setSuggestions(null);setNotice("Duty cancelled.");}
   catch(err){setError(err.response?.data?.message||"Unable to cancel duty.");}finally{setBusy(false);}
 }
 return <section className="operations-page"><header className="topbar"><div><h1>Academic Operations</h1><p>College calendar, teacher leave and substitute planning.</p></div></header>
 <label className="operations-session">Academic session <select value={session} onChange={e=>{setSession(e.target.value);setEvents([]);setSuggestions(null);}} disabled={busy}>{sessions.map(row=><option key={row.AcademicSessionId} value={row.AcademicSessionId}>{row.SessionName}</option>)}</select></label>
 {error&&<p className="app-error" role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
 <div className="operations-grid">
 <article className="panel"><h2>Add calendar event</h2><form className="operations-form" onSubmit={save}>
 <label>Date<input required type="date" value={form.EventDate} onChange={e=>field("EventDate",e.target.value)}/></label>
 <label>Type<select value={form.EventType} onChange={e=>field("EventType",e.target.value)}>{["Event","Holiday","Exam","TeacherLeave"].map(v=><option key={v} value={v}>{v==="TeacherLeave"?"Teacher leave":v}</option>)}</select></label>
 {form.EventType==="TeacherLeave"&&<label>Teacher<select required value={form.TeacherId} onChange={e=>field("TeacherId",e.target.value)}><option value="">Choose teacher</option>{teachers.map(t=><option key={t.TeacherId} value={t.TeacherId}>{t.FirstName} {t.LastName}</option>)}</select></label>}
 <label>Title<input required maxLength={160} value={form.Title} onChange={e=>field("Title",e.target.value)} placeholder="e.g. Midterm examinations"/></label>
 <button className="primary-action" disabled={busy||!session}>Save event</button></form></article>
 <article className="panel"><h2>Substitute suggestions</h2><p>Find qualified teachers who are free in the working timetable. Record the leave first, then assign the best available candidate or choose a teacher. Date-specific duties do not change the weekly timetable.</p><form className="operations-form" onSubmit={suggest}>
 <label>Date<input required type="date" value={date} onChange={e=>{setDate(e.target.value);setSuggestions(null);}}/></label>
 <label>Absent teacher<select required value={teacher} onChange={e=>{setTeacher(e.target.value);setSuggestions(null);}}><option value="">Choose teacher</option>{teachers.map(t=><option key={t.TeacherId} value={t.TeacherId}>{t.FirstName} {t.LastName}</option>)}</select></label>
 <button className="primary-action" disabled={busy||!session}>Find available teachers</button></form></article>
 </div>
 {suggestions&&<article className="panel operations-results"><h2>Candidate review · {suggestions.date}</h2>{suggestions.holiday?<p>College holiday recorded for this date.</p>:!suggestions.lessons.length?<p>No working timetable lessons on this day.</p>:suggestions.lessons.map(lesson=><div className="operation-lesson" key={lesson.entryId}><strong>{lesson.subjectName} · {lesson.sectionCodes}</strong><p>{lesson.startTime?.slice(0,5)} to {lesson.endTime?.slice(0,5)} · {lesson.roomName}</p>{lesson.assigned?<p>Assigned to {lesson.assigned.SubstituteTeacherName}</p>:lesson.candidates.length?<><button type="button" className="primary-action" disabled={busy} onClick={()=>assign(lesson)}>Assign best candidate</button><ul>{lesson.candidates.map(c=><li key={c.TeacherId}>{c.TeacherName} ({c.dailyPeriods} existing periods) <button type="button" disabled={busy} onClick={()=>assign(lesson,c.TeacherId)}>Assign</button></li>)}</ul></>:<p>No qualified, free teacher found.</p>}</div>)}</article>}
 <article className="panel operations-results"><h2>Assigned substitute duties</h2><p>Date-specific records. Review duties after changes to the weekly timetable or teacher leave.</p>{duties.length?<div className="teacher-timetable-table"><table><thead><tr><th>Date</th><th>Period</th><th>Section</th><th>Subject</th><th>Replacement</th><th>Review status</th><th>Action</th></tr></thead><tbody>{duties.map(d=><tr key={d.DutyId}><td>{d.DutyDate}</td><td>{d.StartTime.slice(0,5)}</td><td>{d.SectionCodes}</td><td>{d.SubjectName}</td><td>{d.SubstituteTeacherName}</td><td>{d.NeedsReview?<><strong>Needs review</strong><ul>{d.ReviewReasons.map(reason=><li key={reason}>{reason}</li>)}</ul></>:"Validated"}</td><td><button type="button" disabled={busy} onClick={()=>cancelDuty(d)}>Cancel duty</button></td></tr>)}</tbody></table></div>:<p>No substitute duties assigned.</p>}</article>
 <article className="panel operations-results"><h2>Academic calendar</h2>{events.length?<div className="teacher-timetable-table"><table><thead><tr><th>Date</th><th>Type</th><th>Title</th><th>Teacher</th><th>Action</th></tr></thead><tbody>{events.map(row=><tr key={row.EventId}><td>{row.EventDate}</td><td>{row.EventType}</td><td>{row.Title}</td><td>{row.TeacherName||"All college"}</td><td><button type="button" disabled={busy} onClick={()=>cancel(row)}>Cancel event</button></td></tr>)}</tbody></table></div>:<p>No events recorded for this session.</p>}</article>
 </section>;
}
