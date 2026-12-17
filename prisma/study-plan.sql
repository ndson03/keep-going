CREATE TABLE IF NOT EXISTS "StudyPlan" (
  "id" TEXT NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 1,
  "data" JSONB NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "StudyPlan_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "StudyPlan"
  ADD COLUMN IF NOT EXISTS "selectionId" UUID NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS "name" VARCHAR(64);

CREATE UNIQUE INDEX IF NOT EXISTS "StudyPlan_selectionId_key" ON "StudyPlan" ("selectionId");
