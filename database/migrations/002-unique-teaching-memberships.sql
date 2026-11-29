-- Older installations can have duplicate (TeachingGroupId, SectionId) rows.
-- Preserve each redundant row in an archive before cleaning, then add the unique index.
-- This file is executed inside the migration transaction by scripts/database.js.
IF OBJECT_ID(N'dbo.TeachingGroupSections', N'U') IS NOT NULL
BEGIN
    IF OBJECT_ID(N'dbo.TeachingGroupSectionsDuplicateArchive', N'U') IS NULL
    BEGIN
        CREATE TABLE dbo.TeachingGroupSectionsDuplicateArchive (
            TeachingGroupSectionId int NOT NULL PRIMARY KEY,
            TeachingGroupId int NOT NULL,
            SectionId int NOT NULL,
            ArchivedAtUtc datetime2 NOT NULL DEFAULT SYSUTCDATETIME()
        );
    END;

    ;WITH duplicates AS (
        SELECT TeachingGroupSectionId, TeachingGroupId, SectionId,
            ROW_NUMBER() OVER (
                PARTITION BY TeachingGroupId, SectionId
                ORDER BY TeachingGroupSectionId
            ) AS rowNumber
        FROM dbo.TeachingGroupSections
    )
    INSERT dbo.TeachingGroupSectionsDuplicateArchive
        (TeachingGroupSectionId, TeachingGroupId, SectionId)
    SELECT TeachingGroupSectionId, TeachingGroupId, SectionId
    FROM duplicates
    WHERE rowNumber > 1 AND NOT EXISTS (
        SELECT 1 FROM dbo.TeachingGroupSectionsDuplicateArchive archive
        WHERE archive.TeachingGroupSectionId = duplicates.TeachingGroupSectionId
    );

    ;WITH duplicates AS (
        SELECT TeachingGroupSectionId,
            ROW_NUMBER() OVER (
                PARTITION BY TeachingGroupId, SectionId
                ORDER BY TeachingGroupSectionId
            ) AS rowNumber
        FROM dbo.TeachingGroupSections
    )
    DELETE FROM duplicates WHERE rowNumber > 1;

    IF NOT EXISTS (
        SELECT 1 FROM sys.indexes
        WHERE object_id = OBJECT_ID(N'dbo.TeachingGroupSections')
          AND name = N'UX_TeachingGroupSections_Group_Section'
    )
        CREATE UNIQUE INDEX UX_TeachingGroupSections_Group_Section
        ON dbo.TeachingGroupSections (TeachingGroupId, SectionId);
END;
GO
