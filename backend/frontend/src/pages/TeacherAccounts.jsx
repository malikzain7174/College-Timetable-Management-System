import {useEffect,useRef,useState} from "react";
import {api,apiUrl} from "../config/api";
import "./teacherAccounts.css";

const endpoint=apiUrl("/api/teacher-accounts");
const status=row=>!row.TeacherIsActive?"inactive":!row.UserId?"missing":row.AccountIsActive?"active":"disabled";
const labels={active:"Active",missing:"No account",disabled:"Disabled",inactive:"Inactive teacher"};
const initials=name=>String(name||"Teacher").trim().split(/\s+/).slice(0,2).map(s=>s[0]?.toUpperCase()).join("");
const loginDate=value=>value?new Date(value).toLocaleString(undefined,{dateStyle:"medium",timeStyle:"short"}):"Never";
function securePassword(){
 const alphabet="ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%_-";
 const bytes=new Uint8Array(32);let result="";
 while(result.length<20){crypto.getRandomValues(bytes);for(const b of bytes){if(b<256-256%alphabet.length&&result.length<20)result+=alphabet[b%alphabet.length];}}
 return result;
}
export default function TeacherAccounts(){
 const [accounts,setAccounts]=useState([]),[loading,setLoading]=useState(true),[mode,setMode]=useState(null),[selected,setSelected]=useState("");
 const [username,setUsername]=useState(""),[password,setPassword]=useState(""),[show,setShow]=useState(false),[busy,setBusy]=useState(false);
 const [error,setError]=useState(""),[formError,setFormError]=useState(""),[notice,setNotice]=useState(""),[revision,setRevision]=useState(0);
 const [search,setSearch]=useState(""),[filter,setFilter]=useState("all"),[page,setPage]=useState(1);
 const dialog=useRef(null),newButton=useRef(null);
 useEffect(()=>{let cancelled=false;api.get(endpoint).then(({data})=>{if(!cancelled){setAccounts(data.data||[]);setLoading(false);}}).catch(err=>{if(!cancelled){setError(err.response?.data?.message||"Unable to load teacher accounts.");setLoading(false);}});return()=>{cancelled=true;};},[revision]);
 useEffect(()=>{const el=dialog.current;if(mode&&!el.open)el.showModal();else if(!mode&&el.open)el.close();},[mode]);
 const teacher=accounts.find(row=>String(row.TeacherId)===selected);
 const eligible=accounts.filter(row=>status(row)==="missing");
 const counts=accounts.reduce((c,row)=>{c[status(row)]++;return c;},{active:0,missing:0,disabled:0,inactive:0});
 const match=accounts.filter(row=>(filter==="all"||status(row)===filter||(filter==="restricted"&&["inactive","disabled"].includes(status(row))))&&[row.TeacherName,row.EmployeeCode,row.Username].some(value=>String(value||"").toLowerCase().includes(search.trim().toLowerCase())));
 const size=12,pages=Math.max(1,Math.ceil(match.length/size)),current=Math.min(page,pages),visible=match.slice((current-1)*size,current*size);
 const passwordOk=password.length>=12&&new TextEncoder().encode(password).length<=72;
 function open(kind,row){setSelected(row?String(row.TeacherId):"");setUsername("");setPassword("");setShow(false);setFormError("");setNotice("");setError("");setMode(kind);}
 function close(){if(busy)return;setPassword("");setUsername("");setSelected("");setShow(false);setFormError("");setMode(null);}
 function refresh(){setError("");setLoading(true);setRevision(n=>n+1);}
 async function save(event){
  event.preventDefault();if(!teacher||busy||!passwordOk||(mode==="create"&&(!username.trim()||status(teacher)!=="missing")))return;
  setBusy(true);setFormError("");setNotice("");
  try{
   if(mode==="reset")await api.patch(endpoint+"/"+teacher.UserId,{Password:password});
   else await api.post(endpoint,{TeacherId:teacher.TeacherId,Username:username.trim(),Password:password});
   setNotice(mode==="reset"?"Password changed. Existing sessions revoked.":"Teacher account created. Share the password securely.");
   close();refresh();
  }catch(err){setFormError(err.response?.data?.message||"Unable to save teacher account.");}finally{setBusy(false);}
 }
 async function toggle(){
  if(!teacher?.UserId||busy||(!teacher.AccountIsActive&&!teacher.TeacherIsActive))return;
  setBusy(true);setFormError("");setNotice("");
  try{await api.patch(endpoint+"/"+teacher.UserId,{IsActive:!teacher.AccountIsActive});setNotice(teacher.AccountIsActive?"Teacher login disabled. Existing sessions revoked.":"Teacher login enabled.");close();refresh();}
  catch(err){setFormError(err.response?.data?.message||"Unable to update account.");}finally{setBusy(false);}
 }
 const metrics=[{key:"all",name:"Total teachers",value:accounts.length,detail:"All teacher records"},{key:"active",name:"Active logins",value:counts.active,detail:"Can sign in"},{key:"missing",name:"Accounts to create",value:counts.missing,detail:"Eligible teachers without login"},{key:"restricted",name:"Restricted access",value:counts.disabled+counts.inactive,detail:counts.disabled+" disabled · "+counts.inactive+" inactive teachers"}];
 return <section className="ta-page">
  <header className="ta-heading"><div><h1>Teacher Accounts</h1><p>Manage teacher portal login access and account security.</p></div><button ref={newButton} className="ta-btn ta-primary" type="button" disabled={busy||loading||!eligible.length} onClick={()=>open("create")}>＋ Create teacher account</button></header>
  {error&&<div role="alert" className="ta-message ta-error">{error} <button type="button" className="ta-link" onClick={refresh}>Retry</button></div>}
  {notice&&<p role="status" className="ta-message ta-success">{notice}</p>}
  <div className="ta-metrics">{metrics.map(m=><button key={m.key} type="button" className={"ta-metric ta-metric-"+m.key} aria-pressed={filter===m.key} onClick={()=>{setFilter(m.key);setPage(1);}}><span>{m.name}</span><strong>{loading?"—":m.value}</strong><small>{m.detail}</small></button>)}</div>
  <section className="ta-card">
   <div className="ta-card-head"><div><h2>Teacher directory</h2><p>Create, reset or manage login access for teachers.</p></div><button className="ta-btn" type="button" disabled={loading||busy} onClick={refresh}>Refresh</button></div>
   <div className="ta-filters"><label>Search teachers<input type="search" placeholder="Name, username or employee code" value={search} onChange={e=>{setSearch(e.target.value);setPage(1);}}/></label><label>Login status<select aria-label="Login status" value={filter} onChange={e=>{setFilter(e.target.value);setPage(1);}}><option value="all">All teachers</option><option value="active">Active</option><option value="missing">No account</option><option value="disabled">Disabled</option><option value="inactive">Inactive teacher</option><option value="restricted">All restricted</option></select></label><button type="button" className="ta-btn" onClick={()=>{setSearch("");setFilter("all");setPage(1);}}>Clear filters</button></div>
   {loading?<p role="status" className="ta-empty">Loading teacher accounts…</p>:<><div className="ta-table-wrap"><table className="ta-table"><thead><tr><th>Teacher</th><th>Username</th><th>Login status</th><th>Last login</th><th>Actions</th></tr></thead><tbody>{visible.map(row=><tr key={row.TeacherId}>
    <td data-label="Teacher"><div className="ta-person"><span className="ta-avatar" aria-hidden="true">{initials(row.TeacherName)}</span><div><strong>{row.TeacherName}</strong><small>{row.EmployeeCode||"No employee code"}</small></div></div></td>
    <td data-label="Username">{row.Username?<span className="ta-username">{row.Username}</span>:<span className="ta-muted">Not created</span>}</td>
    <td data-label="Login status"><span className={"ta-status ta-status-"+status(row)}>{labels[status(row)]}</span></td><td data-label="Last login"><span className="ta-muted">{row.UserId?loginDate(row.LastLoginAt):"—"}</span></td>
    <td data-label="Actions"><div className="ta-actions">{row.UserId?<><button type="button" className="ta-btn ta-small" disabled={busy} onClick={()=>open("reset",row)}>Reset password</button><button type="button" className={"ta-btn ta-small "+(row.AccountIsActive?"ta-danger":"ta-enable")} disabled={busy||(!row.AccountIsActive&&!row.TeacherIsActive)} onClick={()=>open("toggle",row)}>{row.AccountIsActive?"Disable":"Enable"}</button></>:<button type="button" className="ta-btn ta-small ta-primary" disabled={busy||!row.TeacherIsActive} onClick={()=>open("create",row)}>Create account</button>}</div></td>
   </tr>)}</tbody></table>{!visible.length&&<p className="ta-empty">No teachers match your filters.</p>}</div>
   <div className="ta-pagination"><span>{match.length?(current-1)*size+1:0}–{Math.min(current*size,match.length)} of {match.length} teachers</span><div><button className="ta-btn ta-small" disabled={current<=1} onClick={()=>setPage(current-1)}>Previous</button><span>Page {current} of {pages}</span><button className="ta-btn ta-small" disabled={current>=pages} onClick={()=>setPage(current+1)}>Next</button></div></div></>}
  </section>
  <dialog ref={dialog} className="ta-dialog" aria-labelledby="ta-dialog-title" onCancel={e=>{e.preventDefault();close();}} onClose={()=>{if(!mode)newButton.current?.focus();}}>
   {mode&&<><div className="ta-modal-head"><div><h2 id="ta-dialog-title">{mode==="create"?"Create teacher account":mode==="reset"?"Reset teacher password":teacher?.AccountIsActive?"Disable teacher login":"Enable teacher login"}</h2><p>{mode==="create"?"Set up access to the teacher portal.":mode==="reset"?"Choose a new password for this account.":"Review the account before changing access."}</p></div><button type="button" className="ta-close" aria-label="Close dialog" disabled={busy} onClick={close}>×</button></div>
   {formError&&<p role="alert" className="ta-message ta-error">{formError}</p>}
   {mode==="toggle"?<><div className="ta-selected"><strong>{teacher?.TeacherName}</strong><span>{teacher?.Username}</span></div><p className="ta-warning">{teacher?.AccountIsActive?"Disabling login revokes existing sessions and prevents this teacher from signing in. Teacher records and timetable data are retained.":"This allows the teacher to sign in again using their current password."}</p><div className="ta-modal-actions"><button className="ta-btn" disabled={busy} onClick={close}>Cancel</button><button className={"ta-btn "+(teacher?.AccountIsActive?"ta-danger-solid":"ta-primary")} disabled={busy} onClick={toggle}>{busy?"Updating…":teacher?.AccountIsActive?"Disable login":"Enable login"}</button></div></>:<form className="ta-form" onSubmit={save}>
   {mode==="create"?<><label>Teacher<select aria-label="Teacher" value={selected} onChange={e=>{setSelected(e.target.value);setUsername("");setPassword("");setShow(false);setFormError("");}} required disabled={busy}><option value="">Select teacher</option>{eligible.map(row=><option key={row.TeacherId} value={row.TeacherId}>{row.TeacherName} · {row.EmployeeCode}</option>)}</select></label><label>Username<input value={username} onChange={e=>setUsername(e.target.value)} required maxLength={100} autoComplete="off" placeholder="Enter a unique username" disabled={busy}/></label></>:<div className="ta-selected"><strong>{teacher?.TeacherName}</strong><span>{teacher?.Username}</span></div>}
   <div className="ta-password-field"><label htmlFor="ta-password">{mode==="reset"?"New password":"Password"}</label><div className="ta-password"><input id="ta-password" value={password} onChange={e=>setPassword(e.target.value)} type={show?"text":"password"} minLength={12} maxLength={72} required autoComplete="new-password" placeholder="At least 12 characters" disabled={busy}/><button className="ta-btn ta-small" type="button" disabled={busy} onClick={()=>setShow(v=>!v)}>{show?"Hide password":"Show password"}</button></div><div className="ta-password-meta"><small className={password&&passwordOk?"ta-valid":""}>{password&&passwordOk?"Length requirement met":"12 characters minimum, 72 bytes maximum"}</small><button className="ta-link" type="button" disabled={busy} onClick={()=>{setPassword(securePassword());setShow(true);}}>Generate password</button></div></div>
   <p className="ta-warning">{mode==="reset"?"Resetting the password revokes existing sessions. Share the new password securely.":"Share the password securely before closing. Saved passwords cannot be retrieved."}</p>
   <div className="ta-modal-actions"><button className="ta-btn" type="button" onClick={close} disabled={busy}>Cancel</button><button className="ta-btn ta-primary" type="submit" disabled={busy||!teacher||!passwordOk||(mode==="create"&&!username.trim())}>{busy?"Saving…":mode==="reset"?"Reset password":"Create account"}</button></div>
   </form>}</>}
  </dialog>
 </section>;
}
