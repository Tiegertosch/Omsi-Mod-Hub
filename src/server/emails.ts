import "server-only";

import { createTranslator, hasLocale } from "next-intl";

import { routing, type AppLocale } from "@/i18n/routing";
import type { ModerationContext } from "@/lib/admin-forms";
import { renderEmailHtml, type EmailLayout } from "@/lib/email-html";
import type { AdminProjectAction } from "@/lib/moderation";
import { commentPath } from "@/lib/project-feedback";
import { siteConfig } from "@/lib/site";
import { pickTranslation } from "@/lib/translation";
import de from "../../messages/de.json";
import en from "../../messages/en.json";

import { appealPath } from "./appeals";
import type { MailMessage } from "./mail";

const MESSAGES = { de, en } as const;

type MailUser = { email: string; name: string; preferredLocale?: unknown };

function mailLocale(user: MailUser): AppLocale {
  return hasLocale(routing.locales, user.preferredLocale) ? user.preferredLocale : routing.defaultLocale;
}

function translator(locale: AppLocale) {
  // Feste Zeitzone wie in src/i18n/request.ts, damit Daten (Fristen) überall gleich erscheinen.
  return createTranslator({ locale, messages: MESSAGES[locale], namespace: "Email", timeZone: "Europe/Berlin" });
}

/** Absolute URLs in E-Mails zeigen auf dieselbe Basis wie die Links von Better Auth. */
function absoluteUrl(path: string): string {
  return `${(process.env.BETTER_AUTH_URL ?? siteConfig.url).replace(/\/+$/, "")}${path}`;
}

function moderationDetails(locale: AppLocale, context: ModerationContext, indefinite: boolean): string {
  const t = translator(locale);
  return [
    t("moderationDetails.basis", { basis: context.basis }),
    t(`moderationDetails.sources.${context.source}`),
    t("moderationDetails.scope"),
    indefinite ? t("moderationDetails.duration") : "",
    t("moderationDetails.remedies", { contact: absoluteUrl(`/${locale}/legal/imprint`) }),
  ].filter(Boolean).join("\n\n");
}

type LayoutExtras = Pick<EmailLayout, "cta" | "secondary" | "highlight" | "code" | "plain">;

/**
 * Klartext plus HTML-Fassung im Design der Website (src/lib/email-html.ts).
 * Der Klartext bleibt maßgeblich; das HTML wird daraus erzeugt.
 */
function compose(locale: AppLocale, to: string, subject: string, text: string, extras: LayoutExtras = {}): MailMessage {
  const t = translator(locale);
  return {
    to,
    subject,
    text,
    html: renderEmailHtml({
      locale,
      subject,
      text,
      ...extras,
      labels: {
        fallback: t("layout.fallback"),
        footer: t("layout.footer"),
        imprint: t("layout.imprint"),
        privacy: t("layout.privacy"),
      },
      links: { imprint: absoluteUrl(`/${locale}/legal/imprint`), privacy: absoluteUrl(`/${locale}/legal/privacy`) },
    }),
  };
}

/** 6-stelliger Code zur Bestätigung der Adresse nach der Registrierung. */
export function verificationCodeEmail(user: MailUser, code: string, minutes: number): MailMessage {
  const locale = mailLocale(user);
  const t = translator(locale);
  const url = absoluteUrl(`/${locale}/confirm-email`);
  return compose(locale, user.email, t("verifyCodeSubject", { code }), t("verifyCodeBody", { name: user.name, code, minutes, url }), {
    code,
    cta: { url, label: t("cta.enterCode") },
  });
}

/**
 * Registrierung mit einer schon vergebenen Adresse: Statt eines Codes erfährt
 * der Inhaber, dass er bereits ein Konto hat (siehe src/server/existing-account.ts).
 */
export function accountExistsEmail(user: MailUser & { username: string; emailVerified: boolean }): MailMessage {
  const locale = mailLocale(user);
  const t = translator(locale);
  const loginUrl = absoluteUrl(`/${locale}/login`);
  const resetUrl = absoluteUrl(`/${locale}/forgot-password`);
  const text = t("accountExistsBody", {
    name: user.name,
    username: user.username,
    status: user.emailVerified ? "verified" : "unverified",
    loginUrl,
    resetUrl,
  });
  return compose(locale, user.email, t("accountExistsSubject"), text, {
    cta: { url: loginUrl, label: t("cta.login") },
    secondary: { url: resetUrl, label: t("cta.resetPassword") },
  });
}

/** Schritt 1 der E-Mail-Änderung: Bestätigung über die bisherige Adresse. */
export function changeEmailConfirmationEmail(user: MailUser, newEmail: string, url: string): MailMessage {
  const locale = mailLocale(user);
  const t = translator(locale);
  return compose(locale, user.email, t("changeEmailConfirmSubject"), t("changeEmailConfirmBody", { name: user.name, newEmail, url }), {
    cta: { url, label: t("cta.confirmChange") },
  });
}

/** Schritt 2: Bestätigung der neuen Adresse (`user.email` ist hier schon die neue). */
export function changeEmailVerificationEmail(user: MailUser, url: string): MailMessage {
  const locale = mailLocale(user);
  const t = translator(locale);
  return compose(locale, user.email, t("changeEmailVerifySubject"), t("changeEmailVerifyBody", { name: user.name, url }), {
    cta: { url, label: t("cta.confirmAddress") },
  });
}

/**
 * Code zum Löschen eines Projekts. Wer ihn angefordert hat, hatte Zugriff auf
 * die Sitzung; die Mail rät deshalb zum Passwortwechsel, falls es jemand
 * anderes war.
 */
export function projectDeletionCodeEmail(
  user: MailUser,
  project: { id: string; title: string },
  code: string,
  minutes: number,
): MailMessage {
  const locale = mailLocale(user);
  const t = translator(locale);
  const url = absoluteUrl(`/${locale}/dashboard/projects/${project.id}/edit#delete-project`);
  const text = t("projectDeleteBody", { name: user.name, title: project.title, code, minutes, url });
  return compose(locale, user.email, t("projectDeleteSubject", { code, title: project.title }), text, {
    code,
    cta: { url, label: t("cta.enterCode") },
  });
}

/** Sicherheitshinweis: Zwei-Faktor-Anmeldung wurde ein- oder ausgeschaltet. */
export function twoFactorChangedEmail(user: MailUser, change: "enabled" | "disabled"): MailMessage {
  const locale = mailLocale(user);
  const t = translator(locale);
  const url = absoluteUrl(`/${locale}/dashboard/settings/security#two-factor`);
  return compose(locale, user.email, t(`twoFactor.${change}.subject`), t(`twoFactor.${change}.body`, { name: user.name, url }), {
    cta: { url, label: t("cta.openSettings") },
  });
}

export function accountDeletedEmail(user: MailUser): MailMessage {
  const locale = mailLocale(user);
  const t = translator(locale);
  return compose(locale, user.email, t("accountDeletedSubject"), t("accountDeletedBody", { name: user.name }));
}

export function resetPasswordEmail(user: MailUser, url: string): MailMessage {
  const locale = mailLocale(user);
  const t = translator(locale);
  return compose(locale, user.email, t("resetSubject"), t("resetBody", { name: user.name, url }), {
    cta: { url, label: t("cta.setPassword") },
  });
}

/**
 * Benachrichtigung über eine Moderationsentscheidung. Die Begründung ist
 * Freitext der Moderation; im HTML erscheint sie escaped als Kasten. Bei
 * widersprechbaren Entscheidungen (Ausblenden, Zurückweisen) enthält die Mail
 * den Widerspruchslink samt Frist.
 */
export function projectDecisionEmail(
  user: MailUser,
  project: { id: string; slug: string; title: string },
  action: AdminProjectAction,
  note: string | null,
  appeal?: { token: string; until: Date },
  context?: ModerationContext,
): MailMessage {
  const locale = mailLocale(user);
  const t = translator(locale);
  const publicAction = action === "approve" || action === "unhide";
  const url = absoluteUrl(
    publicAction ? `/${locale}/mods/${project.slug}` : `/${locale}/dashboard/projects/${project.id}/edit`,
  );
  const values = { name: user.name, title: project.title, url, note: note ?? "" };
  const appealUrl = appeal ? absoluteUrl(appealPath(locale, appeal.token)) : null;
  const appealText = appeal && appealUrl ? `\n\n${t("appealHint", { appealUntil: appeal.until, appealUrl })}` : "";
  return compose(
    locale,
    user.email,
    t(`decision.${action}.subject`, { title: project.title }),
    [t(`decision.${action}.body`, values) + appealText, context ? moderationDetails(locale, context, true) : ""].filter(Boolean).join("\n\n"),
    {
      cta: { url, label: t(publicAction ? "cta.viewProject" : "cta.openDashboard") },
      secondary: appealUrl ? { url: appealUrl, label: t("cta.appeal") } : undefined,
      highlight: [note],
    },
  );
}

/** Ein Downloadlink wurde gesperrt oder als defekt markiert. */
export function linkStatusEmail(
  user: MailUser,
  project: { id: string; title: string },
  link: { url: string; version: string },
  status: "BLOCKED" | "BROKEN",
  note: string | null,
  context?: ModerationContext,
): MailMessage {
  const locale = mailLocale(user);
  const t = translator(locale);
  const key = status === "BLOCKED" ? "blocked" : "broken";
  const editUrl = absoluteUrl(`/${locale}/dashboard/projects/${project.id}/edit#versions`);
  const text = t(`link.${key}.body`, {
    name: user.name,
    title: project.title,
    version: link.version,
    url: link.url,
    note: note ?? "",
    hasNote: note ? "yes" : "no",
    editUrl,
  });
  return compose(locale, user.email, t(`link.${key}.subject`, { title: project.title }),
    context ? `${text}\n\n${moderationDetails(locale, context, true)}` : text, {
    cta: { url: editUrl, label: t("cta.openEditor") },
    highlight: [note],
    // Den betroffenen (womöglich schädlichen) Link nicht anklickbar machen.
    plain: [link.url],
  });
}

/** Sperre eines Kontos mit Begründung und Dauer. */
export function banEmail(user: MailUser, ban: { reason: string; expires: Date | null; hiddenProjects: string[] }, appeal: { token: string; until: Date }, context: ModerationContext): MailMessage {
  const locale = mailLocale(user);
  const t = translator(locale);
  const contactUrl = absoluteUrl(`/${locale}/legal/imprint`);
  const text = t("ban.body", {
    name: user.name,
    reason: ban.reason,
    duration: ban.expires ? t("ban.until", { until: ban.expires }) : t("ban.permanent"),
    hidden: ban.hiddenProjects.length,
    contactUrl,
  });
  const appealUrl = absoluteUrl(appealPath(locale, appeal.token));
  const affected = ban.hiddenProjects.length
    ? `${t("ban.affectedProjects")}\n${ban.hiddenProjects.map((slug) => `- ${absoluteUrl(`/${locale}/mods/${slug}`)}`).join("\n")}`
    : "";
  return compose(locale, user.email, t("ban.subject"), [text, affected,
    t("appealHint", { appealUntil: appeal.until, appealUrl }), moderationDetails(locale, context, false),
  ].filter(Boolean).join("\n\n"), {
    cta: { url: appealUrl, label: t("cta.appeal") },
    secondary: { url: contactUrl, label: t("cta.contact") },
    highlight: [ban.reason],
  });
}

export function commentHiddenEmail(user: MailUser, projectSlug: string, id: string, reason: string, appeal: { token: string; until: Date }, context: ModerationContext): MailMessage {
  const locale = mailLocale(user);
  const t = translator(locale);
  const appealUrl = absoluteUrl(appealPath(locale, appeal.token));
  const target = absoluteUrl(`/${locale}${commentPath(projectSlug, id)}`);
  const body = [t("commentModeration.hiddenBody", { target, reason }),
    t("appealHint", { appealUntil: appeal.until, appealUrl }), moderationDetails(locale, context, true)].join("\n\n");
  return compose(locale, user.email, t("commentModeration.hiddenSubject"), body, { cta: { url: appealUrl, label: t("cta.appeal") }, highlight: [reason] });
}

export function commentAppealResultEmail(user: MailUser, result: { granted: boolean; restored: boolean; note: string }): MailMessage {
  const locale = mailLocale(user);
  const t = translator(locale);
  const key = result.granted ? "granted" : "denied";
  const status = result.restored ? t("commentModeration.restored") : "";
  return compose(locale, user.email, t(`otherAppealResult.${key}.subject`),
    t(`otherAppealResult.${key}.body`, { name: user.name, note: result.note, status }), { highlight: [result.note] });
}

export function reportDismissedEmail(user: MailUser, reportId: string, reason: string, appeal: { token: string; until: Date }): MailMessage {
  const locale = mailLocale(user);
  const t = translator(locale);
  const appealUrl = absoluteUrl(appealPath(locale, appeal.token));
  const text = `${t("reportDismissed.body", { name: user.name, reason, reportId })}\n\n${t("appealHint", { appealUntil: appeal.until, appealUrl })}`;
  return compose(locale, user.email, t("reportDismissed.subject"), text, {
    cta: { url: appealUrl, label: t("cta.appeal") }, highlight: [reason],
  });
}

export function illegalNoticeEmail(user: MailUser, reference: string, result:
  | { type: "received" }
  | { type: "resolved"; reason: string; automated: boolean }
  | { type: "dismissed"; reason: string; automated: boolean; appeal: { token: string; until: Date } },
): MailMessage {
  const locale = mailLocale(user);
  const t = translator(locale);
  if (result.type === "received") {
    return compose(locale, user.email, t("illegalNotice.receivedSubject"), t("illegalNotice.receivedBody", { reference }));
  }
  const appeal = result.type === "dismissed" ? result.appeal : null;
  const appealUrl = appeal ? absoluteUrl(appealPath(locale, appeal.token)) : null;
  const body = t(`illegalNotice.${result.type}Body`, { reference, reason: result.reason });
  const review = appeal && appealUrl ? t("appealHint", { appealUntil: appeal.until, appealUrl }) : "";
  return compose(locale, user.email, t(`illegalNotice.${result.type}Subject`), [
    body,
    t(result.automated ? "illegalNotice.automationUsed" : "illegalNotice.humanReview"),
    review,
    t("illegalNotice.remedies", { contact: absoluteUrl(`/${locale}/legal/imprint`) }),
  ].filter(Boolean).join("\n\n"), { cta: appealUrl ? { url: appealUrl, label: t("cta.appeal") } : undefined });
}

export function accountOrReportAppealResultEmail(
  user: MailUser,
  kind: "ACCOUNT_BAN" | "REPORT_DISMISS",
  result: { granted: boolean; restored: boolean; note: string },
): MailMessage {
  const locale = mailLocale(user);
  const t = translator(locale);
  const key = result.granted ? "granted" : "denied";
  const status = result.restored ? t(kind === "ACCOUNT_BAN" ? "otherAppealResult.unbanned" : "otherAppealResult.reopened") : "";
  const text = t(`otherAppealResult.${key}.body`, { name: user.name, note: result.note, status });
  return compose(locale, user.email, t(`otherAppealResult.${key}.subject`), text, { highlight: [result.note] });
}

/** Ergebnis eines Widerspruchs mit der Begründung der Moderation. */
export function appealResultEmail(
  user: MailUser,
  project: { id: string; slug: string; title: string },
  result: { granted: boolean; restored: boolean; note: string },
): MailMessage {
  const locale = mailLocale(user);
  const t = translator(locale);
  const url = absoluteUrl(
    result.restored ? `/${locale}/mods/${project.slug}` : `/${locale}/dashboard/projects/${project.id}/edit`,
  );
  const key = result.granted ? "granted" : "denied";
  const text = t(`appealResult.${key}.body`, {
    name: user.name,
    title: project.title,
    note: result.note,
    url,
    restored: result.restored ? "yes" : "no",
  });
  return compose(locale, user.email, t(`appealResult.${key}.subject`, { title: project.title }), text, {
    cta: { url, label: t(result.restored ? "cta.viewProject" : "cta.openDashboard") },
    highlight: [result.note],
  });
}

/**
 * Neue Version eines gemerkten Projekts. Mit Abmeldelink im Text und als
 * List-Unsubscribe-Kopfzeile (RFC 8058: Abmelden mit einem Klick im
 * Mailprogramm). Der Changelog ist Text des Creators und erscheint escaped
 * als Kasten.
 */
export function projectUpdateEmail(
  user: MailUser,
  project: { slug: string; defaultLocale: string; translations: { locale: string; title: string }[] },
  release: { version: string; changelog: string },
  /** Abmeldelinks in der Sprache der Mail */
  unsubscribeFor: (locale: AppLocale) => { pagePath: string; oneClickPath: string },
): MailMessage {
  const locale = mailLocale(user);
  const unsubscribe = unsubscribeFor(locale);
  const t = translator(locale);
  const title = pickTranslation(project.translations, locale, project.defaultLocale)?.translation.title ?? project.slug;
  const url = absoluteUrl(`/${locale}/mods/${project.slug}`);
  const unsubscribeUrl = absoluteUrl(unsubscribe.pagePath);
  const favoritesUrl = absoluteUrl(`/${locale}/dashboard/favorites`);
  const text = t("projectUpdate.body", {
    name: user.name,
    title,
    version: release.version,
    changelog: release.changelog,
    hasChangelog: release.changelog ? "yes" : "no",
    url,
    unsubscribeUrl,
    favoritesUrl,
  });
  const message = compose(locale, user.email, t("projectUpdate.subject", { title, version: release.version }), text, {
    cta: { url, label: t("cta.viewProject") },
    secondary: { url: unsubscribeUrl, label: t("cta.unsubscribe") },
    highlight: [release.changelog],
  });
  return {
    ...message,
    headers: {
      "List-Unsubscribe": `<${absoluteUrl(unsubscribe.oneClickPath)}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  };
}
