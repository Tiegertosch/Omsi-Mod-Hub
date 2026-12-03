import { Star } from "lucide-react";
import { NextIntlClientProvider } from "next-intl";
import { getFormatter, getTranslations } from "next-intl/server";

import { CommentModeration } from "@/components/admin/comment-moderation";
import { buttonStyles } from "@/components/ui/button";
import { getClientMessages } from "@/i18n/client-messages";
import { Link } from "@/i18n/navigation";
import { commentPath } from "@/lib/project-feedback";
import { hasAdminAccess } from "@/lib/roles";
import { getProjectFeedback } from "@/server/data/project-feedback";
import { getCurrentUser } from "@/server/session";

import { ProjectCommentForm, ProjectRatingForm, RemoveProjectComment } from "./project-feedback-forms";
import { ReportForm } from "./report-form";

export async function ProjectFeedback({ project, locale, searchParams }: {
  project: { id: string; slug: string; creatorId: string };
  locale: string;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const [user, t, format, params] = await Promise.all([getCurrentUser(), getTranslations("Feedback"), getFormatter(), searchParams]);
  const signedIn = !!user?.emailVerified;
  const admin = !!user && hasAdminAccess(user);
  const focus = typeof params.comment === "string" && /^[a-z0-9]{1,64}$/.test(params.comment) ? params.comment : undefined;
  const requestedPage = typeof params.comments === "string" && /^[1-9]\d{0,3}$/.test(params.comments) ? Number(params.comments) : 1;
  const feedback = await getProjectFeedback(project.id, user?.id, requestedPage, focus);
  const path = `/mods/${project.slug}`;
  const pagination = (page: number) => ({ pathname: path, query: page === 1 ? {} : { comments: page }, hash: "comments" });
  const login = { pathname: "/login", query: { next: `/${locale}${path}#feedback` } };

  return (
    <NextIntlClientProvider messages={await getClientMessages(admin ? ["Feedback", "Admin"] : ["Feedback"])}>
      <section id="feedback" aria-labelledby="feedback-title" className="mt-12 scroll-mt-24 space-y-6">
        <h2 id="feedback-title" className="text-2xl font-semibold text-fg">{t("title")}</h2>
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <section aria-labelledby="ratings-title" className="space-y-4 rounded-lg border border-border bg-surface p-5">
            <h3 id="ratings-title" className="font-semibold text-fg">{t("ratings")}</h3>
            <div className="flex items-center gap-2 text-sm text-muted">
              <Star aria-hidden className="size-5 fill-current text-accent" />
              {feedback.average === null ? t("noRatings") : t("summary", {
                average: format.number(feedback.average, { minimumFractionDigits: 1, maximumFractionDigits: 1 }), count: feedback.ratingCount,
              })}
            </div>
            {signedIn ? (user?.id === project.creatorId ? <p className="text-sm text-muted">{t("ownProject")}</p> : (
              <ProjectRatingForm projectId={project.id} stars={feedback.rating} />
            )) : <Link className="text-sm text-accent underline" href={login}>{t("signInToRate")}</Link>}
          </section>
          <section id="comments" aria-labelledby="comments-title" className="scroll-mt-24 space-y-4 rounded-lg border border-border bg-surface p-5">
            <h3 id="comments-title" className="font-semibold text-fg">{t("comments")}</h3>
            {signedIn ? <ProjectCommentForm projectId={project.id} /> : <Link className="text-sm text-accent underline" href={login}>{t("signInToComment")}</Link>}
            {feedback.comments.length === 0 ? <p className="text-sm text-muted">{t("noComments")}</p> : (
              <ul className="divide-y divide-border border-t border-border">
                {feedback.comments.map((comment) => {
                  const pathToComment = commentPath(project.slug, comment.id);
                  return (
                    <li key={comment.id} id={`comment-${comment.id}`} className="scroll-mt-24 py-4">
                      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                        <span className="font-medium text-fg">@{comment.author.username}</span>
                        <Link className="text-xs text-subtle hover:underline" href={pathToComment} aria-label={t("permalink")}>
                          <time dateTime={comment.createdAt.toISOString()}>{format.dateTime(comment.createdAt, { dateStyle: "medium" })}</time>
                        </Link>
                        {comment.editedAt ? <span className="text-xs text-subtle">{t("edited")}</span> : null}
                      </div>
                      <p className="mt-2 text-sm break-words whitespace-pre-wrap text-fg">{comment.body}</p>
                      <div className="mt-3 space-y-2">
                        {user?.id === comment.authorId ? (
                          <>
                            <details><summary className="cursor-pointer text-sm text-accent">{t("editComment")}</summary>
                              <ProjectCommentForm key={comment.editedAt?.toISOString() ?? "original"} projectId={project.id} comment={comment} />
                            </details>
                            <details><summary className="cursor-pointer text-sm text-accent">{t("deleteComment")}</summary>
                              <RemoveProjectComment commentId={comment.id} />
                            </details>
                          </>
                        ) : focus === comment.id && params.report === "1" ? (
                          <ReportForm projectId={project.id} commentId={comment.id} projectPath={`/${locale}${pathToComment}`} />
                        ) : <Link className="text-sm text-subtle hover:text-fg" href={commentPath(project.slug, comment.id, true)}>{t("reportComment")}</Link>}
                        {admin ? <CommentModeration commentId={comment.id} revision={comment.editedAt?.toISOString() ?? ""} /> : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            {feedback.pages > 1 ? (
              <nav className="flex flex-wrap items-center gap-2" aria-label={t("comments")}>
                {feedback.page > 1 ? <Link className={buttonStyles({ variant: "secondary", size: "sm" })} href={pagination(feedback.page - 1)}>{t("previous")}</Link> : null}
                <span className="text-xs text-muted">{t("page", { current: feedback.page, total: feedback.pages })}</span>
                {feedback.page < feedback.pages ? <Link className={buttonStyles({ variant: "secondary", size: "sm" })} href={pagination(feedback.page + 1)}>{t("next")}</Link> : null}
              </nav>
            ) : null}
          </section>
        </div>
      </section>
    </NextIntlClientProvider>
  );
}
