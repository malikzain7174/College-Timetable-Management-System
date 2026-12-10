import "./App.css";
import "./Workspace.css";
import { useEffect, useState } from "react";
import { BrowserRouter, Link, NavLink, Route, Routes } from "react-router-dom";

import Sections from "./pages/Sections";
import Subjects from "./pages/Subjects";
import Teachers from "./pages/Teachers";
import TeacherAccounts from "./pages/TeacherAccounts";
import AcademicOperations from "./pages/AcademicOperations";
import PlanningCenter from "./pages/PlanningCenter";
import PortalAccounts,{PublishedPortal} from "./pages/PortalAccounts";
import WorkspaceSettings from "./pages/WorkspaceSettings";
import Departments from "./pages/Departments";
import Rooms from "./pages/Rooms";
import TimeSlots from "./pages/TimeSlots";
import SectionSubjects from "./pages/SectionSubjects";
import TeachingGroups from "./pages/TeachingGroups";
import Timetable from "./pages/Timetable";
import Conflicts from "./pages/Conflicts";
import TimetableRules from "./pages/TimetableRules";
import { api, apiUrl, getSessionToken, setSessionToken } from "./config/api";
import { getSectionLookups, getAllSections } from "./services/sectionService";
import { getAllSubjects } from "./services/subjectService";
import { getAllTeachers } from "./services/teacherService";
import { getAllRooms } from "./services/roomService";
import { getAllTimeSlots } from "./services/timeSlotService";
import { getAllSectionSubjects } from "./services/sectionSubjectService";
import { exportWorkbook } from "./services/reportExport";
import { getConflictSummary, getFeasibility } from "./services/conflictService";

const pages = [
    ["/sections", "Sections", "🏫", Sections, "Set up classes and academic sessions"],
    ["/departments", "Departments", "🏢", Departments, "Organize academic departments"],
    ["/subjects", "Subjects", "📚", Subjects, "Manage subjects and practical lessons"],
    ["/teachers", "Teachers", "👥", Teachers, "Manage faculty and assignments"],
    ["/teacher-accounts", "Teacher Accounts", "🔐", TeacherAccounts, "Manage teacher login access"],
    ["/academic-operations", "Academic Operations", "🗓️", AcademicOperations, "Calendar and substitute planning"],
    ["/workspace-settings", "Settings", "⚙️", WorkspaceSettings, "Notification testing preferences"],
    ["/rooms", "Rooms", "🚪", Rooms, "Configure classrooms and labs"],
    ["/timeslots", "Time Slots", "🕒", TimeSlots, "Define the teaching periods"],
    ["/sectionsubjects", "Section Subjects", "📋", SectionSubjects, "Assign subjects and teachers to sections"],
    ["/teaching-groups", "Teaching Groups", "🔗", TeachingGroups, "Group sections for shared lessons"],
    ["/timetable", "Timetable", "📅", Timetable, "Preview, save and print timetables"],
    ["/conflicts", "Conflicts", "⚠️", Conflicts, "Check timetable conflicts and coverage"],
    ["/timetable-rules", "Timetable Rules", "⚙️", TimetableRules, "Set scheduling constraints"],
    ["/planning", "Planning Center", "📊", PlanningCenter, "Teacher availability and schedule quality"],
    ["/portal-accounts", "Portal Accounts", "🔑", PortalAccounts, "Manage scoped student and staff access"]
];

function SignIn({ onSignIn }) {
    const [error, setError] = useState("");
    const [pending, setPending] = useState(false);
    const [showPassword, setShowPassword] = useState(false);

    async function submit(event) {
        event.preventDefault();
        const values = new FormData(event.currentTarget);
        setError("");
        setPending(true);
        try {
            const { data } = await api.post(apiUrl("/api/auth/login"), {
                username: values.get("username"), password: values.get("password")
            });
            setSessionToken(data.token);
            onSignIn(data.user);
        } catch (failure) {
            setError(failure.response?.data?.message || "Unable to connect. Try again.");
        } finally {
            setPending(false);
        }
    }

    return (
        <main className="signin-screen">
            <section className="panel signin-card" aria-labelledby="signin-title">
                <header className="signin-heading">
                    <span className="signin-logo" aria-hidden="true">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                            <rect x="3" y="5" width="18" height="16" rx="2" />
                            <path d="M7 3v4m10-4v4M3 10h18M8 14h2m4 0h2m-8 3h2" />
                        </svg>
                    </span>
                    <h1 id="signin-title">College Timetable</h1>
                    <p>Sign in to open your timetable workspace.</p>
                </header>

                <form className="signin-form" onSubmit={submit}>
                    <div className="signin-field">
                        <label htmlFor="signin-username">Username</label>
                        <div className="signin-input-wrap">
                            <span className="signin-field-icon" aria-hidden="true">
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                                    <circle cx="12" cy="8" r="4" />
                                    <path d="M4.5 21v-2a7.5 7.5 0 0 1 15 0v2" />
                                </svg>
                            </span>
                            <input id="signin-username" name="username" autoComplete="username" maxLength={100}
                                placeholder="Enter your username" required autoFocus />
                        </div>
                    </div>

                    <div className="signin-field">
                        <label htmlFor="signin-password">Password</label>
                        <div className="signin-input-wrap">
                            <span className="signin-field-icon" aria-hidden="true">
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                                    <rect x="4" y="10" width="16" height="11" rx="2" />
                                    <path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3" />
                                </svg>
                            </span>
                            <input id="signin-password" name="password" type={showPassword ? "text" : "password"}
                                autoComplete="current-password" placeholder="Enter your password" required />
                            <button type="button" className="signin-password-toggle"
                                onClick={() => setShowPassword(value => !value)}
                                aria-label={showPassword ? "Hide password" : "Show password"}
                                aria-pressed={showPassword}
                                title={showPassword ? "Hide password" : "Show password"}>
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                    <path d="M2.5 12s3.6-6 9.5-6 9.5 6 9.5 6-3.6 6-9.5 6S2.5 12 2.5 12Z" />
                                    <circle cx="12" cy="12" r="2.8" />
                                    {showPassword && <path d="M3 3 21 21" />}
                                </svg>
                            </button>
                        </div>
                    </div>
                    {error && <p className="app-error signin-error" role="alert">{error}</p>}
                    <button className="primary-action signin-submit" disabled={pending} type="submit">
                        {pending ? "Signing in…" : "Sign in"}
                    </button>
                </form>
            </section>
        </main>
    );
}

function Dashboard({ user }) {
    const [stats, setStats] = useState(null);
    const [health, setHealth] = useState(null);
    const [schedule, setSchedule] = useState(null);
    const [feasibility, setFeasibility] = useState(null);
    const [error, setError] = useState("");
    const [reload, setReload] = useState(0);

    useEffect(() => {
        let cancelled = false;
        api.get(apiUrl("/health"), { validateStatus: status => status === 200 || status === 503 })
            .then(response => {
                if (!cancelled) setHealth({ online: true, connected: response.status === 200 });
            })
            .catch(() => { if (!cancelled) setHealth({ online: false, connected: false }); });

        async function load() {
            try {
                const [sections, subjects, teachers, rooms, slots, assignments, lookups] = await Promise.all([
                    getAllSections(), getAllSubjects(), getAllTeachers(), getAllRooms(),
                    getAllTimeSlots(), getAllSectionSubjects(), getSectionLookups()
                ]);
                if (cancelled) return;
                const sessions = lookups.academicSessions || [];
                const current = sessions.find(session => session.IsCurrent);
                const currentSectionIds = new Set(sections.filter(section =>
                    section.IsActive && section.AcademicSessionId === current?.AcademicSessionId
                ).map(section => section.SectionId));
                const prepared = !!current && assignments.some(assignment => assignment.IsActive && currentSectionIds.has(assignment.SectionId))
                    && rooms.some(room => room.IsActive) && slots.some(slot => slot.IsActive);
                setStats({ counts: [sections.length, subjects.length, teachers.length, rooms.length], prepared, current });
                const [summary, capacity] = current ? await Promise.all([getConflictSummary(current.AcademicSessionId), getFeasibility(current.AcademicSessionId)]) : [null,null];
                if (!cancelled) {
                    setSchedule(summary);
                    setFeasibility(capacity);
                    setError("");
                }
            } catch {
                if (!cancelled) {
                    setStats(null);
                    setSchedule(null);
                    setFeasibility(null);
                    setError("Unable to load dashboard data. Check the connection and retry.");
                }
            }
        }
        load();
        return () => { cancelled = true; };
    }, [reload]);

    const scheduleText = {
        ready: "Timetable ready", empty: "No timetable saved", incomplete: "Timetable incomplete", conflicts: "Conflicts need attention"
    }[schedule?.status] || (stats && !stats.current ? "Set a current academic session" : "Timetable status unavailable");

    return (
        <>
            <header className="topbar">
                <div><h1>Dashboard</h1><p>College Timetable Management System</p></div>
                <div className="user-info"><div className="user-avatar" aria-hidden="true">{user.username[0].toUpperCase()}</div>
                    <div><strong>{user.username}</strong><span>Administrator</span></div></div>
            </header>
            <section className="stats-grid" aria-label="Overview">
                {["Sections", "Subjects", "Teachers", "Rooms"].map((label, index) => (
                    <div className="stat-card" key={label}>
                        <div className="stat-icon" aria-hidden="true">{["🏫", "📚", "👥", "🚪"][index]}</div>
                        <div><span>Total {label}</span><strong>{stats?.counts[index] ?? "—"}</strong></div>
                    </div>
                ))}
            </section>
            {error && <p className="app-error" role="alert">{error} <button onClick={() => setReload(value => value + 1)}>Retry</button></p>}
            {feasibility && <section className="panel" style={{marginBottom:20}} aria-label="Scheduling readiness">
                <div className="panel-header"><div><h2>Scheduling readiness</h2><p>{feasibility.scheduled} of {feasibility.required} required weekly periods scheduled · {feasibility.activeSlots} active slots</p></div><Link to="/timetable" className="primary-action">Review timetable</Link></div>
                <progress aria-label="Weekly schedule completion" max="100" value={feasibility.completionPercent} style={{width:"100%",height:16}} />
                <p><strong>{feasibility.completionPercent}% complete</strong> · {feasibility.missing} periods remaining</p>
                {feasibility.issues.length > 0 && <div className="app-error" role="status"><strong>Scheduling capacity must be resolved</strong><ul>{feasibility.issues.map((issue,index)=><li key={index}>{issue.message}</li>)}</ul></div>}
            </section>}
            <section className="dashboard-grid">
                <div className="panel">
                    <div className="panel-header">
                        <div><h2>Timetable</h2><p>{stats?.current?.SessionName || "Manage your college timetable"}</p></div>
                        <Link className="primary-action" to="/timetable">Generate Timetable</Link>
                    </div>
                    <div className="empty-state">
                        <span className="empty-icon" aria-hidden="true">📅</span>
                        <h3>{scheduleText}</h3>
                        {schedule?.missingAssignments?.length > 0 && <p>{schedule.missingAssignments.length} subject assignments still need periods.</p>}
                    </div>
                </div>
                <div className="panel">
                    <div className="panel-header"><div><h2>System Status</h2><p>Current system information</p></div></div>
                    <div className="status-list" aria-live="polite">
                        <div className="status-item"><span>Backend API</span><strong className={health?.online ? "status-success" : "status-neutral"}>{health ? health.online ? "Online" : "Offline" : "Checking…"}</strong></div>
                        <div className="status-item"><span>Database</span><strong className={health?.connected ? "status-success" : "status-neutral"}>{health ? health.connected ? "Connected" : "Unavailable" : "Checking…"}</strong></div>
                        <div className="status-item"><span>Generator</span><strong className={stats?.prepared ? "status-success" : "status-neutral"}>{stats ? stats.prepared ? "Inputs available" : "Setup required" : "Unavailable"}</strong></div>
                        <div className="status-item"><span>Schedule check</span><strong className={schedule?.isValid ? "status-success" : "status-neutral"}>{schedule ? scheduleText : "Unavailable"}</strong></div>
                    </div>
                </div>
            </section>
            <section className="panel quick-panel">
                <div className="panel-header"><div><h2>Quick Actions</h2><p>Manage timetable setup and scheduling</p></div></div>
                <div className="quick-actions">
                    {pages.map(([path, label, icon, , description]) => (
                        <Link to={path} className="quick-action-card" key={path}>
                            <span className="quick-action-icon" aria-hidden="true">{icon}</span>
                            <span className="quick-action-text"><strong>{label}</strong><small>{description}</small></span>
                        </Link>
                    ))}
                </div>
            </section>
        </>
    );
}

const days = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

function TeacherCalendar({sessionId}) {
    const [items,setItems]=useState([]);
    const [error,setError]=useState("");
    useEffect(()=>{let live=true;if(sessionId)api.get(apiUrl("/api/auth/calendar/"+sessionId)).then(({data})=>{if(live)setItems(data.data||[]);}).catch(()=>{if(live)setError("Calendar unavailable.");});return()=>{live=false;};},[sessionId]);
    return <section className="panel" style={{marginTop:24}}><h2>College notices and calendar</h2>{error?<p>{error}</p>:items.length?<ul>{items.map(item=><li key={item.EventId}>{item.EventDate}: {item.Title} ({item.EventType})</li>)}</ul>:<p>No events recorded.</p>}</section>;
}

function TeacherNotifications(){
    const [data,setData]=useState(null),[error,setError]=useState("");
    const [rev,setRev]=useState(0);
    useEffect(()=>{let live=true;Promise.all([api.get(apiUrl("/api/auth/notifications")),api.get(apiUrl("/api/auth/duties"))]).then(([notices,duties])=>{if(live)setData({notices:notices.data.data,duties:duties.data.data});}).catch(()=>{if(live)setError("Unable to load notices and duties.");});return()=>{live=false;};},[rev]);
    return <section className="panel" style={{marginTop:24}}><div className="panel-header"><h2>Schedule updates and substitute duties</h2><button type="button" onClick={()=>{setError("");setRev(n=>n+1);}}>Refresh</button></div>
      {error?<p role="alert">{error}</p>:!data?<p role="status">Loading updates…</p>:<>{data.notices.map(n=><p key={n.VersionId}><strong>Published timetable</strong> · {n.SessionName} · {n.Label || "Published update"}</p>)}
      {data.duties.map(d=><p key={d.DutyId}><strong>{d.DutyDate} · {d.StartTime.slice(0,5)} · {d.SubjectName}</strong> · {d.SectionCodes} · Substitute: {d.SubstituteTeacherName}{d.NeedsReview&&<strong> · Needs admin review</strong>}</p>)}
      {!data.notices.length&&!data.duties.length&&<p>No published updates or assigned substitute duties.</p>}</>}
    </section>;
}
function TeacherTimetable() {
    const [entries, setEntries] = useState(null);
    const [selected, setSelected] = useState("");
    const [error, setError] = useState("");

    useEffect(() => {
        let cancelled = false;
        api.get(apiUrl("/api/auth/timetable"))
            .then(({ data }) => {
                if (cancelled) return;
                setEntries(data);
                setSelected(String((data.find(row => row.IsCurrent) || data.at(-1))?.AcademicSessionId || ""));
            })
            .catch(failure => { if (!cancelled) setError(failure.response?.data?.message || "Unable to load your timetable."); });
        return () => { cancelled = true; };
    }, []);

    const sessions = new Map((entries || []).map(row => [row.AcademicSessionId, row.SessionName]));
    const rows = (entries || []).filter(row => String(row.AcademicSessionId) === selected);
    return (
        <section>
            <h1>My Timetable</h1>
            {rows.length>0&&<div className="panel" style={{marginBottom:16}}><strong>{new Set(rows.map(row=>row.DayOfWeek+":"+row.TimeSlotId)).size} teaching periods this week</strong><p>Includes shared lectures only once per time slot.</p><button className="primary-action" type="button" onClick={()=>window.print()}>Print timetable</button>{" "}<button className="primary-action" type="button" onClick={()=>exportWorkbook(["Day","Start","End","Section","Subject","Room"],rows.map(r=>[days[r.DayOfWeek],r.StartTime?.slice(0,5),r.EndTime?.slice(0,5),r.SectionCode,r.SubjectName,r.RoomNumber]),"my-timetable")}>Export Excel</button></div>}
            {error ? <p role="alert">{error}</p> : !entries ? <p role="status">Loading your timetable…</p> : (
                rows.length ? <>
                    <label htmlFor="teacher-session">Academic session</label>{" "}
                    <select id="teacher-session" value={selected} onChange={event => setSelected(event.target.value)}>
                        {[...sessions].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                    </select>
                    <div className="teacher-timetable-table">
                        <table>
                            <thead><tr><th>Day</th><th>Time</th><th>Section</th><th>Subject</th><th>Room</th></tr></thead>
                            <tbody>{rows.map(row => <tr key={row.TimetableEntryId}>
                                <td>{days[row.DayOfWeek]}</td><td>{row.StartTime.slice(0, 5)} – {row.EndTime.slice(0, 5)}</td>
                                <td>{row.SectionCode}</td><td>{row.SubjectName}</td><td>{row.RoomNumber}</td>
                            </tr>)}</tbody>
                        </table>
                    </div>
                    <TeacherCalendar key={selected} sessionId={selected}/>
                </> : <p>You have no scheduled lessons.</p>
            )}
            <TeacherNotifications/>
        </section>
    );
}

function WorkspaceNotifications(){
    const [items,setItems]=useState([]);
    useEffect(()=>{
      let nextId=0;
      const timers=new Map();
      const listener=event=>{
        const id=++nextId;
        setItems(previous=>[...previous.slice(-3),{id,message:event.detail}]);
        timers.set(id,setTimeout(()=>{setItems(previous=>previous.filter(item=>item.id!==id));timers.delete(id);},9000));
      };
      window.addEventListener("timetable-notification",listener);
      return()=>{window.removeEventListener("timetable-notification",listener);for(const timer of timers.values())clearTimeout(timer);};
    },[]);
    return <div className="workspace-notifications" aria-live="polite" aria-atomic="false">{items.map(item=><div className="workspace-toast" key={item.id}><span>{item.message}</span><button type="button" aria-label="Dismiss notification" onClick={()=>setItems(previous=>previous.filter(current=>current.id!==item.id))}>×</button></div>)}</div>;
}
function Workspace({ user, onSignOut }) {
    const [menuOpen, setMenuOpen] = useState(false);
    const admin = user.role === "Admin";
    const linkClass = ({ isActive }) => isActive ? "active" : undefined;
    const closeMenu = () => setMenuOpen(false);

    return (
        <div className="app" onKeyDown={event => { if (event.key === "Escape") closeMenu(); }}>
            <a className="skip-link" href="#workspace-content">Skip to main content</a>
            <WorkspaceNotifications/>
            <header className="mobile-header">
                <Link to="/" onClick={closeMenu}>College Timetable</Link>
                <button type="button" aria-controls="workspace-nav" aria-expanded={menuOpen} onClick={() => setMenuOpen(value => !value)}>
                    {menuOpen ? "Close menu" : "Menu"}
                </button>
            </header>
            <aside id="workspace-nav" className={`sidebar${menuOpen ? " is-open" : ""}`}>
                <div className="logo"><h2>College</h2><span>Timetable System</span></div>
                <nav aria-label="Main navigation">
                    <NavLink to="/" end className={linkClass} onClick={closeMenu}>{admin ? "🏠 Dashboard" : "📅 My Timetable"}</NavLink>
                    {admin && [["Academic setup",["/sections","/departments","/subjects","/teachers","/rooms","/timeslots","/sectionsubjects","/teaching-groups"]],["Scheduling",["/timetable","/conflicts","/timetable-rules","/planning"]],["Operations",["/academic-operations","/teacher-accounts","/portal-accounts","/workspace-settings"]]].map(([group,paths])=>
                       <div className="nav-group" key={group}><span className="nav-group-label">{group}</span>{paths.map(path=>{
                         const [,label,icon]=pages.find(item=>item[0]===path);
                         return <NavLink key={path} to={path} className={linkClass} onClick={closeMenu}><span aria-hidden="true">{icon} </span>{label}</NavLink>;
                       })}</div>)}
                </nav>
                <div className="workspace-account"><span>{user.username}</span><small>{admin?"Super Administrator":user.role==="DepartmentHead"?"Department Head":user.role}</small><button type="button" className="sidebar-signout" onClick={onSignOut}>Sign out</button></div>
            </aside>
            <main className="main-content" id="workspace-content" tabIndex={-1}>
                <Routes>
                    <Route path="/" element={admin ? <Dashboard user={user} /> : user.role==="Teacher"?<TeacherTimetable />:<PublishedPortal role={user.role}/> } />
                    {admin && pages.map(([path, , , Page]) => <Route key={path} path={path} element={<Page />} />)}
                    <Route path="*" element={<section><h1>Page not found</h1><Link to="/">Return to {admin ? "Dashboard" : "My Timetable"}</Link></section>} />
                </Routes>
            </main>
        </div>
    );
}

function App() {
    const [user, setUser] = useState(null);
    const [restoring, setRestoring] = useState(() => Boolean(getSessionToken()));
    const [restoreError, setRestoreError] = useState("");
    const [retry, setRetry] = useState(0);

    useEffect(() => {
        let cancelled = false;
        const expire = () => { setUser(null); setRestoring(false); setRestoreError(""); };
        window.addEventListener("timetable-session-expired", expire);
        if (getSessionToken()) {
            api.get(apiUrl("/api/auth/me"))
                .then(({ data }) => {
                    if (!cancelled) { setUser(data); setRestoreError(""); }
                })
                .catch(error => {
                    if (!cancelled && error.response?.status !== 401) setRestoreError("Unable to check your session.");
                })
                .finally(() => { if (!cancelled) setRestoring(false); });
        }
        return () => {
            cancelled = true;
            window.removeEventListener("timetable-session-expired", expire);
        };
    }, [retry]);

    async function signOut() {
        try {
            await api.post(apiUrl("/api/auth/logout"));
        } finally {
            setSessionToken(null);
            setRestoreError("");
            setUser(null);
        }
    }

    if (restoring) return <main className="signin-screen"><p role="status">Checking your session…</p></main>;
    if (restoreError) return <main className="signin-screen"><section className="panel signin-card">
        <p role="alert">{restoreError}</p>
        <button onClick={() => { setRestoring(true); setRetry(value => value + 1); }}>Retry</button>{" "}
        <button onClick={() => { setSessionToken(null); setRestoreError(""); }}>Return to sign in</button>
    </section></main>;
    if (!user) return <SignIn onSignIn={setUser} />;
    return <BrowserRouter><Workspace user={user} onSignOut={() => signOut().catch(() => {})} /></BrowserRouter>;
}

export default App;
