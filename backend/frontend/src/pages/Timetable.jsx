import { notify } from "../services/notifications";
import {isTeachingSlot,buildSlotLayout} from "../services/slotTypes";
import {

  Fragment,

  useCallback,

  useEffect,

  useMemo,

  useState

} from "react";

import { Link } from "react-router-dom";
import { getFeasibility } from "../services/conflictService";
import { api, apiUrl } from "../config/api";
import { exportWorkbook, exportPdf } from "../services/reportExport";
import { getAllSections, getSectionLookups } from "../services/sectionService";

import { getAllSectionSubjects } from "../services/sectionSubjectService";

import { getAllRooms } from "../services/roomService";

import { getAllTimeSlots } from "../services/timeSlotService";

import {

  getTimetableEntriesBySession,

  createTimetableEntry,

  updateTimetableEntry,

  deleteTimetableEntry

} from "../services/timetableEntryService";

import {

  generateTimetable,

  deleteGeneratedTimetable

} from "../services/timetableGeneratorService";

import {
  listTimetableVersions, saveTimetableDraft, publishTimetable, restoreTimetableVersion
} from "../services/timetableVersionService";

import "./Timetable.css";



const COLLEGE_NAME = "FEDERAL COLLEGE OF SCIENCE & COMMERCE ATTOCK CANTT";


const DAYS = {

  1: "Monday",

  2: "Tuesday",

  3: "Wednesday",

  4: "Thursday",

  5: "Friday",

  6: "Saturday",

  7: "Sunday"

};



const DAY_SHORT = {

  1: "M",

  2: "T",

  3: "W",

  4: "TH",

  5: "F",

  6: "SAT",

  7: "SUN"

};



const EMPTY_FORM = {

  SectionSubjectId: "",

  RoomId: "",

  TimeSlotId: "",

  ClassType: "Regular",

  Notes: ""

};



const asArray = (value) => (Array.isArray(value) ? value : []);

const formatTime = (value) => (value ? String(value).slice(0, 5) : "");



const compactDays = (values) => {

  const days = [...new Set(values.map(Number).filter((d) => DAYS[d]))].sort((a, b) => a - b);

  if (days.length === 6 && [1, 2, 3, 4, 5, 6].every((d) => days.includes(d))) return "MON-SAT";

  return days.map((d) => DAY_SHORT[d]).join("-");

};



function Timetable() {

  const [sections, setSections] = useState([]);

  const [sectionSubjects, setSectionSubjects] = useState([]);

  const [rooms, setRooms] = useState([]);

  const [timeSlots, setTimeSlots] = useState([]);

  const [sessions, setSessions] = useState([]);
  const [baseRevision, setBaseRevision] = useState(0);
  const [baseError, setBaseError] = useState("");
  const [sessionRevision, setSessionRevision] = useState(0);
  const [sessionResult, setSessionResult] = useState(null);
  const [preview, setPreview] = useState(null);
  const [operationError, setOperationError] = useState("");
  const [notice, setNotice] = useState("");
  const [deleting, setDeleting] = useState(false);



  const [selectedSession, setSelectedSession] = useState("");

  const [viewMode, setViewMode] = useState("list");

  const [search, setSearch] = useState("");
  const [listPage,setListPage]=useState(1);

  const [dayFilter, setDayFilter] = useState("");

  const [reportSearch, setReportSearch] = useState("");

  const [campusFilter, setCampusFilter] = useState("");

  const [yearFilter, setYearFilter] = useState("");



  const [loading, setLoading] = useState(true);

  const [generating, setGenerating] = useState(false);

  const [showForm, setShowForm] = useState(false);

  const [editingId, setEditingId] = useState(null);

  const [saving, setSaving] = useState(false);

  const [clearExisting, setClearExisting] = useState(false);
  const [reportGroup,setReportGroup]=useState("SectionCode");
  const [exporting,setExporting]=useState(false);

  const [formData, setFormData] = useState(EMPTY_FORM);
  const [versions, setVersions] = useState([]);
  const [selectedVersionId, setSelectedVersionId] = useState("");
  const [versionBusy, setVersionBusy] = useState(false);
  const [versionError, setVersionError] = useState("");
  const [versionRevision, setVersionRevision] = useState(0);
  const [auditRows,setAuditRows]=useState(null);
  const [auditError,setAuditError]=useState("");
  const [emailReport,setEmailReport]=useState(null);


  // Drag & Drop timetable editor state
  const [editTimetableMode, setEditTimetableMode] = useState(false);
  const [editorDay, setEditorDay] = useState(1);
  const [draggedEntryId, setDraggedEntryId] = useState(null);
  const [dropTarget, setDropTarget] = useState(null);
  const [movingEntry, setMovingEntry] = useState(false);
  const [moveMessage, setMoveMessage] = useState(null);



  const sessionReady = sessionResult?.id === selectedSession && sessionResult.revision === sessionRevision;
  const entries = useMemo(() => sessionReady ? sessionResult.entries : [], [sessionReady, sessionResult]);
  const sessionError = sessionReady ? sessionResult.error : "";
  const sessionLoading = Boolean(selectedSession) && !sessionReady;
  const busy = generating || saving || deleting || movingEntry || versionBusy;
  const editingShared = entries.some(entry => entry.TimetableEntryId === editingId && entry.ClassType === "Common");

  useEffect(() => {
    let cancelled = false;
    if (!selectedSession) return () => { cancelled = true; };
    listTimetableVersions(Number(selectedSession)).then(items => {
      if (!cancelled) setVersions(Array.isArray(items) ? items : []);
    }).catch(error => {
      if (!cancelled) setVersionError(error.response?.data?.message || "Version history unavailable. Run database migrations.");
    });
    return () => { cancelled = true; };
  }, [selectedSession, versionRevision]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const [sectionData, mappingData, roomData, slotData, lookups] = await Promise.all([
          getAllSections(), getAllSectionSubjects(), getAllRooms(), getAllTimeSlots(), getSectionLookups()
        ]);
        if (cancelled) return;
        const academicSessions = asArray(lookups.academicSessions);
        const fallback = academicSessions.find(session => session.IsCurrent) || academicSessions[0];
        setSections(asArray(sectionData));
        setSectionSubjects(asArray(mappingData));
        setRooms(asArray(roomData));
        setTimeSlots(asArray(slotData));
        setSessions(academicSessions);
        setSelectedSession(current => academicSessions.some(session => String(session.AcademicSessionId) === current)
          ? current : String(fallback?.AcademicSessionId || ""));
        setBaseError("");
      } catch (error) {
        if (!cancelled) setBaseError(error.response?.data?.message || "Unable to load timetable setup.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, [baseRevision]);

  useEffect(() => {
    if (!selectedSession) return;
    let cancelled = false;
    getTimetableEntriesBySession(Number(selectedSession))
      .then(data => {
        if (!cancelled) setSessionResult({ id: selectedSession, revision: sessionRevision, entries: asArray(data), error: "" });
      })
      .catch(error => {
        if (!cancelled) setSessionResult({
          id: selectedSession, revision: sessionRevision, entries: [],
          error: error.response?.data?.message || "Unable to load the selected timetable."
        });
      });
    return () => { cancelled = true; };
  }, [selectedSession, sessionRevision]);

  const sessionOptions = useMemo(() => sessions.map(session => ({
    id: session.AcademicSessionId, name: session.SessionName
  })), [sessions]);

  const sessionName = useMemo(

    () =>

      sessionOptions.find((x) => Number(x.id) === Number(selectedSession))?.name ||

      (selectedSession ? `Academic Session ${selectedSession}` : "Academic Session"),

    [sessionOptions, selectedSession]

  );



  const sectionMap = useMemo(

    () => new Map(sections.map((section) => [Number(section.SectionId), section])),

    [sections]

  );



  const sessionSections = useMemo(

    () =>

      sections

        .filter((section) => Number(section.AcademicSessionId) === Number(selectedSession))

        .sort((a, b) =>

          String(a.SectionCode || a.SectionName || "").localeCompare(

            String(b.SectionCode || b.SectionName || "")

          )

        ),

    [sections, selectedSession]

  );



  const availableMappings = useMemo(

    () =>

      sectionSubjects

        .filter((mapping) => {

          const section = sectionMap.get(Number(mapping.SectionId));

          return (

            section &&

            Number(section.AcademicSessionId) === Number(selectedSession) &&

            mapping.IsActive

          );

        })

        .sort((a, b) =>

          String(a.SectionCode || "").localeCompare(String(b.SectionCode || "")) ||

          String(a.SubjectName || "").localeCompare(String(b.SubjectName || ""))

        ),

    [sectionSubjects, sectionMap, selectedSession]

  );



  const selectedMapping = availableMappings.find(

    (mapping) => Number(mapping.SectionSubjectId) === Number(formData.SectionSubjectId)

  );



  const selectedSection = selectedMapping

    ? sectionMap.get(Number(selectedMapping.SectionId))

    : null;



  const availableRooms = rooms.filter((room) => {

    if (!room.IsActive) return false;

    if (!selectedSection) return true;



    return (

      Number(room.CampusId) === Number(selectedSection.CampusId) &&

      Number(room.Capacity) >= Number(selectedSection.StudentCount || 0)

    );

  });



  const {teaching:slotsByDay,breaks:breaksByDay}=useMemo(()=>buildSlotLayout(timeSlots),[timeSlots]);
  const breakPositions=useMemo(()=>new Set([...breaksByDay.values()].flatMap(positions=>[...positions.keys()])),[breaksByDay]);

  const activeDays=useMemo(()=>[...slotsByDay.keys()].filter(day=>DAYS[day]&&slotsByDay.get(day).length).sort((a,b)=>a-b),[slotsByDay]);

  const maxPeriods = useMemo(() => {

    let max = 0;

    for (const list of slotsByDay.values()) max = Math.max(max, list.length);

    return max;

  }, [slotsByDay]);



  const periodIndexes = useMemo(

    () => Array.from({ length: maxPeriods }, (_, index) => index + 1),

    [maxPeriods]

  );



  const getPeriodIndex = useCallback(

    (entry) => {

      const list = slotsByDay.get(Number(entry.DayOfWeek)) || [];



      const index = list.findIndex(

        (slot) => Number(slot.TimeSlotId) === Number(entry.TimeSlotId)

      );






      return index >= 0 ? index + 1 : null;

    },

    [slotsByDay]

  );



  const getTimeForPeriod = (period,day) => {
    const slot=(slotsByDay.get(Number(day))||[])[period-1];
    return slot ? formatTime(slot.StartTime)+"-"+formatTime(slot.EndTime) : "—";
  };
  const getBreakTime=(period,day)=>(breaksByDay.get(Number(day))?.get(period)||[])
    .map(slot=>formatTime(slot.StartTime)+"-"+formatTime(slot.EndTime)).join(" / ")||"—";

  const campusOptions = useMemo(

    () =>

      [...new Set(

        sessionSections

          .map((s) => s.CampusName || (s.CampusId ? "Campus unavailable" : ""))

          .filter(Boolean)

      )].sort(),

    [sessionSections]

  );



  const yearOptions = useMemo(

    () =>

      [...new Set(

        sessionSections

          .map((s) => s.YearName || (s.ClassYearId ? `Class Year ${s.ClassYearId}` : ""))

          .filter(Boolean)

      )].sort(),

    [sessionSections]

  );



  const filteredReportSections = useMemo(() => {

    const query = reportSearch.trim().toLowerCase();



    return sessionSections.filter((section) => {

      const campus =

        section.CampusName || (section.CampusId ? "Campus unavailable" : "");

      const year =

        section.YearName || (section.ClassYearId ? "Class year unavailable" : "");



      const text = [

        section.SectionCode,

        section.SectionName,

        section.ProgramName,

        campus,

        year

      ]

        .filter(Boolean)

        .join(" ")

        .toLowerCase();



      return (

        (!query || text.includes(query)) &&

        (!campusFilter || campus === campusFilter) &&

        (!yearFilter || year === yearFilter)

      );

    });

  }, [sessionSections, reportSearch, campusFilter, yearFilter]);



  const classReportGroups = useMemo(() => {

    const map = new Map();



    filteredReportSections.forEach((section) => {

      const campus =

        section.CampusName || (section.CampusId ? "Campus unavailable" : "Campus");

      const year =

        section.YearName ||

        (section.ClassYearId ? "Class year unavailable" : "Class Year");

      const key = `${campus}||${year}`;



      if (!map.has(key)) map.set(key, { key, campus, year, sections: [] });

      map.get(key).sections.push(section);

    });



    return [...map.values()].sort((a, b) =>

      `${a.campus} ${a.year}`.localeCompare(`${b.campus} ${b.year}`)

    );

  }, [filteredReportSections]);



  const getClassCellGroups = (sectionId, period) => {

    const map = new Map();



    entries

      .filter(

        (entry) =>

          Number(entry.SectionId) === Number(sectionId) &&

          getPeriodIndex(entry) === period

      )

      .forEach((entry) => {

        const key = [

          entry.SubjectId || entry.SubjectCode || entry.SubjectName,

          entry.TeacherId || entry.TeacherName,

          entry.RoomId || entry.RoomNumber,

          entry.ClassType

        ].join("|");



        if (!map.has(key)) {

          map.set(key, {

            key,

            days: [],

            subjectCode: entry.SubjectCode,

            subjectName: entry.SubjectName,

            teacherName: entry.TeacherName,

            roomNumber: entry.RoomNumber,

            classType: entry.ClassType,
            parallel:entry.Notes==="Parallel elective"

          });

        }



        map.get(key).days.push(Number(entry.DayOfWeek));

      });



    return [...map.values()].sort(

      (a, b) => Math.min(...a.days) - Math.min(...b.days)

    );

  };



  const teacherReportRows = useMemo(() => {

    const map = new Map();



    entries.forEach((entry) => {

      const teacherId = Number(entry.TeacherId);

      if (!Number.isInteger(teacherId)) return;



      if (!map.has(teacherId)) {

        map.set(teacherId, {

          teacherId,

          teacherName: entry.TeacherName || "Teacher unavailable",

          subjectLabels: new Set(),

          entries: []

        });

      }



      const row = map.get(teacherId);

      row.entries.push(entry);



      const subject = entry.SubjectName || entry.SubjectCode;

      if (subject) row.subjectLabels.add(subject);

    });



    const query = reportSearch.trim().toLowerCase();



    return [...map.values()]

      .map((row) => {

        const occupiedPeriods = new Set(

          row.entries.map(getPeriodIndex).filter(Boolean)

        );



        const weeklyLectureKeys = new Set(

          row.entries.map((entry) =>

            [

              entry.DayOfWeek,

              entry.TimeSlotId,

              entry.SubjectId || entry.SubjectCode,

              entry.RoomId || entry.RoomNumber

            ].join("|")

          )

        );



        return {

          ...row,

          subjectText: [...row.subjectLabels].sort().join(" / "),

          totalPeriods: occupiedPeriods.size,

          weeklyLectures: weeklyLectureKeys.size

        };

      })

      .filter((row) =>

        !query ||

        `${row.teacherName} ${row.subjectText}`.toLowerCase().includes(query)

      )

      .sort((a, b) => a.teacherName.localeCompare(b.teacherName));

  }, [entries, reportSearch, getPeriodIndex]);



  const getTeacherCellGroups = (teacherId, period) => {

    const physical = new Map();



    entries

      .filter(

        (entry) =>

          Number(entry.TeacherId) === Number(teacherId) &&

          getPeriodIndex(entry) === period

      )

      .forEach((entry) => {

        const lectureKey = [

          entry.DayOfWeek,

          entry.TimeSlotId,

          entry.SubjectId || entry.SubjectCode || entry.SubjectName,

          entry.RoomId || entry.RoomNumber,

          entry.ClassType

        ].join("|");



        if (!physical.has(lectureKey)) {

          physical.set(lectureKey, {

            day: Number(entry.DayOfWeek),

            subjectCode: entry.SubjectCode,

            subjectName: entry.SubjectName,

            roomNumber: entry.RoomNumber,

            classType: entry.ClassType,

            sections: new Set()

          });

        }



        physical

          .get(lectureKey)

          .sections.add(

            entry.SectionCode || entry.SectionName || "Section unavailable"

          );

      });



    const grouped = new Map();



    for (const lecture of physical.values()) {

      const sectionList = [...lecture.sections].sort();

      const key = [

        lecture.subjectCode || lecture.subjectName,

        lecture.roomNumber,

        lecture.classType,

        sectionList.join("+")

      ].join("|");



      if (!grouped.has(key)) {

        grouped.set(key, {

          key,

          days: [],

          subjectCode: lecture.subjectCode,

          subjectName: lecture.subjectName,

          roomNumber: lecture.roomNumber,

          classType: lecture.classType,

          sectionList

        });

      }



      grouped.get(key).days.push(lecture.day);

    }



    return [...grouped.values()].sort(

      (a, b) => Math.min(...a.days) - Math.min(...b.days)

    );

  };



  const summary = useMemo(

    () => ({

      entries: entries.length,

      sections: new Set(entries.map((e) => Number(e.SectionId))).size,

      teachers: new Set(entries.map((e) => Number(e.TeacherId))).size,

      common: entries.filter((e) => e.ClassType === "Common").length

    }),

    [entries]

  );



  const refreshTimetable = () => setSessionRevision(value => value + 1);

  const handleSessionChange = (event) => {
    if (busy) return;
    setSelectedSession(event.target.value);
    setVersions([]);
    setSelectedVersionId("");
    setVersionError("");
    setPreview(null);
    setOperationError("");
    setNotice("");
    setSearch("");
    setListPage(1);
    setDayFilter("");
    setReportSearch("");
    setCampusFilter("");
    setYearFilter("");
    setShowForm(false);
    setEditingId(null);
    setFormData(EMPTY_FORM);
  };

  const handleChange = (event) => {

    const { name, value } = event.target;



    if (name === "SectionSubjectId") {

      const mapping = availableMappings.find(

        (item) => Number(item.SectionSubjectId) === Number(value)

      );

      const section = mapping ? sectionMap.get(Number(mapping.SectionId)) : null;



      setFormData((previous) => ({

        ...previous,

        SectionSubjectId: value,

        RoomId: section?.DefaultRoomId ? String(section.DefaultRoomId) : "",

        TimeSlotId: ""

      }));



      return;

    }



    setFormData((previous) => ({

      ...previous,

      [name]: value

    }));

  };



  const resetForm = () => {

    setFormData(EMPTY_FORM);

    setEditingId(null);

    setShowForm(false);

  };



  const handleAdd = () => {

    setEditingId(null);

    setFormData(EMPTY_FORM);

    setShowForm(true);

    window.scrollTo({ top: 0, behavior: "smooth" });

  };



  const handleEdit = (entry) => {

    setEditingId(entry.TimetableEntryId);



    setFormData({

      SectionSubjectId: String(entry.SectionSubjectId),

      RoomId: String(entry.RoomId),

      TimeSlotId: String(entry.TimeSlotId),

      ClassType: entry.ClassType || "Regular",

      Notes: entry.Notes || ""

    });



    setShowForm(true);

    setViewMode("list");

    window.scrollTo({ top: 0, behavior: "smooth" });

  };



  const handleSubmit = async (event) => {

    event.preventDefault();



    if (!selectedSession) {

      notify("Select Academic Session.");

      return;

    }



    if (!formData.SectionSubjectId || !formData.RoomId || !formData.TimeSlotId) {

      notify("Section Subject, Room and Time Slot are required.");

      return;

    }



    const payload = {

      SectionSubjectId: Number(formData.SectionSubjectId),

      RoomId: Number(formData.RoomId),

      TimeSlotId: Number(formData.TimeSlotId),

      AcademicSessionId: Number(selectedSession),

      ClassType: formData.ClassType.trim(),

      Notes: formData.Notes.trim()

    };



    try {

      setSaving(true);
      setOperationError("");
      setNotice("");
      setPreview(null);



      if (editingId) {

        await updateTimetableEntry(editingId, payload);

        setNotice("Timetable entry updated.");

      } else {

        await createTimetableEntry(payload);

        setNotice("Timetable entry added.");

      }



      resetForm();

      refreshTimetable();

    } catch (error) {

      console.error("Save timetable error:", error);

      setOperationError(error.response?.data?.message || "Failed to save timetable entry.");

    } finally {

      setSaving(false);

    }

  };



  const handleDeleteEntry = async entry => {
    const shared = entry.ClassType === "Common";
    if (!window.confirm(shared ? "Remove this shared lecture for all its sections?" : "Remove this timetable entry?")) return;
    try {
      setDeleting(true);
      setOperationError("");
      setPreview(null);
      await deleteTimetableEntry(entry.TimetableEntryId);
      setVersionRevision(value => value + 1);
      setNotice(shared ? "Shared lecture removed." : "Timetable entry removed.");
      refreshTimetable();
    } catch (error) {
      setOperationError(error.response?.data?.message || "Failed to remove the entry.");
    } finally {
      setDeleting(false);
    }
  };

  const toggleLectureLock = async entry => {
    if(busy)return;
    setSaving(true);setOperationError("");setPreview(null);
    try{await api.patch(apiUrl("/api/timetableentries/"+entry.TimetableEntryId+"/lock"),{Locked:!entry.IsLocked});
      setNotice(entry.IsLocked?"Lecture unlocked.":"Lecture locked. Regeneration will preserve it.");
      refreshTimetable();
    }catch(error){setOperationError(error.response?.data?.message||"Could not change lecture lock.");}
    finally{setSaving(false);}
  };
  const handleGenerate = async () => {
    if (!selectedSession || busy) return;
    try {
      setGenerating(true);
      setOperationError("");
      setNotice("");
      setPreview(null);
      const feasibility = await getFeasibility(Number(selectedSession));
      if (!feasibility.canPossiblyFit) {
        setOperationError(feasibility.issues.map(issue => issue.message).join(" "));
        return;
      }
      const { data } = await generateTimetable(Number(selectedSession), clearExisting, { previewOnly: true });
      setPreview(data);
    } catch (error) {
      setOperationError(error.response?.data?.message || "Unable to preview this timetable.");
    } finally {
      setGenerating(false);
    }
  };

  const handleApply = async () => {
    if (!preview?.isValid || busy) return;
    if (clearExisting && entries.length && !window.confirm(`Replace the saved timetable for ${sessionName}?`)) return;
    try {
      setGenerating(true);
      setOperationError("");
      await generateTimetable(Number(selectedSession), clearExisting, { previewFingerprint: preview.previewFingerprint });
      setNotice(`Timetable saved for ${sessionName}.`);
      setVersionRevision(value => value + 1);
      setPreview(null);
      refreshTimetable();
      setViewMode("class");
    } catch (error) {
      setOperationError(error.response?.data?.message || "Unable to save the timetable.");
      setPreview(null);
    } finally {
      setGenerating(false);
    }
  };

  const handleDeleteAll = async () => {
    if (!selectedSession || busy || entries.length === 0) return;
    if (window.prompt(`Type CLEAR to remove the working timetable for ${sessionName}. A recovery draft will be saved first.`) !== "CLEAR") return;
    try {
      setDeleting(true);
      setOperationError("");
      setPreview(null);
      await deleteGeneratedTimetable(Number(selectedSession));
      setVersionRevision(value => value + 1);
      refreshTimetable();
      setViewMode("list");
      setNotice(`Timetable cleared for ${sessionName}. Automatic recovery draft available in Version Control.`);
    } catch (error) {
      setOperationError(error.response?.data?.message || "Failed to clear the timetable.");
    } finally {
      setDeleting(false);
    }
  };

  const loadEmailReport=async()=>{
    try{const {data}=await api.get(apiUrl("/api/timetable-versions/"+selectedSession+"/email"));setEmailReport({session:String(selectedSession),...data.data});}
    catch(error){setVersionError(error.response?.data?.message||"Unable to load email options.");}
  };
  const sendEmail=async recipient=>{
    if(!window.confirm("Send a timetable update email to "+recipient.TeacherName+"?"))return;
    setVersionBusy(true);setVersionError("");
    try{await api.post(apiUrl("/api/timetable-versions/"+selectedSession+"/email"),{TeacherId:recipient.TeacherId,VersionId:emailReport.version.VersionId});setNotice("Email accepted by provider.");await loadEmailReport();}
    catch(error){setVersionError(error.response?.data?.message||"Email request failed.");}finally{setVersionBusy(false);}
  };
  const loadAudit = async () => {
    setAuditError("");
    try { const {data}=await api.get(apiUrl("/api/timetable-audit/"+selectedSession),{params:{limit:100}});
      setAuditRows({session:String(selectedSession),history:data.history||[]});
    } catch(err){setAuditError(err.response?.data?.message||"Could not load audit history.");}
  };
  const saveVersion = async (publish) => {
    if (!selectedSession || busy || !entries.length) return;
    if (publish && !window.confirm(
      `Publish the current timetable for ${sessionName}? The published copy will be read-only.`
    )) return;
    try {
      setVersionBusy(true);
      setVersionError("");
      const session = Number(selectedSession);
      if (publish) await publishTimetable(session, sessionName);
      else await saveTimetableDraft(session, sessionName);
      setNotice(publish ? "Published timetable version created." : "Draft timetable snapshot saved.");
      setVersionRevision(value => value + 1);
    } catch (error) {
      setVersionError(error.response?.data?.message || "Unable to save this timetable version.");
    } finally {
      setVersionBusy(false);
    }
  };

  const restoreVersion = async () => {
    if (!selectedVersionId || !selectedSession || busy) return;
    if (!window.confirm(
      `Replace the working timetable for ${sessionName} with the selected snapshot? Current unsaved changes will be lost.`
    )) return;
    try {
      setVersionBusy(true);
      setVersionError("");
      await restoreTimetableVersion(Number(selectedSession), Number(selectedVersionId));
      setPreview(null);
      setNotice(`Snapshot restored. Published versions remain unchanged.`);
      refreshTimetable();
      setVersionRevision(value => value + 1);
    } catch (error) {
      setVersionError(error.response?.data?.message || "Cannot restore this version under current rules.");
    } finally {
      setVersionBusy(false);
    }
  };

  const exportFormattedReport = async format => {
    if(!entries.length||exporting)return;
    setExporting(true);setOperationError("");
    try{
      const titles=["Section","Subject","Teacher","Day","Start","End","Room","Campus"];
      const sectionById=new Map(sections.map(row=>[Number(row.SectionId),row]));
      const rows=entries.map(row=>({...row,CampusName:sectionById.get(Number(row.SectionId))?.CampusName||String(row.CampusId||"")}));
      rows.sort((a,b)=>String(a[reportGroup]||"").localeCompare(String(b[reportGroup]||""))||a.DayOfWeek-b.DayOfWeek||String(a.StartTime).localeCompare(String(b.StartTime)));
      const cells=rows.map(row=>[row.SectionCode,row.SubjectName,row.TeacherName,DAYS[row.DayOfWeek],formatTime(row.StartTime),formatTime(row.EndTime),row.RoomNumber,row.CampusName]);
      const label={SectionCode:"Class-wise",TeacherName:"Teacher-wise",RoomNumber:"Room-wise",CampusName:"Campus-wise"}[reportGroup];
      const name="FCSC-timetable-"+selectedSession+"-"+label.toLowerCase();
      if(format==="xlsx")exportWorkbook(titles,cells,name);
      else await exportPdf(titles,cells,"Federal College of Science & Commerce",label+" timetable · "+sessionName,name);
    }catch(error){setOperationError(error.message||"Unable to export report.");}finally{setExporting(false);}
  };
  const exportTimetableCsv = () => {
    if (!entries.length || !selectedSession) return;
    const columns = [
      ["Section", "SectionCode"], ["Subject", "SubjectName"], ["Teacher", "TeacherName"],
      ["Day", "DayOfWeek"], ["Start", "StartTime"], ["End", "EndTime"],
      ["Room", "RoomNumber"], ["Lesson Type", "ClassType"]
    ];
    const safeCsv = (value) => {
      const raw = String(value ?? "");
      // Prevent spreadsheet software from evaluating untrusted text as formulas.
      const text = /^\s*[=+@-]/.test(raw) ? "'" + raw : raw;
      return '"' + text.replace(/"/g, '""') + '"';
    };
    const lines = [
      columns.map(([label]) => safeCsv(label)).join(","),
      ...entries.map((entry) => columns.map(([, key]) =>
        safeCsv(entry[key])
      ).join(","))
    ];
    const blob = new Blob(["\uFEFF" + lines.join("\r\n")], {
      type: "text/csv;charset=utf-8"
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "timetable-session-" + selectedSession + ".csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

 const getSlotForDayAndPeriod = useCallback(

  (day, period) => {

    const slots = slotsByDay.get(Number(day)) || [];

    return slots[Number(period) - 1] || null;

  },

  [slotsByDay]

);



const getEntryForEditorCell = useCallback(

  (sectionId, day, period) => {

    return entries.find(

      (entry) =>

        Number(entry.SectionId) === Number(sectionId) &&

        Number(entry.DayOfWeek) === Number(day) &&

        getPeriodIndex(entry) === Number(period)

    );

  },

  [entries, getPeriodIndex]

);



const handleDragStart = (event, entry) => {

  if (!editTimetableMode || movingEntry || entry.IsLocked) {

    event.preventDefault();

    return;

  }



  setDraggedEntryId(Number(entry.TimetableEntryId));



  event.dataTransfer.effectAllowed = "move";

  event.dataTransfer.setData(

    "text/plain",

    String(entry.TimetableEntryId)

  );

};



const handleDragEnd = () => {

  setDraggedEntryId(null);

  setDropTarget(null);

};



const handleDragOver = (event, sectionId, period) => {

  if (!editTimetableMode || !draggedEntryId || movingEntry) {

    return;

  }



  event.preventDefault();

  event.dataTransfer.dropEffect = "move";



  setDropTarget({

    sectionId: Number(sectionId),

    period: Number(period)

  });

};



const handleDragLeave = (event) => {

  if (

    event.currentTarget.contains(

      event.relatedTarget

    )

  ) {

    return;

  }



  setDropTarget(null);

};



const handleDrop = async (

  event,

  targetSectionId,

  targetPeriod

) => {

  event.preventDefault();



  setDropTarget(null);



  if (!editTimetableMode || movingEntry) {

    return;

  }



  const id = Number(

    event.dataTransfer.getData("text/plain") ||

      draggedEntryId

  );



  const sourceEntry = entries.find(

    (entry) =>

      Number(entry.TimetableEntryId) === id

  );



  if (!sourceEntry) {

    setMoveMessage({

      type: "error",

      text: "Dragged timetable entry nahi mili."

    });



    setDraggedEntryId(null);

    return;

  }



  if (

    Number(sourceEntry.SectionId) !==

    Number(targetSectionId)

  ) {

    setMoveMessage({

      type: "error",

      text:

        "Lecture ko kisi doosri section row mein drop nahi kar sakte. Sirf same class ke periods change karein."

    });



    setDraggedEntryId(null);

    return;

  }



  const targetSlot = getSlotForDayAndPeriod(

    editorDay,

    targetPeriod

  );



  if (!targetSlot) {

    setMoveMessage({

      type: "error",

      text:

        "Selected period ka active TimeSlot available nahi hai."

    });



    setDraggedEntryId(null);

    return;

  }



  if (

    Number(sourceEntry.TimeSlotId) ===

    Number(targetSlot.TimeSlotId)

  ) {

    setDraggedEntryId(null);

    return;

  }



  const alreadyThere = entries.find(

    (entry) =>

      Number(entry.SectionId) ===

        Number(sourceEntry.SectionId) &&

      Number(entry.DayOfWeek) ===

        Number(editorDay) &&

      Number(entry.TimeSlotId) ===

        Number(targetSlot.TimeSlotId) &&

      Number(entry.TimetableEntryId) !==

        Number(sourceEntry.TimetableEntryId)

  );



  if (alreadyThere) {

    setMoveMessage({

      type: "error",

      text:

        `${sourceEntry.SectionCode || sourceEntry.SectionName} ke ` +

        `${DAYS[editorDay]} Period ${targetPeriod} mein pehle se ` +

        `${alreadyThere.SubjectName || alreadyThere.SubjectCode} scheduled hai.`

    });



    setDraggedEntryId(null);

    return;

  }



  const oldPeriod = getPeriodIndex(sourceEntry);



  const payload = {

    SectionSubjectId: Number(

      sourceEntry.SectionSubjectId

    ),



    RoomId: Number(sourceEntry.RoomId),



    TimeSlotId: Number(targetSlot.TimeSlotId),



    AcademicSessionId: Number(

      sourceEntry.AcademicSessionId

    ),



    ClassType:

      sourceEntry.ClassType || "Regular",



    Notes:

      sourceEntry.Notes || ""

  };



  try {

    setMovingEntry(true);
    setPreview(null);

    setMoveMessage(null);



    await updateTimetableEntry(

      sourceEntry.TimetableEntryId,

      payload

    );



    refreshTimetable();



    setMoveMessage({

      type: "success",

      text:

        `${sourceEntry.SubjectName || sourceEntry.SubjectCode} moved successfully: ` +

        `${DAYS[editorDay]} Period ${oldPeriod} → Period ${targetPeriod}.`

    });

  } catch (error) {

    console.error(

      "DRAG DROP MOVE ERROR:",

      error

    );



    setMoveMessage({

      type: "error",

      text:

        error.response?.data?.message ||

        "Lecture move nahi hua. Conflict detected."

    });

  } finally {

    setMovingEntry(false);

    setDraggedEntryId(null);

  }

};



  const filteredEntries = useMemo(() => {

    const query = search.trim().toLowerCase();



    return entries.filter((entry) => {

      const text =

        `${entry.SectionCode || ""} ${entry.SectionName || ""} ${entry.SubjectCode || ""} ${entry.SubjectName || ""} ${entry.TeacherName || ""} ${entry.RoomNumber || ""}`

          .toLowerCase();



      return (

        (!query || text.includes(query)) &&

        (!dayFilter || Number(entry.DayOfWeek) === Number(dayFilter))

      );

    });

  }, [entries, search, dayFilter]);
  const pageSize=25;
  const pageCount=Math.max(1,Math.ceil(filteredEntries.length/pageSize));
  const currentPage=Math.min(listPage,pageCount);
  const visibleEntries=filteredEntries.slice((currentPage-1)*pageSize,currentPage*pageSize);



  // Group days by their actual configured teaching and break times, not by a fixed weekday assumption.
  const timingGroups=Array.from(activeDays.reduce((groups,day)=>{
    const key=JSON.stringify([...(slotsByDay.get(day)||[]).map(s=>[s.StartTime,s.EndTime]),[...(breaksByDay.get(day)||new Map())].map(([position,rows])=>[position,rows.map(s=>[s.StartTime,s.EndTime])])]);
    const group=groups.get(key)||{day,days:[]};group.days.push(day);groups.set(key,group);return groups;
  },new Map()).values());
  const timingLabel=group=>group.days.map(day=>DAYS[day].slice(0,3).toUpperCase()).join(", ");
  const breakCell=(className,key)=><td key={key} className={className}><span>B<br/>R<br/>E<br/>A<br/>K</span></td>;

  const renderPeriodHeaders = () => {

    const cells = breakPositions.has(0)?[<th key="break-0" className="tt-report-break-head">BREAK</th>]:[];



    periodIndexes.forEach((period) => {

      cells.push(

        <th key={`period-${period}`} className="tt-report-period-head">

          {period}

        </th>

      );



      if (breakPositions.has(period)) {

        cells.push(

          <th key={`break-${period}`} className="tt-report-break-head">

            BREAK

          </th>

        );

      }

    });



    return cells;

  };



  const renderTimeHeaders = (label, day) => {

    const cells = breakPositions.has(0)?[<th key={label+"-break-0"} className="tt-report-break-time">{getBreakTime(0,day)}</th>]:[];



    periodIndexes.forEach((period) => {

      cells.push(

        <th key={`${label}-${period}`}>

          {getTimeForPeriod(period, day)}

        </th>

      );



      if (breakPositions.has(period)) {

        cells.push(

          <th key={`${label}-break-${period}`} className="tt-report-break-time">

            {getBreakTime(period,day)}

          </th>

        );

      }

    });



    return cells;

  };



  return (

    <div className="timetable-page">



      <div className="tt-hero">

        <div className="tt-hero-copy">

          <span className="tt-eyebrow">College Scheduling</span>

          <h1>Timetable</h1>

          <p>

            Generate, review and print complete class-wise and teacher-wise timetables.

          </p>

        </div>



        <div className="tt-hero-actions">

          <button

            type="button"

            className="tt-soft-btn"

            onClick={refreshTimetable}

            disabled={!selectedSession || sessionLoading || busy}

          >

            ↻ Refresh

          </button>



          

          <details className="tt-export-details"><summary>Download reports</summary><div className="report-export-control"><button
            type="button"
            className="tt-soft-btn"
            onClick={exportTimetableCsv}
            disabled={!selectedSession || !entries.length || sessionLoading || busy}
            title="Download this session's timetable as an Excel-compatible CSV"
          >
            Export CSV
          </button>
            <label htmlFor="report-group">Report order</label>
            <select id="report-group" value={reportGroup} onChange={e=>setReportGroup(e.target.value)} disabled={exporting}>
              <option value="SectionCode">Class-wise</option><option value="TeacherName">Teacher-wise</option>
              <option value="RoomNumber">Room-wise</option><option value="CampusName">Campus-wise</option>
            </select>
            <button type="button" className="tt-soft-btn" onClick={()=>exportFormattedReport("xlsx")} disabled={!entries.length||exporting||busy}>Export Excel</button>
            <button type="button" className="tt-soft-btn" onClick={()=>exportFormattedReport("pdf")} disabled={!entries.length||exporting||busy}>{exporting?"Preparing…":"Export PDF"}</button>
          </div>
          </details>
          <button type="button" className="tt-add-btn" onClick={handleAdd} disabled={!selectedSession || busy || loading || !!baseError}>

            + Manual Entry

          </button>

        </div>

      </div>





      <div className="tt-summary-grid">

        {[

          ["📚", "Timetable Entries", summary.entries],

          ["🏫", "Scheduled Classes", summary.sections],

          ["👨‍🏫", "Scheduled Teachers", summary.teachers],

          ["🔗", "Common Rows", summary.common]

        ].map(([icon, label, value]) => (

          <div className="tt-summary-card" key={label}>

            <span className="tt-summary-icon">{icon}</span>

            <div>

              <small>{label}</small>

              <strong>{value}</strong>

            </div>

          </div>

        ))}

      </div>





      <div className="tt-generator-card">

        <div className="tt-generator-top">

          <div>

            <span className="tt-card-kicker">Generator</span>

            <h2>1. Choose session and generation mode</h2><p>Preview changes first. Nothing is saved until you confirm the preview.</p>

          </div>



          <span className={entries.length ? "tt-ready-pill ready" : "tt-ready-pill"}>

            {entries.length ? "Saved timetable" : "No timetable saved"}

          </span>

        </div>



        <div className="tt-generator-controls">

          <div className="tt-field tt-session-field">

            <label htmlFor="tt-session">Academic Session</label>



            <select id="tt-session" value={selectedSession} onChange={handleSessionChange} disabled={busy || loading}>

              <option value="">Select Academic Session</option>

              {sessionOptions.map((item) => (

                <option key={item.id} value={item.id}>

                  {item.name}

                </option>

              ))}

            </select>

          </div>



          <div className="tt-field tt-generation-mode"><label htmlFor="tt-generation-mode">Generation mode</label><select id="tt-generation-mode" value={clearExisting?"replace":"fill"} disabled={busy||!selectedSession} onChange={e=>{setClearExisting(e.target.value==="replace");setPreview(null);}}><option value="fill">Fill missing lectures (recommended)</option><option value="replace">Rebuild unlocked lectures</option></select><small>{clearExisting?"Locked lectures stay in place; other lessons may move.":"Keep the current timetable and schedule missing lectures only."}</small></div>



          <button

            type="button"

            className="tt-generate-btn"

            onClick={handleGenerate}

            disabled={busy || loading || sessionLoading || !selectedSession || !!baseError || !!sessionError}

          >

            {generating ? "Working…" : "Preview Timetable"}

          </button>





        </div>

      </div>





      

      {baseError && <div className="tt-feedback tt-feedback-error" role="alert">
        {baseError} <button type="button" onClick={() => { setLoading(true); setBaseRevision(value => value + 1); }}>Retry setup</button>
      </div>}
      {sessionError && <div className="tt-feedback tt-feedback-error" role="alert">
        {sessionError} <button type="button" onClick={refreshTimetable}>Retry timetable</button>
      </div>}
      {operationError && <p className="tt-feedback tt-feedback-error" role="alert">{operationError}</p>}
      {notice && <p className="tt-feedback" role="status">{notice}</p>}
      {preview && (
        <section className="tt-preview" aria-labelledby="tt-preview-title">
          <h2 id="tt-preview-title">2. Review preview · {sessionName}</h2>
          {preview.attempts!==undefined&&<p>{preview.attempts} scheduling attempt(s) · {preview.preservedLockedRows} locked rows preserved{preview.optimizationCost!=null?" · Quality cost "+preview.optimizationCost+" (lower is better)":""}</p>}
          <p role="status">{preview.isValid
            ? `Ready to save. ${preview.totalGenerated} new timetable rows.`
            : `Review required. ${preview.missingAssignments.length} incomplete assignments and ${preview.totalConflicts} conflicts.`}</p>
          {!preview.isValid && <div className="tt-feedback tt-feedback-error" role="status">
            Saving is blocked until all required lectures are scheduled and conflicts are resolved. Your saved timetable has not changed.
            {preview.diagnostics && <p>{preview.diagnostics.missingPeriods} required lectures remain. {preview.diagnostics.solverMessage}</p>}
          </div>}
          {!!preview.diagnostics?.teacherShortages?.length && <div className="tt-preview-issues">
            <h3>Teacher capacity problems</h3>
            <ul>{preview.diagnostics.teacherShortages.map(t=><li key={t.teacherId}><strong>{t.teacherName}</strong>: needs {t.required}, can teach at most {t.capacity} weekly periods ({t.shortfall} short). Reassign at least {t.shortfall} periods or review availability.</li>)}</ul>
          </div>}
          {preview.missingAssignments.length > 0 && <ul className="tt-preview-issues">
            {(preview.diagnostics?.issues || preview.missingAssignments).map(item => <li key={item.sectionSubjectId}>
              <strong>{item.sectionCode} · {item.subjectName}</strong> · {item.scheduledHours} of {item.requiredHours} periods.
              {item.teacherName && <div>Teacher: {item.teacherName}</div>}
              <div>{item.reason}</div>
              {!!item.blockers?.length && <div>Most frequent blocked periods: {item.blockers.map(b=>b.type+" ("+b.periods+")").join(", ")}.</div>}
              {item.action && <div><strong>How to fix:</strong> {item.action}</div>}
            </li>)}
          </ul>}
          {preview.conflicts.length > 0 && <ul className="tt-preview-issues">
            {preview.conflicts.map((item, index) => <li key={index}>
              <strong>{item.type}</strong> · {item.sectionCode || item.teacherName || "Timetable"}. {item.message}
            </li>)}
          </ul>}
          {preview.entries.length > 0 && <details>
            <summary>Review {preview.entries.length} proposed rows</summary>
            <div className="tt-table-wrapper tt-preview-table">
              <table>
                <thead><tr><th>Section</th><th>Subject</th><th>Teacher</th><th>Day</th><th>Time</th><th>Room</th></tr></thead>
                <tbody>{preview.entries.map(entry => <tr key={`${entry.SectionSubjectId}-${entry.TimeSlotId}`}>
                  <td>{entry.SectionCode}</td><td>{entry.SubjectName}</td><td>{entry.TeacherName}</td>
                  <td>{DAYS[entry.DayOfWeek]}</td><td>{formatTime(entry.StartTime)}</td><td>{entry.RoomNumber}</td>
                </tr>)}</tbody>
              </table>
            </div>
          </details>}
          <button type="button" className="tt-generate-btn" onClick={handleApply} disabled={busy || !preview.isValid}>
            Save Timetable
          </button>
        </section>
      )}

      <details className="tt-generator-card tt-advanced" aria-label="Timetable versions"><summary>3. Publishing, backups and advanced actions</summary>
        <div className="tt-generator-top">
          <div>
            <span className="tt-card-kicker">Version Control</span>
            <h2>Draft &amp; Published Timetable</h2>
            <p>Keep a saved copy before editing or publish a validated schedule for staff.</p>
          </div>
          <span className="tt-ready-pill">
            {versions.find(item => item.Status === "Published")
              ? "Published"
              : "Not published"}
          </span>
        </div>
        <div className="tt-generator-controls">
          <button type="button" className="tt-soft-btn" onClick={() => saveVersion(false)}
            disabled={!selectedSession || !entries.length || busy || sessionLoading}>Save Draft Snapshot</button>
          <button type="button" className="tt-generate-btn" onClick={() => saveVersion(true)}
            disabled={!selectedSession || !entries.length || busy || sessionLoading}>Publish Timetable</button>
          <label className="tt-field">
            <span>Restore an earlier snapshot</span>
            <select value={selectedVersionId} onChange={event => setSelectedVersionId(event.target.value)}
              disabled={!selectedSession || busy || !versions.length}>
              <option value="">Select version</option>
              {versions.map(item => (
                <option key={item.VersionId} value={item.VersionId}>
                  {item.Label || item.Status+" snapshot"} · {item.EntryCount} entries{item.CreatedAtUtc ? " · "+new Date(item.CreatedAtUtc).toLocaleString() : ""}
                </option>
              ))}
            </select>
          </label>
          <button type="button" className="tt-soft-btn" onClick={restoreVersion}
            disabled={!selectedVersionId || busy || sessionLoading || entries.some(row=>row.IsLocked)}>Restore Version</button>
        </div>
        {versionError && <p className="tt-feedback tt-feedback-error" role="alert">{versionError}</p>}
        <button type="button" className="tt-soft-btn" onClick={loadAudit} disabled={!selectedSession||busy}>View recent audit history</button>
        <button type="button" className="tt-soft-btn" onClick={loadEmailReport} disabled={!selectedSession||busy}>Publication email</button>
        {emailReport?.session===String(selectedSession)&&<div className="panel" style={{marginTop:12}}><h3>Publication email notifications</h3>
          {!emailReport.configured&&<p>Email sending is not configured. In-app notices are available.</p>}
          {!emailReport.version?<p>Publish a validated timetable first.</p>:<><p>Published timetable for {emailReport.version.SessionName}. Each message is sent only after your confirmation.</p>
          <div className="tt-table-wrapper"><table><thead><tr><th>Teacher</th><th>Email availability</th><th>Status</th><th>Action</th></tr></thead><tbody>{emailReport.recipients.map(r=><tr key={r.TeacherId}><td>{r.TeacherName}</td><td>{r.HasEmail?"Available":"Missing"}</td><td>{r.Status}</td><td><button type="button" className="tt-soft-btn" disabled={busy||!emailReport.configured||!r.HasEmail||!["Not sent","Failed"].includes(r.Status)} onClick={()=>sendEmail(r)}>Send notice</button></td></tr>)}</tbody></table></div></>}
        </div>}
        {auditError&&<p role="alert">{auditError}</p>}
        {auditRows?.session===String(selectedSession)&&<div className="tt-table-wrapper"><table><thead><tr><th>Change</th><th>Entry</th><th>Editor</th><th>Date/time</th></tr></thead><tbody>{auditRows.history.map(row=><tr key={row.AuditId}><td>{row.ChangeType}</td><td>{row.NewValue?.SectionCode || row.OldValue?.SectionCode || "Lecture change"}</td><td>{row.ActorUsername||"Database / unknown"}</td><td>{new Date(row.ChangedAtUtc).toLocaleString()}</td></tr>)}</tbody></table></div>}
      <div className="tt-danger-area"><strong>Danger zone</strong><p>Clearing the working timetable keeps a recovery draft. Locked lessons must be unlocked first.</p>          <button

            type="button"

            className="tt-delete-all-btn"

            onClick={handleDeleteAll}

            disabled={busy || entries.length === 0 || entries.some(row=>row.IsLocked)}

          >

            {entries.some(row=>row.IsLocked)?"Unlock lessons to clear":"Clear Timetable"}

          </button></div></details>

      {showForm && (

        <div className="tt-form-card">

          <div className="tt-form-header">

            <div>

              <span className="tt-card-kicker">Manual Scheduling</span>

              <h2>{editingId ? "Edit Timetable Entry" : "Add Timetable Entry"}</h2>
              {editingShared && <p>Changes apply to every section in this shared lecture.</p>}

            </div>



            <button type="button" className="tt-close-btn" aria-label="Close manual entry form" onClick={resetForm}>

              ×

            </button>

          </div>



          <form onSubmit={handleSubmit}>

            <div className="tt-form-grid">

              <div className="tt-field">

                <label htmlFor="tt-SectionSubjectId">Section Subject *</label>



                <select

                  id="tt-SectionSubjectId"
                  name="SectionSubjectId"
                  disabled={editingShared}
                  required

                  value={formData.SectionSubjectId}

                  onChange={handleChange}

                >

                  <option value="">Select Section / Subject</option>

                  {availableMappings.map((mapping) => (

                    <option

                      key={mapping.SectionSubjectId}

                      value={mapping.SectionSubjectId}

                    >

                      {mapping.SectionCode || mapping.SectionName}

                      {" — "}

                      {mapping.SubjectCode}

                      {" — "}

                      {mapping.SubjectName}

                      {" / "}

                      {mapping.TeacherName}

                    </option>

                  ))}

                </select>

              </div>



              <div className="tt-field">

                <label htmlFor="tt-RoomId">Room *</label>



                <select

                  id="tt-RoomId"
                  name="RoomId"
                  required

                  value={formData.RoomId}

                  onChange={handleChange}

                >

                  <option value="">Select Room</option>

                  {availableRooms.map((room) => (

                    <option key={room.RoomId} value={room.RoomId}>

                      {room.RoomNumber}

                      {room.RoomName ? ` — ${room.RoomName}` : ""}

                      {` — Capacity ${room.Capacity}`}

                    </option>

                  ))}

                </select>

              </div>



              <div className="tt-field">

                <label htmlFor="tt-TimeSlotId">Time Slot *</label>



                <select

                  id="tt-TimeSlotId"
                  name="TimeSlotId"
                  required

                  value={formData.TimeSlotId}

                  onChange={handleChange}

                >

                  <option value="">Select Time Slot</option>



                  {timeSlots

                    .filter(isTeachingSlot)

                    .sort(

                      (a, b) =>

                        Number(a.DayOfWeek) - Number(b.DayOfWeek) ||

                        String(a.StartTime || "").localeCompare(String(b.StartTime || ""))

                    )

                    .map((slot) => (

                      <option key={slot.TimeSlotId} value={slot.TimeSlotId}>

                        {DAYS[slot.DayOfWeek]}

                        {" — "}

                        {formatTime(slot.StartTime)}

                        {" to "}

                        {formatTime(slot.EndTime)}

                      </option>

                    ))}

                </select>

              </div>



              <div className="tt-field">

                <label htmlFor="tt-ClassType">Class Type *</label>



                <select

                  id="tt-ClassType"
                  name="ClassType"
                  disabled={editingShared}

                  value={formData.ClassType}

                  onChange={handleChange}

                >

                  <option value="Regular">Regular</option>

                  <option value="Practical">Practical</option>

                  <option value="Common" disabled={!!editingId && !editingShared}>Shared lecture</option>

                </select>

              </div>



              <div className="tt-field tt-notes">

                <label htmlFor="tt-Notes">Notes</label>

                <textarea

                  id="tt-Notes"
                  name="Notes"

                  maxLength={500}

                  value={formData.Notes}

                  onChange={handleChange}

                  placeholder="Optional notes..."

                />

              </div>

            </div>



            <div className="tt-form-actions">

              <button type="button" className="tt-cancel-btn" onClick={resetForm}>

                Cancel

              </button>



              <button type="submit" className="tt-save-btn" disabled={busy}>

                {saving ? "Saving..." : editingId ? "Update Entry" : "Save Entry"}

              </button>

            </div>

          </form>

        </div>

      )}





      <div className="tt-view-card">

        <div className="tt-view-tabs">

          <button

            type="button"

            className={viewMode === "list" ? "active" : ""}

            onClick={() => setViewMode("list")}

          >

            ☷ List View

          </button>



          <button

            type="button"

            className={viewMode === "class" ? "active" : ""}

            onClick={() => setViewMode("class")}

          >

            🏫 Class Wise

          </button>



          <button

            type="button"

            className={viewMode === "teacher" ? "active" : ""}

            onClick={() => setViewMode("teacher")}

          >

            👨‍🏫 Teacher Wise

          </button>

        </div>



        {viewMode !== "list" && (

          <button

            type="button"

            className="tt-print-btn"

            onClick={() => window.print()}

            disabled={entries.length === 0}

          >

            🖨 Print / Save PDF

          </button>

        )}

      </div>





      {viewMode === "list" && !baseError && !sessionError && (

        <>

          <div className="tt-toolbar">

            <div className="tt-search-wrap">

              <span>⌕</span>

              <input

                type="text"

                value={search}

                onChange={event=>{setSearch(event.target.value);setListPage(1);}}

                aria-label="Search timetable entries"
                placeholder="Search section, subject, teacher or room..."

              />

            </div>



            <select aria-label="Filter by day" value={dayFilter} onChange={event=>{setDayFilter(event.target.value);setListPage(1);}}>

              <option value="">All Days</option>

              {Object.entries(DAYS).map(([id, name]) => (

                <option key={id} value={id}>

                  {name}

                </option>

              ))}

            </select>



            <span className="tt-entry-count">

              Entries: <strong>{filteredEntries.length}</strong>

            </span>

          </div>



          <div className="tt-table-card">

            {loading || sessionLoading ? (

              <div className="tt-message" role="status">

                <div className="tt-loader" />

                Loading timetable...

              </div>

            ) : !selectedSession ? (
              <div className="tt-message"><h3>Select an academic session</h3>
                {!sessionOptions.length && <p><Link to="/sections">Create a session in Sections</Link> to begin.</p>}
              </div>
            ) : filteredEntries.length === 0 ? (

              <div className="tt-message">

                <div className="tt-empty-icon">📅</div>

                <h3>{entries.length ? "No entries match your filters" : "No Timetable Entries"}</h3>

                <p>{entries.length ? "Try another search or day." : "Preview a timetable or add an entry manually."}</p>

              </div>

            ) : (

              <div className="tt-table-wrapper">

                <table>

                  <thead>

                    <tr>

                      <th>Day</th>

                      <th>Time</th>

                      <th>Section</th>

                      <th>Subject</th>

                      <th>Teacher</th>

                      <th>Room</th>

                      <th>Type</th>

                      <th>Actions</th>

                    </tr>

                  </thead>



                  <tbody>

                    {visibleEntries.map((entry) => (

                      <tr key={entry.TimetableEntryId}>

                        <td>

                          <strong>{DAYS[entry.DayOfWeek]}</strong>

                        </td>



                        <td className="tt-time-cell">

                          {formatTime(entry.StartTime)} — {formatTime(entry.EndTime)}

                        </td>



                        <td>

                          <span className="tt-section-pill">

                            {entry.SectionCode || entry.SectionName}

                          </span>

                        </td>



                        <td>

                          <strong>{entry.SubjectCode}</strong>

                          <div className="tt-secondary">{entry.SubjectName}</div>

                        </td>



                        <td>{entry.TeacherName}</td>



                        <td>

                          <strong>{entry.RoomNumber}</strong>

                          {entry.RoomName && (

                            <div className="tt-secondary">{entry.RoomName}</div>

                          )}

                        </td>



                        <td>

                          <span

                            className={

                              entry.ClassType === "Common"

                                ? "tt-type common"

                                : entry.ClassType === "Practical"

                                  ? "tt-type practical"

                                  : "tt-type"

                            }

                          >

                            {entry.ClassType}

                          </span>

                        </td>



                        <td>

                          <div className="tt-actions">
                            <button type="button" className="tt-soft-btn tt-lock-btn" aria-pressed={Boolean(entry.IsLocked)} onClick={()=>toggleLectureLock(entry)} disabled={busy}>{entry.IsLocked?"Unlock":"Lock"}</button>

                            <button

                              type="button"

                              className="tt-edit-btn"

                              onClick={() => handleEdit(entry)} disabled={busy || entry.IsLocked}

                            >

                              Edit

                            </button>



                            <button

                              type="button"

                              className="tt-delete-btn"

                              onClick={() => handleDeleteEntry(entry)} disabled={busy || entry.IsLocked}

                            >

                              Delete

                            </button>

                          </div>

                        </td>

                      </tr>

                    ))}

                  </tbody>

                </table>

              </div>

            )}

            {filteredEntries.length>0&&<div className="tt-pagination" aria-label="Timetable pagination"><span>Showing {(currentPage-1)*pageSize+1}–{Math.min(currentPage*pageSize,filteredEntries.length)} of {filteredEntries.length} lectures</span><div><button type="button" className="tt-soft-btn" onClick={()=>setListPage(currentPage-1)} disabled={currentPage===1}>Previous</button><span>Page {currentPage} of {pageCount}</span><button type="button" className="tt-soft-btn" onClick={()=>setListPage(currentPage+1)} disabled={currentPage===pageCount}>Next</button></div></div>}
          </div>

        </>

      )}





      {viewMode !== "list" && (

        <div className="tt-report-toolbar">

          <div className="tt-search-wrap">

            <span>⌕</span>

            <input

              type="text"

              value={reportSearch}

              onChange={(event) => setReportSearch(event.target.value)}

              placeholder={

                viewMode === "class"

                  ? "Search class, program, campus..."

                  : "Search teacher or subject..."

              }

            />

          </div>



          {viewMode === "class" && !baseError && !sessionError && (

            <>

              <select

                aria-label="Filter by campus" value={campusFilter}

                onChange={(event) => setCampusFilter(event.target.value)}

              >

                <option value="">All Campuses</option>

                {campusOptions.map((campus) => (

                  <option key={campus} value={campus}>

                    {campus}

                  </option>

                ))}

              </select>



              <select

                aria-label="Filter by class year" value={yearFilter}

                onChange={(event) => setYearFilter(event.target.value)}

              >

                <option value="">All Class Years</option>

                {yearOptions.map((year) => (

                  <option key={year} value={year}>

                    {year}

                  </option>

                ))}

              </select>

            </>

          )}



          {viewMode === "class" && (
            <button
              type="button"
              className={
                editTimetableMode
                  ? "tt-editor-toggle active"
                  : "tt-editor-toggle"
              }
              onClick={() => {
                setEditTimetableMode((previous) => !previous);
                setMoveMessage(null);
                setDraggedEntryId(null);
                setDropTarget(null);
              }}
            >
              {editTimetableMode ? "✓ Finish Editing" : "✏ Edit Timetable"}
            </button>
          )}

          <div className="tt-report-hint">

            {viewMode === "class"

              ? `${filteredReportSections.length} classes`

              : `${teacherReportRows.length} teachers`}

          </div>

        </div>

      )}





      {viewMode === "class" && editTimetableMode && (
        <section className="tt-dnd-editor">
          <div className="tt-dnd-editor-head">
            <div>
              <span className="tt-card-kicker">Interactive Editor</span>
              <h2>Drag & Drop Timetable Editor</h2>
              <p>
                Lecture card ko same class ki kisi doosri period cell mein drag karein.
                Drop save hone se pehle backend conflict validation automatically chalegi.
              </p>
            </div>

            <div className="tt-editor-day-picker">
              <label htmlFor="tt-editor-day">Editing Day</label>
              <select
                id="tt-editor-day"
                value={editorDay}
                onChange={(event) => {
                  setEditorDay(Number(event.target.value));
                  setDraggedEntryId(null);
                  setDropTarget(null);
                  setMoveMessage(null);
                }}
              >
                {activeDays.map((day) => (
                  <option key={day} value={day}>
                    {DAYS[day]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {moveMessage && (
            <div
              className={
                moveMessage.type === "success"
                  ? "tt-move-message success"
                  : "tt-move-message error"
              }
            >
              {moveMessage.type === "success" ? "✓ " : "⚠ "}
              {moveMessage.text}
            </div>
          )}

          {movingEntry && (
            <div className="tt-moving-status">
              <span className="tt-loader" />
              Checking conflicts and saving move...
            </div>
          )}

          <div className="tt-editor-scroll">
            <table className="tt-editor-table">
              <thead>
                <tr>
                  <th className="tt-editor-class-head">CLASS</th>
                  {breaksByDay.get(editorDay)?.has(0)&&<th className="tt-editor-break-head">BREAK<small>{getBreakTime(0,editorDay)}</small></th>}
                  {periodIndexes.map((period) => (
                    <Fragment key={`editor-head-${period}`}>
                      <th>
                        <strong>Period {period}</strong>
                        <small>{getTimeForPeriod(period, editorDay)}</small>
                      </th>
                      {breaksByDay.get(editorDay)?.has(period) && (
                        <th className="tt-editor-break-head">BREAK<small>{getBreakTime(period,editorDay)}</small></th>
                      )}
                    </Fragment>
                  ))}
                </tr>
              </thead>

              <tbody>
                {filteredReportSections.map((section) => (
                  <tr key={`editor-${section.SectionId}`}>
                    <th className="tt-editor-class-cell">
                      <strong>{section.SectionCode || section.SectionName}</strong>
                      {section.ProgramName && <small>{section.ProgramName}</small>}
                      {section.DefaultRoomNumber && (
                        <span>Room {section.DefaultRoomNumber}</span>
                      )}
                    </th>

                    {breaksByDay.get(editorDay)?.has(0)&&breakCell("tt-editor-break-cell","leading-break")}
                    {periodIndexes.map((period) => {
                      const entry = getEntryForEditorCell(
                        section.SectionId,
                        editorDay,
                        period
                      );

                      const isTarget =
                        dropTarget &&
                        Number(dropTarget.sectionId) === Number(section.SectionId) &&
                        Number(dropTarget.period) === Number(period);

                      return (
                        <Fragment key={`editor-cell-${section.SectionId}-${period}`}>
                          <td
                            className={[
                              "tt-drop-cell",
                              isTarget ? "drag-over" : "",
                              entry ? "occupied" : "empty"
                            ]
                              .filter(Boolean)
                              .join(" ")}
                            onDragOver={(event) =>
                              handleDragOver(event, section.SectionId, period)
                            }
                            onDragLeave={handleDragLeave}
                            onDrop={(event) =>
                              handleDrop(event, section.SectionId, period)
                            }
                          >
                            {entry ? (
                              <div
                                className={[
                                  "tt-drag-card",
                                  Number(draggedEntryId) === Number(entry.TimetableEntryId)
                                    ? "dragging"
                                    : "",
                                  entry.ClassType === "Common" ? "common" : ""
                                ]
                                  .filter(Boolean)
                                  .join(" ")}
                                draggable={!busy&&!entry.IsLocked}
                                onDragStart={(event) => handleDragStart(event, entry)}
                                onDragEnd={handleDragEnd}
                                title={
                                  entry.ClassType === "Common"
                                    ? "Move this shared lecture for all sections"
                                    : "Drag this lecture to another period"
                                }
                              >
                                <span className="tt-drag-handle">
                                  {entry.ClassType === "Common" ? "🔗" : "⠿"}
                                </span>
                                <strong>{entry.SubjectName || entry.SubjectCode}</strong>
                                <small>{entry.TeacherName}</small>
                                {entry.RoomNumber && <em>{entry.RoomNumber}</em>}
                              </div>
                            ) : (
                              <span className="tt-drop-placeholder">Drop here</span>
                            )}
                          </td>

                          {breaksByDay.get(editorDay)?.has(period) && (
                            <td className="tt-editor-break-cell">
                              B<br />R<br />E<br />A<br />K
                            </td>
                          )}
                        </Fragment>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="tt-editor-note">
            <strong>Conflict protection:</strong>{" "}
            Teacher, section, room, capacity aur backend timetable rules har drop par validate honge.
            Conflict aaye to database aur original timetable unchanged rahega.
          </div>
        </section>
      )}


      {viewMode === "class" && (

        <div className="tt-print-root">

          {sessionLoading ? (

            <div className="tt-message">Loading class-wise timetable...</div>

          ) : entries.length === 0 ? (

            <div className="tt-message">

              <div className="tt-empty-icon">🏫</div>

              <h3>Class-wise report is empty</h3>

              <p>Generate a timetable first.</p>

            </div>

          ) : classReportGroups.length === 0 ? (

            <div className="tt-message">

              No classes match the selected report filters.

            </div>

          ) : (

            classReportGroups.map((group) => (

              <section className="tt-report-sheet" key={group.key}>

                <div className="tt-report-heading">

                  <div className="tt-report-logo">FC</div>



                  <div>

                    <h2>{COLLEGE_NAME}</h2>

                    <h3>

                      TIME TABLE FOR {String(group.year).toUpperCase()}

                      {" — "}

                      {String(group.campus).toUpperCase()}

                    </h3>

                    <p>{sessionName}</p>

                  </div>

                </div>



                <div className="tt-report-table-wrap">

                  <table className="tt-report-table tt-class-report-table">

                    <thead>

                      <tr>

                        <th className="tt-report-label-col">LEC</th>

                        {renderPeriodHeaders()}

                      </tr>



                      {timingGroups.map(group=><tr key={group.day}><th className="tt-report-label-col">{timingLabel(group)}</th>{renderTimeHeaders("day-"+group.day,group.day)}</tr>)}
                    </thead>



                    <tbody>

                      {group.sections.map((section) => (

                        <tr key={section.SectionId}>

                          <th className="tt-class-name-cell">

                            <strong>{section.SectionCode || section.SectionName}</strong>



                            {section.ProgramName && (

                              <small>{section.ProgramName}</small>

                            )}



                            {section.DefaultRoomNumber && (

                              <span>Room {section.DefaultRoomNumber}</span>

                            )}

                          </th>



                          {breakPositions.has(0)&&breakCell("tt-report-break-cell","leading-break")}
                          {periodIndexes.map((period) => {

                            const cellGroups = getClassCellGroups(

                              section.SectionId,

                              period

                            );



                            return (

                              <Fragment

                                key={`class-period-${section.SectionId}-${period}`}

                              >

                                <td className="tt-report-content-cell">

                                  {cellGroups.length === 0 ? (

                                    <span className="tt-report-dash">—</span>

                                  ) : (

                                    cellGroups.map((item) => (

                                      <div className="tt-cell-block" key={item.key}>

                                        <span className="tt-cell-days">

                                          {compactDays(item.days)}

                                        </span>



                                        <strong>

                                          {item.subjectName || item.subjectCode}

                                        </strong>



                                        {item.parallel&&<small style={{color:"#1958e6",fontWeight:700}}>Parallel elective</small>}
                                        <small>{item.teacherName}</small>



                                        {item.roomNumber && (

                                          <em>

                                            {item.roomNumber}

                                            {item.classType === "Common"

                                              ? " • Common"

                                              : ""}

                                          </em>

                                        )}

                                      </div>

                                    ))

                                  )}

                                </td>



                                {breakPositions.has(period) && (

                                  <td className="tt-report-break-cell">

                                    <span>

                                      B<br />R<br />E<br />A<br />K

                                    </span>

                                  </td>

                                )}

                              </Fragment>

                            );

                          })}

                        </tr>

                      ))}

                    </tbody>

                  </table>

                </div>



                <div className="tt-report-footer">

                  <span>Generated from College Timetable Management System</span>

                  <strong>PRINCIPAL: ____________________</strong>

                </div>

              </section>

            ))

          )}

        </div>

      )}





      {viewMode === "teacher" && !baseError && !sessionError && (

        <div className="tt-print-root">

          {sessionLoading ? (

            <div className="tt-message">Loading teacher-wise timetable...</div>

          ) : entries.length === 0 ? (

            <div className="tt-message">

              <div className="tt-empty-icon">👨‍🏫</div>

              <h3>Teacher-wise report is empty</h3>

              <p>Generate a timetable first.</p>

            </div>

          ) : (

            <section className="tt-report-sheet">

              <div className="tt-report-heading">

                <div className="tt-report-logo">FC</div>



                <div>

                  <h2>{COLLEGE_NAME}</h2>

                  <h3>TEACHER WISE TIMETABLE</h3>

                  <p>{sessionName}</p>

                </div>

              </div>



              <div className="tt-report-table-wrap">

                <table className="tt-report-table tt-teacher-report-table">

                  <thead>

                    <tr>

                      <th rowSpan={1+timingGroups.length}>SR.</th>

                      <th rowSpan={1+timingGroups.length}>TEACHER NAME</th>

                      <th rowSpan={1+timingGroups.length}>SUBJECT</th>

                      {renderPeriodHeaders()}

                      <th rowSpan={1+timingGroups.length}>

                        TOTAL

                        <br />

                        LECTURE

                        <br />

                        SLOTS

                      </th>

                    </tr>



                    {timingGroups.map(group=><tr key={group.day}>{renderTimeHeaders("teacher-"+group.day,group.day)}</tr>)}
                  </thead>



                  <tbody>

                    {teacherReportRows.map((teacher, index) => (

                      <tr key={teacher.teacherId}>

                        <td className="tt-teacher-sr">{index + 1}</td>



                        <th className="tt-teacher-name">

                          {teacher.teacherName}

                        </th>



                        <td className="tt-teacher-subjects">

                          {teacher.subjectText}

                        </td>



                        {breakPositions.has(0)&&breakCell("tt-report-break-cell","leading-break")}
                        {periodIndexes.map((period) => {

                          const cellGroups = getTeacherCellGroups(

                            teacher.teacherId,

                            period

                          );



                          return (

                            <Fragment

                              key={`teacher-period-${teacher.teacherId}-${period}`}

                            >

                              <td className="tt-report-content-cell tt-teacher-period-cell">

                                {cellGroups.length === 0 ? (

                                  <span className="tt-report-dash">—</span>

                                ) : (

                                  cellGroups.map((item) => (

                                    <div className="tt-cell-block tt-teacher-cell-block" key={item.key}>

                                      <span className="tt-cell-days">

                                        {compactDays(item.days)}

                                      </span>



                                      <strong>

                                        {item.sectionList.join(" + ")}

                                      </strong>



                                      <small>

                                        {item.subjectName || item.subjectCode}

                                      </small>



                                      {item.roomNumber && (

                                        <em>

                                          {item.roomNumber}

                                          {item.classType === "Common"

                                            ? " • Common"

                                            : ""}

                                        </em>

                                      )}

                                    </div>

                                  ))

                                )}

                              </td>



                              {breakPositions.has(period) && (

                                <td className="tt-report-break-cell">

                                  <span>

                                    B<br />R<br />E<br />A<br />K

                                  </span>

                                </td>

                              )}

                            </Fragment>

                          );

                        })}



                        <td className="tt-teacher-total">

                          <strong>{teacher.weeklyLectures}</strong>

                          <small>{teacher.totalPeriods} period positions</small>

                        </td>

                      </tr>

                    ))}

                  </tbody>

                </table>

              </div>



              <div className="tt-report-footer">

                <span>

                  Common Teaching Group rows are combined as one physical lecture.

                </span>

                <strong>PRINCIPAL: ____________________</strong>

              </div>

            </section>

          )}

        </div>

      )}



    </div>

  );

}



export default Timetable;
