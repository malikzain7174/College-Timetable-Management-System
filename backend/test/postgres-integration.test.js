"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");

// Do not connect to production databases. CI sets a disposable *_test database.
const enabled = process.env.RUN_PG_TESTS === "1";
const databaseName = (() => {
  try { return decodeURIComponent(new URL(process.env.DATABASE_URL).pathname.slice(1)); }
  catch { return ""; }
})();
const safe = /_test$|_dev$/i.test(databaseName);

test("PostgreSQL integration: auth, academic CRUD and timetable", { skip: !enabled || !safe }, async () => {
  process.env.DB_PROVIDER = "postgres";
  const { getPgPool, closePgPool } = require("../postgres/client");
  const registry = require("../postgres");
  const { getSchedulingData } = require("../postgres/timetableData");
  const db = getPgPool();
  try {
    // New disposable CI database, no existing academic data or real accounts.
    const { rows: [ready] } = await db.query(`
      SELECT to_regclass('public."Users"') IS NOT NULL
        AND to_regclass('public."TimetableEntries"') IS NOT NULL AS ready
    `);
    assert.equal(ready.ready, true);
    const campus = await registry.sectionService.createCampus({
      CampusName: "CI Campus", CampusCode: "CI-C", IsActive: true
    });
    const session = await registry.sectionService.createAcademicSession({
      SessionName: "CI Session", StartDate: "2026-09-01", EndDate: "2027-06-30", IsCurrent: true
    });
    const { rows: [year] } = await db.query(`
      INSERT INTO "ClassYears" ("YearName","YearNumber") VALUES ('CI First Year',1)
      RETURNING "ClassYearId"
    `);
    const { rows: [program] } = await db.query(`
      INSERT INTO "Programs" ("ProgramName","ProgramCode") VALUES ('CI Program','CI-P')
      RETURNING "ProgramId"
    `);
    const department = await registry.departmentService.createDepartment({
      DepartmentName: "CI Computing", DepartmentCode: "CI-D", IsActive: true
    });
    const subject = await registry.subjectService.createSubject({
      SubjectCode: "CI101", SubjectName: "CI Science", WeeklyHours: 1,
      DepartmentId: department.DepartmentId, CreditHours: 1, IsPractical: false, IsActive: true
    });
    const room = await registry.roomService.createRoom({
      CampusId: campus.CampusId, RoomNumber: "CI-R1", RoomName: "CI Hall",
      RoomType: "Classroom", Capacity: 60, IsLab: false, IsActive: true
    });
    assert.equal((await registry.subjectService.getSubjectById(subject.SubjectId)).DepartmentName,"CI Computing");
    assert.equal((await registry.roomService.getRoomById(room.RoomId)).CampusName,"CI Campus");
    const teacher = await registry.teacherService.createTeacher({
      EmployeeCode: "CI-T1", FirstName: "Test", LastName: "Teacher",
      DepartmentIds: [department.DepartmentId], SubjectIds: [subject.SubjectId],
      IsActive: true
    });
    const section = await registry.sectionService.createSection({
      CampusId: campus.CampusId, AcademicSessionId: session.AcademicSessionId,
      ClassYearId: year.ClassYearId, ProgramId: program.ProgramId, DefaultRoomId: room.RoomId,
      SectionName: "A", SectionCode: "CI-A", StudentCount: 25, IsActive: true
    });
    const assignment = await registry.sectionSubjectService.createSectionSubject({
      SectionId: section.SectionId, SubjectId: subject.SubjectId,
      TeacherId: teacher.TeacherId, WeeklyHours: 7, IsActive: true
    });
    assert.equal((await registry.sectionSubjectService.getSectionSubjectById(assignment.SectionSubjectId)).WeeklyHours,1);
    const master=await registry.subjectService.getSubjectById(subject.SubjectId);
    await registry.subjectService.updateSubject(subject.SubjectId,{...master,WeeklyHours:3});
    assert.equal((await registry.sectionSubjectService.getSectionSubjectById(assignment.SectionSubjectId)).WeeklyHours,3);
    const {rows:[stored]}=await db.query('SELECT "WeeklyHours" FROM "SectionSubjects" WHERE "SectionSubjectId"=$1',[assignment.SectionSubjectId]);
    assert.equal(stored.WeeklyHours,3);
    assert.equal((await getSchedulingData(session.AcademicSessionId)).assignments[0].WeeklyHours,3);
    await registry.sectionSubjectService.updateSectionSubject(assignment.SectionSubjectId,{SectionId:section.SectionId,SubjectId:subject.SubjectId,TeacherId:teacher.TeacherId,WeeklyHours:9,IsActive:true});
    assert.equal((await registry.sectionSubjectService.getSectionSubjectById(assignment.SectionSubjectId)).WeeklyHours,3);
    await registry.subjectService.updateSubject(subject.SubjectId,{...master,WeeklyHours:1});
    const slot = await registry.timeSlotService.createTimeSlot({
      DayOfWeek: 1, StartTime: "08:00", EndTime: "08:40",
      SlotName: "Period 1", IsActive: true
    });
    assert.equal((await registry.teacherService.getTeacherById(teacher.TeacherId)).SubjectIds[0], subject.SubjectId);
    assert.equal((await registry.sectionService.getSectionById(section.SectionId)).RoomNumber, undefined);
    const data = await getSchedulingData(session.AcademicSessionId);
    assert.equal(data.assignments.length, 1);
    assert.equal(data.timeSlots.length, 1);
    const {bulkTime}=require("../postgres/bulkTimeService");
    const timing={days:[1],start:"08:00",periodMinutes:40,breakMinutes:30,lastMinutes:40};
    const timingPreview=await bulkTime(timing);
    assert.equal(timingPreview.changedCount,0);
    const revised=await bulkTime({...timing,start:"08:10"});
    assert.equal(revised.changedCount,1);
    await assert.rejects(bulkTime({...timing,start:"08:10",fingerprint:"stale"},true),err=>err.status===409);
    await bulkTime({...timing,start:"08:10",fingerprint:revised.fingerprint},true);
    assert.equal((await registry.timeSlotService.getTimeSlotById(slot.TimeSlotId)).StartTime,"08:10:00");
    const revert=await bulkTime(timing);
    await bulkTime({...timing,fingerprint:revert.fingerprint},true);
    const saved = await registry.timetableEntryService.createTimetableEntry({
      SectionSubjectId: assignment.SectionSubjectId,
      RoomId: room.RoomId, TimeSlotId: slot.TimeSlotId,
      AcademicSessionId: session.AcademicSessionId, ClassType: "Regular"
    });
    assert.equal(saved.affectedRows, 1);
    assert.equal((await registry.timetableEntryService.getTimetableEntriesBySession(session.AcademicSessionId)).length, 1);
    await assert.rejects(registry.timeSlotService.updateTimeSlot(slot.TimeSlotId,{DayOfWeek:1,StartTime:"08:00",EndTime:"08:40",SlotName:"Break",SlotType:"Break",IsActive:true}),err=>err.status===409);
    await registry.timetableEntryService.setLectureLock(saved.data.TimetableEntryId,true);
    const blocked=await bulkTime({...timing,start:"08:20"});
    assert.equal(blocked.canApply,false);
    await assert.rejects(bulkTime({...timing,start:"08:20",fingerprint:blocked.fingerprint},true),err=>err.status===409);
    assert.equal((await registry.timeSlotService.getTimeSlotById(slot.TimeSlotId)).StartTime,"08:00:00");
    assert.equal((await registry.timetableEntryService.getTimetableEntryById(saved.data.TimetableEntryId)).IsLocked,true);
    await assert.rejects(registry.timetableGeneratorService.deleteGeneratedTimetable(session.AcademicSessionId),err=>err.status===409);
    await assert.rejects(registry.timetableEntryService.deleteTimetableEntry(saved.data.TimetableEntryId),err=>err.status===409);
    const lockedPreview=await registry.timetableGeneratorService.generateTimetable({academicSessionId:session.AcademicSessionId,clearExisting:true,previewOnly:true});
    assert.equal(lockedPreview.preservedLockedRows,1);
    assert.equal(lockedPreview.totalGenerated,0);
    await registry.timetableGeneratorService.generateTimetable({academicSessionId:session.AcademicSessionId,clearExisting:true,previewOnly:false,previewFingerprint:lockedPreview.previewFingerprint});
    assert.equal((await registry.timetableEntryService.getTimetableEntryById(saved.data.TimetableEntryId)).IsLocked,true);
    await registry.timetableEntryService.setLectureLock(saved.data.TimetableEntryId,false);
    const preview = await registry.timetableGeneratorService.generateTimetable({
      academicSessionId: session.AcademicSessionId,
      clearExisting: false,
      previewOnly: true
    });
    assert.equal(preview.unscheduledCount, 0);

    assert.equal((await registry.conflictService.getConflictSummary(session.AcademicSessionId)).totalEntries, 1);
    const versions = require("../postgres/timetableVersionService");
    const history = require("../postgres/timetableAuditService");
    const { getTeacherVisibleTimetable } = require("../postgres/teacherTimetableService");
    const draft = await versions.saveVersion(session.AcademicSessionId, "Draft", "CI Draft");
    assert.equal(draft.Status, "Draft");
    const published = await versions.saveVersion(session.AcademicSessionId, "Published", "CI Published");
    assert.equal(published.Status, "Published");
    assert.equal((await versions.getPublishedVersion(session.AcademicSessionId)).entries.length, 1);
    const publicationEmail=require("../postgres/publicationEmailService");
    const emailList=await publicationEmail.listRecipients(session.AcademicSessionId);
    assert.equal(emailList.version.VersionId,published.VersionId);
    assert.equal(emailList.recipients.length,1);
    assert.equal(emailList.configured,false);
    assert.equal((await getTeacherVisibleTimetable(teacher.TeacherId)).length, 1);
    const cleared = await registry.timetableGeneratorService.deleteGeneratedTimetable(session.AcademicSessionId);
    assert.ok(cleared.backupVersionId);
    assert.equal((await versions.getVersion(session.AcademicSessionId, cleared.backupVersionId)).entries.length, 1);
    assert.equal((await registry.timetableEntryService.getTimetableEntriesBySession(session.AcademicSessionId)).length, 0);
    // Publishing is immutable even when the working draft is cleared.
    assert.equal((await getTeacherVisibleTimetable(teacher.TeacherId)).length, 1);
    const restored = await versions.restoreVersion(session.AcademicSessionId, draft.VersionId);
    assert.equal(restored.restoredRows, 1);
    const changes = await history.getTimetableHistory(session.AcademicSessionId);
    assert.ok(changes.some(change => change.ChangeType === "INSERT"));
    assert.ok(changes.some(change => change.ChangeType === "DELETE"));

    const operations = require("../postgres/academicOperationsService");
    const event = await operations.createEvent({AcademicSessionId:session.AcademicSessionId,EventDate:"2026-09-07",EventType:"TeacherLeave",TeacherId:teacher.TeacherId,Title:"CI leave"});
    assert.ok((await operations.listEvents(session.AcademicSessionId)).some(row=>row.EventId===event.EventId));
    const suggestions = await operations.substituteSuggestions(session.AcademicSessionId,"2026-09-07",teacher.TeacherId);
    assert.equal(suggestions.lessons.length,1);
    assert.equal(suggestions.lessons[0].candidates.length,0);
    const alternate=await registry.teacherService.createTeacher({EmployeeCode:"CI-T2",FirstName:"Alternate",LastName:"Teacher",DepartmentIds:[department.DepartmentId],SubjectIds:[subject.SubjectId],IsActive:true});
    const withCandidate=await operations.substituteSuggestions(session.AcademicSessionId,"2026-09-07",teacher.TeacherId);
    assert.equal(withCandidate.lessons[0].candidates[0].TeacherId,alternate.TeacherId);
    const duty=await operations.assignSubstitute({AcademicSessionId:session.AcademicSessionId,DutyDate:"2026-09-07",OriginalTeacherId:teacher.TeacherId,EntryId:withCandidate.lessons[0].entryId});
    assert.ok(duty.DutyId);
    assert.equal((await operations.listDuties(session.AcademicSessionId,alternate.TeacherId)).length,1);
    await assert.rejects(operations.assignSubstitute({AcademicSessionId:session.AcademicSessionId,DutyDate:"2026-09-07",OriginalTeacherId:teacher.TeacherId,EntryId:withCandidate.lessons[0].entryId}),err=>err.status===409);
    await operations.cancelDuty(duty.DutyId);
    assert.equal((await operations.listDuties(session.AcademicSessionId)).length,0);
    await operations.cancelEvent(event.EventId);
    assert.equal((await operations.listEvents(session.AcademicSessionId)).length,0);
    await assert.rejects(operations.createEvent({AcademicSessionId:session.AcademicSessionId,EventDate:"2030-01-01",EventType:"Holiday",Title:"Out of session"}),err=>err.status===409);
    const password = "temporary-CI-Admin-Passphrase-2026";
    assert.match(await registry.authService.provisionAdmin("ci-admin", password, false), /created/);
    const logged = await registry.authService.signIn("ci-admin", password);
    assert.equal(logged.user.role, "Admin");
    assert.equal((await registry.authService.getSession(logged.token)).userId, logged.user.userId);
    const accounts = require("../postgres/teacherAccountService");
    const account = await accounts.createAccount({TeacherId:teacher.TeacherId,Username:"ci-teacher",Password:password});
    const teacherLogin = await registry.authService.signIn("ci-teacher",password);
    assert.equal(teacherLogin.user.teacherId,teacher.TeacherId);
    assert.equal(teacherLogin.user.role,"Teacher");
    await assert.rejects(accounts.createAccount({TeacherId:teacher.TeacherId,Username:"ci-teacher-other",Password:password}),err=>err.status===409);
    await accounts.changeAccount(account.UserId,{IsActive:false});
    assert.equal(await registry.authService.getSession(teacherLogin.token),null);
    await assert.rejects(accounts.changeAccount(logged.user.userId,{IsActive:false}),err=>err.status===404);
    const recess=await registry.timeSlotService.createTimeSlot({DayOfWeek:1,StartTime:"08:40",EndTime:"09:00",SlotName:"Morning pause",SlotType:"Break",IsActive:true});
    const secondPeriod=await registry.timeSlotService.createTimeSlot({DayOfWeek:1,StartTime:"09:00",EndTime:"09:40",SlotName:"Period 2",SlotType:"Lecture",IsActive:true});
    assert.ok(secondPeriod.TimeSlotId);
    const storedBreak=await registry.timeSlotService.getTimeSlotById(recess.TimeSlotId);
    assert.equal(storedBreak.SlotType,"Break");assert.equal(storedBreak.IsActive,0);
    await assert.rejects(registry.timetableEntryService.createTimetableEntry({SectionSubjectId:assignment.SectionSubjectId,RoomId:room.RoomId,TimeSlotId:recess.TimeSlotId,AcademicSessionId:session.AcademicSessionId,ClassType:"Regular"}),err=>err.status===409&&/break/i.test(err.message));
    const elective=await registry.subjectService.createSubject({SubjectCode:"CI-ELECTIVE",SubjectName:"CI Elective",WeeklyHours:1,CreditHours:1,DepartmentId:department.DepartmentId,IsPractical:false,IsActive:true});
    const electiveTeacher=await registry.teacherService.createTeacher({EmployeeCode:"CI-ELECTIVE-T",FirstName:"Elective",LastName:"Teacher",DepartmentIds:[department.DepartmentId],SubjectIds:[elective.SubjectId],IsActive:true});
    const electiveRoom=await registry.roomService.createRoom({CampusId:campus.CampusId,RoomNumber:"CI-R2",RoomName:"CI Arrangement",RoomType:"Classroom",Capacity:60,IsLab:false,IsActive:true});
    await registry.sectionSubjectService.createSectionSubject({SectionId:section.SectionId,SubjectId:elective.SubjectId,TeacherId:electiveTeacher.TeacherId,WeeklyHours:1,IsActive:true});
    const pairRule=await registry.timetableRuleService.createRule({RuleCode:"PARALLEL_ELECTIVES",RuleName:"CI parallel elective",RuleType:"Feature",ScopeType:"Section",ScopeId:section.SectionId,RuleValue:{subjectIds:[subject.SubjectId,elective.SubjectId]},IsEnabled:true,Priority:5});
    assert.equal(pairRule.RuleValueObject.subjectIds.length,2);
    const generatedPair=await registry.timetableGeneratorService.generateTimetable({academicSessionId:session.AcademicSessionId,clearExisting:true,previewOnly:true});
    assert.equal(generatedPair.isValid,true);
    assert.equal(generatedPair.entries.length,2);
    assert.equal(generatedPair.entries[0].TimeSlotId,generatedPair.entries[1].TimeSlotId);
    assert.notEqual(generatedPair.entries[0].RoomId,generatedPair.entries[1].RoomId);
    assert.ok(generatedPair.entries.some(row=>row.RoomId===electiveRoom.RoomId));
    assert.notEqual(generatedPair.entries[0].TeacherId,generatedPair.entries[1].TeacherId);
    await registry.timetableGeneratorService.generateTimetable({academicSessionId:session.AcademicSessionId,clearExisting:true,previewOnly:false,previewFingerprint:generatedPair.previewFingerprint});
    const savedPair=await getSchedulingData(session.AcademicSessionId);
    assert.equal(savedPair.entries.length,2);
    assert.equal(savedPair.entries[0].TimeSlotId,savedPair.entries[1].TimeSlotId);
    const planning=require("../postgres/planningService");
    const current=await planning.overview(session.AcademicSessionId);
    assert.equal(current.workload.reduce((n,r)=>n+r.lectures,0),2);
    assert.equal(current.capacity.missing,0);
    const used=savedPair.entries.find(e=>e.TeacherId===teacher.TeacherId).TimeSlotId;
    await assert.rejects(planning.setAvailability(teacher.TeacherId,{blocked:[used]}),err=>err.status===409);
    await planning.setAvailability(teacher.TeacherId,{blocked:[used],confirmExisting:true});
    assert.ok((await planning.overview(session.AcademicSessionId)).issues.some(r=>r.type==="Teacher Availability Conflict"));
    const fresh=await registry.timetableGeneratorService.generateTimetable({academicSessionId:session.AcademicSessionId,clearExisting:true,previewOnly:true});
    assert.equal(fresh.isValid,true);
    assert.ok(fresh.entries.every(e=>e.TeacherId!==teacher.TeacherId||e.TimeSlotId!==used));
    await planning.setAvailability(teacher.TeacherId,{blocked:[]});
    const cloned=await require("../postgres/sessionCloneService").cloneSession({sourceSessionId:session.AcademicSessionId,name:"CI Next Session",suffix:"NEXT",start:"2027-09-01",end:"2028-06-30"});
    assert.equal(cloned.sections,1);assert.equal(cloned.assignments,2);assert.equal(cloned.codes[0],"CI-A-NEXT");
    const {rows:[notCloned]}=await db.query('SELECT count(*)::int AS n FROM "AcademicSessions" WHERE "SessionName"=$1',["CI Next Session"]);assert.equal(notCloned.n,0);
    const cloneInput={sourceSessionId:session.AcademicSessionId,name:"CI Next Session",suffix:"NEXT",start:"2027-09-01",end:"2028-06-30"};
    const cloneService=require("../postgres/sessionCloneService");
    await assert.rejects(cloneService.cloneSession({...cloneInput,fingerprint:"invalid"},true),err=>err.status===409);
    await cloneService.cloneSession({...cloneInput,fingerprint:cloned.fingerprint},true);
    const {rows:[newSession]}=await db.query('SELECT "AcademicSessionId","IsCurrent" FROM "AcademicSessions" WHERE "SessionName"=$1',["CI Next Session"]);
    assert.equal(newSession.IsCurrent,0);
    const copied=await getSchedulingData(newSession.AcademicSessionId);
    assert.equal(copied.assignments.length,2);assert.equal(copied.entries.length,0);
    assert.equal(require("../services/parallelElectives").parallelElectives(copied).pairs.length,1);
    const imports=require("../postgres/bulkImportService");
    const importBody={kind:"subjects",rows:[{SubjectCode:"CI-IMPORT",SubjectName:"CI Import",DepartmentCode:"CI-D",WeeklyPeriods:"2",CreditHours:"1",Practical:"No"}]};
    const ip=await imports.bulkImport(importBody);
    assert.equal(ip.canApply,true);assert.equal(ip.count,1);
    const created=await imports.bulkImport({...importBody,fingerprint:ip.fingerprint},true);assert.equal(created.created,1);
    assert.equal((await imports.bulkImport(importBody)).canApply,false);
    const portals=require("../postgres/scopedPortalService");
    await portals.create({Role:"Student",Username:"ci-student",Password:"test-only-student-password",SectionId:section.SectionId});
    const student=await registry.authService.signIn("ci-student","test-only-student-password");
    assert.equal(student.user.role,"Student");
    assert.equal((await registry.authService.getSession(student.token)).role,"Student");
    const publishedRows=await portals.published(student.user);
    assert.ok(publishedRows.length>0&&publishedRows.every(r=>r.section==="CI-A"));
    await assert.rejects(portals.create({Role:"Admin",Username:"ci-unauthorized",Password:"test-only-admin-password"}),err=>err.status===400);
    await portals.change(student.user.userId,{IsActive:false});
    assert.equal(await registry.authService.getSession(student.token),null);
    await registry.authService.signOut(logged.token);
    assert.equal(await registry.authService.getSession(logged.token), null);
  } finally {
    await closePgPool();
  }
});
