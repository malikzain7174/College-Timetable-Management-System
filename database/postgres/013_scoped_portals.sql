ALTER TABLE "Users" DROP CONSTRAINT "CK_Users_Role";
ALTER TABLE "Users" ADD CONSTRAINT "CK_Users_Role" CHECK ("Role" IN ('Admin','Teacher','Student','Coordinator','DepartmentHead'));
CREATE TABLE "ScopedPortalAccounts" (
 "UserId" integer PRIMARY KEY REFERENCES "Users"("UserId") ON DELETE CASCADE,
 "SectionId" integer REFERENCES "Sections"("SectionId"),
 "DepartmentId" integer REFERENCES "Departments"("DepartmentId"),
 CHECK ("SectionId" IS NULL OR "DepartmentId" IS NULL)
);
