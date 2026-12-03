"use server";

import { refresh } from "next/cache";

import {
  APPEAL_DECISIONS,
  appealMessageSchema,
  appealNoteSchema,
  appealStatusFor,
  parseAppealToken,
  statusReversedOnGrant,
  type AppealDecision,
} from "@/lib/appeals";
import { db } from "@/lib/db";
import type { FormState } from "@/lib/form-state";
import { pickTranslation } from "@/lib/translation";
import { adminActor, adminFail, adminIdSchema, type AdminState } from "@/server/admin-action";
import { appealAuditTarget, findAppealAccess } from "@/server/appeals";
import { accountOrReportAppealResultEmail, appealResultEmail, commentAppealResultEmail } from "@/server/emails";
import { sendMailInBackground } from "@/server/mail";
import { kickMailOutbox, persistMails } from "@/server/mail-outbox";
import { creatorChanged, projectsChanged } from "@/server/public-cache";
import { clientKey, consumeRateLimit } from "@/server/rate-limit";

export type AppealErrorCode = "validation" | "rate_limit" | "invalid_link" | "closed" | "generic";
export type AppealFormState = FormState<AppealErrorCode, "required" | "tooLong">;

const HOUR = 60 * 60 * 1000;

/**
 * Widerspruch gegen eine Moderationsentscheidung. Berechtigt ist, wer den
 * geheimen Link aus der E-Mail hat; ein Login ist nicht nötig. Pro
 * Entscheidung ist genau ein Widerspruch innerhalb der Frist möglich.
 */
export async function submitAppealAction(_prev: AppealFormState, formData: FormData): Promise<AppealFormState> {
  const token = parseAppealToken(formData.get("token"));
  const expected = adminIdSchema.safeParse(formData.get("decisionId"));
  if (!token || !expected.success) return { status: "error", code: "invalid_link" };

  const raw = formData.get("message");
  const message = appealMessageSchema.safeParse(typeof raw === "string" ? raw : "");
  if (!message.success) {
    const code = message.error.issues[0]?.message === "tooLong" ? "tooLong" : "required";
    return {
      status: "error",
      code: "validation",
      fieldErrors: { message: code },
      values: { message: typeof raw === "string" ? raw : "" },
    };
  }

  if (!(await consumeRateLimit(await clientKey("appeal"), 10, HOUR))) {
    return { status: "error", code: "rate_limit", values: { message: message.data } };
  }

  const now = new Date();
  const outcome = await db.$transaction(async (tx) => {
    const access = await findAppealAccess(tx, token);
    if (!access?.decisionId || access.decisionId !== expected.data) return "invalid_link" as const;
    const decision = await tx.moderationDecision.findUnique({
      where: { id: access.decisionId },
      select: { id: true, projectId: true, accountId: true, reportId: true, commentId: true },
    });
    if (!decision) return "invalid_link" as const;
    // Bedingt: nur ohne bisherigen Widerspruch und innerhalb der Frist.
    const updated = await tx.moderationDecision.updateMany({
      where: {
        id: decision.id, appealStatus: "NONE", appealUntil: { gt: now },
        ...(decision.reportId ? { report: { status: "DISMISSED", dismissalDecisionId: decision.id } } : {}),
        ...(decision.commentId ? { comment: { hiddenDecisionId: decision.id } } : {}),
      },
      data: { appealStatus: "OPEN", appealMessage: message.data, appealedAt: now },
    });
    if (updated.count === 0) return "closed" as const;
    await tx.auditLog.create({
      data: {
        actorId: null,
        action: "appeal.create",
        ...appealAuditTarget(decision),
        metadata: JSON.stringify({ decisionId: decision.id }),
      },
    });
    return "ok" as const;
  });
  if (outcome !== "ok") return { status: "error", code: outcome };

  refresh();
  return { status: "success" };
}

/**
 * Entscheidung über einen Widerspruch. Beim Stattgeben wird das Projekt wieder
 * veröffentlicht, sofern es noch im Status der ursprünglichen Entscheidung ist;
 * der Creator erhält das Ergebnis mit Begründung per E-Mail.
 */
export async function resolveAppealAction(_prev: AdminState, formData: FormData): Promise<AdminState> {
  const actor = await adminActor();
  if (!actor.ok) return actor.state;

  const id = adminIdSchema.safeParse(formData.get("decisionId"));
  if (!id.success) return adminFail("not_found");
  const decision = APPEAL_DECISIONS.find((d) => d === formData.get("decision")) as AppealDecision | undefined;
  if (!decision) return adminFail("invalid_transition");
  const note = appealNoteSchema.safeParse(formData.get("note") ?? "");
  if (!note.success) {
    return adminFail("validation", { note: note.error.issues[0]?.message === "tooLong" ? "tooLong" : "required" });
  }

  const record = await db.moderationDecision.findUnique({
    where: { id: id.data },
    select: {
      id: true,
      kind: true,
      projectId: true,
      accountId: true,
      reportId: true,
      commentId: true,
      comment: { select: { author: { select: { email: true, emailVerified: true, isSample: true, name: true, preferredLocale: true } } } },
      report: { select: { noticeEmail: true, noticeName: true, noticeLocale: true } },
      appealStatus: true,
      account: { select: { email: true, emailVerified: true, name: true, preferredLocale: true, isSample: true, username: true } },
      project: {
        select: {
          id: true,
          slug: true,
          defaultLocale: true,
          publishedAt: true,
          translations: { select: { locale: true, title: true } },
          creator: { select: { email: true, name: true, preferredLocale: true, isSample: true } },
        },
      },
    },
  });
  if (!record) return adminFail("not_found");
  if (record.appealStatus !== "OPEN") return adminFail("invalid_transition");
  const project = record.project;
  const commentAuthor = record.comment?.author;
  const noticeRecipient = record.report?.noticeEmail && record.report.noticeName
    ? { email: record.report.noticeEmail, name: record.report.noticeName, preferredLocale: record.report.noticeLocale } : null;

  const now = new Date();
  const outcome = await db.$transaction(async (tx) => {
    // Bedingt: Bei gleichzeitigen Entscheidungen gewinnt nur die erste.
    const resolved = await tx.moderationDecision.updateMany({
      where: { id: record.id, appealStatus: "OPEN" },
      data: { appealStatus: appealStatusFor(decision), resolvedById: actor.admin.id, resolvedAt: now, resolutionNote: note.data },
    });
    if (resolved.count === 0) return null;

    let restored = false;
    const projectStatus = statusReversedOnGrant(record.kind);
    if (decision === "grant" && project && projectStatus) {
      const result = await tx.project.updateMany({
        where: { id: project.id, status: projectStatus },
        data: { status: "PUBLISHED", moderationNote: null, ...(project.publishedAt ? {} : { publishedAt: now }) },
      });
      restored = result.count > 0;
    }
    if (decision === "grant" && record.kind === "ACCOUNT_BAN" && record.accountId) {
      const result = await tx.user.updateMany({
        where: {
          id: record.accountId, banned: true, banDecisionId: record.id,
          OR: [{ banExpires: null }, { banExpires: { gt: now } }],
        },
        data: { banned: false, banReason: null, banExpires: null, banDecisionId: null },
      });
      restored = result.count > 0;
    }
    if (decision === "grant" && record.kind === "REPORT_DISMISS" && record.reportId) {
      const result = await tx.report.updateMany({
        where: { id: record.reportId, status: "DISMISSED", dismissalDecisionId: record.id },
        data: { status: "OPEN", resolvedAt: null, resolvedById: null, dismissalDecisionId: null, publicOutcome: null, usedAutomation: false },
      });
      restored = result.count > 0;
    }
    if (decision === "grant" && record.kind === "COMMENT_HIDE" && record.commentId) {
      const result = await tx.projectComment.updateMany({
        where: { id: record.commentId, hiddenDecisionId: record.id }, data: { hiddenDecisionId: null },
      });
      restored = result.count > 0;
    }
    await tx.auditLog.create({
      data: {
        actorId: actor.admin.id,
        action: `appeal.${decision}`,
        ...appealAuditTarget(record),
        metadata: JSON.stringify({ decisionId: record.id, kind: record.kind, restored }),
      },
    });
    if (noticeRecipient) {
      await persistMails(tx, [accountOrReportAppealResultEmail(noticeRecipient, "REPORT_DISMISS", {
        granted: decision === "grant", restored, note: note.data,
      })]);
    }
    if (commentAuthor?.emailVerified && !commentAuthor.isSample) {
      await persistMails(tx, [commentAppealResultEmail(commentAuthor, { granted: decision === "grant", restored, note: note.data })]);
    }
    return { restored };
  });
  if (!outcome) return adminFail("invalid_transition");

  // Beispielkonten haben keine echten Postfächer.
  if (project && !project.creator.isSample) {
    const locale = project.creator.preferredLocale ?? project.defaultLocale;
    const title = pickTranslation(project.translations, locale, project.defaultLocale)?.translation.title ?? project.slug;
    sendMailInBackground(
      appealResultEmail(
        project.creator,
        { id: project.id, slug: project.slug, title },
        { granted: decision === "grant", restored: outcome.restored, note: note.data },
      ),
    );
  }
  if ((record.kind === "ACCOUNT_BAN" || record.kind === "REPORT_DISMISS") && record.account?.emailVerified && !record.account.isSample) {
    sendMailInBackground(accountOrReportAppealResultEmail(record.account, record.kind, {
      granted: decision === "grant", restored: outcome.restored, note: note.data,
    }));
  }
  if (noticeRecipient || commentAuthor?.emailVerified) kickMailOutbox();

  if (outcome.restored && project) projectsChanged([project.slug]);
  if (outcome.restored && record.kind === "ACCOUNT_BAN" && record.account) creatorChanged(record.account.username);
  refresh();
  return { status: "success" };
}
