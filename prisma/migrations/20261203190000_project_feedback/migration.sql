BEGIN;

CREATE TABLE "ProjectRating" (
  "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "projectId" TEXT NOT NULL REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "stars" INTEGER NOT NULL CHECK ("stars" BETWEEN 1 AND 5),
  CONSTRAINT "ProjectRating_pkey" PRIMARY KEY ("userId", "projectId")
);
CREATE INDEX "ProjectRating_projectId_idx" ON "ProjectRating"("projectId");

CREATE TABLE "ProjectComment" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "projectId" TEXT NOT NULL REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "authorId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "body" TEXT NOT NULL CHECK (char_length("body") BETWEEN 1 AND 2000),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "editedAt" TIMESTAMP(3),
  "hiddenDecisionId" TEXT
);
CREATE INDEX "ProjectComment_projectId_hiddenDecisionId_createdAt_id_idx" ON "ProjectComment"("projectId", "hiddenDecisionId", "createdAt", "id");
CREATE INDEX "ProjectComment_authorId_idx" ON "ProjectComment"("authorId");

ALTER TABLE "Report"
  ADD COLUMN "commentId" TEXT,
  ADD COLUMN "commentSnapshot" TEXT,
  ADD CONSTRAINT "Report_commentId_fkey" FOREIGN KEY ("commentId") REFERENCES "ProjectComment"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "Report_commentId_idx" ON "Report"("commentId");

ALTER TYPE "ModerationDecisionKind" ADD VALUE 'COMMENT_HIDE';
ALTER TABLE "ModerationDecision"
  ADD COLUMN "commentId" TEXT,
  ADD CONSTRAINT "ModerationDecision_commentId_fkey" FOREIGN KEY ("commentId") REFERENCES "ProjectComment"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  DROP CONSTRAINT "ModerationDecision_target_check",
  ADD CONSTRAINT "ModerationDecision_target_check" CHECK (
    ("kind"::text IN ('PROJECT_HIDE', 'PROJECT_REJECT') AND "projectId" IS NOT NULL AND "accountId" IS NULL AND "reportId" IS NULL AND "commentId" IS NULL)
    OR ("kind"::text = 'ACCOUNT_BAN' AND "projectId" IS NULL AND "accountId" IS NOT NULL AND "reportId" IS NULL AND "commentId" IS NULL)
    OR ("kind"::text = 'REPORT_DISMISS' AND "projectId" IS NULL AND "reportId" IS NOT NULL AND "commentId" IS NULL)
    OR ("kind"::text = 'COMMENT_HIDE' AND "projectId" IS NULL AND "accountId" IS NULL AND "reportId" IS NULL AND "commentId" IS NOT NULL)
  );
CREATE INDEX "ModerationDecision_commentId_idx" ON "ModerationDecision"("commentId");

COMMIT;
