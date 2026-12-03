import "server-only";

import type { AppealStatus } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { parseAppealToken } from "@/lib/appeals";
import { pickTranslation } from "@/lib/translation";
import { findAppealAccess } from "@/server/appeals";
import { assertAdmin } from "@/server/session";

/**
 * Entscheidung zum Widerspruchslink. Wer den Link hat, ist der betroffene
 * Creator (er kam nur per E-Mail an ihn); daher keine Anmeldung nötig.
 */
export async function getDecisionByAppealToken(rawToken: unknown, locale: string) {
  const token = parseAppealToken(rawToken);
  if (!token) return null;
  const access = await findAppealAccess(db, token);
  if (!access) return null;
  if (!access.decisionId) return access.receipt ? { type: "receipt" as const, ...access.receipt } : null;
  const decision = await db.moderationDecision.findUnique({
    where: { id: access.decisionId },
    select: {
      id: true,
      kind: true,
      reportId: true,
      report: { select: { noticeUrl: true, publicOutcome: true, status: true, dismissalDecisionId: true } },
      usedAutomation: true,
      reason: true,
      createdAt: true,
      appealUntil: true,
      appealStatus: true,
      appealMessage: true,
      appealedAt: true,
      resolutionNote: true,
      resolvedAt: true,
      account: { select: { username: true } },
      project: { select: { slug: true, defaultLocale: true, translations: { select: { locale: true, title: true } } } },
    },
  });
  if (!decision) return null;
  const { project, account, report, ...rest } = decision;
  const projectTitle = project ? pickTranslation(project.translations, locale, project.defaultLocale)?.translation.title ?? project.slug : null;
  return {
    type: "decision" as const, ...rest, token, projectTitle, receiptStatus: access.receipt?.status,
    legal: !!report?.noticeUrl, publicOutcome: report?.status === "RESOLVED" ? report.publicOutcome : null,
    reportCanAppeal: !report || (report.status === "DISMISSED" && report.dismissalDecisionId === decision.id),
    accountUsername: decision.kind === "ACCOUNT_BAN" ? account?.username : undefined,
  };
}

// ---------------------------------------------------------------------------
// Adminbereich
// ---------------------------------------------------------------------------

export const ADMIN_APPEAL_STATUSES = ["OPEN", "GRANTED", "DENIED"] as const satisfies readonly AppealStatus[];
export type AdminAppealStatus = (typeof ADMIN_APPEAL_STATUSES)[number];

export async function getAppeals(status: AdminAppealStatus, locale: string) {
  await assertAdmin();
  const rows = await db.moderationDecision.findMany({
    where: { appealStatus: status },
    orderBy: status === "OPEN" ? { appealedAt: "asc" } : { resolvedAt: "desc" },
    take: 100,
    select: {
      id: true,
      kind: true,
      reason: true,
      createdAt: true,
      appealMessage: true,
      appealedAt: true,
      resolutionNote: true,
      resolvedAt: true,
      resolvedBy: { select: { username: true } },
      account: { select: { username: true } },
      project: {
        select: {
          id: true,
          status: true,
          slug: true,
          defaultLocale: true,
          translations: { select: { locale: true, title: true } },
          creator: { select: { username: true } },
        },
      },
      report: { select: { project: { select: {
        id: true, status: true, slug: true, defaultLocale: true, translations: { select: { locale: true, title: true } },
        creator: { select: { username: true } },
      } } } },
    },
  });
  return rows.map(({ project, report, account, ...row }) => {
    const targetProject = project ?? report?.project;
    return {
      ...row,
      username: account?.username ?? project?.creator.username ?? null,
      project: targetProject ? {
        id: targetProject.id,
        status: targetProject.status,
        title: pickTranslation(targetProject.translations, locale, targetProject.defaultLocale)?.translation.title ?? targetProject.slug,
      } : null,
    };
  });
}

export async function countAppealsByStatus() {
  await assertAdmin();
  const rows = await db.moderationDecision.groupBy({
    by: ["appealStatus"],
    where: { appealStatus: { in: [...ADMIN_APPEAL_STATUSES] } },
    _count: { _all: true },
  });
  return Object.fromEntries(rows.map((row) => [row.appealStatus, row._count._all])) as Partial<
    Record<AdminAppealStatus, number>
  >;
}
