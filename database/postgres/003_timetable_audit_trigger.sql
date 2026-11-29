-- PostgreSQL audit hook. Runs inside the caller's transaction.
-- Actor identity is set transaction-locally by backend/postgres/client.js.
CREATE OR REPLACE FUNCTION public.timetable_entries_audit_fn()
RETURNS trigger
LANGUAGE plpgsql
AS $fn$
BEGIN
    INSERT INTO public."TimetableAuditLogs"
      ("TimetableEntryId","AcademicSessionId","ChangeType","OldValue","NewValue",
       "ActorUserId","ActorUsername")
    VALUES (
      CASE WHEN TG_OP = 'DELETE' THEN OLD."TimetableEntryId" ELSE NEW."TimetableEntryId" END,
      CASE WHEN TG_OP = 'DELETE' THEN OLD."AcademicSessionId" ELSE NEW."AcademicSessionId" END,
      TG_OP,
      CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE to_jsonb(OLD) END,
      CASE WHEN TG_OP = 'DELETE' THEN NULL ELSE to_jsonb(NEW) END,
      NULLIF(current_setting('timetable.actor_user_id', true),'')::integer,
      NULLIF(current_setting('timetable.actor_username', true),'')
    );
    RETURN NULL;
END
$fn$;

DO $ddl$
BEGIN
    IF NOT EXISTS (
      SELECT 1 FROM pg_trigger
      WHERE tgname = 'tr_timetable_entries_audit'
        AND tgrelid = 'public."TimetableEntries"'::regclass
        AND NOT tgisinternal
    ) THEN
      CREATE TRIGGER tr_timetable_entries_audit
      AFTER INSERT OR UPDATE OR DELETE ON public."TimetableEntries"
      FOR EACH ROW EXECUTE FUNCTION public.timetable_entries_audit_fn();
    END IF;
END
$ddl$;
