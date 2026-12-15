const {grade}=require('./grading');
function analyze(exam,sheets){
 const questions=Array.from({length:exam.QuestionCount},(_,i)=>({question:i+1,correct:0,wrong:0,invalid:0,blank:0,review:0}));
 const violations={partial:0,tick:0,cross:0,hollow:0,multiple:0,correction:0,erasure:0};
 let verified=0,sum=0,highest=null,lowest=null;
 for(const sheet of sheets){
  const observations=sheet.KeyRevision===exam.Revision?(sheet.ReviewedObservations||sheet.Observations):Array(exam.QuestionCount).fill(null);
  const result=grade(exam.Answers.split(''),observations,{marksPerCorrect:Number(exam.MarksPerCorrect)});
  for(const q of result.questions){questions[q.question-1][q.status]++;if(q.status==='invalid'&&Object.hasOwn(violations,q.reason))violations[q.reason]++;}
  if(!result.requiresReview){verified++;sum+=result.percentage;highest=highest===null?result.percentage:Math.max(highest,result.percentage);lowest=lowest===null?result.percentage:Math.min(lowest,result.percentage);}
 }
 const round=n=>n===null?null:Number(n.toFixed(2));
 return {studentCount:sheets.length,verified,pending:sheets.length-verified,averagePercentage:round(verified?sum/verified:null),highestPercentage:round(highest),lowestPercentage:round(lowest),violations,questions:questions.map(q=>({...q,correctPercentage:sheets.length-q.review?round(100*q.correct/(sheets.length-q.review)):null}))};
}
module.exports={analyze};
