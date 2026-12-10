CREATE TABLE IF NOT EXISTS "PublicationEmailLog" (
 "VersionId" integer NOT NULL REFERENCES "TimetableVersions"("VersionId"),
 "TeacherId" integer NOT NULL REFERENCES "Teachers"("TeacherId"),
 "Status" varchar(12) NOT NULL CHECK ("Status" IN ('Pending','Accepted','Failed','Uncertain')),
 "ProviderMessageId" text,
 "UpdatedAtUtc" timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY("VersionId","TeacherId")
);
