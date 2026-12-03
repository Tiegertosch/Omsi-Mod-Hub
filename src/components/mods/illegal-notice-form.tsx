"use client";

import { useTranslations } from "next-intl";
import { useActionState, useState } from "react";

import { Button } from "@/components/ui/button";
import { useCaptcha } from "@/components/ui/captcha";
import { FormAlert, TextAreaField, TextField } from "@/components/ui/form";
import { Link } from "@/i18n/navigation";
import { submitIllegalNotice } from "@/server/actions/illegal-notice";

export function IllegalNoticeForm({ initialUrl }: { initialUrl: string }) {
  const t = useTranslations("IllegalNotice");
  const [state, action, pending] = useActionState(submitIllegalNotice, { status: "idle" });
  const [anonymous, setAnonymous] = useState(false);
  const [values, setValues] = useState({ url: initialUrl, explanation: "", name: "", email: "", goodFaith: false });
  const captcha = useCaptcha("report");

  if (state.status === "success") {
    return (
      <div className="space-y-3">
        <FormAlert tone="success">{t("received")}</FormAlert>
        <Link prefetch={false} href={{ pathname: "/appeal", query: { token: state.token } }} className="text-accent underline">
          {t("statusLink")}
        </Link>
        <p className="text-sm text-muted">{t("saveLink")}</p>
      </div>
    );
  }
  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="contactMode" value={anonymous ? "childProtection" : "standard"} />
      <TextField id="notice-url" name="url" type="url" label={t("url")} hint={t("urlHint")} required maxLength={2048} value={values.url} onChange={(event) => setValues({ ...values, url: event.currentTarget.value })} />
      <TextAreaField id="notice-explanation" name="explanation" label={t("explanation")} hint={t("explanationHint")} required maxLength={4000} rows={5} value={values.explanation} onChange={(event) => setValues({ ...values, explanation: event.currentTarget.value })} />
      <label className="flex items-start gap-2 text-sm text-fg">
        <input type="checkbox" className="mt-1" checked={anonymous} onChange={(event) => setAnonymous(event.currentTarget.checked)} />
        {t("anonymous")}
      </label>
      {anonymous ? null : (
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField id="notice-name" name="name" label={t("name")} autoComplete="name" required maxLength={160} value={values.name} onChange={(event) => setValues({ ...values, name: event.currentTarget.value })} />
          <TextField id="notice-email" name="email" label={t("email")} autoComplete="email" type="email" required maxLength={254} value={values.email} onChange={(event) => setValues({ ...values, email: event.currentTarget.value })} />
        </div>
      )}
      <label className="flex items-start gap-2 text-sm text-fg">
        <input type="checkbox" name="goodFaith" className="mt-1" required checked={values.goodFaith} onChange={(event) => setValues({ ...values, goodFaith: event.currentTarget.checked })} />
        {t("goodFaith")}
      </label>
      <p className="text-sm text-muted"><Link href="/legal/privacy" className="text-accent underline">{t("privacy")}</Link></p>
      {state.status === "error" ? <FormAlert tone="error">{t(`errors.${state.code}`)}</FormAlert> : null}
      {captcha.widget}
      <Button type="submit" disabled={pending || captcha.solving || !captcha.ready} {...captcha.trigger}>
        {captcha.solving ? captcha.verifyingLabel : t(pending ? "submitting" : "submit")}
      </Button>
      {captcha.error}
    </form>
  );
}
