ALTER TABLE "ExternalLink"
ADD COLUMN "automaticCheckDueAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN "automaticMissingCount" INTEGER NOT NULL DEFAULT 0;

CREATE INDEX "ExternalLink_automaticCheckDueAt_id_idx"
ON "ExternalLink"("automaticCheckDueAt", "id");
