import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { CATALOG_PAGE_SIZE, type CatalogParams } from "@/lib/catalog-params";

type RankedPage = { ids: string[]; total: number; page: number; pageCount: number };

/** Die Trefferregeln entsprechen buildCatalogWhere. Nur ihre Reihenfolge ändert sich. */
export async function rankCatalogPage(
  tx: Prisma.TransactionClient,
  params: CatalogParams,
  terms: string[],
  categoryId?: string,
): Promise<RankedPage> {
  const filters = [Prisma.sql`p.status = 'PUBLISHED'`];
  if (categoryId) filters.push(Prisma.sql`p."categoryId" = ${categoryId}`);
  if (params.price !== "all") {
    const pricing = params.price === "free" ? "FREEWARE" : "PAYWARE";
    filters.push(Prisma.sql`p.pricing = ${pricing}::"RequirementPricing"`);
  }
  for (const tag of params.tags) {
    filters.push(Prisma.sql`EXISTS (
      SELECT 1 FROM "ProjectTag" pt JOIN "Tag" t ON t.id = pt."tagId"
      WHERE pt."projectId" = p.id AND t.slug = ${tag}
    )`);
  }

  const patterns = terms.map((term) => `%${term}%`);
  const phrase = terms.join(" ");
  // PostgreSQL 18 liefert die Unicode-Kleinschreibung auch bei Datenbanken mit C-Locale.
  const normalizedTitle = Prisma.sql`btrim(regexp_replace(lower(normalize(t.title, NFKC) COLLATE pg_unicode_fast), '[[:space:]]+', ' ', 'g'))`;
  const [result] = await tx.$queryRaw<RankedPage[]>`
    WITH terms AS (
      SELECT unnest(ARRAY[${Prisma.join(patterns)}]::text[]) AS pattern
    ), matches AS (
      SELECT t."projectId" AS id, terms.pattern FROM terms
      JOIN "ProjectTranslation" t ON t."searchText" LIKE terms.pattern
      UNION ALL
      SELECT p.id, terms.pattern FROM terms
      JOIN "User" u ON u.username LIKE terms.pattern
      JOIN "Project" p ON p."creatorId" = u.id
    ), candidates AS (
      SELECT p.id, p."publishedAt" FROM "Project" p
      WHERE ${Prisma.join(filters, " AND ")}
        AND p.id IN (SELECT id FROM matches GROUP BY id HAVING count(DISTINCT pattern) = ${terms.length})
    ), counts AS (
      SELECT count(*)::int AS total, greatest(1, ceil(count(*)::numeric / ${CATALOG_PAGE_SIZE})::int) AS "pageCount"
      FROM candidates
    ), bounds AS (
      SELECT total, "pageCount", least(${params.page}::int, "pageCount") AS page FROM counts
    )
    SELECT total, "pageCount", page, ARRAY(
      SELECT c.id FROM candidates c
      ORDER BY
        EXISTS (SELECT 1 FROM "ProjectTranslation" t WHERE t."projectId" = c.id AND ${normalizedTitle} = ${phrase}) DESC,
        (SELECT count(*) FROM terms WHERE EXISTS (
          SELECT 1 FROM "ProjectTranslation" t WHERE t."projectId" = c.id AND ${normalizedTitle} LIKE terms.pattern
        )) DESC,
        c."publishedAt" DESC, c.id ASC
      OFFSET (bounds.page - 1) * ${CATALOG_PAGE_SIZE} LIMIT ${CATALOG_PAGE_SIZE}
    ) AS ids FROM bounds
  `;
  return result;
}
