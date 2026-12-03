"use server";

import { getLocale } from "next-intl/server";
import { z } from "zod";

import { routing } from "@/i18n/routing";
import { db } from "@/lib/db";
import { siteConfig } from "@/lib/site";
import { recordApplicationError } from "@/server/application-health";
import { newAppealToken } from "@/server/appeals";
import { consumeCaptcha } from "@/server/captcha";
import { illegalNoticeEmail } from "@/server/emails";
import { kickMailOutbox, persistMails } from "@/server/mail-outbox";
import { clientKey, consumeRateLimits, hashKey } from "@/server/rate-limit";

export type IllegalNoticeState = { status: "idle" } | { status: "success"; token: string } | {
  status: "error"; code: "validation" | "captcha" | "rateLimit" | "generic";
};

const noticeSchema = z.object({
  url: z.string().trim().max(2048).url().refine((value) => {
    if (!URL.canParse(value)) return false;
    const url = new URL(value);
    return url.origin === new URL(siteConfig.url).origin && !url.username && !url.password;
  }),
  explanation: z.string().trim().min(1).max(4000),
  contact: z.discriminatedUnion("mode", [
    z.object({ mode: z.literal("standard"), name: z.string().trim().min(1).max(160), email: z.string().trim().max(254).email() }),
    z.object({ mode: z.literal("childProtection") }),
  ]),
  goodFaith: z.literal("on"),
});

export async function submitIllegalNotice(_prev: IllegalNoticeState, form: FormData): Promise<IllegalNoticeState> {
  const parsed = noticeSchema.safeParse({
    url: form.get("url"), explanation: form.get("explanation"), goodFaith: form.get("goodFaith"),
    contact: { mode: form.get("contactMode"), name: form.get("name"), email: form.get("email") },
  });
  if (!parsed.success) return { status: "error", code: "validation" };
  try {
    const { url, explanation, contact } = parsed.data;
    if (!(await consumeCaptcha("report", form))) return { status: "error", code: "captcha" };
    const limits = [{ key: await clientKey("report"), limit: 5, windowMs: 10 * 60 * 1000 }];
    if (contact.mode === "standard") {
      limits.push({ key: `app:notice-email:${hashKey(contact.email.toLowerCase())}`, limit: 5, windowMs: 60 * 60 * 1000 });
    }
    if (!(await consumeRateLimits(limits))) {
      return { status: "error", code: "rateLimit" };
    }
    const locale = z.enum(routing.locales).catch(routing.defaultLocale).parse(await getLocale());
    const receipt = newAppealToken();
    await db.$transaction(async (tx) => {
      const notice = await tx.report.create({
        data: {
          reason: "OTHER", description: explanation, noticeUrl: url, noticeLocale: locale, guestReceiptHash: receipt.hash,
          ...(contact.mode === "standard" ? { noticeName: contact.name, noticeEmail: contact.email } : {}),
        },
        select: { id: true },
      });
      if (contact.mode === "standard") {
        await persistMails(tx, [illegalNoticeEmail({ email: contact.email, name: contact.name, preferredLocale: locale }, notice.id, { type: "received" })]);
      }
    });
    if (contact.mode === "standard") kickMailOutbox();
    return { status: "success", token: receipt.token };
  } catch {
    recordApplicationError("reports", "handled");
    return { status: "error", code: "generic" };
  }
}
