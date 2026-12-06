import { canonicalOrigin } from "../../../lib/base-url";
import { zodResolver } from "@hookform/resolvers/zod";
import { Sparkles } from "lucide-react";
import { useMemo } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { setLocale } from "../../../i18n";
import type { Wizard } from "../hooks/use-wizard";
import { basicsSchema, type BasicsValues } from "../lib/forms";
import { BasicsFields } from "./basics-fields";
import { StepHeader, StepNav } from "./step-frame";

/** Step 1: app name, base URL (detected from this browser, editable) and default language. */
export function BasicsStep({ wizard }: { wizard: Wizard }) {
  const { t } = useTranslation("setup");
  const schema = useMemo(() => basicsSchema((k) => t(k)), [t]);
  const { control, handleSubmit, setValue } = useForm<BasicsValues>({ resolver: zodResolver(schema), defaultValues: wizard.basics, mode: "onTouched" });

  const submit = handleSubmit(async (values) => {
    // The wizard follows the language the owner picks for the instance.
    setLocale(values.defaultLocale);
    await wizard.advance(values);
  });

  return (
    <form onSubmit={(e) => void submit(e)} noValidate>
      <StepHeader icon={<Sparkles className="size-5" />} title={t("basics.title")} body={t("basics.body")} />
      <BasicsFields control={control} onDetectUrl={() => setValue("baseUrl", canonicalOrigin(location.origin), { shouldValidate: true, shouldDirty: true })} />
      <StepNav submit busy={wizard.saving} />
    </form>
  );
}
