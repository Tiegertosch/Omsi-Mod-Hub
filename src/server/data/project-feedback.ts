import "server-only";

import { db } from "@/lib/db";
import { COMMENTS_PER_PAGE } from "@/lib/project-feedback";

const commentFields = {
  id: true, authorId: true, author: { select: { username: true } }, body: true, createdAt: true, editedAt: true,
} as const;

export async function getProjectFeedback(projectId: string, userId: string | undefined, requestedPage: number, focusId: string | undefined) {
  const where = { projectId, hiddenDecisionId: null };
  const [statistics, rating, commentCount, focused] = await Promise.all([
    db.projectRating.aggregate({ where: { projectId }, _count: true, _avg: { stars: true } }),
    userId ? db.projectRating.findUnique({ where: { userId_projectId: { userId, projectId } }, select: { stars: true } }) : null,
    db.projectComment.count({ where }),
    focusId ? db.projectComment.findFirst({ where: { ...where, id: focusId }, select: commentFields }) : null,
  ]);
  const pages = Math.max(1, Math.ceil(commentCount / COMMENTS_PER_PAGE));
  const page = Math.min(requestedPage, pages);
  const comments = await db.projectComment.findMany({
    where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: (page - 1) * COMMENTS_PER_PAGE,
    take: COMMENTS_PER_PAGE, select: commentFields,
  });
  return {
    rating: rating?.stars ?? null,
    average: statistics._avg.stars,
    ratingCount: statistics._count,
    comments: focused && !comments.some(({ id }) => id === focused.id) ? [focused, ...comments] : comments,
    page, pages,
  };
}
