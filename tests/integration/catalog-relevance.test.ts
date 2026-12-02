import { expect, it, vi } from "vitest";

import { parseCatalogParams } from "@/lib/catalog-params";
import { createPrismaClient } from "@/lib/prisma-factory";
import { buildSearchText, tokenizeQuery } from "@/lib/search-text";
import { rankCatalogPage } from "@/server/data/catalog-relevance";

vi.mock("server-only", () => ({}));

it.skipIf(process.env.OMSI_ISOLATED_TEST !== "1")("ordnet Titeltreffer vor neueren Texttreffern und berücksichtigt Filter vor der Pagination", async () => {
  const db = createPrismaClient();
  const rollback = new Error("Testdaten zurückrollen");
  try {
    await expect(db.$transaction(async (tx) => {
      const owner = await tx.user.create({ data: { name: "Test", email: "ranking@example.com", username: "ranking" } });
      const category = await tx.category.create({ data: { slug: "ranking-test" } });
      const tag = await tx.tag.create({ data: { slug: "ranking-test" } });
      async function project(slug: string, title: string, description: string, year: number, draft = false) {
        return tx.project.create({ data: {
          slug, creatorId: owner.id, categoryId: category.id, license: "Test",
          status: draft ? "DRAFT" : "PUBLISHED", publishedAt: new Date(`${year}-01-01`),
          translations: { create: { locale: "de", title, description, summary: "", searchText: buildSearchText({ title, summary: "", description }) } },
        } });
      }
      const exact = await project("ranking-exact", "ÜBUNGSWAGEN 98", "", 2021);
      const title = await project("ranking-title", "Ersatz für Übungswagen 98", "", 2022);
      const body = await project("ranking-body", "Streckenpaket", "Enthält einen Übungswagen 98.", 2026);
      await project("ranking-draft", "Übungswagen 98", "", 2026, true);
      await project("ranking-one-word", "Übungswagen 73", "", 2026);
      await tx.projectTag.create({ data: { tagId: tag.id, projectId: body.id } });
      await tx.project.update({ where: { id: body.id }, data: { pricing: "PAYWARE" } });

      const search = (filters = {}) => {
        const params = parseCatalogParams({ q: "übungswagen 98", ...filters });
        return rankCatalogPage(tx, params, tokenizeQuery(params.q), category.id);
      };
      await expect(search()).resolves.toEqual({ ids: [exact.id, title.id, body.id], total: 3, page: 1, pageCount: 1 });
      await expect(search({ price: "paid", tag: "ranking-test", page: "2" })).resolves.toEqual({ ids: [body.id], total: 1, page: 1, pageCount: 1 });
      await expect(search({ price: "free", tag: "ranking-test" })).resolves.toEqual({ ids: [], total: 0, page: 1, pageCount: 1 });
      throw rollback;
    })).rejects.toBe(rollback);
  } finally {
    await db.$disconnect();
  }
});
