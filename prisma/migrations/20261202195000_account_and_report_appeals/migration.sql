ALTER TYPE "ModerationDecisionKind" ADD VALUE 'ACCOUNT_BAN';
ALTER TYPE "ModerationDecisionKind" ADD VALUE 'REPORT_DISMISS';

ALTER TABLE "User" ADD COLUMN "banDecisionId" TEXT;
ALTER TABLE "Report" ADD COLUMN "dismissalDecisionId" TEXT, ADD COLUMN "guestReceiptHash" TEXT;
CREATE UNIQUE INDEX "Report_guestReceiptHash_key" ON "Report"("guestReceiptHash");

ALTER TABLE "ModerationDecision"
  ALTER COLUMN "projectId" DROP NOT NULL,
  ADD COLUMN "accountId" TEXT,
  ADD COLUMN "reportId" TEXT,
  ADD CONSTRAINT "ModerationDecision_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "ModerationDecision_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "Report"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "ModerationDecision_target_check" CHECK (
    ("kind"::text IN ('PROJECT_HIDE', 'PROJECT_REJECT') AND "projectId" IS NOT NULL AND "accountId" IS NULL AND "reportId" IS NULL)
    OR ("kind"::text = 'ACCOUNT_BAN' AND "projectId" IS NULL AND "accountId" IS NOT NULL AND "reportId" IS NULL)
    OR ("kind"::text = 'REPORT_DISMISS' AND "projectId" IS NULL AND "reportId" IS NOT NULL)
  );

CREATE INDEX "ModerationDecision_accountId_idx" ON "ModerationDecision"("accountId");
CREATE INDEX "ModerationDecision_reportId_idx" ON "ModerationDecision"("reportId");
