const {createHash}=require('node:crypto');
const {grade}=require('./grading');
const {analyze}=require('./analytics');
function compile(exam,sheets){
 const rows=sheets.map(s=>{
 const r=grade(exam.Answers.split(''),s.ReviewedObservations||s.Observations,{marksPerCorrect:Number(exam.MarksPerCorrect)});
 return {sheetId:s.SheetId,rollNumber:s.RollNumber,revision:s.ReviewRevision,counts:r.counts,marks:r.finalMarks===null?null:Number(r.finalMarks.toFixed(3)),totalMarks:Number(r.totalMarks.toFixed(3)),percentage:r.percentage===null?null:Number(r.percentage.toFixed(2)),keyMatches:s.KeyRevision===exam.Revision,rank:null};
 });
 const verified=rows.filter(r=>r.marks!==null&&r.keyMatches).sort((a,b)=>b.marks-a.marks||a.rollNumber.localeCompare(b.rollNumber));
 verified.forEach((r,i)=>{r.rank=i&&r.marks===verified[i-1].marks?verified[i-1].rank:i+1;});
 const pending=rows.length-verified.length;
 if(pending)verified.forEach(r=>{r.rank=null;});
 const snapshot={examId:exam.ExamId,title:exam.Title,keyRevision:exam.Revision,questionCount:exam.QuestionCount,studentCount:rows.length,pending,analytics:analyze(exam,sheets),rows:[...verified,...rows.filter(r=>r.marks===null||!r.keyMatches)]};
 return {snapshot,digest:createHash('sha256').update(JSON.stringify(snapshot)).digest('hex')};
}
module.exports={compile};
