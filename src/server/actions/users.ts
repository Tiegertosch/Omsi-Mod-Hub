"use server";

import { refresh } from "next/cache";

import { banFormSchema, readBanForm, readModerationContext } from "@/lib/admin-forms";
import { db } from "@/lib/db";
import { fieldErrorsFrom } from "@/lib/form-state";
import { banExpiresAt, canBanUser, type BanDuration } from "@/lib/moderation";
import { adminActor, adminFail, adminIdSchema, type AdminState } from "@/server/admin-action";
import { newAppealToken } from "@/server/appeals";
import { banEmail } from "@/server/emails";
import { kickMailOutbox, persistMails } from "@/server/mail-outbox";
import { creatorChanged, projectsChanged } from "@/server/public-cache";

/**
 * Sperrt ein Konto: beendet alle Sitzungen, eine Anmeldung ist bis zum Ablauf
 * nicht mehr möglich (Better Auth prüft `banned`/`banExpires` beim Login und
 * hebt abgelaufene Sperren dabei selbst auf). Optional werden alle
 * veröffentlichten Projekte des Kontos ausgeblendet. Das Konto erhält eine
 * E-Mail mit Begründung und Dauer.
 */
export async function banUserAction(_prev: AdminState, formData: FormData): Promise<AdminState> {
  const actor = await adminActor();
  if (!actor.ok) return actor.state;

  const id = adminIdSchema.safeParse(formData.get("userId"));
  if (!id.success) return adminFail("not_found");
  const parsed = banFormSchema.safeParse(readBanForm(formData));
  if (!parsed.success) return adminFail("validation", fieldErrorsFrom(parsed.error));
  const context = readModerationContext(formData);
  if (!context.success) return adminFail("validation", fieldErrorsFrom(context.error));
  const { reason, hideProjects } = parsed.data;
  const duration = parsed.data.duration as BanDuration;

  const target = await db.user.findUnique({
    where: { id: id.data },
    select: { id: true, role: true, username: true, email: true, emailVerified: true, name: true, preferredLocale: true, isSample: true },
  });
  if (!target) return adminFail("not_found");
  if (!canBanUser(actor.admin, target)) return adminFail("forbidden_target");

  const expires = banExpiresAt(duration);
  const appeal = target.isSample || !target.emailVerified ? null : newAppealToken();
  const hiddenSlugs = await db.$transaction(async (tx) => {
    const decision = appeal ? await tx.moderationDecision.create({
      data: { kind: "ACCOUNT_BAN", accountId: target.id, reason, appealTokenHash: appeal.hash, appealUntil: appeal.until },
      select: { id: true },
    }) : null;
    await tx.user.update({
      where: { id: target.id },
      data: { banned: true, banReason: reason, banExpires: expires, banDecisionId: decision?.id ?? null },
    });
    await tx.session.deleteMany({ where: { userId: target.id } });
    const projects = hideProjects
      ? await tx.project.findMany({ where: { creatorId: target.id, status: "PUBLISHED" }, select: { id: true, slug: true } })
      : [];
    const hidden = projects.map((p) => p.id);
    if (hidden.length > 0) {
      await tx.project.updateMany({
        where: { id: { in: hidden } },
        data: { status: "HIDDEN", moderationNote: reason },
      });
    }
    await tx.auditLog.create({
      data: {
        actorId: actor.admin.id,
        action: "user.ban",
        entityType: "User",
        entityId: target.id,
        metadata: JSON.stringify({ reason, duration, expires: expires?.toISOString() ?? null, hiddenProjects: hidden, ...context.data }),
      },
    });
    if (appeal) {
      await persistMails(tx, [banEmail(target, { reason, expires, hiddenProjects: projects.map((project) => project.slug) }, appeal, context.data)]);
    }
    return projects.map((p) => p.slug);
  });

  if (appeal) kickMailOutbox();

  // Gesperrte Creator verschwinden aus Verzeichnis und Profil.
  creatorChanged(target.username);
  projectsChanged(hiddenSlugs);
  refresh();
  return { status: "success" };
}

/** Hebt eine Sperre auf. Ausgeblendete Projekte bleiben ausgeblendet (einzeln prüfen). */
export async function unbanUserAction(_prev: AdminState, formData: FormData): Promise<AdminState> {
  const actor = await adminActor();
  if (!actor.ok) return actor.state;

  const id = adminIdSchema.safeParse(formData.get("userId"));
  if (!id.success) return adminFail("not_found");
  const target = await db.user.findUnique({ where: { id: id.data }, select: { id: true, banned: true, banDecisionId: true, username: true } });
  if (!target) return adminFail("not_found");
  if (!target.banned) return adminFail("invalid_transition");

  const changed = await db.$transaction(async (tx) => {
    const result = await tx.user.updateMany({
      where: { id: target.id, banned: true, banDecisionId: target.banDecisionId },
      data: { banned: false, banReason: null, banExpires: null, banDecisionId: null },
    });
    if (!result.count) return false;
    await tx.auditLog.create({
      data: { actorId: actor.admin.id, action: "user.unban", entityType: "User", entityId: target.id },
    });
    return true;
  });
  if (!changed) return adminFail("invalid_transition");

  creatorChanged(target.username);
  refresh();
  return { status: "success" };
}
