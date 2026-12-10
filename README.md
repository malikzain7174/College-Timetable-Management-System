# College Timetable Management System

Manage academic sessions, sections, subjects, staff, rooms and teaching periods. Review a proposed timetable, save a complete schedule and print class or teacher reports.

## Local setup

1. Install a supported Node.js LTS version (22.12 or later) and SQL Server 2019 or later. Use SQL Server Developer or Express locally, or an existing Azure SQL database.
2. In SQL Server Management Studio or another SQL client, create an empty database named `CollegeTimetableDB`. For an existing installation, back up the database and point `DB_DATABASE` at it.
3. Copy `backend/.env.example` to `backend/.env` and configure your connection. Use `DB_AUTH=sql` with a SQL Server login on Linux, Windows or Azure SQL. The default installation uses the pure JavaScript `mssql`/Tedious driver and does not install native ODBC dependencies. Legacy `DB_AUTH=windows` is only supported on a local Windows installation after separately installing `msnodesqlv8` (`npm install --no-save msnodesqlv8`) and Microsoft ODBC Driver 17 or 18; do not use Windows Integrated Authentication on Vercel.
4. From `backend`, install dependencies and migrate the database.

   ```sh
   npm ci
   npm run db:migrate
   ```

5. For an empty development database, optionally run `npm run db:seed` to add synthetic sections, rooms and assignments. The seed creates no user accounts.
6. Set `ADMIN_PASSWORD` in the current shell from a secret prompt or your secret manager, then create an administrator and clear the variable. Choose a password of at least 12 characters and at most 72 UTF-8 bytes.

   ```sh
   npm run db:admin -- college-admin
   npm start
   ```

7. In a second terminal, run `npm ci` and `npm run dev` from `backend/frontend`. Open the URL printed by Vite and sign in.

The database migration creates the base schema in an empty database and adds the authentication session table and missing authentication columns to an existing database. Run migrations with an account that can create and alter tables, then use a restricted SQL account for normal operation.

## Deployment

- Same origin. Run `npm ci` and `npm run build` from `backend/frontend`. The Express server serves the compiled frontend and API together. Keep `VITE_API_BASE_URL` empty.
- Separate frontend hosting. Set `VITE_API_BASE_URL` to the API's HTTPS origin at frontend build time, then set `CORS_ORIGIN` to the frontend origin on the API. Vercel builds require the API origin.
- Configure `PORT`, `HOST` and `NODE_ENV=production` on the API host. Set `TRUST_PROXY_HOPS` to the exact number of trusted reverse-proxy hops if your hosting path is fixed. Use TLS for credentials and authenticated requests.
- `GET /health` returns `200` when the database is reachable and migrated. It returns `503` while the service is unavailable.
- Admins manage timetable data. Teachers with an active account see only their own read-only timetable. Sessions expire after eight hours, and sign-out revokes the current session.

For an existing administrator, set a new `ADMIN_PASSWORD` and run `npm run db:admin -- <username> --rotate`. This replaces the password and revokes the account's existing sessions and reset tokens. Rotate any live credential represented in the historical database export. The current database files contain schema and synthetic data.

## Vercel deployment: two projects, one GitHub repository

Vercel cannot run the SQL Server database itself. Use a hosted SQL Server (for example Azure SQL Database) and provision its schema **before** checking the deployed API. Do not commit credentials or database backups.

**Backend Vercel project**
1. Import this repository and set the **Root Directory** to `backend`.
2. Select **Other** as framework (Express is automatically detected from `server.js`). Leave build command unset; install command `npm ci`. The `server.js` module exports the Express application for Vercel Functions.
3. Configure production environment variables: `NODE_ENV=production`, `DB_AUTH=sql`, `DB_SERVER`, `DB_PORT=1433`, `DB_DATABASE`, `DB_USER`, `DB_PASSWORD`, `DB_TRUST_SERVER_CERTIFICATE=false`, and `CORS_ORIGIN=https://YOUR-FRONTEND.vercel.app`.
4. Use a reachable, firewall-allowlisted, TLS-enabled hosted SQL Server. Configure database migrations and create the first admin through a trusted local/CI execution (`cd backend && npm ci && npm run db:migrate`, then `ADMIN_PASSWORD` with `npm run db:admin -- college-admin`), using secure temporary database credentials. Never run migrations or seed data on every serverless request.
5. Deploy and verify `https://YOUR-API.vercel.app/health` returns `{"status":"ok","database":"connected"}`. A 503 means database connectivity or migrations still need work.

**Frontend Vercel project**
1. Import the **same repository** as a second Vercel project; set **Root Directory** to `backend/frontend`.
2. Use **Vite**, install command `npm ci`, build command `npm run build`, and output directory `dist`.
3. Set **build-time** `VITE_API_BASE_URL=https://YOUR-API.vercel.app` (no `/api` suffix). The existing `vercel.json` supports React SPA route refreshes.
4. Redeploy the frontend after setting the API origin. Update the backend `CORS_ORIGIN` when the frontend's final domain is known.

**Notes:** The backend uses SQL username/password authentication on Vercel; Windows Integrated Authentication and a laptop-only SQL Server instance cannot connect from Vercel. The frontend and backend deployments are separate; a successful frontend build does not mean the full app is live. Vercel Functions are request-driven, not an always-on Node.js process. Test sign-in, authorization, CRUD, timetable preview/save, and health checks after database provisioning.

## Scheduling workflow

1. Create an academic session, sections, assignments, rooms and time slots.
2. Choose a session on **Timetable** and run **Preview Timetable**. The preview lists missing periods by assignment and any conflicts.
3. Use **Save Timetable** when the preview is complete. With **Replace existing timetable** unchecked, generation fills remaining weekly periods. To replace existing rows, check the option, preview again and confirm the named session.
4. Check **Conflicts**, then open **Class Wise** or **Teacher Wise** and print. Use **Clear Timetable** to remove the selected session's timetable rows.

A shared lecture is created, moved or deleted for its sections together. Each section can join one active teaching group. The manual and automatic workflows check the same resource and availability rules.

## Timetable reliability and history

- The existing timetable generator provides a **read-only preview** and saves only validated, complete schedules. Session replacement is transactional, so a failed insert restores the original timetable.
- Common lectures represent the same physical lesson for all linked sections; Biology/Mathematics parallel classes are paired only within the same teaching group and must have different teachers.
- Configure a `TEACHER_CAMPUS_TRAVEL_MINUTES` rule under **Timetable Rules** (Global or Teacher scope) to allow time for a teacher to travel between the Boys and Girls campuses. A value such as `30` requires at least a 30-minute gap between different-campus lessons for that teacher. No additional travel restriction applies until the rule is enabled.
- **Timetable → Export CSV** downloads the selected session's entries as an Excel-compatible CSV, without modifying data. Spreadsheet formula-like cell values are escaped.
- `GET /api/timetable-audit/:academicSessionId` returns up to 100 recent timetable insert/update/delete events (set `?limit=1..200`). Authenticated administrators see old/new values plus the editor's user ID and username for actions performed through the API. Direct SQL maintenance writes may have a null editor.
- Run `npm run db:migrate` after updating. Migration 002 archives redundant teaching-group memberships in `dbo.TeachingGroupSectionsDuplicateArchive`, removes duplicate copies, and enforces unique membership. Migration 003 creates edit/audit history; migration 004 adds immutable Draft/Published timetable snapshots. **Back up production before migrating.** Review existing duplicates using:

  ```sql
  SELECT TeachingGroupId, SectionId, COUNT(*) AS Copies
  FROM dbo.TeachingGroupSections
  GROUP BY TeachingGroupId, SectionId
  HAVING COUNT(*) > 1;
  ```

  After the migration, inspect the archive table to review which duplicate rows were removed. No distinct group membership or timetable entry is deleted by this migration.

- The **Timetable → Version Control** panel offers `Save Draft Snapshot`, `Publish Timetable`, and `Restore Version`. Publishing requires a complete, conflict-free working timetable. The published snapshot stays unchanged while administrators edit the working schedule; teachers see the published version once one exists for a session. Restoring an older version is also transactional and revalidates current teacher, room, section and weekly-period constraints.
- Administrator version APIs: `GET /api/timetable-versions/:sessionId`, `GET /api/timetable-versions/:sessionId/published`, `GET /api/timetable-versions/:sessionId/version/:versionId`, `POST /api/timetable-versions/:sessionId/draft`, `POST /api/timetable-versions/:sessionId/publish`, and `POST /api/timetable-versions/:sessionId/restore/:versionId`.
- `sql-regression` in GitHub Actions launches an isolated SQL Server container, runs migrations and synthetic seed, and then the complete SQL integration suite. Production SQL credentials and data are not used.

## Checks

From `backend`, run `npm test` for the unit tests. To run the SQL regression suite, configure an isolated database whose name starts with `CollegeTimetableTest`, migrate and seed it, then set `RUN_SQL_TESTS=1` and run `npm test`. The SQL tests create and remove synthetic accounts and modify the demo timetable.

From `backend/frontend`, run `npm run lint` and `npm run build`.

## Recovery and scheduling readiness

Clearing or replacing a working timetable automatically saves a Draft snapshot inside the same database transaction. PostgreSQL also snapshots before individual lecture deletion. Use Version Control to inspect or restore a recovery draft; incomplete drafts can be restored if they have no current conflicts. Publishing still requires a complete, valid timetable. The readiness dashboard and `/api/conflicts/feasibility/:academicSessionId` report active-period bounds and daily subject limits. These checks are necessary conditions, not a guarantee that every schedule can fit. No college timetable rules are automatically relaxed.

### Teacher account management

PostgreSQL administrators can create individual teacher accounts, reset passwords and disable or re-enable logins in **Teacher Accounts**. Passwords are bcrypt-hashed and password/status changes invalidate existing sessions via AuthVersion. No existing accounts or passwords are changed automatically. The teacher timetable includes a weekly lesson count and print action. SQL Server retains its original authentication functionality; the new management API is PostgreSQL-only.

### Academic operations and recovery history

The PostgreSQL-only Academic Operations page records calendar dates (holidays, exams, events and teacher leave) inside an academic session and supports soft cancellation. Substitute planning lists qualified active teachers who are free in the **working** timetable, excludes recorded absences and checks configured scheduling rules; candidates are advisory and are not automatically assigned. Calendar entries are visible to the relevant teacher, and the timetable recovery panel displays version labels and recent audit history. Migration 004 adds the calendar table without modifying existing data.

### Workspace reliability (PostgreSQL)
Migration 005 adds persistent lesson locks and shared login-rate buckets. Locking a shared lecture protects every linked row. Replacement preserves locked lessons and their IDs; clearing, deleting or restoring cannot remove locked rows until unlocked. Generation compares up to three deterministic task orders, selecting the least-conflicting, most-complete candidate; it is a bounded heuristic, not an exact solver. PostgreSQL login throttling counts attempts across instances (15 per 15-minute IP window). The workspace uses grouped navigation and shared responsive styling. Certificate-verifying SSL mode is explicit for existing pg defaults.

### Date-specific substitute assignment and notifications
Migration 006 stores substitute duties separately from the weekly timetable. Admins record leave and explicitly confirm assignment of the best qualified free candidate or another eligible candidate. Assignments are checked again under the session timetable lock, including existing substitute duties. Teachers see their relevant duties and published timetable notices. Review recorded duties after weekly schedule/calendar changes. No email delivery provider is configured by this release.

### Reports and publication email
The Timetable page exports real `.xlsx` files (styled headers, frozen first row, filters and inline string cells) and paginated landscape A4 `.pdf` reports grouped by class, teacher, room or campus. Direct PDF uses high-resolution canvas pages, so its text is rasterized; the print-friendly HTML views remain available. Teacher Excel export is also available. Email is optional and disabled until `RESEND_API_KEY` and `NOTIFICATION_FROM` (verified sender) are configured in the backend environment. The administrator must explicitly confirm each publication email; the database tracks accepted/failed/uncertain requests and the provider idempotency key helps avoid duplicates. No messages are automatically sent on publication. Provider acceptance is not proof of delivery.

### UI quality assurance
The PostgreSQL CI workflow exercises authenticated admin routes at desktop and mobile widths, department creation, lesson lock/unlock, real XLSX/PDF downloads, mobile navigation and teacher access against the disposable test database. Test screenshots and reports contain test fixtures only. Legacy alert messages use dismissible notifications and standalone labels are associated with their form controls.

### Academic workspace usability
Subject and room APIs return department and campus display names. Teacher assignments use compact searchable selectors. Bulk time updates preserve existing slot IDs and the break position; choose regular days or Friday independently, preview, then apply atomically. Locked lectures, active substitute duties and newly introduced scheduling conflicts block unsafe changes. Prior timings are saved in TimeSlotRevisions. Published snapshots retain their saved times. The Timetable list is paginated; export includes all session records. Workspace Settings stores an editable test recipient separately from teacher emails; sending requires a verified provider sender and API key. Migration 008 is additive.

### Teaching periods and breaks
PostgreSQL migration 009 classifies existing Break/Recess rows as explicit `Break` slot types. Time Slots lets administrators select Lecture or Break. Breaks are never eligible for manual or generated lectures, and do not count toward weekly capacity or completion. Class/teacher reports use actual teaching periods and configured break positions; timing headers group matching day patterns. Bulk timing preserves the explicit slot type. Occupied lecture slots cannot be converted into breaks without moving their lectures first. SQL Server retains legacy name-based fallback; explicit slot type editing is PostgreSQL-only.

### Weekly lecture targets (PostgreSQL)
The Subjects module is authoritative for weekly lecture periods. Section Subjects inherits the selected subject target; PostgreSQL create/update derives the value from the catalog, subject updates synchronize active mappings atomically, and scheduling reads the catalog directly. Migration 010 records and corrects existing active assignment drift. Previously saved timetable entries and published snapshots are not deleted or regenerated. If a target is reduced, existing excess lectures are flagged by schedule validation and may be reviewed through a rebuild-unlocked preview. A section can still genuinely exceed 36 teaching periods when its assigned subject targets sum above 36.

### Parallel elective subjects (PostgreSQL)
Timetable Rules supports a section-scoped Parallel Elective Subjects rule with two active subject assignments, equal weekly targets and different teachers. Migration 011 seeds the three confirmed ICS Physics/Economics pairs. The section capacity check deducts the shared time once; workload and completion still count both physical lessons. Generation uses a home classroom and eligible free arrangement room with conservative full-section capacity, independently validates teachers, labs, daily limits and conflicts, and stages both new lessons together. Fill mode can complete a missing counterpart; misaligned saved lectures require review or an unlocked rebuild preview. Publishing rejects misalignment. Manual edits may temporarily leave an unpaired draft, but validation prevents publishing it. Existing timetable rows are not automatically modified. One pair per section is supported; SQL Server does not support the new rule configuration.

### Advanced Planning Center (PostgreSQL)
Migration 012 adds exact teacher/slot unavailability. The admin-only Planning Center reports physical workload (shared lessons counted once), teaching-period gaps and campus switches, provides advisory conflict remedies, exports workload XLSX, and compares a saved version against the working timetable. Availability applies to all sessions, blocks generation/manual edits/substitute suggestions, and warns before creating conflicts with existing lessons. Existing lessons are never moved automatically. Generator candidate ranking considers conflicts first, missing requirements second, and a weighted teacher-gap/campus-switch cost third (2 per gap, 5 per switch). This remains a deterministic bounded heuristic, not CP-SAT or a proof of optimality.

Academic clone creates a new non-current session only after preview and confirmation. Active sections, active teacher/subject assignments, teaching-group membership and enabled section rules are copied transactionally with unique code suffixes. Review inherited enrollment and room details. No timetable entries or accounts are cloned. Web app manifest and app icon enable supported browser installation; no offline storage of private data.

Parallel elective rules optionally accept student counts for both alternatives; positive counts must sum to the section enrollment. Blank counts retain full-section room capacity. Searchable PDF export uses standard fonts for ASCII and supported punctuation; the previous raster PDF remains the fallback for other scripts. PDF text and new planning workflows have regression tests.

Scoped portal accounts (migration 013): administrators explicitly create Student (one active section), DepartmentHead (one active department), and Coordinator (all published schedules) accounts. All three are read-only; existing Admin is the super administrator and retains all write permissions. The portal returns only published timetable fields, never draft rows, credentials or private account details. Password resets and disabling increment AuthVersion. No real account is created by migration.

Excel bulk import accepts the first worksheet of a bounded .xlsx template for subjects, teachers, or section assignments. It rejects formulas, invalid references and duplicate codes, and inserts all validated rows in one transaction after a matching preview. Existing rows are not overwritten. Substitute duty lists now revalidate saved duty references, timings, leave, qualifications, overlapping lessons/duties and scheduling rules on every read. Stale duties are flagged for administrator review rather than silently cancelled.

### Operations monitoring and encrypted backups
The scheduled GitHub Actions health monitor checks the public frontend and database health endpoint every 30 minutes. GitHub workflow failure notifications are controlled by account settings. Runtime 5xx responses carry a reference ID and emit structured, sanitized events; optional HTTPS `ERROR_REPORT_WEBHOOK_URL` delivers only service, status, error code, method, timestamp and reference ID. Configure an approved monitoring endpoint separately; no provider is enabled by default.
The encrypted backup workflow runs daily at 02:30 UTC when repository Actions secrets `BACKUP_DATABASE_URL` and `BACKUP_PASSPHRASE` are set. Use a direct, TLS-verified PostgreSQL connection and an appropriately restricted backup role; the passphrase must be randomly generated (at least 24 characters), securely stored separately from artifacts, and never committed. The workflow streams a custom pg_dump directly into GPG, verifies the decrypted archive catalog, and retains only the encrypted artifact for 14 days. It skips safely if credentials are absent. This is not an automatic production restore. Test recovery in a new isolated database before any production recovery; never restore a backup over active records without explicit approval. Verify PostgreSQL server/client version compatibility before enabling the job. No backup credentials, monitoring URL or email API key are configured by this change.

### Optional exact CP-SAT scheduling (PostgreSQL)
The existing three-order heuristic is retained. The optional OR-Tools worker enumerates eligible placements for regular, common and paired tasks, keeps locked/saved entries fixed, enforces weekly targets, resource and daily limits, and minimizes the existing gap/campus-change quality score. Only a complete result accepted by the existing independent schedule validator can replace the heuristic. The solver reports OPTIMAL or FEASIBLE for its generated candidate model, not a guarantee about unsupported configurations. An infeasible, invalid, disabled, oversized or timed-out model leaves the existing scheduling workflow available. The preview fingerprint is still checked before saving.

For local testing, install Python 3.12 and run `python -m pip install -r solver/requirements.txt`; set `CP_SAT_PYTHON=python` on the Node backend. Run `python -m unittest discover -s solver -p 'test_*.py'` and `node --test test/cpSatScheduler.test.js` from backend (with the same environment variable). For Vercel, deploy the `solver` directory as a separate Python project, configure a private random `CP_SAT_SOLVER_TOKEN` (at least 32 characters) on both projects, and set `CP_SAT_SOLVER_URL=https://<solver-host>/api/solve` on the existing Node backend. Do not set CP_SAT_PYTHON on Vercel. The worker receives only integer candidate indices, bounds and campus identifiers; it does not receive names, credentials or database access. HTTPS and bearer authentication are required. No production deployment or solver configuration is performed automatically. Verify native dependency bundle size, endpoint access, real timetable generation and preview/save on staging before enabling in production. The model is bounded by 10,000 options, 2 MiB and a solver wall-time limit; larger instances fall back rather than silently relaxing rules. Model optimality is relative to enumerated tasks/rooms and the exact quality objective; unsupported historical partial patterns may fall back.
