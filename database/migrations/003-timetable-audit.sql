-- Append-only change history for timetable entries. The trigger shares the
-- parent transaction: failed generation and rolled-back edits leave no audit row.
IF OBJECT_ID(N'dbo.TimetableAuditLogs', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.TimetableAuditLogs (
        AuditId bigint IDENTITY(1,1) NOT NULL PRIMARY KEY,
        TimetableEntryId int NOT NULL,
        AcademicSessionId int NOT NULL,
        ChangeType nvarchar(10) NOT NULL
            CONSTRAINT CK_TimetableAuditLogs_ChangeType CHECK (ChangeType IN (N'INSERT', N'UPDATE', N'DELETE')),
        OldValue nvarchar(max) NULL,
        NewValue nvarchar(max) NULL,
        ChangedAtUtc datetime2 NOT NULL
            CONSTRAINT DF_TimetableAuditLogs_ChangedAtUtc DEFAULT SYSUTCDATETIME()
    );
    CREATE INDEX IX_TimetableAuditLogs_Session_AuditId
        ON dbo.TimetableAuditLogs (AcademicSessionId, AuditId DESC);
END;
GO

CREATE OR ALTER TRIGGER dbo.TR_TimetableEntries_Audit
ON dbo.TimetableEntries
AFTER INSERT, UPDATE, DELETE
AS
BEGIN
    SET NOCOUNT ON;
    INSERT dbo.TimetableAuditLogs (
        TimetableEntryId, AcademicSessionId, ChangeType, OldValue, NewValue
    )
    SELECT
        COALESCE(i.TimetableEntryId, d.TimetableEntryId),
        COALESCE(i.AcademicSessionId, d.AcademicSessionId),
        CASE
            WHEN d.TimetableEntryId IS NULL THEN N'INSERT'
            WHEN i.TimetableEntryId IS NULL THEN N'DELETE'
            ELSE N'UPDATE'
        END,
        CASE WHEN d.TimetableEntryId IS NOT NULL THEN (
            SELECT d.SectionSubjectId, d.TeacherId, d.RoomId, d.TimeSlotId,
                   d.AcademicSessionId, d.ClassType, d.Notes
            FOR JSON PATH, WITHOUT_ARRAY_WRAPPER
        ) END,
        CASE WHEN i.TimetableEntryId IS NOT NULL THEN (
            SELECT i.SectionSubjectId, i.TeacherId, i.RoomId, i.TimeSlotId,
                   i.AcademicSessionId, i.ClassType, i.Notes
            FOR JSON PATH, WITHOUT_ARRAY_WRAPPER
        ) END
    FROM inserted AS i
    FULL OUTER JOIN deleted AS d
        ON i.TimetableEntryId = d.TimetableEntryId;
END;
GO
