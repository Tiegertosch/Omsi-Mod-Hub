import { NextIntlClientProvider } from "next-intl";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { AuthShell, FormSkeleton } from "@/components/auth/auth-shell";
import { IllegalNoticeForm } from "@/components/mods/illegal-notice-form";
import { getClientMessages } from "@/i18n/client-messages";
import { Link } from "@/i18n/navigation";
import { siteConfig } from "@/lib/site";

type Props = PageProps<"/[locale]/report-illegal">;

export async function generateMetadata() {
  const t = await getTranslations("IllegalNotice");
  return { title: t("title") };
}

async function NoticeForm({ searchParams }: Pick<Props, "searchParams">) {
  const { path } = await searchParams;
  const url = typeof path === "string" && /^\/(?:de|en)\/mods\/[a-z0-9-]+(?:\?comment=([a-z0-9]{1,64})#comment-\1)?$/.test(path)
    ? `${siteConfig.url}${path}` : "";
  return (
    <NextIntlClientProvider messages={await getClientMessages(["IllegalNotice"])}>
      <IllegalNoticeForm initialUrl={url} />
    </NextIntlClientProvider>
  );
}

export default async function ReportIllegalPage({ searchParams }: Props) {
  const t = await getTranslations("IllegalNotice");
  return (
    <AuthShell title={t("title")} description={t("intro")} wide>
      <p className="mb-5 text-sm text-muted">{t("alternative")} <Link href="/legal/imprint" className="text-accent underline">{t("contact")}</Link></p>
      <Suspense fallback={<FormSkeleton fields={3} />}>
        <NoticeForm searchParams={searchParams} />
      </Suspense>
    </AuthShell>
  );
}
