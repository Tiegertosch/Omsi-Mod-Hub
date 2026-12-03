"use client";

import { useTranslations } from "next-intl";
import { useAdminForm } from "@/components/admin/use-admin-form";
import { FormAlert, TextAreaField } from "@/components/ui/form";
import { PendingButton } from "@/components/ui/pending-button";
import { PROJECT_LIMITS } from "@/lib/project-rules";
import { hideProjectComment } from "@/server/actions/project-feedback";

import { ModerationContextFields } from "./moderation-context-fields";

export function CommentModeration({ commentId, revision, instanceId = commentId }: { commentId: string; revision: string; instanceId?: string }) {
  const t = useTranslations("Feedback");
  const { formAction, onSubmit, pending, formError, fieldError } = useAdminForm(hideProjectComment);
  const prefix = `moderate-comment-${instanceId}`;
  return (
    <details className="space-y-2">
      <summary className="cursor-pointer text-sm font-medium text-muted hover:text-fg">{t("moderateComment")}</summary>
      <form action={formAction} onSubmit={onSubmit} className="space-y-3" noValidate>
        <input type="hidden" name="commentId" value={commentId} />
        <input type="hidden" name="commentRevision" value={revision} />
        {formError ? <FormAlert tone="error">{formError}</FormAlert> : null}
        <TextAreaField id={`${prefix}-note`} name="note" label={t("moderationReason")} maxLength={PROJECT_LIMITS.moderationNote}
          rows={2} error={fieldError("note")} />
        <ModerationContextFields prefix={prefix} fieldError={fieldError} />
        <PendingButton pending={pending} pendingLabel={t("saving")} variant="danger" size="sm">{t("hideComment")}</PendingButton>
      </form>
    </details>
  );
}
