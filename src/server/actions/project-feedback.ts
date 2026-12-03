"use server";

import { refresh } from "next/cache";
import { z } from "zod";

import { moderationNoteSchema, readModerationContext } from "@/lib/admin-forms";
import { db } from "@/lib/db";
import { fieldErrorsFrom, type FormState } from "@/lib/form-state";
import { MAX_COMMENT_LENGTH } from "@/lib/project-feedback";
import { adminActor, adminFail, adminIdSchema, type AdminState } from "@/server/admin-action";
import { newAppealToken } from "@/server/appeals";
import { commentHiddenEmail } from "@/server/emails";
import { kickMailOutbox, persistMails } from "@/server/mail-outbox";
import { consumeRateLimit } from "@/server/rate-limit";
import { getActingUser } from "@/server/session";

export type FeedbackState = FormState<"validation" | "unauthorized" | "terms_required" | "rate_limit" | "not_found" | "own_project">;

const commentSchema = z.string().trim().min(1).max(MAX_COMMENT_LENGTH);
const identifier = z.string().min(1).max(64);
const HOUR = 60 * 60 * 1000;

export async function saveProjectRating(_prev: FeedbackState, form: FormData): Promise<FeedbackState> {
  const actor = await getActingUser();
  if (!actor.ok) return { status: "error", code: actor.reason };
  if (!actor.user.emailVerified) return { status: "error", code: "unauthorized" };
  const userId = actor.user.id;
  const parsed = z.object({ projectId: identifier, stars: z.enum(["1", "2", "3", "4", "5", "remove"]) })
    .safeParse({ projectId: form.get("projectId"), stars: form.has("remove") ? "remove" : form.get("stars") });
  if (!parsed.success) return { status: "error", code: "validation" };
  if (!(await consumeRateLimit(`project-rating:user:${userId}`, 60, HOUR))) return { status: "error", code: "rate_limit" };

  const { projectId, stars } = parsed.data;
  const result = await db.$transaction(async (tx) => {
    const project = await tx.project.findFirst({ where: { id: projectId, status: "PUBLISHED" }, select: { creatorId: true } });
    if (!project) return "not_found" as const;
    if (project.creatorId === userId) return "own_project" as const;
    if (stars === "remove") await tx.projectRating.deleteMany({ where: { userId, projectId } });
    else {
      await tx.projectRating.upsert({
        where: { userId_projectId: { userId, projectId } },
        create: { userId, projectId, stars: Number(stars) },
        update: { stars: Number(stars) },
      });
    }
    return "ok" as const;
  });
  if (result !== "ok") return { status: "error", code: result };
  refresh();
  return { status: "success" };
}

const commentAction = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), projectId: identifier, body: commentSchema }),
  z.object({ action: z.literal("edit"), commentId: identifier, body: commentSchema }),
  z.object({ action: z.literal("remove"), commentId: identifier }),
]);

export async function saveProjectComment(_prev: FeedbackState, form: FormData): Promise<FeedbackState> {
  const actor = await getActingUser();
  if (!actor.ok) return { status: "error", code: actor.reason };
  if (!actor.user.emailVerified) return { status: "error", code: "unauthorized" };
  const authorId = actor.user.id;
  const parsed = commentAction.safeParse({
    action: form.get("operation"), projectId: form.get("projectId"), commentId: form.get("commentId"), body: form.get("body"),
  });
  const body = form.get("body");
  const values = typeof body === "string" ? { body: body.slice(0, MAX_COMMENT_LENGTH) } : undefined;
  if (!parsed.success) return { status: "error", code: "validation", values };
  const data = parsed.data;
  if (!(await consumeRateLimit(`project-comment:user:${authorId}`, 20, HOUR))) return { status: "error", code: "rate_limit", values };

  if (data.action === "create") {
    const project = await db.project.findFirst({ where: { id: data.projectId, status: "PUBLISHED" }, select: { id: true } });
    if (!project) return { status: "error", code: "not_found" };
    await db.projectComment.create({ data: { projectId: project.id, authorId, body: data.body } });
  } else {
    const where = { id: data.commentId, authorId, hiddenDecisionId: null, project: { status: "PUBLISHED" as const } };
    const result = data.action === "remove"
      ? await db.projectComment.deleteMany({ where })
      : await db.projectComment.updateMany({ where, data: { body: data.body, editedAt: new Date() } });
    if (!result.count) return { status: "error", code: "not_found" };
  }
  refresh();
  return { status: "success" };
}

export async function hideProjectComment(_prev: AdminState, form: FormData): Promise<AdminState> {
  const actor = await adminActor();
  if (!actor.ok) return actor.state;
  const id = adminIdSchema.safeParse(form.get("commentId"));
  if (!id.success) return adminFail("not_found");
  const revision = form.get("commentRevision");
  const note = moderationNoteSchema.safeParse(form.get("note"));
  if (!note.success) return adminFail("validation", { note: note.error.issues[0]?.message === "tooLong" ? "tooLong" : "required" });
  const details = readModerationContext(form);
  if (!details.success) return adminFail("validation", fieldErrorsFrom(details.error));

  const token = newAppealToken();
  const result = await db.$transaction(async (tx) => {
    const comment = await tx.projectComment.findUnique({
      where: { id: id.data },
      select: {
        id: true, editedAt: true, hiddenDecisionId: true,
        project: { select: { slug: true } },
        author: { select: { email: true, emailVerified: true, isSample: true, name: true, preferredLocale: true } },
      },
    });
    if (!comment) return "not_found" as const;
    if (comment.hiddenDecisionId || (comment.editedAt?.toISOString() ?? "") !== revision) return "invalid_transition" as const;
    const decision = await tx.moderationDecision.create({
      data: { kind: "COMMENT_HIDE", commentId: comment.id, reason: note.data, appealTokenHash: token.hash, appealUntil: token.until },
      select: { id: true },
    });
    const changed = await tx.projectComment.updateMany({
      where: { id: comment.id, editedAt: comment.editedAt, hiddenDecisionId: null }, data: { hiddenDecisionId: decision.id },
    });
    if (!changed.count) {
      await tx.moderationDecision.delete({ where: { id: decision.id } });
      return "invalid_transition" as const;
    }
    await tx.auditLog.create({
      data: { actorId: actor.admin.id, action: "comment.hide", entityType: "ProjectComment", entityId: comment.id,
        metadata: JSON.stringify({ decisionId: decision.id, ...details.data }) },
    });
    if (comment.author.emailVerified && !comment.author.isSample) {
      await persistMails(tx, [commentHiddenEmail(comment.author, comment.project.slug, comment.id, note.data, token, details.data)]);
    }
    return "ok" as const;
  });
  if (result !== "ok") return adminFail(result);
  kickMailOutbox();
  refresh();
  return { status: "success" };
}
