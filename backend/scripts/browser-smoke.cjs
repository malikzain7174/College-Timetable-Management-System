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
 const routes=["/","/sections","/departments","/subjects","/teachers","/rooms","/timeslots","/sectionsubjects","/teaching-groups","/timetable","/conflicts","/timetable-rules","/academic-operations","/teacher-accounts"];
 for(const route of routes){
   await page.goto(base+route);
   await page.locator(".main-content h1").waitFor();
   await page.waitForLoadState("networkidle");
   assert.notEqual((await page.locator(".main-content h1").innerText()).trim(),"Page not found");
   const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth+2);
   assert.equal(overflow,false,"Desktop viewport overflow at "+route);
 }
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
 await page.screenshot({path:path.join(out,"timetable-desktop.png"),fullPage:true});
 await page.setViewportSize({width:390,height:844});
 for(const route of routes){
   await page.goto(base+route);await page.locator(".main-content h1").waitFor();await page.waitForLoadState("networkidle");
   const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth+2);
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
 await teacherPage.screenshot({path:path.join(out,"teacher-portal.png"),fullPage:true});
 await teacherContext.close();
 assert.deepEqual(errors,[]);
 console.log("Authenticated browser smoke: all "+routes.length+" admin routes on desktop and mobile, department create, lock/unlock, downloads, mobile navigation and teacher portal passed.");
}
main().catch(error=>{console.error(error);process.exitCode=1;}).finally(async()=>{if(browser)await browser.close();if(server)await new Promise(resolve=>server.close(resolve));await closePgPool();});
