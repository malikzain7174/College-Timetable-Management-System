import { notify } from "../services/notifications";
import {
    useCallback,
    useEffect,
    useMemo,
    useState
} from "react";

import {
    useNavigate
} from "react-router-dom";

import {
    getSectionLookups
} from "../services/sectionService";

import {
    getAllConflicts,
    getConflictSummary,
    validateTimetable
} from "../services/conflictService";

import "./Conflicts.css";


const DAYS = {
    1: "Monday",
    2: "Tuesday",
    3: "Wednesday",
    4: "Thursday",
    5: "Friday",
    6: "Saturday",
    7: "Sunday"
};


// ============================================================
// DEFAULT SUMMARY
// ============================================================

const DEFAULT_SUMMARY = {
    totalConflicts: 0,
    teacherConflicts: 0,
    roomConflicts: 0,
    sectionConflicts: 0,
    roomCapacityConflicts: 0,
    teacherDailyLoadConflicts: 0,
    highSeverity: 0,
    mediumSeverity: 0,
    status: "empty",
    missingAssignments: [],
    isValid: false
};


// ============================================================
// NORMALIZE SUMMARY
// ============================================================

const normalizeSummary = (
    summaryData
) => {

    return {

        totalConflicts:
            Number(
                summaryData?.totalConflicts
            ) || 0,

        teacherConflicts:
            Number(
                summaryData?.teacherConflicts
            ) || 0,

        roomConflicts:
            Number(
                summaryData?.roomConflicts
            ) || 0,

        sectionConflicts:
            Number(
                summaryData?.sectionConflicts
            ) || 0,

        roomCapacityConflicts:
            Number(
                summaryData
                    ?.roomCapacityConflicts
            ) || 0,

        teacherDailyLoadConflicts:
            Number(
                summaryData
                    ?.teacherDailyLoadConflicts
            ) || 0,

        highSeverity:
            Number(
                summaryData?.highSeverity
            ) || 0,

        mediumSeverity:
            Number(
                summaryData?.mediumSeverity
            ) || 0,

        status: summaryData?.status || "empty",
        missingAssignments: summaryData?.missingAssignments || [],
        isValid:
            summaryData?.isValid === true
    };
};


// ============================================================
// COMPONENT
// ============================================================

function Conflicts() {

    const navigate =
        useNavigate();


    // ========================================================
    // STATE
    // ========================================================

    const [
        conflicts,
        setConflicts
    ] = useState([]);


    const [
        summary,
        setSummary
    ] = useState(
        DEFAULT_SUMMARY
    );


    const [
        sessionOptions,
        setSessionOptions
    ] = useState([]);


    const [
        selectedSession,
        setSelectedSession
    ] = useState("");


    const [
        typeFilter,
        setTypeFilter
    ] = useState("");


    const [
        severityFilter,
        setSeverityFilter
    ] = useState("");


    const [
        search,
        setSearch
    ] = useState("");


    const [
        loading,
        setLoading
    ] = useState(true);


    const [
        validating,
        setValidating
    ] = useState(false);


    const [
        lastValidated,
        setLastValidated
    ] = useState(null);


    // ========================================================
    // SESSION OPTIONS
    // ========================================================

    useEffect(() => {
        let cancelled = false;
        getSectionLookups().then(({ academicSessions = [] }) => {
            if (cancelled) return;
            setSessionOptions(academicSessions);
            const current = academicSessions.find(item => item.IsCurrent) || academicSessions[0];
            if (current) setSelectedSession(String(current.AcademicSessionId));
            else setLoading(false);
        }).catch(error => {
            if (!cancelled) {
                setLoading(false);
                notify(error.response?.data?.message || "Failed to load academic sessions.");
            }
        });
        return () => { cancelled = true; };
    }, []);

    // ========================================================
    // AUTO LOAD CONFLICTS
    //
    // IMPORTANT:
    // We do NOT call loadConflicts() here because that
    // function synchronously changes loading state.
    //
    // This effect performs API calls directly and only
    // updates state after the awaited external operation.
    // ========================================================

    useEffect(() => {

        if (!selectedSession) {
            return undefined;
        }


        let cancelled = false;


        const loadSessionConflicts =
            async () => {

                try {

                    const sessionId =
                        Number(
                            selectedSession
                        );


                    const [
                        conflictData,
                        summaryData
                    ] = await Promise.all([

                        getAllConflicts(
                            sessionId
                        ),

                        getConflictSummary(
                            sessionId
                        )
                    ]);


                    if (cancelled) {
                        return;
                    }


                    setConflicts(
                        Array.isArray(
                            conflictData
                        )
                            ? conflictData
                            : []
                    );


                    setSummary(
                        normalizeSummary(
                            summaryData
                        )
                    );


                } catch (error) {

                    if (cancelled) {
                        return;
                    }


                    console.error(
                        "Load conflicts error:",
                        error
                    );


                    setConflicts([]);


                    setSummary(
                        DEFAULT_SUMMARY
                    );


                    notify(
                        error.response
                            ?.data
                            ?.message ||
                        error.response
                            ?.data
                            ?.error ||
                        "Failed to load conflicts."
                    );


                } finally {

                    if (!cancelled) {

                        setLoading(false);
                    }
                }
            };


        loadSessionConflicts();


        return () => {

            cancelled = true;
        };

    }, [selectedSession]);


    // ========================================================
    // MANUAL REFRESH
    //
    // This function is called by button/event handlers,
    // so setLoading(true) is safe here.
    // ========================================================

    const loadConflicts =
        useCallback(async () => {

            if (!selectedSession) {
                return;
            }


            try {

                setLoading(true);


                const sessionId =
                    Number(
                        selectedSession
                    );


                const [
                    conflictData,
                    summaryData
                ] = await Promise.all([

                    getAllConflicts(
                        sessionId
                    ),

                    getConflictSummary(
                        sessionId
                    )
                ]);


                setConflicts(
                    Array.isArray(
                        conflictData
                    )
                        ? conflictData
                        : []
                );


                setSummary(
                    normalizeSummary(
                        summaryData
                    )
                );


            } catch (error) {

                console.error(
                    "Refresh conflicts error:",
                    error
                );


                notify(
                    error.response
                        ?.data
                        ?.message ||
                    error.response
                        ?.data
                        ?.error ||
                    "Failed to refresh conflicts."
                );


            } finally {

                setLoading(false);
            }

        }, [selectedSession]);


    // ========================================================
    // SESSION CHANGE
    // ========================================================

    const handleSessionChange =
        event => {

            const value =
                event.target.value;


            setLoading(true);

            setLastValidated(null);

            setTypeFilter("");

            setSeverityFilter("");

            setSearch("");

            setSelectedSession(
                value
            );
        };


    // ========================================================
    // VALIDATE TIMETABLE
    // ========================================================

    const handleValidate =
        async () => {

            if (!selectedSession) {
                return;
            }


            try {

                setValidating(true);


                const result =
                    await validateTimetable(
                        Number(
                            selectedSession
                        )
                    );


                setLastValidated(
                    result
                );


                await loadConflicts();


            } catch (error) {

                console.error(
                    "Validation error:",
                    error
                );


                notify(
                    error.response
                        ?.data
                        ?.message ||
                    error.response
                        ?.data
                        ?.error ||
                    "Failed to validate timetable."
                );


            } finally {

                setValidating(false);
            }
        };


    // ========================================================
    // CONFLICT TYPES
    // ========================================================

    const conflictTypes =
        useMemo(() => {

            return [
                ...new Set(
                    conflicts
                        .map(
                            item =>
                                item.type
                        )
                        .filter(Boolean)
                )
            ];

        }, [conflicts]);


    // ========================================================
    // FILTERED CONFLICTS
    // ========================================================

    const filteredConflicts =
        useMemo(() => {

            const text =
                search
                    .trim()
                    .toLowerCase();


            return conflicts.filter(
                conflict => {

                    // ------------------------------------------
                    // TYPE FILTER
                    // ------------------------------------------

                    if (
                        typeFilter &&
                        conflict.type !==
                            typeFilter
                    ) {

                        return false;
                    }


                    // ------------------------------------------
                    // SEVERITY FILTER
                    // ------------------------------------------

                    if (
                        severityFilter &&
                        conflict.severity !==
                            severityFilter
                    ) {

                        return false;
                    }


                    // ------------------------------------------
                    // NO SEARCH
                    // ------------------------------------------

                    if (!text) {

                        return true;
                    }


                    // ------------------------------------------
                    // SEARCH
                    // ------------------------------------------

                    const haystack =
                        [
                            conflict.type,
                            conflict.severity,
                            conflict.message,
                            conflict.teacherName,
                            conflict.roomName,
                            conflict.sectionCode,
                            conflict.subjectName,
                            conflict.teacherId,
                            conflict.roomId,
                            conflict.sectionId,
                            conflict.timeSlotId,
                            conflict.dayOfWeek
                        ]
                            .filter(
                                value =>
                                    value !==
                                        undefined &&
                                    value !==
                                        null
                            )
                            .join(" ")
                            .toLowerCase();


                    return haystack.includes(
                        text
                    );
                }
            );

        }, [
            conflicts,
            typeFilter,
            severityFilter,
            search
        ]);


    // ========================================================
    // RESOLVE
    // ========================================================

    const handleResolve =
        conflict => {

            const params =
                new URLSearchParams();


            if (selectedSession) {

                params.set(
                    "session",
                    selectedSession
                );
            }


            if (
                conflict.timetableEntryId
            ) {

                params.set(
                    "entryId",
                    String(
                        conflict
                            .timetableEntryId
                    )
                );
            }


            if (
                conflict.teacherId
            ) {

                params.set(
                    "teacherId",
                    String(
                        conflict.teacherId
                    )
                );
            }


            if (
                conflict.roomId
            ) {

                params.set(
                    "roomId",
                    String(
                        conflict.roomId
                    )
                );
            }


            if (
                conflict.sectionId
            ) {

                params.set(
                    "sectionId",
                    String(
                        conflict.sectionId
                    )
                );
            }


            if (
                conflict.timeSlotId
            ) {

                params.set(
                    "timeSlotId",
                    String(
                        conflict.timeSlotId
                    )
                );
            }


            navigate(
                `/timetable?${params.toString()}`
            );
        };


    // ========================================================
    // FORMAT TIME
    // ========================================================

    const formatTime =
        value => {

            if (!value) {

                return "-";
            }


            return String(value)
                .slice(
                    0,
                    5
                );
        };


    // ========================================================
    // GET DAY NAME
    // ========================================================

    const getDayName =
        dayOfWeek => {

            const dayNumber =
                Number(
                    dayOfWeek
                );


            return (
                DAYS[dayNumber] ||
                "-"
            );
        };


    // ========================================================
    // RESOURCE NAME
    // ========================================================

    const getResourceName =
        conflict => {

            if (
                conflict.teacherName
            ) {

                return conflict.teacherName;
            }


            if (
                conflict.roomName
            ) {

                return conflict.roomName;
            }


            if (
                conflict.sectionCode
            ) {

                return conflict.sectionCode;
            }


            if (
                conflict.subjectName
            ) {

                return conflict.subjectName;
            }


            return "-";
        };


    // ========================================================
    // NO SESSION
    // ========================================================

    const noSessions =
        !loading &&
        sessionOptions.length === 0;


    // ========================================================
    // UI
    // ========================================================

    return (

        <div className="conflicts-page">


            {/* ===============================================
                HEADER
            ================================================ */}

            <div className="conflicts-header">

                <div>

                    <h1>
                        Conflict Management
                    </h1>

                    <p>
                        Detect and resolve timetable
                        scheduling conflicts.
                    </p>

                </div>


                <div className="conflict-header-actions">

                    <button
                        type="button"
                        className="refresh-conflicts-btn"
                        onClick={
                            loadConflicts
                        }
                        disabled={
                            loading ||
                            !selectedSession
                        }
                    >

                        {loading
                            ? "Loading..."
                            : "↻ Refresh"
                        }

                    </button>


                    <button
                        type="button"
                        className="validate-btn"
                        onClick={
                            handleValidate
                        }
                        disabled={
                            validating ||
                            loading ||
                            !selectedSession
                        }
                    >

                        {validating
                            ? "Validating..."
                            : "✓ Validate Timetable"
                        }

                    </button>

                </div>

            </div>


            {/* ===============================================
                NO SESSION MESSAGE
            ================================================ */}

            {noSessions && (

                <div className="validation-status invalid">

                    <strong>
                        No Academic Session Found
                    </strong>

                    <span>
                        {" "}
                        Create an
                        AcademicSessionId first.
                    </span>

                </div>
            )}


            {/* ===============================================
                TOOLBAR
            ================================================ */}

            <div className="conflict-toolbar">


                {/* SESSION */}

                <div className="conflict-field">

                    <label htmlFor="conflicts-field-1">
                        Academic Session
                    </label>


                    <select id="conflicts-field-1"
                        value={
                            selectedSession
                        }
                        onChange={
                            handleSessionChange
                        }
                        disabled={
                            sessionOptions.length === 0 || validating
                        }
                    >

                        {sessionOptions.length === 0 && (

                            <option value="">
                                No Session Available
                            </option>
                        )}


                        {sessionOptions.map(session => (
                            <option key={session.AcademicSessionId} value={session.AcademicSessionId}>
                                {session.SessionName}
                            </option>
                        ))}
                    </select>

                </div>


                {/* TYPE */}

                <div className="conflict-field">

                    <label htmlFor="conflicts-field-2">
                        Conflict Type
                    </label>


                    <select id="conflicts-field-2"
                        value={
                            typeFilter
                        }
                        onChange={
                            event =>
                                setTypeFilter(
                                    event
                                        .target
                                        .value
                                )
                        }
                    >

                        <option value="">
                            All Types
                        </option>


                        {conflictTypes.map(
                            type => (

                                <option
                                    key={
                                        type
                                    }
                                    value={
                                        type
                                    }
                                >

                                    {type}

                                </option>
                            )
                        )}

                    </select>

                </div>


                {/* SEVERITY */}

                <div className="conflict-field">

                    <label htmlFor="conflicts-field-3">
                        Severity
                    </label>


                    <select id="conflicts-field-3"
                        value={
                            severityFilter
                        }
                        onChange={
                            event =>
                                setSeverityFilter(
                                    event
                                        .target
                                        .value
                                )
                        }
                    >

                        <option value="">
                            All Severities
                        </option>

                        <option value="HIGH">
                            High
                        </option>

                        <option value="MEDIUM">
                            Medium
                        </option>

                    </select>

                </div>


                {/* SEARCH */}

                <div
                    className="
                        conflict-field
                        conflict-search
                    "
                >

                    <label htmlFor="conflicts-field-4">
                        Search
                    </label>


                    <input id="conflicts-field-4"
                        type="text"
                        placeholder="Teacher, room, section..."
                        value={
                            search
                        }
                        onChange={
                            event =>
                                setSearch(
                                    event
                                        .target
                                        .value
                                )
                        }
                    />

                </div>

            </div>


            {/* ===============================================
                SUMMARY CARDS
            ================================================ */}

            <div className="conflict-summary-grid">


                {/* TOTAL */}

                <div className="conflict-stat-card">

                    <span>
                        Total Conflicts
                    </span>

                    <strong>
                        {
                            summary
                                .totalConflicts
                        }
                    </strong>

                </div>


                {/* TEACHER */}

                <div className="conflict-stat-card">

                    <span>
                        Teacher
                    </span>

                    <strong>
                        {
                            summary
                                .teacherConflicts
                        }
                    </strong>

                </div>


                {/* ROOM */}

                <div className="conflict-stat-card">

                    <span>
                        Room
                    </span>

                    <strong>
                        {
                            summary
                                .roomConflicts
                        }
                    </strong>

                </div>


                {/* SECTION */}

                <div className="conflict-stat-card">

                    <span>
                        Section
                    </span>

                    <strong>
                        {
                            summary
                                .sectionConflicts
                        }
                    </strong>

                </div>


                {/* CAPACITY */}

                <div className="conflict-stat-card">

                    <span>
                        Capacity
                    </span>

                    <strong>
                        {
                            summary
                                .roomCapacityConflicts
                        }
                    </strong>

                </div>


                {/* DAILY LOAD */}

                <div className="conflict-stat-card">

                    <span>
                        Daily Load
                    </span>

                    <strong>
                        {
                            summary
                                .teacherDailyLoadConflicts
                        }
                    </strong>

                </div>

            </div>


            {/* ===============================================
                VALIDATION STATUS
            ================================================ */}

            {!loading && <div className={summary.isValid ? "validation-status valid" : "validation-status invalid"} role="status">
                <strong>{{
                    ready: "Timetable valid", empty: "No timetable saved", incomplete: "Timetable incomplete", conflicts: "Conflicts detected"
                }[summary.status]}</strong>
                <span> {summary.totalConflicts} conflict(s) · {summary.missingAssignments.length} incomplete assignment(s)</span>
            </div>}
            {!loading && summary.missingAssignments.length > 0 && <details className="last-validation">
                <summary>Review incomplete assignments</summary>
                <ul>{summary.missingAssignments.map(item => <li key={item.sectionSubjectId}>
                    {item.sectionCode} · {item.subjectName} · {item.scheduledHours} of {item.requiredHours} periods
                </li>)}</ul>
            </details>}
            {lastValidated && <div className="last-validation" role="status">
                Last validation · {lastValidated.totalConflicts} conflict(s) · {lastValidated.missingAssignments.length} incomplete assignment(s)
            </div>}

            {/* ===============================================
                TABLE
            ================================================ */}

            <div className="conflicts-table-card">


                {/* LOADING */}

                {loading ? (

                    <div className="conflict-loading">

                        Loading conflicts...

                    </div>


                ) : filteredConflicts.length === 0 ? (


                    /* NO CONFLICTS */

                    <div className="no-conflicts">

                        <div className="no-conflicts-icon">
                            ✓
                        </div>


                        <h2>
                            No Conflicts Found
                        </h2>


                        <p>

                            {conflicts.length === 0
                                ? "No timetable conflicts were detected for this academic session."
                                : "No conflicts match the current filters."
                            }

                        </p>

                    </div>


                ) : (


                    /* TABLE */

                    <div className="conflict-table-wrapper">

                        <table className="conflicts-table">


                            {/* TABLE HEADER */}

                            <thead>

                                <tr>

                                    <th>
                                        #
                                    </th>

                                    <th>
                                        Type
                                    </th>

                                    <th>
                                        Severity
                                    </th>

                                    <th>
                                        Resource
                                    </th>

                                    <th>
                                        Day
                                    </th>

                                    <th>
                                        Time
                                    </th>

                                    <th>
                                        Details
                                    </th>

                                    <th>
                                        Action
                                    </th>

                                </tr>

                            </thead>


                            {/* TABLE BODY */}

                            <tbody>

                                {filteredConflicts.map(
                                    (
                                        conflict,
                                        index
                                    ) => {

                                        const resource =
                                            getResourceName(
                                                conflict
                                            );


                                        const key =
                                            [
                                                conflict.type,
                                                conflict
                                                    .timetableEntryId,
                                                conflict.teacherId,
                                                conflict.roomId,
                                                conflict.sectionId,
                                                conflict.timeSlotId,
                                                index
                                            ]
                                                .filter(
                                                    value =>
                                                        value !==
                                                            undefined &&
                                                        value !==
                                                            null
                                                )
                                                .join("-");


                                        return (

                                            <tr
                                                key={
                                                    key
                                                }
                                            >


                                                {/* NUMBER */}

                                                <td>

                                                    {
                                                        index +
                                                        1
                                                    }

                                                </td>


                                                {/* TYPE */}

                                                <td>

                                                    <span className="conflict-type">

                                                        {
                                                            conflict
                                                                .type ||
                                                            "-"
                                                        }

                                                    </span>

                                                </td>


                                                {/* SEVERITY */}

                                                <td>

                                                    <span
                                                        className={
                                                            `severity-badge ${
                                                                conflict.severity ===
                                                                "HIGH"
                                                                    ? "severity-high"
                                                                    : "severity-medium"
                                                            }`
                                                        }
                                                    >

                                                        {
                                                            conflict
                                                                .severity ||
                                                            "MEDIUM"
                                                        }

                                                    </span>

                                                </td>


                                                {/* RESOURCE */}

                                                <td>

                                                    {
                                                        resource
                                                    }

                                                </td>


                                                {/* DAY */}

                                                <td>

                                                    {
                                                        getDayName(
                                                            conflict
                                                                .dayOfWeek
                                                        )
                                                    }

                                                </td>


                                                {/* TIME */}

                                                <td>

                                                    {conflict.startTime
                                                        ? (
                                                            `${formatTime(
                                                                conflict
                                                                    .startTime
                                                            )} - ${formatTime(
                                                                conflict
                                                                    .endTime
                                                            )}`
                                                        )
                                                        : "-"
                                                    }

                                                </td>


                                                {/* MESSAGE */}

                                                <td className="conflict-message">

                                                    {
                                                        conflict
                                                            .message ||
                                                        "Conflict detected."
                                                    }

                                                </td>


                                                {/* ACTION */}

                                                <td>

                                                    <button
                                                        type="button"
                                                        className="resolve-btn"
                                                        onClick={
                                                            () =>
                                                                handleResolve(
                                                                    conflict
                                                                )
                                                        }
                                                    >

                                                        Resolve

                                                    </button>

                                                </td>

                                            </tr>
                                        );
                                    }
                                )}

                            </tbody>

                        </table>

                    </div>
                )}

            </div>

        </div>
    );
}


export default Conflicts;