"use client";

import { Flag } from "lucide-react";
import { useTranslations } from "next-intl";
import { useActionState, useId } from "react";

import { Button } from "@/components/ui/button";
import { useCaptcha } from "@/components/ui/captcha";
import { Link } from "@/i18n/navigation";
import { reportProject, type ReportFormState } from "@/server/actions/report-project";

const REASONS = [
  "BROKEN_LINK",
  "WRONG_INFORMATION",
  "MALWARE",
  "COPYRIGHT",
  "INAPPROPRIATE",
  "SPAM",
  "OTHER",
] as const;

const ERROR_KEYS = {
  validation: "errorValidation",
  captcha: "errorCaptcha",
  rate_limit: "errorRateLimit",
  not_found: "errorNotFound",
  terms_required: "errorTerms",
  generic: "errorGeneric",
} as const;

export function ReportForm({ projectId, projectPath, commentId }: { projectId: string; projectPath: string; commentId?: string }) {
  const t = useTranslations("Report");
  const [state, formAction, pending] = useActionState<ReportFormState, FormData>(reportProject, {
    status: "idle",
  });
  const captcha = useCaptcha("report");
  const fieldId = useId();
  const reasons = commentId ? REASONS.filter((reason) => !["BROKEN_LINK", "WRONG_INFORMATION"].includes(reason)) : REASONS;

  return (
    <details open={commentId ? true : undefined} className="group rounded-[var(--radius-card)] border border-border bg-surface">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm font-medium text-muted hover:text-fg [&::-webkit-details-marker]:hidden">
        <Flag aria-hidden className="size-4" />
        {t(commentId ? "commentTitle" : "title")}
      </summary>

      <div className="border-t border-border px-4 pt-3 pb-4">
        <Link href={{ pathname: "/report-illegal", query: { path: projectPath } }} className="mb-4 inline-block text-sm text-accent underline">
          {t("illegalNotice")}
        </Link>
        {state.status === "success" ? (
          <div className="space-y-2">
            <p role="status" className="text-sm text-success">{t("success")}</p>
            {state.receiptToken ? (
              <p className="text-sm text-muted">
                <Link href={{ pathname: "/appeal", query: { token: state.receiptToken } }} prefetch={false} className="font-medium text-accent underline">
                  {t("receiptLink")}
                </Link>{" "}{t("receiptHint")}
              </p>
            ) : null}
          </div>
        ) : (
          <form action={formAction} className="space-y-4">
            <p className="text-sm text-muted">{t(commentId ? "commentIntro" : "intro")}</p>
            <input type="hidden" name="projectId" value={projectId} />
            {commentId ? <input type="hidden" name="commentId" value={commentId} /> : null}

            {/* Honeypot gegen Spam-Bots – für Menschen unsichtbar */}
            <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
              <label>
                Website
                <input type="text" name="website" tabIndex={-1} autoComplete="off" defaultValue="" />
              </label>
            </div>

            <div>
              <label htmlFor={`${fieldId}-reason`} className="mb-1.5 block text-sm font-medium text-fg">
                {t("reason")}
              </label>
              <select
                id={`${fieldId}-reason`}
                name="reason"
                required
                defaultValue=""
                className="h-10 w-full rounded-lg border border-border bg-surface-2 px-3 text-sm text-fg focus:border-accent focus:outline-none"
              >
                <option value="" disabled>
                  —
                </option>
                {reasons.map((reason) => (
                  <option key={reason} value={reason}>
                    {t(`reasons.${reason}`)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor={`${fieldId}-description`} className="mb-1.5 block text-sm font-medium text-fg">
                {t("description")}
              </label>
              <textarea
                id={`${fieldId}-description`}
                name="description"
                rows={4}
                maxLength={2000}
                aria-describedby={`${fieldId}-hint`}
                className="w-full rounded-lg border border-border bg-surface-2 px-3 py-2 text-sm text-fg focus:border-accent focus:outline-none"
              />
              <p id={`${fieldId}-hint`} className="mt-1 text-xs text-subtle">
                {t("descriptionHint")}
              </p>
            </div>

            {state.status === "error" ? (
              <p role="alert" className="text-sm text-danger">
                {t(ERROR_KEYS[state.code])}
              </p>
            ) : null}

            <div>
              {captcha.widget}
              <Button
                type="submit"
                variant="secondary"
                disabled={pending || captcha.solving || !captcha.ready}
                aria-busy={pending || captcha.solving ? true : undefined}
                {...captcha.trigger}
              >
                {pending ? t("submitting") : captcha.solving ? captcha.verifyingLabel : t("submit")}
              </Button>
              {captcha.error}
            </div>
          </form>
        )}
      </div>
    </details>
  );
}
