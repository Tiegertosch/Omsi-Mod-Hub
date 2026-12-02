import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { locale as rootLocale } from "next/root-params";
import { Suspense } from "react";

import { AdminPageHeader, ListSkeleton } from "@/components/admin/admin-page";
import { LinkModeration } from "@/components/admin/link-moderation";
import { buttonStyles } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/state";
import { Link } from "@/i18n/navigation";
import { getProjectForLinkModeration } from "@/server/data/admin";
import { requireAdmin } from "@/server/session";

type Props = { params: Promise<{ locale: string; id: string }> };

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Review");
  return { title: t("moderateLinks") };
}

async function ProjectLinksContent({ params }: Props) {
  const [{ id }, locale] = await Promise.all([params, rootLocale()]);
  await requireAdmin(locale, `/${locale}/admin/projects/${id}`);

  const [project, t, review] = await Promise.all([
    getProjectForLinkModeration(id, locale),
    getTranslations("Admin.links"),
    getTranslations("Review"),
  ]);
  if (!project) notFound();

  return (
    <>
      <Link
        href={{ pathname: "/admin/projects", query: { status: project.status } }}
        className={buttonStyles({ variant: "ghost", size: "sm", className: "-ml-3 mb-4" })}
      >
        <ArrowLeft aria-hidden className="size-4" />
        {review("title")}
      </Link>
      <AdminPageHeader title={project.title} />
      {project.links.length === 0 ? (
        <EmptyState title={t("empty")} />
      ) : (
        <section aria-labelledby="project-links-title">
          <h2 id="project-links-title" className="mb-3 text-lg font-semibold text-fg">
            {t("title", { count: project.links.length })}
          </h2>
          <LinkModeration links={project.links} />
        </section>
      )}
    </>
  );
}

export default function AdminProjectPage({ params }: Props) {
  return (
    <Suspense fallback={<ListSkeleton />}>
      <ProjectLinksContent params={params} />
    </Suspense>
  );
}
