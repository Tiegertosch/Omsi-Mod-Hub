"use client";

import { useTranslations } from "next-intl";

import { SelectField, TextField } from "@/components/ui/form";
import { MODERATION_SOURCES } from "@/lib/admin-forms";

export function ModerationContextFields({ prefix, fieldError }: { prefix: string; fieldError: (field: string) => string | undefined }) {
  const t = useTranslations("Admin.moderationContext");
  return (
    <>
      <TextField id={`${prefix}-basis`} name="basis" label={t("basis")} hint={t("basisHint")} required maxLength={300} error={fieldError("basis")} />
      <SelectField id={`${prefix}-source`} name="source" label={t("source")} defaultValue="" required error={fieldError("source")}>
        <option value="" disabled>—</option>
        {MODERATION_SOURCES.map((source) => <option key={source} value={source}>{t(`sources.${source}`)}</option>)}
      </SelectField>
    </>
  );
}
