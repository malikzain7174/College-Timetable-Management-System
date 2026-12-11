"use strict";
const {getPgPool,withPgTransaction}=require("./client");
const {HttpError}=require("../lib/httpError");
const {createHash}=require("node:crypto");
const headers={subjects:["SubjectCode","SubjectName","DepartmentCode","WeeklyPeriods","CreditHours","Practical"],teachers:["EmployeeCode","FirstName","LastName","DepartmentCodes","SubjectCodes","Email","Phone","Designation"],assignments:["SectionCode","SubjectCode","EmployeeCode"]};
function string(v,max,required=true){const s=String(v??"").trim();if((required&&!s)||s.length>max)throw Error("Required value missing or exceeds "+max+" characters.");return s;}
function int(v,min,max){const n=Number(v);if(String(v??"").trim()===""||!Number.isInteger(n)||n<min||n>max)throw Error("Enter an integer between "+min+" and "+max+".");return n;}
const codes=v=>[...new Set(string(v,500).split(/[,;]+/).map(s=>s.trim()).filter(Boolean))];
async function build(db,body){
 const kind=body.kind,rows=body.rows;
 if(!Object.hasOwn(headers,kind)||!Array.isArray(rows)||!rows.length||rows.length>250)throw new HttpError(400,"Choose an import type and 1 to 250 data rows.");
 const [departments,subjects,teachers,sections,existing,skills]=await Promise.all([
 db.query('SELECT "DepartmentCode","DepartmentId","IsActive" FROM "Departments" ORDER BY "DepartmentId"'),
 db.query('SELECT "SubjectCode","SubjectId","IsActive","WeeklyHours" FROM "Subjects" ORDER BY "SubjectId"'),
 db.query('SELECT "EmployeeCode","TeacherId","IsActive" FROM "Teachers" ORDER BY "TeacherId"'),
 db.query('SELECT "SectionCode","SectionId","IsActive" FROM "Sections" ORDER BY "SectionId"'),
 db.query('SELECT "SectionId","SubjectId" FROM "SectionSubjects" ORDER BY "SectionId","SubjectId"'),
 db.query('SELECT "TeacherId","SubjectId" FROM "TeacherSubjects" ORDER BY "TeacherId","SubjectId"')]);
 const make=(result,key)=>new Map(result.rows.map(r=>[String(r[key]).toUpperCase(),r]));
 const d=make(departments,"DepartmentCode"),s=make(subjects,"SubjectCode"),t=make(teachers,"EmployeeCode"),c=make(sections,"SectionCode");
 const assigned=new Set(existing.rows.map(r=>r.SectionId+":"+r.SubjectId)),qualified=new Set(skills.rows.map(r=>r.TeacherId+":"+r.SubjectId));
 const lookup=(map,key,label)=>{const row=map.get(String(key).toUpperCase());if(!row||!row.IsActive)throw Error(label+" is missing or inactive: "+key);return row;};
 const seen=new Set(),errors=[],records=[];
 for(const [i,r] of rows.entries()){
   try{
    if(!r||typeof r!=="object"||Array.isArray(r)||Object.keys(r).some(k=>!headers[kind].includes(k)))throw Error("Use the provided template headers.");
    let record,key;
    if(kind==="subjects"){
     const code=string(r.SubjectCode,30).toUpperCase(),name=string(r.SubjectName,100),dep=lookup(d,string(r.DepartmentCode,50),"Department");
     key=code;if(s.has(key))throw Error("Subject code already exists.");
     const practical=String(r.Practical??"no").trim().toLowerCase();if(!["yes","no","true","false","1","0"].includes(practical))throw Error("Practical must be Yes or No.");
     const credit=String(r.CreditHours??"").trim()===""?null:Number(r.CreditHours);if(credit!==null&&(!Number.isFinite(credit)||credit<0||credit>99.9||Math.abs(credit*10-Math.round(credit*10))>1e-6))throw Error("Invalid credit hours.");
     record={code,name,department:dep.DepartmentId,weekly:int(r.WeeklyPeriods,1,100),credit,practical:["yes","true","1"].includes(practical)?1:0};
    }else if(kind==="teachers"){
     const code=string(r.EmployeeCode,30).toUpperCase();key=code;if(t.has(key))throw Error("Employee code already exists.");
     const deps=codes(r.DepartmentCodes).map(v=>lookup(d,v,"Department").DepartmentId);
     const subs=codes(r.SubjectCodes).map(v=>lookup(s,v,"Subject").SubjectId);
     if(!deps.length||!subs.length)throw Error("At least one department and subject are required.");
     const email=string(r.Email,150,false);if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw Error("Invalid email.");
     record={code,first:string(r.FirstName,50),last:string(r.LastName,50,false),deps:[...new Set(deps)],subs:[...new Set(subs)],email,phone:string(r.Phone,30,false),designation:string(r.Designation,100,false)};
    }else{
     const section=lookup(c,string(r.SectionCode,50),"Section"),subject=lookup(s,string(r.SubjectCode,30),"Subject"),teacher=lookup(t,string(r.EmployeeCode,30),"Teacher");
     key=section.SectionId+":"+subject.SubjectId;
     if(assigned.has(key))throw Error("This section already has the subject assigned.");
     if(!qualified.has(teacher.TeacherId+":"+subject.SubjectId))throw Error("Teacher is not assigned to teach this subject.");
     record={section:section.SectionId,subject:subject.SubjectId,teacher:teacher.TeacherId,weekly:subject.WeeklyHours};
    }
    if(seen.has(key))throw Error("Duplicate row in this workbook.");
    seen.add(key);records.push(record);
   }catch(e){errors.push({row:i+2,message:e.message});}
 }
 const fingerprint=createHash("sha256").update(JSON.stringify([kind,records,errors])).digest("hex");
 return {kind,records,errors,fingerprint,canApply:!errors.length,count:records.length};
}
async function bulkImport(body={},apply=false){
 if(!apply){const {records,...preview}=await build(getPgPool(),body);return preview;}
 return withPgTransaction(async db=>{
   await db.query("SELECT pg_advisory_xact_lock(hashtextextended('timetable:bulk-import',0))");
   const {rows:sessions}=await db.query('SELECT "AcademicSessionId" FROM "AcademicSessions" ORDER BY "AcademicSessionId"');
   for(const session of sessions)await db.query("SELECT pg_advisory_xact_lock(hashtextextended($1::text,0))",["timetable:session:"+session.AcademicSessionId]);
   const p=await build(db,body);if(!p.canApply||p.fingerprint!==body.fingerprint)throw new HttpError(409,"Import validation changed. Preview again.");
   for(const r of p.records){
    if(p.kind==="subjects")await db.query('INSERT INTO "Subjects" ("SubjectCode","SubjectName","DepartmentId","WeeklyHours","CreditHours","IsPractical","IsActive","CreatedAt") VALUES($1,$2,$3,$4,$5,$6,1,now())',[r.code,r.name,r.department,r.weekly,r.credit,r.practical]);
    else if(p.kind==="teachers"){
     const {rows:[teacher]}=await db.query('INSERT INTO "Teachers" ("DepartmentId","EmployeeCode","FirstName","LastName","Email","Phone","Designation","IsActive","CreatedAt") VALUES($1,$2,$3,$4,$5,$6,$7,1,now()) RETURNING "TeacherId"',[r.deps[0],r.code,r.first,r.last||null,r.email||null,r.phone||null,r.designation||null]);
     for(const dep of r.deps)await db.query('INSERT INTO "TeacherDepartments" ("TeacherId","DepartmentId") VALUES($1,$2)',[teacher.TeacherId,dep]);
     for(const sub of r.subs)await db.query('INSERT INTO "TeacherSubjects" ("TeacherId","SubjectId") VALUES($1,$2)',[teacher.TeacherId,sub]);
    }else await db.query('INSERT INTO "SectionSubjects" ("SectionId","SubjectId","TeacherId","WeeklyHours","IsActive","CreatedAt") VALUES($1,$2,$3,$4,1,now())',[r.section,r.subject,r.teacher,r.weekly]);
   }
   return {created:p.count,kind:p.kind};
 });
}
module.exports={bulkImport,headers};
