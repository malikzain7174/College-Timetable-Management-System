-- Legacy databases created before the unique membership constraint may contain
-- duplicate rows. Do not silently delete user data in an automatic migration.
-- Back up the database, review duplicates, then remove redundant memberships.
IF OBJECT_ID(N'dbo.TeachingGroupSections', N'U') IS NOT NULL
BEGIN
    IF EXISTS (
        SELECT 1
        FROM dbo.TeachingGroupSections
        GROUP BY TeachingGroupId, SectionId
        HAVING COUNT(*) > 1
    )
        THROW 51001,
            'Duplicate teaching group memberships exist. Back up the database, inspect duplicates, and remove redundant rows before rerunning migrations.',
            1;

    IF NOT EXISTS (
        SELECT 1 FROM sys.indexes
        WHERE object_id = OBJECT_ID(N'dbo.TeachingGroupSections')
          AND name = N'UX_TeachingGroupSections_Group_Section'
    )
        CREATE UNIQUE INDEX UX_TeachingGroupSections_Group_Section
        ON dbo.TeachingGroupSections (TeachingGroupId, SectionId);
END;
GO
