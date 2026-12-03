export const MAX_COMMENT_LENGTH = 2_000;
export const COMMENTS_PER_PAGE = 12;

export function commentPath(projectSlug: string, commentId: string, report = false) {
  return `/mods/${projectSlug}?comment=${commentId}${report ? "&report=1" : ""}#comment-${commentId}`;
}
