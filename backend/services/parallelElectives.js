"use strict";
const CODE="PARALLEL_ELECTIVES";
function parallelElectives(data){
 const pairs=[],issues=[],seen=new Set();
 for(const rule of data.rules||[]){
  if(rule.RuleCode!==CODE||!rule.IsEnabled||rule.ScopeType!=="Section")continue;
  const sectionId=Number(rule.ScopeId);
  const active=(data.assignments||[]).filter(r=>Number(r.SectionId)===sectionId&&r.AssignmentIsActive&&r.SectionIsActive);
  if(!active.length)continue;
  const ids=rule.RuleValueObject?.subjectIds;
  const members=Array.isArray(ids)?ids.map(id=>active.filter(r=>Number(r.SubjectId)===Number(id))):[];
  const rows=members.map(x=>x[0]);
  const fail=message=>issues.push({type:"Parallel elective configuration",sectionCode:active[0].SectionCode,message:active[0].SectionCode+": "+message});
  if(seen.has(sectionId)){fail("Only one parallel elective pair is supported per section.");continue;}
  seen.add(sectionId);
  if(members.length!==2||members.some(x=>x.length!==1)||Number(ids[0])===Number(ids[1])){fail("Select two distinct active subject assignments.");continue;}
  if(rows.some(r=>!r.TeacherIsActive||!r.SubjectIsActive)||Number(rows[0].TeacherId)===Number(rows[1].TeacherId)){fail("Parallel electives require distinct active teachers and subjects.");continue;}
  if(!(Number(rows[0].WeeklyHours)>0)||Number(rows[0].WeeklyHours)!==Number(rows[1].WeeklyHours)){fail("Both elective subjects must have the same positive weekly period target.");continue;}
  const counts=rule.RuleValueObject?.studentCounts;
  if(counts!==undefined&&(!Array.isArray(counts)||counts.length!==2||counts.some(n=>!Number.isSafeInteger(n)||n<1)||counts[0]+counts[1]!==Number(rows[0].StudentCount))){fail("Elective group sizes must be positive and sum to the section student count.");continue;}
  pairs.push({sectionId,rows:rows.map((r,i)=>({...r,ElectiveStudentCount:counts?.[i]??Number(r.StudentCount||0)})),required:Number(rows[0].WeeklyHours)});
 }
 return {pairs,issues};
}
function isParallelPair(a,b,data){
 if(a.SectionId!==b.SectionId||a.TimeSlotId!==b.TimeSlotId||a.ClassType==="Common"||b.ClassType==="Common")return false;
 if(a.SubjectId===b.SubjectId||a.TeacherId===b.TeacherId||a.RoomId===b.RoomId)return false;
 return parallelElectives(data).pairs.some(p=>p.sectionId===Number(a.SectionId)&&p.rows.some(r=>r.SectionSubjectId===a.SectionSubjectId)&&p.rows.some(r=>r.SectionSubjectId===b.SectionSubjectId));
}
function pairingProblems(data,entries){
 const {pairs,issues}=parallelElectives(data);
 const conflicts=issues.map(i=>({...i,severity:"HIGH"}));
 for(const {rows} of pairs){
  const [a,b]=rows.map(r=>new Set(entries.filter(e=>e.SectionSubjectId===r.SectionSubjectId).map(e=>e.TimeSlotId)));
  const unmatched=[...a].filter(x=>!b.has(x)).length+[...b].filter(x=>!a.has(x)).length;
  if(unmatched)conflicts.push({type:"Parallel Elective Alignment",severity:"HIGH",sectionCode:rows[0].SectionCode,subjectName:rows.map(r=>r.SubjectName).join(" / "),message:"Alternative subjects must occupy identical teaching slots. "+unmatched+" unpaired lessons remain. Preview a rebuild of unlocked lectures or align them manually."});
 }
 return conflicts;
}
function electiveStudentCount(row,data){
 if(String(row.ClassType).toLowerCase()==="common")return Number(row.StudentCount||0);
 const pair=parallelElectives(data).pairs.find(p=>p.sectionId===Number(row.SectionId));
 return pair?.rows.find(r=>r.SectionSubjectId===row.SectionSubjectId)?.ElectiveStudentCount??Number(row.StudentCount||0);
}
module.exports={CODE,parallelElectives,isParallelPair,pairingProblems,electiveStudentCount};
