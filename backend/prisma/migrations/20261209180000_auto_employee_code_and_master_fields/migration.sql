-- Additive non-destructive migration: auto employee codes + complete master-data fields

ALTER TABLE "Organization"
  ADD COLUMN IF NOT EXISTS "employeeCodePrefix" TEXT,
  ADD COLUMN IF NOT EXISTS "lastEmployeeSeq" INTEGER NOT NULL DEFAULT 0;

CREATE UNIQUE INDEX IF NOT EXISTS "Organization_employeeCodePrefix_key" ON "Organization"("employeeCodePrefix");

ALTER TABLE "Invitation"
  ADD COLUMN IF NOT EXISTS "probationEndDate" TIMESTAMP(3);

ALTER TABLE "Department"
  ADD COLUMN IF NOT EXISTS "description" TEXT,
  ADD COLUMN IF NOT EXISTS "headEmployeeId" TEXT,
  ADD COLUMN IF NOT EXISTS "isActive" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "Designation"
  ADD COLUMN IF NOT EXISTS "code" TEXT,
  ADD COLUMN IF NOT EXISTS "description" TEXT,
  ADD COLUMN IF NOT EXISTS "departmentId" TEXT,
  ADD COLUMN IF NOT EXISTS "isActive" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "Employee"
  ADD COLUMN IF NOT EXISTS "employeeSeq" INTEGER;

CREATE UNIQUE INDEX IF NOT EXISTS "Employee_organizationId_employeeSeq_key" ON "Employee"("organizationId", "employeeSeq");

ALTER TABLE "Shift"
  ADD COLUMN IF NOT EXISTS "workingDays" INTEGER[] NOT NULL DEFAULT ARRAY[1, 2, 3, 4, 5]::INTEGER[],
  ADD COLUMN IF NOT EXISTS "overtimeAllowed" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "isActive" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "effectiveFrom" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "effectiveTo" TIMESTAMP(3);

ALTER TABLE "Holiday"
  ADD COLUMN IF NOT EXISTS "holidayType" TEXT NOT NULL DEFAULT 'PUBLIC',
  ADD COLUMN IF NOT EXISTS "description" TEXT,
  ADD COLUMN IF NOT EXISTS "applicableAll" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "departmentIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

ALTER TABLE "LeavePolicy"
  ADD COLUMN IF NOT EXISTS "description" TEXT,
  ADD COLUMN IF NOT EXISTS "accrualMethod" TEXT NOT NULL DEFAULT 'ANNUAL',
  ADD COLUMN IF NOT EXISTS "allowCarryForward" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "maxConsecutiveDays" INTEGER,
  ADD COLUMN IF NOT EXISTS "minAdvanceNoticeDays" INTEGER,
  ADD COLUMN IF NOT EXISTS "requiresDoc" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "approvalWorkflow" TEXT NOT NULL DEFAULT 'MANAGER',
  ADD COLUMN IF NOT EXISTS "isActive" BOOLEAN NOT NULL DEFAULT true;

-- Safe non-destructive backfill for existing organizations (preserves all existing Employee.employeeCode values)
UPDATE "Organization" o
SET "employeeCodePrefix" = CASE
  WHEN o.slug = 'peoplecore-platform' THEN 'PP'
  WHEN LOWER(o.name) LIKE '%techgini%' THEN 'TG'
  WHEN LOWER(o.name) LIKE '%democorp%' THEN 'DC'
  WHEN LOWER(o.name) LIKE '%acme%' THEN 'AL'
  ELSE UPPER(SUBSTRING(REGEXP_REPLACE(o.slug, '[^a-zA-Z0-9]', '', 'g') FROM 1 FOR 3)) || SUBSTRING(o.id FROM 1 FOR 2)
END
WHERE o."employeeCodePrefix" IS NULL;

UPDATE "Organization" o
SET "lastEmployeeSeq" = GREATEST(
  o."lastEmployeeSeq",
  (SELECT COUNT(*)::INTEGER FROM "Employee" e WHERE e."organizationId" = o.id)
);
