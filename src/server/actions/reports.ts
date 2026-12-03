"use server";

import { refresh } from "next/cache";

import { moderationNoteSchema, reportNoteSchema } from "@/lib/admin-forms";
import { db } from "@/lib/db";
import { isClosedReportStatus, nextReportStatus, REPORT_ACTIONS, type ReportAction } from "@/lib/moderation";
import { adminActor, adminFail, adminIdSchema, type AdminState } from "@/server/admin-action";
import { newAppealToken } from "@/server/appeals";
import { illegalNoticeEmail, reportDismissedEmail } from "@/server/emails";
import { sendMailInBackground } from "@/server/mail";
import { kickMailOutbox, persistMails } from "@/server/mail-outbox";

/** Ändert den Bearbeitungsstand einer Meldung; die Notiz bleibt intern. */
export async function updateReportAction(_prev: AdminState, formData: FormData): Promise<AdminState> {
  const actor = await adminActor();
  if (!actor.ok) return actor.state;

  const id = adminIdSchema.safeParse(formData.get("reportId"));
  if (!id.success) return adminFail("not_found");
  const action = REPORT_ACTIONS.find((a) => a === formData.get("action")) as ReportAction | undefined;
  if (!action) return adminFail("invalid_transition");
  const note = reportNoteSchema.safeParse(formData.get("note") ?? "");
  if (!note.success) return adminFail("validation", { note: "tooLong" });

  const report = await db.report.findUnique({
    where: { id: id.data },
    select: {
      id: true, status: true, dismissalDecisionId: true, resolvedAt: true, guestReceiptHash: true,
      noticeUrl: true, noticeEmail: true, noticeName: true, noticeLocale: true,
      reporter: { select: { id: true, email: true, emailVerified: true, name: true, preferredLocale: true, isSample: true } },
    },
  });
  if (!report) return adminFail("not_found");
  const next = nextReportStatus(report.status, action);
  if (!next) return adminFail("invalid_transition");

  const recipient = next === "DISMISSED" && report.reporter?.emailVerified && !report.reporter.isSample ? report.reporter : null;
  const canAppealDismissal = next === "DISMISSED" && (recipient || report.guestReceiptHash);
  const closed = isClosedReportStatus(next);
  const legalDecision = !!report.noticeUrl && closed;
  const usedAutomation = legalDecision && formData.get("usedAutomation") === "on";
  const publicReason = legalDecision || canAppealDismissal ? moderationNoteSchema.safeParse(formData.get("dismissalReason") ?? "") : null;
  if (publicReason && !publicReason.success) {
    return adminFail("validation", { dismissalReason: publicReason.error.issues[0]?.message === "tooLong" ? "tooLong" : "required" });
  }
  const appeal = canAppealDismissal ? newAppealToken() : null;
  const noticeRecipient = legalDecision && report.noticeEmail && report.noticeName
    ? { email: report.noticeEmail, name: report.noticeName, preferredLocale: report.noticeLocale } : null;
  const updated = await db.$transaction(async (tx) => {
    const result = await tx.report.updateMany({
      where: {
        id: report.id, status: report.status, resolvedAt: report.resolvedAt, dismissalDecisionId: report.dismissalDecisionId,
        ...(recipient ? { reporterId: recipient.id } : {}),
      },
      data: {
        status: next,
        resolvedById: closed ? actor.admin.id : null,
        resolvedAt: closed ? new Date() : null,
        dismissalDecisionId: null,
        publicOutcome: legalDecision && publicReason?.success ? publicReason.data : null,
        usedAutomation,
        // Leeres Feld überschreibt eine vorhandene Notiz nicht.
        ...(note.data ? { resolutionNote: note.data } : {}),
      },
    });
    if (result.count === 0) return false;
    if (appeal && publicReason?.success) {
      const decision = await tx.moderationDecision.create({
        data: {
          kind: "REPORT_DISMISS", reportId: report.id, accountId: recipient?.id,
          reason: publicReason.data, usedAutomation, appealTokenHash: appeal.hash, appealUntil: appeal.until,
        },
        select: { id: true },
      });
      await tx.report.update({ where: { id: report.id }, data: { dismissalDecisionId: decision.id } });
    }
    if (noticeRecipient && publicReason?.success) {
      const details = { reason: publicReason.data, automated: usedAutomation };
      await persistMails(tx, [illegalNoticeEmail(noticeRecipient, report.id,
        appeal ? { type: "dismissed", ...details, appeal } : { type: "resolved", ...details })]);
    }
    await tx.auditLog.create({
      data: {
        actorId: actor.admin.id,
        action: `report.${action}`,
        entityType: "Report",
        entityId: report.id,
        metadata: JSON.stringify({ from: report.status, to: next }),
      },
    });
    return true;
  });
  if (!updated) return adminFail("invalid_transition");
  if (noticeRecipient) kickMailOutbox();

  if (appeal && recipient && publicReason?.success) {
    sendMailInBackground(reportDismissedEmail(recipient, report.id, publicReason.data, appeal));
  }

  refresh();
  return { status: "success" };
}
