"use strict";
const assert=require("node:assert/strict");
const fs=require("node:fs/promises");
const path=require("node:path");
const database=decodeURIComponent(new URL(process.env.DATABASE_URL).pathname.slice(1));
if(process.env.RUN_PG_TESTS!=="1"||!/_test$|_dev$/i.test(database))throw Error("Browser tests require a disposable database.");
const {chromium}=require(process.env.PLAYWRIGHT_MODULE);
const registry=require("../postgres");
const {getPgPool,closePgPool}=require("../postgres/client");
const accounts=require("../postgres/teacherAccountService");
const app=require("../server");
const out=process.env.BROWSER_TEST_ARTIFACTS||"/tmp/timetable-browser-artifacts";
const password="test-only-browser-passphrase-2026";
let browser,server;
async function login(page,base,username,secret){
  await page.goto(base+"/");
  await page.getByLabel("Username",{exact:true}).fill(username);
  await page.getByLabel("Password",{exact:true}).fill(secret);
  await page.getByRole("button",{name:"Show password",exact:true}).click();
  assert.equal(await page.getByLabel("Password",{exact:true}).getAttribute("type"),"text");
  await page.getByRole("button",{name:"Hide password",exact:true}).click();
  await page.getByRole("button",{name:"Sign in",exact:true}).click();
  await page.locator(".main-content h1").waitFor();
}
async function main(){
 await fs.mkdir(out,{recursive:true});
 await registry.authService.provisionAdmin("ci-browser-admin",password,false);
 await getPgPool().query(`INSERT INTO "TimetableRules" ("RuleCode","RuleName","RuleType","ScopeType","RuleValue","IsEnabled","IsMandatory","Priority")
  SELECT 'TEACHER_SAME_TIME','Teacher Same Time Conflict','Mandatory','Global','{}',1,1,1
  WHERE NOT EXISTS (SELECT 1 FROM "TimetableRules" WHERE "RuleCode"='TEACHER_SAME_TIME' AND "ScopeType"='Global')`);
 await getPgPool().query(`INSERT INTO "TimetableRules" ("RuleCode","RuleName","RuleType","ScopeType","RuleValue","IsEnabled","IsMandatory","Priority")
  SELECT 'TEACHER_DAILY_MAX','Teacher Daily Maximum Lectures','Maximum','Global','{"maxLectures":6}',1,0,10
  WHERE NOT EXISTS (SELECT 1 FROM "TimetableRules" WHERE "RuleCode"='TEACHER_DAILY_MAX' AND "ScopeType"='Global')`);
 const {rows:[teacher]}=await getPgPool().query('SELECT "UserId" FROM "Users" WHERE "Username"=$1',["ci-teacher"]);
 if(!teacher)throw Error("Integration fixture teacher account missing.");
 await accounts.changeAccount(teacher.UserId,{IsActive:true,Password:password});
 server=app.listen(0,"127.0.0.1");
 await new Promise(resolve=>server.once("listening",resolve));
 const base="http://127.0.0.1:"+server.address().port;
 browser=await chromium.launch({headless:true});
 const context=await browser.newContext({viewport:{width:1440,height:900},acceptDownloads:true});
 const page=await context.newPage();
 const errors=[];
 page.on("pageerror",error=>errors.push(error.message));
 page.on("response",response=>{if(response.url().startsWith(base)&&response.status()>=500)errors.push(response.status()+" "+response.url());});
 page.on("dialog",dialog=>{errors.push("Unexpected blocking dialog: "+dialog.message());return dialog.dismiss();});
 await login(page,base,"ci-browser-admin",password);
 await page.getByRole("heading",{name:"Dashboard",exact:true}).waitFor();
 const routes=["/","/sections","/departments","/subjects","/teachers","/rooms","/timeslots","/sectionsubjects","/teaching-groups","/timetable","/conflicts","/timetable-rules","/academic-operations","/teacher-accounts","/workspace-settings","/omr-exams"];
 for(const route of routes){
   await page.goto(base+route);
   await page.locator(".main-content h1").waitFor();
   await page.waitForLoadState("networkidle");
   assert.notEqual((await page.locator(".main-content h1").innerText()).trim(),"Page not found");
   const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth+2);
   assert.equal(overflow,false,"Desktop viewport overflow at "+route);
 }
 await page.goto(base+"/omr-exams");
 await page.getByRole("heading",{name:"Examination & OMR",exact:true}).waitFor();
 const assignment=page.getByLabel("Class and subject");
 await assignment.locator("option").nth(1).waitFor({state:"attached"});
 await assignment.selectOption({index:1});
 const examTitle="Browser OMR QA "+Date.now();
 await page.getByLabel("Exam title").fill(examTitle);
 await page.getByLabel("Exam date").fill("2026-01-01");
 await page.getByLabel("MCQs",{exact:true}).fill("4");
 await page.getByRole("button",{name:"Create exam",exact:true}).click();
 await page.getByRole("heading",{name:"Master key: "+examTitle,exact:true}).waitFor();
 const template={aspectRatio:1,questions:Array.from({length:4},(_,q)=>Array.from({length:4},(_,a)=>({x:.2+a*.2,y:.2+q*.2,r:.035})))};
 const png=await page.evaluate(t=>{
  const canvas=document.createElement("canvas");canvas.width=canvas.height=400;
  const c=canvas.getContext("2d");c.fillStyle="white";c.fillRect(0,0,400,400);
  t.questions.forEach((row,q)=>row.forEach((b,a)=>{
   c.beginPath();c.arc(b.x*400,b.y*400,b.r*400,0,Math.PI*2);c.strokeStyle="black";c.lineWidth=1;c.stroke();
   if(a===q){c.fillStyle="black";c.fill();}
  }));
  return canvas.toDataURL("image/png").split(",")[1];
 },template);
 await page.getByLabel("Upload master key file",{exact:true}).setInputFiles({name:"qa-key.txt",mimeType:"text/plain",buffer:Buffer.from("A,B,C,D")});
 await page.getByText("qa-key.txt",{exact:true}).waitFor();
 assert.equal(await page.getByLabel("Answers",{exact:true}).inputValue(),"ABCD");
 await page.getByLabel("Upload master key file",{exact:true}).setInputFiles({name:"qa-key.png",mimeType:"application/octet-stream",buffer:Buffer.from(png,"base64")});
 await page.getByText("qa-key.png",{exact:true}).waitFor();
 const keyCanvas=page.getByLabel("Answer key calibration canvas",{exact:true});
 await keyCanvas.waitFor();
 await page.getByLabel("Bubble radius (fraction of shorter page edge)",{exact:true}).fill("0.035");
 const bounds=await keyCanvas.boundingBox();
 for(const [x,y] of [[.2,.2],[.8,.2],[.2,.8]])await keyCanvas.click({position:{x:Math.round(bounds.width*x),y:Math.round(bounds.height*y)}});
 await page.getByRole("button",{name:"Add block",exact:true}).click();
 await page.getByRole("button",{name:"Use mapped layout",exact:true}).click();
 await page.getByLabel("Uploaded answer key image preview",{exact:true}).waitFor();
 await page.getByRole("button",{name:"Analyze image",exact:true}).click();
 await page.getByText("4 of 4 single filled candidates · 0 need review",{exact:true}).waitFor();
 await page.getByLabel("Answers",{exact:true}).fill("");
 await page.getByRole("button",{name:"Copy to editable answers",exact:true}).click();
 assert.equal(await page.getByLabel("Answers",{exact:true}).inputValue(),"ABCD");

 await page.getByRole("button",{name:"Save draft",exact:true}).click();
 await page.getByText("Draft saved. Verify and lock when ready.",{exact:true}).waitFor();
 page.removeAllListeners("dialog");
 page.once("dialog",dialog=>dialog.accept());
 await page.getByRole("button",{name:"Verify and lock",exact:true}).click();
 await page.getByText("Answer key locked.",{exact:true}).waitFor();
 assert.equal(await page.getByLabel("Answers",{exact:true}).isDisabled(),true);
 await page.getByRole("heading",{name:"Bulk student OMR sheets",exact:true}).waitFor();
 assert.equal(await page.getByRole("heading",{name:"Create examination",exact:true}).isVisible(),false);
 await page.getByLabel(/Student images, ZIP or PDF/).setInputFiles({name:"qa-sheet.png",mimeType:"application/octet-stream",buffer:Buffer.from(png,"base64")});
 await page.getByText("Layout needed",{exact:true}).waitFor();
 assert.equal(await page.getByRole("button",{name:"Process / retry unsaved sheets",exact:true}).isDisabled(),true);
 const sheetCanvas=page.getByLabel("Student sheet calibration canvas",{exact:true});
 await sheetCanvas.waitFor();
 await page.getByLabel("Bubble radius (fraction of shorter page edge)",{exact:true}).filter({visible:true}).fill("0.035");
 const sheetBounds=await sheetCanvas.boundingBox();
 for(const [x,y] of [[.2,.2],[.8,.2],[.2,.8]])await sheetCanvas.click({position:{x:Math.round(sheetBounds.width*x),y:Math.round(sheetBounds.height*y)}});
 await page.getByRole("button",{name:"Add block",exact:true}).click();
 await page.getByRole("button",{name:"Use mapped layout",exact:true}).click();
 await page.getByText("Template ready",{exact:true}).waitFor();
 await page.getByRole("button",{name:"Master key",exact:true}).click();
 await page.getByRole("button",{name:"Student sheets",exact:true}).click();
 await page.getByText("1 sheet selected",{exact:true}).waitFor();
 await page.getByLabel("Roll number for qa-sheet.png").fill("0001");
 await page.getByLabel("Confirm roll number",{exact:true}).check();
 await page.getByRole("button",{name:"Process / retry unsaved sheets",exact:true}).click();
 await page.getByText("1 / 1 records saved",{exact:true}).waitFor();
 await page.getByRole("button",{name:"Continue to review",exact:true}).click();
 await page.getByRole("button",{name:"Review",exact:true}).click();
 await page.getByRole("heading",{name:"Review roll number 0001",exact:true}).waitFor();
 for(let q=1;q<=4;q++)await page.getByLabel("Question "+q+" verified marking",{exact:true}).selectOption("ABCD"[q-1]);
 await page.getByRole("button",{name:"Save verification",exact:true}).click();
 await page.getByText("Review saved.",{exact:true}).waitFor();
 await page.getByRole("button",{name:"Close review",exact:true}).click();
 await page.getByRole("button",{name:"Results & reports",exact:true}).click();
 await page.getByRole("button",{name:"Compile / refresh results",exact:true}).click();
 await page.getByRole("cell",{name:"4 / 4",exact:true}).waitFor();
 await page.getByLabel("I confirm all 1 expected student sheets are included and verified.").check();
 page.once("dialog",dialog=>dialog.accept());
 await page.getByRole("button",{name:"Approve results",exact:true}).click();
 await page.getByRole("button",{name:"Publish results",exact:true}).waitFor();
 page.once("dialog",dialog=>dialog.accept());
 await page.getByRole("button",{name:"Publish results",exact:true}).click();
 await page.getByText(/Published internally on/).waitFor();
 assert.equal(await page.getByRole("heading",{name:"Bulk student OMR sheets",exact:true}).count(),0);
 await page.screenshot({path:path.join(out,"omr-exam-desktop.png"),fullPage:true});
 // Standard HSSC-I workflow: upload one named scan, click once, and see marks.
 await page.getByRole("button",{name:"Exams",exact:true}).click();
 const autoTitle="HSSC automatic QA "+Date.now();
 await page.getByLabel("Exam title").fill(autoTitle);
 await page.getByLabel("MCQs",{exact:true}).fill("80");
 await page.getByRole("button",{name:"Create exam",exact:true}).click();
 await page.getByRole("heading",{name:"Master key: "+autoTitle,exact:true}).waitFor();
 await page.getByLabel("Answers",{exact:true}).fill("ABCD".repeat(20));
 await page.getByRole("button",{name:"Save draft",exact:true}).click();
 await page.getByText("Draft saved. Verify and lock when ready.",{exact:true}).waitFor();
 page.once("dialog",dialog=>dialog.accept());
 await page.getByRole("button",{name:"Verify and lock",exact:true}).click();
 await page.getByRole("heading",{name:"Bulk student OMR sheets",exact:true}).waitFor();
 const {hsscReference}=await import("../frontend/src/services/omrHssc.js");
 const standard=hsscReference(1532,2048);
 const standardPng=await page.evaluate(t=>{
  const canvas=document.createElement("canvas");canvas.width=1532;canvas.height=2048;
  const ctx=canvas.getContext("2d"),width=1532,height=2048,image=ctx.createImageData(width,height);
  image.data.fill(185);for(let i=3;i<image.data.length;i+=4)image.data[i]=255;
  t.questions.forEach((q,i)=>q.forEach((b,j)=>{
   const x=b.x*width,y=b.y*height,r=b.r*width;
   for(let yy=Math.floor(y-r-2);yy<=y+r+2;yy++)for(let xx=Math.floor(x-r-2);xx<=x+r+2;xx++){
    const d=Math.hypot(xx-x,yy-y)/r;
    if((j===i%4&&d<=1)||Math.abs(d-1)<.09)image.data.set([0,0,0],(yy*width+xx)*4);
   }
  }));
  for(const [q,j,type] of [[2,0,"hollow"],[16,3,"correction"],[63,1,"partial"]]){
   const b=t.questions[q][j],r=b.r*width,cx=b.x*width,cy=b.y*height;
   for(let y=Math.floor(cy-r);y<=cy+r;y++)for(let x=Math.floor(cx-r);x<=cx+r;x++){
    const dx=(x-cx)/r,dy=(y-cy)/r,d=Math.hypot(dx,dy);let color=null;
    if(type==="hollow"&&d>=.38&&d<=.73)color=[25,25,25];
    if(type==="correction"&&d<=.7)color=[245,245,245];
    if(type==="partial"&&d<=.5&&dx>.05)color=[20,35,125];
    if(color)image.data.set(color,(y*width+x)*4);
   }
  }
  ctx.putImageData(image,0,0);
  return canvas.toDataURL("image/png").split(",")[1];
 },standard);
 await page.getByLabel("Student images, ZIP or PDF",{exact:true}).setInputFiles({name:"OMR_0000001.png",mimeType:"image/png",buffer:Buffer.from(standardPng,"base64")});
 const check=page.getByRole("button",{name:"Start Checking",exact:true});
 await check.waitFor();assert.equal(await check.isEnabled(),true);
 assert.equal(await page.getByLabel("Roll number for OMR_0000001.png").isVisible(),false);
 await check.click();
 await page.getByText("1 / 1 records saved",{exact:true}).waitFor({timeout:90000});
 await page.getByRole("cell",{name:"77 / 80",exact:true}).waitFor();
 const graded=page.getByRole("row").filter({has:page.getByRole("cell",{name:"OMR_0000001.png",exact:true})});
 assert.equal(await graded.getByRole("cell",{name:"3",exact:true}).count(),1);
 await page.getByRole("button",{name:"Start new batch",exact:true}).click();
 await page.getByLabel("Student images, ZIP or PDF",{exact:true}).setInputFiles({name:"OMR_0000001.png",mimeType:"image/png",buffer:Buffer.from(standardPng,"base64")});
 page.once("dialog",dialog=>dialog.accept());
 await check.click();
 await page.getByText("1 / 1 records saved",{exact:true}).waitFor({timeout:90000});
 await page.getByRole("cell",{name:"77 / 80",exact:true}).waitFor();
 await page.getByRole("button",{name:"View results",exact:true}).click();
 await page.getByRole("cell",{name:"77 / 80",exact:true}).waitFor();
 page.on("dialog",dialog=>{errors.push("Unexpected blocking dialog: "+dialog.message());return dialog.dismiss();});
 await page.goto(base+"/subjects");
 await page.getByRole("row").filter({has:page.getByRole("cell",{name:"CI Science",exact:true})}).getByRole("cell",{name:"CI Computing",exact:true}).waitFor();
 await page.getByRole("row").filter({has:page.getByRole("cell",{name:"CI Elective",exact:true})}).getByRole("cell",{name:"CI Computing",exact:true}).waitFor();
 assert.equal(await page.getByRole("columnheader",{name:"ID",exact:true}).count(),0);
 await page.goto(base+"/rooms");await page.getByRole("row").filter({has:page.getByRole("cell",{name:"CI-R1",exact:true})}).getByRole("cell",{name:"CI Campus",exact:true}).waitFor();
 await page.goto(base+"/teachers");await page.getByRole("button",{name:"Add Teacher",exact:false}).click();
 const pick=page.getByRole("button",{name:/Choose departments/i});
 await pick.click();await page.getByRole("searchbox",{name:"Search Departments"}).fill("CI Computing");
 await page.locator(".teacher-picker-options").first().getByRole("checkbox",{name:/CI Computing/}).check();
 await page.getByRole("button",{name:"Remove CI Computing"}).waitFor();
 await page.screenshot({path:path.join(out,"teacher-form.png"),fullPage:true});
 await page.goto(base+"/timeslots");await page.getByText("2 teaching periods / week",{exact:true}).waitFor();
 await page.getByText("1 breaks / week",{exact:true}).waitFor();
 await page.getByRole("button",{name:"Quick Schedule Builder",exact:true}).click();
 await page.getByLabel("First period starts").fill("08:10");await page.getByLabel("Last period (minutes)").fill("40");
 await page.getByRole("button",{name:"Preview new timings"}).click();
 await page.getByRole("heading",{name:/Preview ·/}).waitFor();
 await page.screenshot({path:path.join(out,"bulk-timing.png"),fullPage:true});
 await page.goto(base+"/workspace-settings");await page.getByLabel("Test recipient email").fill("qa@example.invalid");
 await page.getByRole("button",{name:"Save test recipient"}).click();await page.getByText("Test recipient updated.").waitFor();
 assert.equal(await page.getByRole("button",{name:"Send test email"}).isDisabled(),true);
 await page.goto(base+"/timetable-rules");await page.getByText("Always enforced",{exact:true}).first().waitFor();
 await page.getByText("CI Science / CI Elective · same period",{exact:true}).waitFor();
 await page.getByText("6 lectures/day",{exact:true}).first().waitFor();
 await page.getByText("High",{exact:true}).first().waitFor();
 await page.goto(base+"/departments");await page.getByRole("button",{name:"Add Department"}).click();
 await page.getByLabel("Department Name",{exact:true}).fill("Browser QA Department");
 await page.getByLabel("Department Code",{exact:true}).fill("BQA");
 await page.getByRole("button",{name:"Save Department",exact:true}).click();
 await page.getByText("Browser QA Department",{exact:true}).waitFor();
 await page.goto(base+"/sections");
 await page.getByRole("button",{name:"Add Section"}).waitFor();
 const add=await page.getByRole("button",{name:"Add Section"}).boundingBox();
 const heading=await page.locator(".sections-header h1").boundingBox();
 assert.ok(add.x>heading.x+heading.width/2,"Add Section action should be on the right");
 await page.getByRole("button",{name:"Add Section"}).click();
 await page.locator(".section-form-card").waitFor();
 await page.screenshot({path:path.join(out,"sections-desktop.png"),fullPage:true});
 await page.goto(base+"/timetable");
 await page.locator(".tt-export-details summary").click();
 await page.getByRole("button",{name:"Export Excel",exact:true}).waitFor();
 const session=await registry.timetableEntryService.getAllTimetableEntries();
 assert.ok(session.length>0,"Integration fixture should contain a timetable.");
 await page.locator("#tt-session").selectOption(String(session[0].AcademicSessionId));
 const lock=page.getByRole("button",{name:"Lock",exact:true}).first();
 await lock.waitFor();await lock.click();
 const unlock=page.getByRole("button",{name:"Unlock",exact:true}).first();await unlock.waitFor();await unlock.click();
 for(const [label,file] of [["Export Excel","timetable.xlsx"],["Export PDF","timetable.pdf"]]){
   const [download]=await Promise.all([page.waitForEvent("download"),page.getByRole("button",{name:label,exact:true}).click()]);
   await download.saveAs(path.join(out,file));
   const bytes=await fs.readFile(path.join(out,file));
   assert.ok(bytes.length>500);
   assert.equal(bytes.subarray(0,label==="Export Excel"?2:5).toString(),label==="Export Excel"?"PK":"%PDF-");
 }
 await page.getByRole("button",{name:/Class Wise/}).click();
 await page.locator(".tt-class-report-table").first().waitFor();
 assert.equal(await page.locator(".tt-class-report-table").first().locator(".tt-report-period-head").count(),2);
 assert.equal(await page.locator(".tt-class-report-table").first().locator(".tt-report-break-head").count(),1);
 const header=await page.locator(".tt-class-report-table").first().locator("thead tr").first().locator("th").allTextContents();
 assert.deepEqual(header.map(x=>x.trim()),["LEC","1","BREAK","2"]);
 const parallelCell=page.locator(".tt-class-report-table td.tt-report-content-cell").filter({hasText:"CI Science"}).filter({hasText:"CI Elective"});
 await parallelCell.waitFor();
 assert.equal(await parallelCell.getByText("Parallel elective",{exact:true}).count(),2);
 await page.screenshot({path:path.join(out,"timetable-desktop.png"),fullPage:true});
 await page.setViewportSize({width:390,height:844});
 for(const route of routes){
   await page.goto(base+route);await page.locator(".main-content h1").waitFor();await page.waitForLoadState("networkidle");
   const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth+2);
   if(overflow){
     const details=await page.evaluate(()=>({viewport:innerWidth,document:document.documentElement.scrollWidth,offenders:[...document.querySelectorAll("body *")].map(el=>({tag:el.tagName,className:typeof el.className==="string"?el.className:"",rect:el.getBoundingClientRect()})).filter(x=>x.rect.width>0&&x.rect.right>innerWidth+2).sort((a,b)=>b.rect.right-a.rect.right).slice(0,12).map(x=>({tag:x.tag,className:x.className,right:Math.round(x.rect.right),width:Math.round(x.rect.width)}))})); 
     console.error("Mobile overflow diagnostics",JSON.stringify(details));
   }
   assert.equal(overflow,false,"Mobile viewport overflow at "+route);
   assert.equal(await page.locator("#workspace-nav").isVisible(),false,"Mobile sidebar should be closed by default.");
 }
 await page.getByRole("button",{name:"Menu",exact:true}).click();
 await page.getByRole("navigation",{name:"Main navigation"}).waitFor();
 await page.getByRole("link",{name:"Sections",exact:true}).click();
 await page.getByRole("button",{name:"Add Section"}).waitFor();
 assert.equal(await page.locator("#workspace-nav").isVisible(),false);
 await page.getByRole("button",{name:"Add Section"}).click();
 await page.screenshot({path:path.join(out,"sections-mobile.png"),fullPage:true});
 await context.close();
 const teacherContext=await browser.newContext({viewport:{width:1280,height:800}});
 const teacherPage=await teacherContext.newPage();
 teacherPage.on("pageerror",error=>errors.push(error.message));
 await login(teacherPage,base,"ci-teacher",password);
 await teacherPage.getByRole("heading",{name:"My Timetable",exact:true}).waitFor();
 await teacherPage.getByRole("heading",{name:"Schedule updates and substitute duties"}).waitFor();
 assert.equal(await teacherPage.getByRole("link",{name:"Teacher Accounts",exact:true}).count(),0);
 assert.equal(await teacherPage.getByRole("link",{name:"Settings",exact:true}).count(),0);
 await teacherPage.screenshot({path:path.join(out,"teacher-portal.png"),fullPage:true});
 await teacherContext.close();
 assert.deepEqual(errors,[]);
 console.log("Authenticated browser smoke: all "+routes.length+" admin routes on desktop and mobile, department create, lock/unlock, downloads, mobile navigation and teacher portal passed.");
}
main().catch(error=>{console.error(error);process.exitCode=1;}).finally(async()=>{if(browser)await browser.close();if(server)await new Promise(resolve=>server.close(resolve));await closePgPool();});
