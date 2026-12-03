"use server";

import { refresh } from "next/cache";
import { z } from "zod";

import { moderationNoteSchema, readModerationContext, type ModerationContext } from "@/lib/admin-forms";
import { decisionKindFor } from "@/lib/appeals";
import { db } from "@/lib/db";
import { fieldErrorsFrom, type FormState } from "@/lib/form-state";
import { nextStatusForAdmin, requiresModerationNote, type AdminProjectAction } from "@/lib/moderation";
import type { EditorErrorCode, EditorFieldCode } from "@/lib/project-form";
import { hasAdminAccess } from "@/lib/roles";
import { pickTranslation } from "@/lib/translation";
import { newAppealToken } from "@/server/appeals";
import { projectDecisionEmail } from "@/server/emails";
import { kickMailOutbox, persistMails } from "@/server/mail-outbox";
import { getActingUser, type CurrentUser } from "@/server/session";
import { projectsChanged } from "@/server/public-cache";

type ReviewState = FormState<EditorErrorCode, EditorFieldCode>;

/** Nur Admins mit Zustimmung zu den Nutzungsbedingungen; wird in jeder Action erneut geprüft. */
async function currentAdmin(): Promise<{ admin: CurrentUser; error?: never } | { admin?: never; error: EditorErrorCode }> {
  const acting = await getActingUser();
  if (!acting.ok) return { error: acting.reason };
  return hasAdminAccess(acting.user) ? { admin: acting.user } : { error: "unauthorized" };
}

const idSchema = z.string().min(1).max(64);

/**
 * Gemeinsamer Ablauf aller Moderationsentscheidungen: Berechtigung,
 * Statusübergang, Begründung, Audit-Log und Benachrichtigung des Creators.
 */
async function moderateProject(action: AdminProjectAction, formData: FormData): Promise<ReviewState> {
  const { admin, error } = await currentAdmin();
  if (!admin) return { status: "error", code: error };
  const id = idSchema.safeParse(formData.get("projectId"));
  if (!id.success) return { status: "error", code: "not_found" };

  let note: string | null = null;
  let context: ModerationContext | undefined;
  if (requiresModerationNote(action)) {
    const parsed = moderationNoteSchema.safeParse(formData.get("note") ?? "");
    if (!parsed.success) {
      const code = parsed.error.issues[0]?.message === "tooLong" ? "tooLong" : "required";
      return { status: "error", code: "validation", fieldErrors: { note: code } };
    }
    note = parsed.data;
    const details = readModerationContext(formData);
    if (!details.success) return { status: "error", code: "validation", fieldErrors: fieldErrorsFrom(details.error) };
    context = details.data;
  }

  const project = await db.project.findUnique({
    where: { id: id.data },
    select: {
      id: true,
      slug: true,
      status: true,
      defaultLocale: true,
      publishedAt: true,
      translations: { select: { locale: true, title: true } },
      creator: { select: { email: true, name: true, preferredLocale: true, isSample: true } },
    },
  });
  if (!project) return { status: "error", code: "not_found" };
  const next = nextStatusForAdmin(project.status, action);
  if (!next) return { status: "error", code: "invalid_transition" };

  // Ausblenden und Zurückweisen sind widersprechbar: Entscheidung mit Link-Token speichern.
  const kind = decisionKindFor(action);
  const appeal = kind && note ? newAppealToken() : null;
  const locale = project.creator.preferredLocale ?? project.defaultLocale;
  const title = pickTranslation(project.translations, locale, project.defaultLocale)?.translation.title ?? project.slug;
  const notification = project.creator.isSample ? null : projectDecisionEmail(project.creator,
    { id: project.id, slug: project.slug, title }, action, note, appeal ?? undefined, context);

  // Bedingtes Update: Bei gleichzeitigen Entscheidungen gewinnt nur die erste.
  const updated = await db.$transaction(async (tx) => {
    const result = await tx.project.updateMany({
      where: { id: project.id, status: project.status },
      data: {
        status: next,
        moderationNote: note,
        ...(next === "PUBLISHED" && !project.publishedAt ? { publishedAt: new Date() } : {}),
      },
    });
    if (result.count === 0) return false;
    if (kind && appeal && note) {
      await tx.moderationDecision.create({
        data: { kind, projectId: project.id, reason: note, appealTokenHash: appeal.hash, appealUntil: appeal.until },
      });
    }
    await tx.auditLog.create({
      data: {
        actorId: admin.id,
        action: `project.${action}`,
        entityType: "Project",
        entityId: project.id,
        metadata: JSON.stringify({ from: project.status, to: next, ...(note ? { note } : {}), ...context }),
      },
    });
    if (notification) await persistMails(tx, [notification]);
    return true;
  });
  if (!updated) return { status: "error", code: "invalid_transition" };
  if (notification) kickMailOutbox();

  projectsChanged([project.slug]);
  refresh();
  return { status: "success" };
}

export async function approveProjectAction(_prev: ReviewState, formData: FormData): Promise<ReviewState> {
  return moderateProject("approve", formData);
}

export async function rejectProjectAction(_prev: ReviewState, formData: FormData): Promise<ReviewState> {
  return moderateProject("reject", formData);
}

export async function hideProjectAction(_prev: ReviewState, formData: FormData): Promise<ReviewState> {
  return moderateProject("hide", formData);
}

export async function unhideProjectAction(_prev: ReviewState, formData: FormData): Promise<ReviewState> {
  return moderateProject("unhide", formData);
}
