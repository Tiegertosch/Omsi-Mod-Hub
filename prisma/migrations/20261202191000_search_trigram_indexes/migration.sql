BEGIN;

CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX "User_username_trgm_idx" ON "User" USING GIN ("username" gin_trgm_ops);
CREATE INDEX "CreatorProfile_displayName_trgm_idx" ON "CreatorProfile" USING GIN ("displayName" gin_trgm_ops);
CREATE INDEX "ProjectTranslation_searchText_trgm_idx" ON "ProjectTranslation" USING GIN ("searchText" gin_trgm_ops);

COMMIT;
