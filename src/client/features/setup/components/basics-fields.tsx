import { LocateFixed } from "lucide-react";
import type { Control } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { Button, Input, RhfField } from "../../../components/ui";
import { Segmented } from "../../../components/form-controls";
import type { BasicsValues } from "../lib/forms";

interface Props {
  control: Control<BasicsValues>;
  onDetectUrl: () => void;
}

/** App name, base URL and default language; used by the Basics step and by the owner-email screen. */
export function BasicsFields({ control, onDetectUrl }: Props) {
  const { t } = useTranslation("setup");
  return (
    <div className="grid gap-5">
      <RhfField control={control} name="appName" label={t("basics.appName")} description={t("basics.appNameHint")} required>
        {(w, field) => <Input {...w} {...field} autoComplete="organization" maxLength={80} />}
      </RhfField>
      <RhfField control={control} name="baseUrl" label={t("basics.baseUrl")} description={t("basics.baseUrlHint")} required>
        {(w, field) => (
          <div className="flex gap-2">
            <Input {...w} {...field} type="url" inputMode="url" autoComplete="url" spellCheck={false} className="min-w-0 flex-1 font-mono text-xs" />
            <Button variant="outline" size="icon" onClick={onDetectUrl} aria-label={t("basics.detect")} title={t("basics.detect")}>
              <LocateFixed className="size-4" aria-hidden="true" />
            </Button>
          </div>
        )}
      </RhfField>
      <RhfField control={control} name="defaultLocale" label={t("basics.locale")}>
        {(w, field) => (
          <div id={w.id}>
            <Segmented
              name="defaultLocale"
              label={t("basics.locale")}
              value={field.value}
              onChange={field.onChange}
              options={[
                { value: "en", label: t("basics.localeEn") },
                { value: "id", label: t("basics.localeId") },
              ]}
            />
          </div>
        )}
      </RhfField>
    </div>
  );
}
