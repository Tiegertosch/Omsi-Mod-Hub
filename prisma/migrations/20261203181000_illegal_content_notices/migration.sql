BEGIN;

ALTER TABLE "Report"
  ALTER COLUMN "projectId" DROP NOT NULL,
  ADD COLUMN "noticeUrl" TEXT,
  ADD COLUMN "noticeName" TEXT,
  ADD COLUMN "noticeEmail" TEXT,
  ADD COLUMN "noticeLocale" TEXT,
  ADD COLUMN "publicOutcome" TEXT,
  ADD COLUMN "usedAutomation" BOOLEAN NOT NULL DEFAULT false,
  ADD CONSTRAINT "Report_target_check" CHECK (
    ("noticeUrl" IS NULL AND "projectId" IS NOT NULL)
    OR ("noticeUrl" IS NOT NULL AND "noticeLocale" IN ('de', 'en') AND "noticeLocale" IS NOT NULL
      AND (("noticeName" IS NULL) = ("noticeEmail" IS NULL)))
  );

ALTER TABLE "ModerationDecision" ADD COLUMN "usedAutomation" BOOLEAN NOT NULL DEFAULT false;

COMMIT;
