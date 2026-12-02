import { expect, it } from "vitest";

import { createPrismaClient } from "@/lib/prisma-factory";

it.skipIf(process.env.OMSI_ISOLATED_TEST !== "1")("PostgreSQL kann die Trigrammindizes für Teilwortmuster nutzen", async () => {
  const db = createPrismaClient();
  try {
    await db.$transaction(async (tx) => {
      // Auf der kleinen Testdatenbank darf der Planner sonst einen Seq Scan bevorzugen.
      await tx.$executeRaw`SET LOCAL enable_seqscan = off`;
      type Plan = { "QUERY PLAN": string }[];
      const translations = await tx.$queryRaw<Plan>`EXPLAIN SELECT id FROM "ProjectTranslation" WHERE "searchText" LIKE '%lenkbus%'`;
      const usernames = await tx.$queryRaw<Plan>`EXPLAIN SELECT id FROM "User" WHERE username LIKE '%bus%'`;
      const displayNames = await tx.$queryRaw<Plan>`EXPLAIN SELECT "userId" FROM "CreatorProfile" WHERE "displayName" ILIKE '%bus%'`;

      expect(translations.map((row) => row["QUERY PLAN"]).join("\n")).toContain("ProjectTranslation_searchText_trgm_idx");
      expect(usernames.map((row) => row["QUERY PLAN"]).join("\n")).toContain("User_username_trgm_idx");
      expect(displayNames.map((row) => row["QUERY PLAN"]).join("\n")).toContain("CreatorProfile_displayName_trgm_idx");
    });
  } finally {
    await db.$disconnect();
  }
});
