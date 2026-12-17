const {HttpError}=require('../lib/httpError');
function parseExam(body){
 const {sectionSubjectId,title,examDate,questionCount,marksPerCorrect}=body||{};
 const date = typeof examDate==='string' && /^\d{4}-\d{2}-\d{2}$/.test(examDate) ? new Date(examDate+'T00:00:00Z') : null;
 if((sectionSubjectId!=null&&(!Number.isInteger(sectionSubjectId)||sectionSubjectId<1||sectionSubjectId>2147483647))||typeof title!=='string'||!title.trim()||title.trim().length>150||!date||!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==examDate||!Number.isInteger(questionCount)||questionCount<1||questionCount>300||!Number.isFinite(marksPerCorrect)||marksPerCorrect<0.001||marksPerCorrect>99999||Math.abs(marksPerCorrect*1000-Math.round(marksPerCorrect*1000))>1e-7)throw new HttpError(400,'Invalid exam details.');
 return {sectionSubjectId:sectionSubjectId??null,title:title.trim(),examDate,questionCount,marksPerCorrect};
}
function parseKey(value,count){
 if(typeof value!=='string'||value.length>3000)throw new HttpError(400,'Enter answers A–D in question order.');
 const key=value.toUpperCase().replace(/[\s,]+/g,'');
 if(key.length!==count||!/^[ABCD]+$/.test(key))throw new HttpError(400,'Answer key must contain exactly '+count+' answers (A–D).');
 return key;
}
module.exports={parseExam,parseKey};
