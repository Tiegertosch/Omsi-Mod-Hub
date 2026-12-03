"use client";

import { FormAlert, TextAreaField } from "@/components/ui/form";
import { PendingButton } from "@/components/ui/pending-button";
import { ADMIN_LIMITS } from "@/lib/admin-forms";
import type { ReportAction } from "@/lib/moderation";
import { PROJECT_LIMITS } from "@/lib/project-rules";
import { updateReportAction } from "@/server/actions/reports";

import { useAdminForm } from "./use-admin-form";

/** Bearbeitungsstand einer Meldung ändern, optional mit interner Notiz. */
export function ReportActions({ reportId, actions, notifyReporter, hasGuestReceipt, legal }: {
  reportId: string; actions: ReportAction[]; notifyReporter: boolean; hasGuestReceipt: boolean; legal: boolean;
}) {
  const { t, formAction, onSubmit, pending, formError, fieldError } = useAdminForm(updateReportAction);
  if (actions.length === 0) return null;

  return (
    <form action={formAction} onSubmit={onSubmit} className="space-y-3" noValidate>
      <input type="hidden" name="reportId" value={reportId} />
      {formError ? <FormAlert tone="error">{formError}</FormAlert> : null}
      <TextAreaField
        id={`report-note-${reportId}`}
        name="note"
        label={t("reports.note")}
        hint={t("reports.noteHint")}
        rows={2}
        maxLength={ADMIN_LIMITS.reportNote}
        error={fieldError("note")}
      />
      {((notifyReporter || hasGuestReceipt) && actions.includes("dismiss")) || (legal && actions.includes("resolve")) ? (
        <TextAreaField
          id={`report-dismissal-reason-${reportId}`}
          name="dismissalReason"
          label={t(legal ? "reports.publicReason" : "reports.dismissalReason")}
          hint={t(legal ? "reports.publicReasonHint" : notifyReporter ? "reports.dismissalReasonHint" : "reports.dismissalReasonReceiptHint")}
          rows={2}
          maxLength={PROJECT_LIMITS.moderationNote}
          error={fieldError("dismissalReason")}
        />
      ) : null}
      {legal && actions.includes("resolve") ? (
        <label className="flex items-start gap-2 text-sm text-muted">
          <input name="usedAutomation" type="checkbox" className="mt-1" />
          {t("reports.usedAutomation")}
        </label>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {actions.map((action, index) => (
          <PendingButton
            key={action}
            name="action"
            value={action}
            pending={pending}
            pendingLabel={t("saving")}
            variant={index === 0 ? "primary" : "secondary"}
            size="sm"
          >
            {t(`reports.actions.${action}`)}
          </PendingButton>
        ))}
      </div>
    </form>
  );
}
