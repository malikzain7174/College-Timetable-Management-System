-- A working timetable remains in dbo.TimetableEntries; snapshots are immutable.
-- Publishing never overwrites the working rows, and restoring a draft must
-- pass current validation before making any transactional changes.
IF OBJECT_ID(N'dbo.TimetableVersions', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.TimetableVersions (
        VersionId int IDENTITY(1,1) NOT NULL PRIMARY KEY,
        AcademicSessionId int NOT NULL REFERENCES dbo.AcademicSessions (AcademicSessionId),
        Label nvarchar(120) NULL,
        Status nvarchar(12) NOT NULL
            CONSTRAINT CK_TimetableVersions_Status CHECK (Status IN (N'Draft', N'Published', N'Archived')),
        EntriesJson nvarchar(max) NOT NULL,
        EntryCount int NOT NULL,
        CreatedByUserId int NULL,
        CreatedByUsername nvarchar(100) NULL,
        CreatedAtUtc datetime2 NOT NULL CONSTRAINT DF_TimetableVersions_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        PublishedAtUtc datetime2 NULL
    );
    CREATE INDEX IX_TimetableVersions_Session_VersionId
        ON dbo.TimetableVersions (AcademicSessionId, VersionId DESC);
    CREATE UNIQUE INDEX UX_TimetableVersions_OnePublished
        ON dbo.TimetableVersions (AcademicSessionId) WHERE Status = N'Published';
END;
GO
