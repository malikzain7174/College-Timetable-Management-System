import { useEffect, useState } from "react";
import { api, apiUrl } from "../config/api";

const endpoint=apiUrl("/api/teacher-accounts");
export default function TeacherAccounts(){
  const [accounts,setAccounts]=useState([]);
  const [selected,setSelected]=useState("");
  const [username,setUsername]=useState("");
  const [password,setPassword]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [revision,setRevision]=useState(0);
  useEffect(()=>{
    let cancelled=false;
    api.get(endpoint).then(({data})=>{if(!cancelled)setAccounts(data.data||[]);})
      .catch(err=>{if(!cancelled)setError(err.response?.data?.message||"Unable to load teacher accounts.");});
    return ()=>{cancelled=true;};
  },[revision]);
  const teacher=accounts.find(row=>String(row.TeacherId)===selected);
  const select=(value)=>{setSelected(value);setUsername("");setPassword("");setNotice("");setError("");};
  async function save(event){
    event.preventDefault();
    if(!teacher||busy)return;
    setBusy(true);setError("");setNotice("");
    try {
      if(teacher.UserId) await api.patch(endpoint+"/"+teacher.UserId,{Password:password});
      else await api.post(endpoint,{TeacherId:teacher.TeacherId,Username:username,Password:password});
      setNotice(teacher.UserId?"Password changed. Existing sessions revoked.":"Teacher account created. Share the password securely.");
      setPassword("");setUsername("");setSelected("");setRevision(n=>n+1);
    } catch(err){setError(err.response?.data?.message||"Unable to save teacher account.");}
    finally{setBusy(false);}
  }
  async function toggle(row){
    if(!window.confirm(row.AccountIsActive?"Disable this teacher login? Existing sessions will expire.":"Enable this teacher login?"))return;
    setBusy(true);setError("");setNotice("");
    try{await api.patch(endpoint+"/"+row.UserId,{IsActive:!row.AccountIsActive});setRevision(n=>n+1);setNotice("Teacher account status updated.");}
    catch(err){setError(err.response?.data?.message||"Unable to update account.");}
    finally{setBusy(false);}
  }
  return <section>
    <header className="topbar"><div><h1>Teacher Accounts</h1><p>Manage individual teacher access to their timetable.</p></div></header>
    {error&&<p role="alert" className="app-error">{error}</p>}
    {notice&&<p role="status">{notice}</p>}
    <div className="panel" style={{marginBottom:20}}>
      <h2>{teacher?.UserId?"Reset teacher password":"Create teacher account"}</h2>
      <p>Use a unique password of at least 12 characters. Passwords are never displayed after saving.</p>
      <form onSubmit={save} style={{display:"grid",gap:14,maxWidth:480}}>
        <label>Teacher<select value={selected} onChange={e=>select(e.target.value)} required disabled={busy}><option value="">Select teacher</option>{accounts.map(row=><option key={row.TeacherId} value={row.TeacherId}>{row.TeacherName} · {row.EmployeeCode}{row.UserId?" (account exists)":""}</option>)}</select></label>
        {!teacher?.UserId&&<label>Username<input value={username} onChange={e=>setUsername(e.target.value)} required maxLength={100} autoComplete="off" disabled={busy}/></label>}
        <label>{teacher?.UserId?"New password":"Password"}<input value={password} onChange={e=>setPassword(e.target.value)} type="password" minLength={12} maxLength={72} required autoComplete="new-password" disabled={busy}/></label>
        <button type="submit" className="primary-action" disabled={busy||!teacher}>{busy?"Saving…":teacher?.UserId?"Reset password":"Create account"}</button>
      </form>
    </div>
    <div className="panel teacher-timetable-table">
      <h2>Access overview</h2>
      <table><thead><tr><th>Teacher</th><th>Username</th><th>Login status</th><th>Actions</th></tr></thead>
        <tbody>{accounts.map(row=><tr key={row.TeacherId}><td>{row.TeacherName}</td><td>{row.Username||"Not created"}</td><td>{!row.UserId?"No account":row.AccountIsActive&&row.TeacherIsActive?"Active":"Disabled"}</td><td><button type="button" className="primary-action" disabled={busy} onClick={()=>select(String(row.TeacherId))}>{row.UserId?"Reset":"Create"}</button>{" "}{row.UserId&&<button type="button" disabled={busy} onClick={()=>toggle(row)}>{row.AccountIsActive?"Disable":"Enable"}</button>}</td></tr>)}</tbody>
      </table>
    </div>
  </section>;
}
