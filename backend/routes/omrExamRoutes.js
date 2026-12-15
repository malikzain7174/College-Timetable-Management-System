const express=require('express');
const {HttpError,positiveId}=require('../lib/httpError');
const {getPgPool,withPgTransaction}=require('../postgres/client');
const {parseExam,parseKey}=require('../omr/examValidation');
const router=express.Router();
router.use((req,res,next)=>{
 if(process.env.DB_PROVIDER!=='postgres')throw new HttpError(501,'OMR examinations require PostgreSQL.');
 next();
});
router.get('/',async(req,res)=>{
 const {rows}=await getPgPool().query('SELECT e.*, s."SectionName", sub."SubjectName", k."LockedAt", k."Revision" FROM "OmrExams" e JOIN "SectionSubjects" a USING ("SectionSubjectId") JOIN "Sections" s ON s."SectionId"=a."SectionId" JOIN "Subjects" sub ON sub."SubjectId"=a."SubjectId" LEFT JOIN "OmrAnswerKeys" k USING ("ExamId") ORDER BY e."ExamId" DESC LIMIT 200');
 res.json({data:rows});
});
router.post('/',async(req,res)=>{
 const x=parseExam(req.body);
 const {rows}=await getPgPool().query('INSERT INTO "OmrExams" ("SectionSubjectId","Title","ExamDate","QuestionCount","MarksPerCorrect","CreatedBy") SELECT "SectionSubjectId",$2,$3,$4,$5,$6 FROM "SectionSubjects" WHERE "SectionSubjectId"=$1 AND "IsActive"=1 RETURNING *',[x.sectionSubjectId,x.title,x.examDate,x.questionCount,x.marksPerCorrect,req.user.userId]);
 if(!rows.length)throw new HttpError(400,'Active subject assignment not found.');
 res.status(201).json({data:rows[0]});
});
router.get('/:id/key',async(req,res)=>{
 const id=positiveId(req.params.id,'exam');
 const {rows}=await getPgPool().query('SELECT e."QuestionCount", k.* FROM "OmrExams" e LEFT JOIN "OmrAnswerKeys" k USING ("ExamId") WHERE e."ExamId"=$1',[id]);
 if(!rows.length)throw new HttpError(404,'Exam not found.');
 res.json({data:rows[0]});
});
router.put('/:id/key',async(req,res)=>{
 const id=positiveId(req.params.id,'exam');
 const data=await withPgTransaction(async c=>{
 const {rows:[exam]}=await c.query('SELECT * FROM "OmrExams" WHERE "ExamId"=$1 FOR UPDATE',[id]);
 if(!exam)throw new HttpError(404,'Exam not found.');
 const key=parseKey(req.body?.answers,exam.QuestionCount);
 const {rows:[saved]}=await c.query('INSERT INTO "OmrAnswerKeys" ("ExamId","Answers","UpdatedBy") VALUES ($1,$2,$3) ON CONFLICT ("ExamId") DO UPDATE SET "Answers"=EXCLUDED."Answers","UpdatedBy"=EXCLUDED."UpdatedBy","UpdatedAt"=now(),"Revision"="OmrAnswerKeys"."Revision"+1 WHERE "OmrAnswerKeys"."LockedAt" IS NULL RETURNING *',[id,key,req.user.userId]);
 if(!saved)throw new HttpError(409,'Answer key is locked.');
 return saved;
 });
 res.json({data});
});
router.post('/:id/key/lock',async(req,res)=>{
 const id=positiveId(req.params.id,'exam');
 const revision=req.body?.revision;
 if(!Number.isInteger(revision)||revision<1)throw new HttpError(400,'Confirm the reviewed key revision.');
 const {rows:[data]}=await getPgPool().query('UPDATE "OmrAnswerKeys" SET "LockedAt"=now(),"UpdatedBy"=$3,"UpdatedAt"=now() WHERE "ExamId"=$1 AND "Revision"=$2 AND "LockedAt" IS NULL RETURNING *',[id,revision,req.user.userId]);
 if(!data)throw new HttpError(409,'Key missing, changed or already locked. Reload and review.');
 res.json({data});
});
module.exports=router;
