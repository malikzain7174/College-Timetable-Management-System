"use strict";

const { readFile } = require("node:fs/promises");
const path = require("node:path");
const { getPgPool, closePgPool, withPgTransaction } = require("./client");
const { createPostgresAuthService } = require("./authService");

const schemaDir = path.resolve(__dirname, "../../database/postgres");
const migrations = [
  "001_initial_schema",
  "002_scheduling_features",
  "003_timetable_audit_trigger",
  "004_academic_calendar",
  "005_workspace_reliability",
  "006_substitute_duties",
  "007_email_notifications",
  "008_academic_workspace",
  "009_slot_types",
  "010_master_weekly_periods",
  "011_parallel_electives",
  "012_omr_examinations",
  "013_omr_sheets",
  "014_omr_review",
  "015_omr_evidence",
  "016_omr_publication",
  "017_omr_standalone"
];
const baseTables = [
  "AcademicSessions", "Campuses", "ClassYears", "Departments", "PasswordResetTokens",
  "Programs", "Rooms", "Sections", "SectionSubjects", "Subjects", "TeacherDepartments",
  "Teachers", "TeacherSubjects", "TeachingGroups", "TeachingGroupSections",
  "TimeSlots", "TimetableEntries", "TimetableRules", "Users", "UserSessions"
];

async function migrate() {
  if (process.env.PG_ALLOW_SCHEMA_MIGRATION !== "YES") {
    throw new Error("Refusing schema modification: set PG_ALLOW_SCHEMA_MIGRATION=YES explicitly after backup/review.");
  }
  return withPgTransaction(async client => {
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended('timetable:migrations',0))");
    await client.query(`
      CREATE TABLE IF NOT EXISTS "SchemaMigrations" (
        "Version" varchar(100) PRIMARY KEY,
        "AppliedAt" timestamp(6) NOT NULL DEFAULT (now() AT TIME ZONE 'UTC')
      )
    `);
    const {rows: tracked} = await client.query('SELECT "Version" FROM "SchemaMigrations"');
    const applied = new Set(tracked.map(row => row.Version));
    const changes = [];

    for (const version of migrations) {
      if (applied.has(version)) continue;

      if (version === "001_initial_schema") {
        const {rows} = await client.query(`
          SELECT c.relname FROM pg_catalog.pg_class c
          JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
          WHERE n.nspname = 'public' AND c.relkind IN ('r','p') AND c.relname=ANY($1::text[])
        `, [baseTables]);
        if (rows.length && rows.length !== baseTables.length) {
          throw new Error("Partial PostgreSQL schema detected. Restore or review the missing base tables before migration.");
        }
        if (rows.length === baseTables.length) {
          // An existing Neon database can be adopted safely only when its
          // original application schema and key uniqueness checks match.
          const {rows:[checks]} = await client.query(`
            SELECT to_regclass('public."UX_TeachingGroupSections_Group_Section"') IS NOT NULL AS groups_unique,
              to_regclass('public."UX_TimetableEntries_SectionSubject_TimeSlot_Session"') IS NOT NULL AS entries_unique,
              to_regclass('public."UX_Users_Username"') IS NOT NULL AS users_unique
          `);
          if (!checks.groups_unique || !checks.entries_unique || !checks.users_unique) {
            throw new Error("Existing PostgreSQL schema is missing required unique indexes; review before adopting.");
          }
        } else {
          const source = await readFile(path.join(schemaDir, version + ".sql"), "utf8");
          if (!source.includes("\nBEGIN;") || !source.trimEnd().endsWith("COMMIT;")) {
            throw new Error("Unexpected PostgreSQL base schema transaction markers.");
          }
          const statements = source.replace(/\nBEGIN;\s*/, "\n").replace(/\nCOMMIT;\s*$/, "\n");
          await client.query(statements);
        }
      } else {
        const source = await readFile(path.join(schemaDir, version + ".sql"), "utf8");
        // These migrations are idempotent and contain no destructive data updates.
        await client.query(source);
      }

      await client.query('INSERT INTO "SchemaMigrations" ("Version") VALUES ($1)', [version]);
      changes.push(version);
    }
    return changes.length ? "Applied: " + changes.join(", ") : "PostgreSQL schema is already up to date.";
  }, getPgPool());
}

async function main([command,username,option]) {
  try {
    // Await the operation before finally closes the PostgreSQL pool.
    if(command==="migrate")return await migrate();
    if(command==="admin"&&(!option||option==="--rotate"))
      return await createPostgresAuthService().provisionAdmin(username,process.env.ADMIN_PASSWORD,option==="--rotate");
    if(command==="seed")throw new Error("PostgreSQL demo seed is not implemented. Use a disposable test database and integration smoke test.");
    throw new Error("Supported PostgreSQL commands: db:migrate or db:admin -- <username> [--rotate].");
  } finally {
    await closePgPool();
  }
}
module.exports={migrate,main};
