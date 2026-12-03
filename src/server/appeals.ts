import "server-only";

import { createHash, randomBytes } from "node:crypto";

import type { Prisma } from "@/generated/prisma/client";
import { appealDeadline } from "@/lib/appeals";

/**
 * Geheimes Token für den Widerspruchslink. Nur der Hash landet in der
 * Datenbank; wer den Link hat, darf widersprechen (gesperrte oder abgemeldete
 * Creator brauchen dafür kein Konto-Login).
 */
export function newAppealToken(now = new Date()) {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: hashAppealToken(token), until: appealDeadline(now) };
}

export function hashAppealToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Pfad der Widerspruchsseite; das Token steht im Query-String wie beim Passwort-Reset. */
export function appealPath(locale: string, token: string): string {
  return `/${locale}/appeal?token=${token}`;
}

export function appealAuditTarget(decision: { projectId: string | null; accountId: string | null; reportId: string | null; commentId: string | null }) {
  if (decision.commentId) return { entityType: "ProjectComment", entityId: decision.commentId };
  if (decision.reportId) return { entityType: "Report", entityId: decision.reportId };
  if (decision.projectId) return { entityType: "Project", entityId: decision.projectId };
  if (decision.accountId) return { entityType: "User", entityId: decision.accountId };
  throw new Error("Moderationsentscheidung ohne Ziel.");
}

/** Ein Gastlink gehört zur Meldung und bleibt nach einer erneuten Prüfung verwendbar. */
export async function findAppealAccess(db: Prisma.TransactionClient, token: string) {
  const hash = hashAppealToken(token);
  const direct = await db.moderationDecision.findUnique({ where: { appealTokenHash: hash }, select: { id: true } });
  if (direct) return { decisionId: direct.id, receipt: null };

  const receipt = await db.report.findUnique({
    where: { guestReceiptHash: hash },
    select: {
      id: true, status: true, dismissalDecisionId: true, publicOutcome: true, usedAutomation: true, noticeUrl: true,
      decisions: { orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 1, select: { id: true } },
    },
  });
  if (!receipt) return null;
  return {
    decisionId: receipt.dismissalDecisionId ?? receipt.decisions[0]?.id ?? null,
    receipt: { id: receipt.id, status: receipt.status, publicOutcome: receipt.publicOutcome, usedAutomation: receipt.usedAutomation, legal: !!receipt.noticeUrl },
  };
}
