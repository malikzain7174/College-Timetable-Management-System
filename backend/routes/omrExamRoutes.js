const express=require('express');
const {HttpError,positiveId}=require('../lib/httpError');
const {getPgPool,withPgTransaction}=require('../postgres/client');
const {parseExam,parseKey}=require('../omr/examValidation');
const router=express.Router();
router.use((req,res,next)=>{
 if(process.env.DB_PROVIDER!=='postgres')throw new HttpError(501,'OMR examinations require PostgreSQL.');
 if(req.user.role!=='Admin' && (req.user.role!=='Teacher'||!Number.isInteger(req.user.teacherId)))throw new HttpError(403,'Exam access denied.');
 next();
});
const teacher=req=>req.user.role==='Admin'?null:req.user.teacherId;
router.get('/assignments',async(req,res)=>{
 const {rows}=await getPgPool().query('SELECT a."SectionSubjectId", s."SectionCode", sub."SubjectName", s."AcademicSessionId" FROM "SectionSubjects" a JOIN "Sections" s USING ("SectionId") JOIN "Subjects" sub USING ("SubjectId") WHERE a."IsActive"=1 AND s."IsActive"=1 AND ($1::int IS NULL OR a."TeacherId"=$1) ORDER BY s."SectionCode",sub."SubjectName"',[teacher(req)]);
 res.json({data:rows});
});
router.get('/',async(req,res)=>{
 const {rows}=await getPgPool().query('SELECT e.*, s."SectionName", sub."SubjectName", k."LockedAt", k."Revision" FROM "OmrExams" e JOIN "SectionSubjects" a USING ("SectionSubjectId") JOIN "Sections" s ON s."SectionId"=a."SectionId" JOIN "Subjects" sub ON sub."SubjectId"=a."SubjectId" LEFT JOIN "OmrAnswerKeys" k USING ("ExamId") WHERE ($1::int IS NULL OR a."TeacherId"=$1 AND a."IsActive"=1) ORDER BY e."ExamId" DESC LIMIT 200',[teacher(req)]);
 res.json({data:rows});
});
router.post('/',async(req,res)=>{
 const x=parseExam(req.body);
 const {rows}=await getPgPool().query('INSERT INTO "OmrExams" ("SectionSubjectId","Title","ExamDate","QuestionCount","MarksPerCorrect","CreatedBy") SELECT "SectionSubjectId",$2,$3,$4,$5,$6 FROM "SectionSubjects" WHERE "SectionSubjectId"=$1 AND "IsActive"=1 AND ($7::int IS NULL OR "TeacherId"=$7) RETURNING *',[x.sectionSubjectId,x.title,x.examDate,x.questionCount,x.marksPerCorrect,req.user.userId,teacher(req)]);
 if(!rows.length)throw new HttpError(400,'Active subject assignment not found.');
 res.status(201).json({data:rows[0]});
});
router.get('/:id/key',async(req,res)=>{
 const id=positiveId(req.params.id,'exam');
 const {rows}=await getPgPool().query('SELECT e."QuestionCount", k.* FROM "OmrExams" e JOIN "SectionSubjects" a USING ("SectionSubjectId") LEFT JOIN "OmrAnswerKeys" k USING ("ExamId") WHERE e."ExamId"=$1 AND ($2::int IS NULL OR a."TeacherId"=$2 AND a."IsActive"=1)',[id,teacher(req)]);
 if(!rows.length)throw new HttpError(404,'Exam not found.');
 res.json({data:rows[0]});
});
router.put('/:id/key',async(req,res)=>{
 const id=positiveId(req.params.id,'exam');
 const data=await withPgTransaction(async c=>{
 const {rows:[exam]}=await c.query('SELECT e.* FROM "OmrExams" e JOIN "SectionSubjects" a USING ("SectionSubjectId") WHERE e."ExamId"=$1 AND ($2::int IS NULL OR a."TeacherId"=$2 AND a."IsActive"=1) FOR UPDATE OF e,a',[id,teacher(req)]);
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
 const {rows:[data]}=await getPgPool().query('UPDATE "OmrAnswerKeys" SET "LockedAt"=now(),"UpdatedBy"=$3,"UpdatedAt"=now() WHERE "ExamId"=$1 AND "Revision"=$2 AND "LockedAt" IS NULL AND EXISTS (SELECT 1 FROM "OmrExams" e JOIN "SectionSubjects" a USING ("SectionSubjectId") WHERE e."ExamId"=$1 AND ($4::int IS NULL OR a."TeacherId"=$4 AND a."IsActive"=1)) RETURNING *',[id,revision,req.user.userId,teacher(req)]);
 if(!data)throw new HttpError(409,'Key missing, changed or already locked. Reload and review.');
 res.json({data});
});
const {parseSheet}=require('../omr/sheetValidation');
const {compile}=require('../omr/results');
async function ensureEditable(c,id){
 await c.query('SELECT pg_advisory_xact_lock($1::int,$2::int)',[69123,id]);
 const {rows}=await c.query('SELECT 1 FROM "OmrPublications" WHERE "ExamId"=$1',[id]);
 if(rows.length)throw new HttpError(409,'Results approved; sheet intake and review are frozen.');
}
const {grade}=require('../omr/grading');
async function sheetExam(c,req,id,lock=false){
 const {rows:[exam]}=await c.query('SELECT e.*, k."Answers", k."Revision", k."LockedAt" FROM "OmrExams" e JOIN "SectionSubjects" a USING ("SectionSubjectId") JOIN "OmrAnswerKeys" k USING ("ExamId") WHERE e."ExamId"=$1 AND ($2::int IS NULL OR a."TeacherId"=$2 AND a."IsActive"=1)'+(lock?' FOR SHARE OF e,a,k':''),[id,teacher(req)]);
 if(!exam)throw new HttpError(404,'Exam or answer key not found.');
 if(!exam.LockedAt)throw new HttpError(409,'Lock the answer key before processing sheets.');
 return exam;
}
router.post('/:id/sheets',async(req,res)=>{
 const id=positiveId(req.params.id,'exam');
 const data=await withPgTransaction(async c=>{
  const exam=await sheetExam(c,req,id,true);
  await ensureEditable(c,id);
  const x=parseSheet(req.body,exam.QuestionCount);
  const {rows:[row]}=await c.query('INSERT INTO "OmrSheets" ("ExamId","RollNumber","FileHash","FileName","BatchId","Observations","KeyRevision","CreatedBy") VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8) ON CONFLICT DO NOTHING RETURNING "SheetId","RollNumber","BatchId"',[id,x.rollNumber,x.fileHash,x.fileName,x.batchId,JSON.stringify(x.observations),exam.Revision,req.user.userId]);
  if(!row)throw new HttpError(409,'Duplicate roll number or identical file in this examination.');
  return {...row,result:grade(exam.Answers.split(''),x.observations,{marksPerCorrect:Number(exam.MarksPerCorrect)})};
 });
 res.status(201).json({data});
});
router.get('/:id/sheets',async(req,res)=>{
 const id=positiveId(req.params.id,'exam');
 const data=await withPgTransaction(async c=>{
  const exam=await sheetExam(c,req,id,true);
  const after=Number(req.query.after||0);
  if(!Number.isInteger(after)||after<0||after>2147483647)throw new HttpError(400,'Invalid page cursor.');
  const {rows}=await c.query('SELECT * FROM "OmrSheets" WHERE "ExamId"=$1 AND "SheetId">$2 ORDER BY "SheetId" LIMIT 100',[id,after]);
  return rows.map(({Observations,ReviewedObservations,...row})=>{const result=grade(exam.Answers.split(''),ReviewedObservations||Observations,{marksPerCorrect:Number(exam.MarksPerCorrect)});return {...row,counts:result.counts,finalMarks:result.finalMarks,requiresReview:result.requiresReview};});
 });
 res.json({data,next:data.length===100?data.at(-1).SheetId:null});
});
const {parseReview}=require('../omr/reviewValidation');
router.get('/:id/sheets/:sheetId',async(req,res)=>{
 const id=positiveId(req.params.id,'exam'),sheetId=positiveId(req.params.sheetId,'sheet');
 const data=await withPgTransaction(async c=>{
  const exam=await sheetExam(c,req,id,true);
  const {rows:[sheet]}=await c.query('SELECT * FROM "OmrSheets" WHERE "ExamId"=$1 AND "SheetId"=$2',[id,sheetId]);
  if(!sheet)throw new HttpError(404,'Sheet not found.');
  return {...sheet,result:grade(exam.Answers.split(''),sheet.ReviewedObservations||sheet.Observations,{marksPerCorrect:Number(exam.MarksPerCorrect)})};
 });
 res.json({data});
});
router.put('/:id/sheets/:sheetId/review',async(req,res)=>{
 const id=positiveId(req.params.id,'exam'),sheetId=positiveId(req.params.sheetId,'sheet');
 const data=await withPgTransaction(async c=>{
  const exam=await sheetExam(c,req,id,true);
  await ensureEditable(c,id);
  const x=parseReview(req.body,exam.QuestionCount);
  const {rows:[sheet]}=await c.query('SELECT * FROM "OmrSheets" WHERE "ExamId"=$1 AND "SheetId"=$2 FOR UPDATE',[id,sheetId]);
  if(!sheet)throw new HttpError(404,'Sheet not found.');
  if(sheet.ReviewRevision!==x.revision)throw new HttpError(409,'Review changed. Reload before saving.');
  if(sheet.KeyRevision!==exam.Revision)throw new HttpError(409,'Answer key revision mismatch.');
  const result=grade(exam.Answers.split(''),x.decisions,{marksPerCorrect:Number(exam.MarksPerCorrect)});
  const revision=x.revision+1;
  await c.query('UPDATE "OmrSheets" SET "ReviewedObservations"=$1::jsonb,"ReviewRevision"=$2 WHERE "SheetId"=$3',[JSON.stringify(x.decisions),revision,sheetId]);
  await c.query('INSERT INTO "OmrReviewAudit" ("SheetId","Revision","Decisions","ReviewedBy") VALUES ($1,$2,$3::jsonb,$4)',[sheetId,revision,JSON.stringify(x.decisions),req.user.userId]);
  return {revision,result};
 });
 res.json({data});
});
const {parseEvidence}=require('../omr/evidence');
router.put('/:id/sheets/:sheetId/evidence',express.json({limit:'4400kb'}),async(req,res)=>{
 const id=positiveId(req.params.id,'exam'),sheetId=positiveId(req.params.sheetId,'sheet');
 await withPgTransaction(async c=>{
  const exam=await sheetExam(c,req,id,true);
  const {rows:[sheet]}=await c.query('SELECT "FileHash" FROM "OmrSheets" WHERE "ExamId"=$1 AND "SheetId"=$2 FOR UPDATE',[id,sheetId]);
  if(!sheet)throw new HttpError(404,'Sheet not found.');
  const evidence=parseEvidence(req.body,exam.QuestionCount,sheet.FileHash);
  const {rowCount}=await c.query('INSERT INTO "OmrScanEvidence" ("SheetId","MimeType","ImageBytes","Template") VALUES ($1,$2,$3,$4::jsonb) ON CONFLICT DO NOTHING',[sheetId,evidence.mimeType,evidence.bytes,JSON.stringify(evidence.template)]);
  if(!rowCount)throw new HttpError(409,'Original evidence already saved.');
 });
 res.status(201).json({success:true});
});
router.get('/:id/sheets/:sheetId/evidence',async(req,res)=>{
 const id=positiveId(req.params.id,'exam'),sheetId=positiveId(req.params.sheetId,'sheet');
 const evidence=await withPgTransaction(async c=>{
  await sheetExam(c,req,id,true);
  const {rows:[row]}=await c.query('SELECT v."MimeType",v."ImageBytes",v."Template" FROM "OmrScanEvidence" v JOIN "OmrSheets" s USING ("SheetId") WHERE s."ExamId"=$1 AND s."SheetId"=$2',[id,sheetId]);
  if(!row)throw new HttpError(404,'No original scan evidence saved.');
  return row;
 });
 res.json({data:{mimeType:evidence.MimeType,image:evidence.ImageBytes.toString('base64'),template:evidence.Template}});
});
async function compilation(c,exam){
 const {rows}=await c.query('SELECT "SheetId","RollNumber","KeyRevision","ReviewRevision","Observations","ReviewedObservations" FROM "OmrSheets" WHERE "ExamId"=$1 ORDER BY "SheetId" LIMIT 5001',[exam.ExamId]);
 if(rows.length>5000)throw new HttpError(409,'Exam exceeds compilation limit of 5000 sheets.');
 return compile(exam,rows);
}
router.get('/:id/results',async(req,res)=>{
 const id=positiveId(req.params.id,'exam');
 const data=await withPgTransaction(async c=>{
  const exam=await sheetExam(c,req,id,true);
  await c.query('SELECT pg_advisory_xact_lock($1::int,$2::int)',[69123,id]);
  const {rows:[p]}=await c.query('SELECT "Snapshot","Digest","ApprovedAt","PublishedAt" FROM "OmrPublications" WHERE "ExamId"=$1',[id]);
  if(p)return {snapshot:p.Snapshot,digest:p.Digest,status:p.PublishedAt?'published':'approved',approvedAt:p.ApprovedAt,publishedAt:p.PublishedAt,canApprove:req.user.role==='Admin'};
  return {...await compilation(c,exam),status:'draft',canApprove:req.user.role==='Admin'};
 });
 res.json({data});
});
router.post('/:id/results/approve',async(req,res)=>{
 if(req.user.role!=='Admin')throw new HttpError(403,'Administrator approval required.');
 const id=positiveId(req.params.id,'exam');
 await withPgTransaction(async c=>{
  const exam=await sheetExam(c,req,id,true);
  await ensureEditable(c,id);
  const {snapshot,digest}=await compilation(c,exam);
  if(!snapshot.studentCount||snapshot.pending)throw new HttpError(409,'All uploaded sheets must be verified before approval.');
  if(req.body?.digest!==digest||req.body?.confirmedCount!==snapshot.studentCount)throw new HttpError(409,'Reload results and confirm the exact uploaded student count.');
  await c.query('INSERT INTO "OmrPublications" ("ExamId","Snapshot","Digest","ApprovedBy") VALUES ($1,$2::jsonb,$3,$4)',[id,JSON.stringify(snapshot),digest,req.user.userId]);
 });
 res.status(201).json({success:true});
});
router.post('/:id/results/publish',async(req,res)=>{
 if(req.user.role!=='Admin')throw new HttpError(403,'Administrator publishing required.');
 const id=positiveId(req.params.id,'exam');
 await withPgTransaction(async c=>{
  await sheetExam(c,req,id,true);
  await c.query('SELECT pg_advisory_xact_lock($1::int,$2::int)',[69123,id]);
  const {rowCount}=await c.query('UPDATE "OmrPublications" SET "PublishedAt"=now(),"PublishedBy"=$2 WHERE "ExamId"=$1 AND "PublishedAt" IS NULL AND "Digest"=$3',[id,req.user.userId,req.body?.digest||'']);
  if(!rowCount)throw new HttpError(409,'Approved unpublished snapshot not found.');
 });
 res.json({success:true});
});
const {renderPdf}=require('../omr/pdfImport');
router.post('/:id/pdf-page',express.raw({type:'application/pdf',limit:'4mb'}),async(req,res)=>{
 const id=positiveId(req.params.id,'exam');
 await withPgTransaction(async c=>{await sheetExam(c,req,id,true);});
 const page=Number(req.query.page||1);
 const result=await renderPdf(req.body,page);
 res.set('Cache-Control','no-store');
 res.json({data:{page,count:result.count,image:result.bytes.toString('base64')}});
});
const {recognizeCrop}=require('../omr/textRecognition');
router.get('/:id/ocr-capability',async(req,res)=>{
 const id=positiveId(req.params.id,'exam');
 await withPgTransaction(async c=>{await sheetExam(c,req,id,true);});
 res.set('Cache-Control','no-store').json({data:{enabled:process.env.OMR_ENABLE_TESSERACT==='YES'}});
});
router.post('/:id/ocr-roll',express.raw({type:'image/png',limit:'1mb'}),async(req,res)=>{
 const id=positiveId(req.params.id,'exam');
 await withPgTransaction(async c=>{await sheetExam(c,req,id,true);});
 const result=await recognizeCrop(req.body,Number(req.query.digits),req.query.mode??'printed');
 res.set('Cache-Control','no-store').json({data:result});
});
module.exports=router;
