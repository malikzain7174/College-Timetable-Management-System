import {useState} from "react";
import {api,apiUrl} from "../config/api";
const days=["","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"];
export default function BulkTiming({slots,onSaved,onClose}){
 const existing=[...new Set(slots.map(row=>Number(row.DayOfWeek)))].sort();
 const [form,setForm]=useState({days:existing.filter(day=>day!==5),start:"08:15",periodMinutes:45,breakMinutes:30,lastMinutes:40});
 const [preview,setPreview]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const update=(key,value)=>{setForm(old=>({...old,[key]:value}));setPreview(null);setNotice("");setError("");};
 async function run(apply){setBusy(true);setError("");try{
   const {data}=await api.post(apiUrl("/api/timeslots/bulk/"+(apply?"apply":"preview")),{...form,fingerprint:preview?.fingerprint});
   if(apply){setNotice(data.data.changedCount+" time slots updated. Existing lesson links are preserved.");setPreview(null);await onSaved();}
   else setPreview(data.data);
 }catch(e){setError(e.response?.data?.message||"Unable to update timings.");setPreview(null);}finally{setBusy(false);}}
 return <section className="panel bulk-timing"><div className="panel-header"><div><h2>Quick Schedule Builder</h2><p>Set a daily pattern once, then update the selected days together. Existing periods, breaks and lecture links stay in place.</p></div><button type="button" className="tt-soft-btn" onClick={onClose} disabled={busy}>Close</button></div>
 <div className="bulk-presets"><button type="button" className="tt-soft-btn" onClick={()=>update("days",existing)} disabled={busy}>All existing days</button><button type="button" className="tt-soft-btn" onClick={()=>update("days",existing.filter(d=>d!==5))} disabled={busy}>Regular days</button><button type="button" className="tt-soft-btn" onClick={()=>{setForm({days:existing.filter(d=>d===5),start:"08:15",periodMinutes:35,breakMinutes:20,lastMinutes:30});setPreview(null);setError("");setNotice("");}} disabled={busy}>Friday pattern</button></div>
 <fieldset disabled={busy}><legend>Apply to</legend><div className="bulk-days">{existing.map(day=><label key={day}><input type="checkbox" checked={form.days.includes(day)} onChange={e=>update("days",e.target.checked?[...form.days,day]:form.days.filter(d=>d!==day))}/>{days[day]}</label>)}</div></fieldset>
 <form onSubmit={e=>{e.preventDefault();run(false);}} className="bulk-pattern">
 <label>First period starts<input required type="time" value={form.start} onChange={e=>update("start",e.target.value)} disabled={busy}/></label>
 <label>Period duration (minutes)<input required type="number" min="5" max="180" value={form.periodMinutes} onChange={e=>update("periodMinutes",e.target.value)} disabled={busy}/></label>
 <label>Break duration (minutes)<input required type="number" min="1" max="180" value={form.breakMinutes} onChange={e=>update("breakMinutes",e.target.value)} disabled={busy}/></label>
 <label>Last period (minutes)<input type="number" min="5" max="180" value={form.lastMinutes} onChange={e=>update("lastMinutes",e.target.value)} disabled={busy}/></label>
 <button className="primary-action" disabled={busy||!form.days.length}>{busy?"Checking…":"Preview new timings"}</button></form>
 {error&&<p className="app-error" role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
 {preview&&<div className="bulk-preview"><h3>Preview · {preview.changedCount} changed slots</h3><p>Published timetable snapshots retain their saved times. Review and publish a new version when ready.</p>
 {preview.issues.length>0&&<div className="app-error"><strong>Changes blocked</strong><ul>{preview.issues.map((issue,i)=><li key={i}>{issue}</li>)}</ul></div>}
 <div className="teacher-timetable-table"><table><thead><tr><th>Day</th><th>Slot</th><th>Current</th><th>New timing</th></tr></thead><tbody>{preview.changes.map((r,i)=><tr key={i}><td>{days[r.day]}</td><td>{r.name}</td><td>{r.beforeStart.slice(0,5)}–{r.beforeEnd.slice(0,5)}</td><td>{r.start.slice(0,5)}–{r.end.slice(0,5)}</td></tr>)}</tbody></table></div>
 <button type="button" className="primary-action" disabled={busy||!preview.canApply||!preview.changedCount} onClick={()=>{if(window.confirm("Apply all previewed time changes?"))run(true);}}>Apply all changes</button></div>}
 </section>;
}
