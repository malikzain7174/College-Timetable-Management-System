-- Configure only confirmed ICS sections that actually offer both alternatives.
INSERT INTO "TimetableRules" ("RuleCode","RuleName","RuleType","ScopeType","ScopeId","RuleValue","IsEnabled","IsMandatory","Priority","Description")
SELECT 'PARALLEL_ELECTIVES','Physics / Economics parallel electives','Feature','Section',c."SectionId",
 jsonb_build_object('subjectIds',jsonb_build_array(p."SubjectId",e."SubjectId"))::text,1,0,5,
 'Alternative ICS subjects: schedule together in separate classrooms with different teachers.'
FROM "Sections" c
JOIN "SectionSubjects" sp ON sp."SectionId"=c."SectionId" AND sp."IsActive"=1
JOIN "Subjects" p ON p."SubjectId"=sp."SubjectId" AND p."SubjectCode"='PHY101' AND p."IsActive"=1
JOIN "SectionSubjects" se ON se."SectionId"=c."SectionId" AND se."IsActive"=1
JOIN "Subjects" e ON e."SubjectId"=se."SubjectId" AND e."SubjectCode"='ECO121' AND e."IsActive"=1
WHERE c."IsActive"=1 AND c."SectionCode" IN ('BOYS-1Y-ICS-B','BOYS-2Y-ICS-B','GIRLS-2Y-ICS-A')
AND sp."TeacherId"<>se."TeacherId" AND p."WeeklyHours"=e."WeeklyHours"
AND NOT EXISTS (SELECT 1 FROM "TimetableRules" r WHERE r."RuleCode"='PARALLEL_ELECTIVES' AND r."ScopeType"='Section' AND r."ScopeId"=c."SectionId");
