CREATE TABLE IF NOT EXISTS "OmrScanEvidence" (
 "SheetId" integer PRIMARY KEY REFERENCES "OmrSheets"("SheetId"),
 "MimeType" varchar(20) NOT NULL CHECK ("MimeType" IN ('image/png','image/jpeg','image/webp')),
 "ImageBytes" bytea NOT NULL CHECK (octet_length("ImageBytes") BETWEEN 12 AND 3145728),
 "Template" jsonb NOT NULL,
 "CreatedAt" timestamptz NOT NULL DEFAULT now()
);
