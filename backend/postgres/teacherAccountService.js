"use strict";
const bcrypt = require("bcryptjs");
const { getPgPool, withPgAdvisoryLock } = require("./client");
const { HttpError, positiveId } = require("../lib/httpError");

function passwordValue(password) {
  if (typeof password !== "string" || password.length < 12 || Buffer.byteLength(password) > 72) {
    throw new HttpError(400, "Use a password with at least 12 characters and at most 72 bytes.");
  }
  return password;
}

async function listAccounts() {
  return (await getPgPool().query(`
    SELECT t."TeacherId",t."EmployeeCode",concat_ws(' ',t."FirstName",NULLIF(t."LastName",'')) AS "TeacherName",
      t."IsActive" AS "TeacherIsActive",u."UserId",u."Username",u."IsActive" AS "AccountIsActive",u."LastLoginAt"
    FROM "Teachers" t LEFT JOIN "Users" u ON u."TeacherId"=t."TeacherId" AND u."Role"='Teacher'
    ORDER BY t."FirstName",t."LastName",t."TeacherId"
  `)).rows;
}

async function createAccount(body={}) {
  const teacherId=positiveId(body.TeacherId,"teacher");
  const username=typeof body.Username==="string"?body.Username.trim():"";
  if(!username||username.length>100) throw new HttpError(400,"Enter a username of at most 100 characters.");
  const hash=await bcrypt.hash(passwordValue(body.Password),12);
  try {
    return await withPgAdvisoryLock("timetable:teacher-accounts",async db=>{
      const {rows:[teacher]}=await db.query('SELECT "TeacherId","IsActive" FROM "Teachers" WHERE "TeacherId"=$1 FOR UPDATE',[teacherId]);
      if(!teacher||!teacher.IsActive) throw new HttpError(409,"Select an active teacher.");
      const {rows:[existing]}=await db.query('SELECT "UserId" FROM "Users" WHERE "TeacherId"=$1 AND "Role"=\'Teacher\'',[teacherId]);
      if(existing) throw new HttpError(409,"This teacher already has an account.");
      const {rows:[account]}=await db.query(`
        INSERT INTO "Users" ("TeacherId","Username","PasswordHash","Role","IsActive","AuthVersion")
        VALUES ($1,$2,$3,'Teacher',1,0) RETURNING "UserId","TeacherId","Username","IsActive"
      `,[teacherId,username,hash]);
      return account;
    });
  } catch(err) { if(err.code==="23505")throw new HttpError(409,"That username or teacher account already exists."); throw err; }
}

async function changeAccount(id,body={}) {
  const userId=positiveId(id,"teacher account");
  const changePassword=body.Password!==undefined;
  const changeActive=body.IsActive!==undefined;
  if(!changePassword&&!changeActive)throw new HttpError(400,"Choose a password reset or active status.");
  if(changeActive&&typeof body.IsActive!=="boolean")throw new HttpError(400,"Active status must be boolean.");
  const hash=changePassword?await bcrypt.hash(passwordValue(body.Password),12):null;
  return withPgAdvisoryLock("timetable:teacher-accounts",async db=>{
    const {rows:[account]}=await db.query(`
      SELECT u."UserId",u."TeacherId",t."IsActive" AS "TeacherIsActive"
      FROM "Users" u JOIN "Teachers" t ON t."TeacherId"=u."TeacherId"
      WHERE u."UserId"=$1 AND u."Role"='Teacher' FOR UPDATE OF u
    `,[userId]);
    if(!account)throw new HttpError(404,"Teacher account not found.");
    if(body.IsActive===true&&!account.TeacherIsActive)throw new HttpError(409,"Activate the teacher before enabling login.");
    const {rows:[updated]}=await db.query(`
      UPDATE "Users" SET "PasswordHash"=COALESCE($2,"PasswordHash"),
        "IsActive"=COALESCE($3::smallint,"IsActive"), "AuthVersion"="AuthVersion"+1,
        "UpdatedAt"=(now() AT TIME ZONE 'UTC')
      WHERE "UserId"=$1 AND "Role"='Teacher' RETURNING "UserId","TeacherId","Username","IsActive"
    `,[userId,hash,changeActive?Number(body.IsActive):null]);
    return updated;
  });
}
module.exports={listAccounts,createAccount,changeAccount};
