"use strict";

const { getPgPool } = require("./client");

// Keep SQL Server-compatible response field casing for existing React components.
const columns = 's."SubjectId", s."SubjectCode", s."SubjectName", s."DepartmentId", d."DepartmentName", s."CreditHours", s."WeeklyHours", s."IsPractical", s."IsActive", s."CreatedAt"';
const from = ' FROM "Subjects" s LEFT JOIN "Departments" d ON d."DepartmentId"=s."DepartmentId"';
const department = value => value == null || value === "" ? null : id(value);
const flag = value => value ? 1 : 0;
const id = value => {
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number <= 0) throw new TypeError("A positive numeric ID is required.");
  return number;
};

function createSubjectService(pool = getPgPool()) {
  const getAllSubjects = async () =>
    (await pool.query(`SELECT ${columns} ${from} ORDER BY s."SubjectName", s."SubjectCode"`)).rows;
  const getSubjectById = async subjectId =>
    (await pool.query(`SELECT ${columns} ${from} WHERE s."SubjectId" = $1`, [id(subjectId)])).rows[0];
  const createSubject = async subject => {
    const { rows: [created] } = await pool.query(`
      INSERT INTO "Subjects" ("SubjectCode", "SubjectName", "CreditHours", "WeeklyHours", "IsPractical", "IsActive", "DepartmentId")
      VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING "SubjectId"
    `, [subject.SubjectCode, subject.SubjectName, subject.CreditHours ?? null,
        subject.WeeklyHours, flag(subject.IsPractical), flag(subject.IsActive), department(subject.DepartmentId)]);
    return created;
  };
  const updateSubject = async (subjectId, subject) => {
    const result = await pool.query(`
      WITH updated AS (UPDATE "Subjects" SET "SubjectCode" = $2, "SubjectName" = $3, "CreditHours" = $4,
        "WeeklyHours" = $5, "IsPractical" = $6, "IsActive" = $7, "DepartmentId" = $8
      WHERE "SubjectId" = $1 RETURNING "SubjectId","WeeklyHours"),
      synchronized AS (UPDATE "SectionSubjects" ss SET "WeeklyHours"=u."WeeklyHours"
        FROM updated u WHERE ss."SubjectId"=u."SubjectId" AND ss."IsActive"=1
        AND ss."WeeklyHours" IS DISTINCT FROM u."WeeklyHours")
      SELECT "SubjectId" FROM updated
    `, [id(subjectId), subject.SubjectCode, subject.SubjectName, subject.CreditHours ?? null,
        subject.WeeklyHours, flag(subject.IsPractical), flag(subject.IsActive), department(subject.DepartmentId)]);
    return result.rowCount;
  };
  const deleteSubject = async subjectId =>
    (await pool.query('DELETE FROM "Subjects" WHERE "SubjectId" = $1', [id(subjectId)])).rowCount;
  return { getAllSubjects, getSubjectById, createSubject, updateSubject, deleteSubject };
}

module.exports = { createSubjectService };
