"use client";

import { Star } from "lucide-react";
import { useTranslations } from "next-intl";
import { useActionState } from "react";

import { Button } from "@/components/ui/button";
import { FormAlert, TextAreaField } from "@/components/ui/form";
import { PendingButton } from "@/components/ui/pending-button";
import { idleState } from "@/lib/form-state";
import { MAX_COMMENT_LENGTH } from "@/lib/project-feedback";
import { saveProjectComment, saveProjectRating } from "@/server/actions/project-feedback";

export function ProjectRatingForm({ projectId, stars }: { projectId: string; stars: number | null }) {
  const t = useTranslations("Feedback");
  const [state, action, pending] = useActionState(saveProjectRating, idleState);

  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="projectId" value={projectId} />
      <fieldset key={stars ?? "unrated"} disabled={pending} className="space-y-2">
        <legend className="text-sm font-medium text-fg">{t("yourRating")}</legend>
        <div className="flex flex-wrap gap-1.5">
          {[1, 2, 3, 4, 5].map((value) => (
            <label key={value} className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-border px-2.5 py-2 text-sm text-muted hover:bg-surface-2 has-checked:border-accent has-checked:text-fg has-[:focus-visible]:outline has-[:focus-visible]:outline-accent">
              <input type="radio" name="stars" value={value} className="sr-only" required defaultChecked={stars === value} />
              <Star aria-hidden className="size-4 fill-current" />
              <span aria-hidden>{value}</span>
              <span className="sr-only">{t("stars", { count: value })}</span>
            </label>
          ))}
        </div>
      </fieldset>
      {state.status === "error" ? <FormAlert tone="error">{t(`errors.${state.code}`)}</FormAlert> : null}
      {state.status === "success" ? <p role="status" className="text-sm text-success">{t("ratingUpdated")}</p> : null}
      <div className="flex flex-wrap gap-2">
        <PendingButton pending={pending} pendingLabel={t("saving")} size="sm">{t("saveRating")}</PendingButton>
        {stars !== null ? (
          <Button type="submit" name="remove" value="1" formNoValidate disabled={pending} variant="ghost" size="sm">{t("removeRating")}</Button>
        ) : null}
      </div>
    </form>
  );
}

export function ProjectCommentForm({ projectId, comment }: { projectId: string; comment?: { id: string; body: string } }) {
  const t = useTranslations("Feedback");
  const [state, action, pending] = useActionState(saveProjectComment, idleState);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="projectId" value={projectId} />
      {comment ? <input type="hidden" name="commentId" value={comment.id} /> : null}
      <TextAreaField id={comment ? `edit-${comment.id}` : "new-project-comment"} name="body" required
        label={t(comment ? "editText" : "writeComment")} rows={3} maxLength={MAX_COMMENT_LENGTH}
        defaultValue={state.status === "error" ? state.values?.body ?? comment?.body : comment?.body} />
      {state.status === "error" ? <FormAlert tone="error">{t(`errors.${state.code}`)}</FormAlert> : null}
      {state.status === "success" ? <p role="status" className="text-sm text-success">{t(comment ? "commentSaved" : "commentPosted")}</p> : null}
      <PendingButton name="operation" value={comment ? "edit" : "create"} pending={pending} pendingLabel={t("saving")} size="sm">
        {t(comment ? "saveComment" : "publishComment")}
      </PendingButton>
    </form>
  );
}

export function RemoveProjectComment({ commentId }: { commentId: string }) {
  const t = useTranslations("Feedback");
  const [state, action, pending] = useActionState(saveProjectComment, idleState);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="commentId" value={commentId} />
      <input type="hidden" name="operation" value="remove" />
      <p className="text-sm text-muted">{t("deleteConfirm")}</p>
      {state.status === "error" ? <FormAlert tone="error">{t(`errors.${state.code}`)}</FormAlert> : null}
      <PendingButton pending={pending} pendingLabel={t("saving")} variant="danger" size="sm">{t("deleteComment")}</PendingButton>
    </form>
  );
}
