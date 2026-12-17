const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID,createHash}=require('node:crypto');
test('OMR HTTP lifecycle with real PostgreSQL', {skip:process.env.OMR_HTTP_ACCEPTANCE!=='YES'},async()=>{
 const express=require('express');
 const {getPgPool,closePgPool}=require('../postgres/client');
 const urlConfig=new URL(process.env.DATABASE_URL);
 assert.equal(urlConfig.hostname,'localhost','Disposable local database required');
 assert.equal(urlConfig.pathname,'/timetable_test','Disposable test database required');
 const pool=getPgPool();
 let server,examId,teacherExamId;
 try{
  const {rows:[fixture]}=await pool.query('SELECT a."SectionSubjectId",a."TeacherId",u."UserId" FROM "SectionSubjects" a CROSS JOIN "Users" u WHERE a."IsActive"=1 AND a."TeacherId" IS NOT NULL LIMIT 1');
  assert.ok(fixture,'Seeded subject assignment and user required');
  const app=express();
  app.use(express.json());
  // Test-only identity injection: real router and database, not session authentication.
  app.use((req,res,next)=>{req.user={userId:req.get('x-test-outsider')?2147483647:fixture.UserId,role:req.get('x-test-role')||'Admin',teacherId:req.get('x-test-outsider')?2147483647:fixture.TeacherId};next();});
  app.use('/omr',require('../routes/omrExamRoutes'));
  app.use((err,req,res,next)=>res.status(err.statusCode||err.status||500).json({message:err.message}));
  server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
  const base='http://127.0.0.1:'+server.address().port+'/omr';
  async function call(method,path,body,status=200,headers={}){
   const res=await fetch(base+path,{method,headers:{'Content-Type':'application/json',...headers},body:body===undefined?undefined:JSON.stringify(body)});
   const json=await res.json();assert.equal(res.status,status,JSON.stringify(json));return json.data;
  }
  const teacherHeaders={'x-test-role':'Teacher'};
  const {rows:[other]}=await pool.query('SELECT a."SectionSubjectId" FROM "SectionSubjects" a JOIN "Sections" s USING ("SectionId") WHERE a."IsActive"=1 AND s."IsActive"=1 AND a."TeacherId" IS DISTINCT FROM $1 LIMIT 1',[fixture.TeacherId]);
  const assignment=other?.SectionSubjectId??fixture.SectionSubjectId;
  const teacherAssignments=await call('GET','/assignments',undefined,200,teacherHeaders);
  assert.ok(teacherAssignments.some(a=>a.SectionSubjectId===assignment));
  const teacherExam=await call('POST','/',{sectionSubjectId:null,title:'Independent teacher assessment '+randomUUID(),examDate:'2026-01-01',questionCount:4,marksPerCorrect:1},201,teacherHeaders);
  teacherExamId=teacherExam.ExamId;
  assert.equal(teacherExam.SectionSubjectId,null);
  const teacherUrl='/'+teacherExamId;
  const tk=await call('PUT',teacherUrl+'/key',{answers:'ABCD'},200,teacherHeaders);
  await call('POST',teacherUrl+'/key/lock',{revision:tk.Revision},200,teacherHeaders);
  await call('GET',teacherUrl+'/results',undefined,200,teacherHeaders);
  await call('GET',teacherUrl+'/key',undefined,404,{'x-test-role':'Teacher','x-test-outsider':'1'});
  const exam=await call('POST','/',{sectionSubjectId:fixture.SectionSubjectId,title:'Synthetic OMR acceptance '+randomUUID(),examDate:'2026-01-01',questionCount:4,marksPerCorrect:1},201);
  examId=exam.ExamId;const url='/'+examId;
  await call('GET',url+'/key',undefined,404,{'x-test-role':'Teacher','x-test-outsider':'1'});
  const key=await call('PUT',url+'/key',{answers:'ABCD'});
  await call('POST',url+'/key/lock',{revision:key.Revision});
  await call('PUT',url+'/key',{answers:'DCBA'},409);
  const observations=['A','B','C','D'].map(option=>({kind:'solid',option,verified:true}));
  const payload={rollNumber:'001',fileHash:createHash('sha256').update(randomUUID()).digest('hex'),fileName:'synthetic.png',batchId:randomUUID(),observations};
  const sheet=await call('POST',url+'/sheets',payload,201);
  assert.equal(sheet.result.finalMarks,null);
  await call('POST',url+'/sheets',payload,409);
  await call('POST',url+'/results/approve',{},409);
  const review=await call('PUT',url+'/sheets/'+sheet.SheetId+'/review',{revision:0,decisions:[{kind:'solid',option:'A'},{kind:'tick',option:null},{kind:'blank',option:null},{kind:'solid',option:'A'}]});
  assert.equal(review.result.finalMarks,1);
  assert.equal(review.result.counts.invalid,1);
  await call('PUT',url+'/sheets/'+sheet.SheetId+'/review',{revision:0,decisions:observations},409);
  const result=await call('GET',url+'/results');
  const approval={digest:result.digest,confirmedCount:1};
  await call('POST',url+'/results/approve',approval,403,{'x-test-role':'Teacher'});
  await call('POST',url+'/results/approve',approval,201);
  await call('POST',url+'/sheets',{...payload,rollNumber:'002'},409);
  await call('POST',url+'/results/publish',{digest:result.digest});
  const published=await call('GET',url+'/results');assert.equal(published.status,'published');assert.equal(published.snapshot.rows[0].marks,1);
 }finally{
  if(server)await new Promise(resolve=>server.close(resolve));
  if(teacherExamId){await pool.query('DELETE FROM "OmrAnswerKeys" WHERE "ExamId"=$1',[teacherExamId]);await pool.query('DELETE FROM "OmrExams" WHERE "ExamId"=$1',[teacherExamId]);}
  if(examId){
   await pool.query('DELETE FROM "OmrPublications" WHERE "ExamId"=$1',[examId]);
   await pool.query('DELETE FROM "OmrReviewAudit" WHERE "SheetId" IN (SELECT "SheetId" FROM "OmrSheets" WHERE "ExamId"=$1)',[examId]);
   await pool.query('DELETE FROM "OmrScanEvidence" WHERE "SheetId" IN (SELECT "SheetId" FROM "OmrSheets" WHERE "ExamId"=$1)',[examId]);
   await pool.query('DELETE FROM "OmrSheets" WHERE "ExamId"=$1',[examId]);
   await pool.query('DELETE FROM "OmrAnswerKeys" WHERE "ExamId"=$1',[examId]);
   await pool.query('DELETE FROM "OmrExams" WHERE "ExamId"=$1',[examId]);
  }
  await closePgPool();
 }
});
