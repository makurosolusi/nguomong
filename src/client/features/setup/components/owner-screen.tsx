import { canonicalOrigin } from "../../../lib/base-url";
import { zodResolver } from "@hookform/resolvers/zod";
import { ChevronDown, ShieldCheck } from "lucide-react";
import { useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { saveDraft, SetupApiError } from "../lib/api";
import { startGoogleClaim } from "../lib/auth-client";
import { basicsSchema, DEFAULT_APP_NAME, type BasicsValues } from "../lib/forms";
import { BasicsFields } from "./basics-fields";
import { GoogleButton } from "./google-button";
import { StepHeader } from "./step-frame";

/** Statuses meaning "no draft without a claim cookie": normal in owner-email mode, so the defaults simply apply. */
const NO_DRAFT_STATUSES = [401, 403, 404];

/** owner_email mode: one screen. A masked owner hint, optional app basics, and the big Google button. */
export function OwnerScreen({ ownerHint }: { ownerHint: string | null }) {
  const { t, i18n } = useTranslation("setup");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const schema = useMemo(() => basicsSchema((k) => t(k)), [t]);
  const { control, handleSubmit, setValue } = useForm<BasicsValues>({
    resolver: zodResolver(schema),
    defaultValues: { appName: DEFAULT_APP_NAME, baseUrl: canonicalOrigin(location.origin), defaultLocale: i18n.language.startsWith("id") ? "id" : "en" },
    mode: "onTouched",
  });

  const [open, setOpen] = useState(false);
  const claim = handleSubmit(async (values) => {
    setBusy(true);
    setError(null);
    try {
      try {
        await saveDraft({ ...values, step: "claim" });
      } catch (err) {
        if (!(err instanceof SetupApiError && NO_DRAFT_STATUSES.includes(err.status))) {
          toast.warning(t("common.saveFailed", { message: err instanceof Error ? err.message : String(err) }));
        }
      }
      await startGoogleClaim();
      // Stay busy: the browser is on its way to Google.
    } catch (err) {
      setBusy(false);
      setError(t("owner.failed", { message: err instanceof Error ? err.message : String(err) }));
    }
  }, () => setOpen(true)); // an invalid field lives inside the collapsed panel: open it so the error is visible

  return (
    <div>
      <StepHeader icon={<ShieldCheck className="size-5" />} title={t("owner.title")} body={t("owner.body")} />
      <p className="mb-5 rounded-xl border border-border bg-secondary/40 px-3 py-2 text-sm text-muted-foreground">
        {ownerHint ? t("owner.hint", { hint: ownerHint }) : t("owner.hintNone")}
      </p>

      <details className="group mb-6 rounded-xl border border-border" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary className="flex cursor-pointer list-none items-center justify-between rounded-xl px-4 py-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
          {t("owner.customize")}
          <ChevronDown className="size-4 text-muted-foreground transition-transform duration-200 group-open:rotate-180" aria-hidden="true" />
        </summary>
        <div className="border-t border-border p-4">
          <p className="mb-4 text-xs text-muted-foreground">{t("owner.customizeHint")}</p>
          <BasicsFields control={control} onDetectUrl={() => setValue("baseUrl", canonicalOrigin(location.origin), { shouldValidate: true })} />
        </div>
      </details>

      <GoogleButton onClick={() => void claim()} loading={busy}>
        {busy ? t("owner.redirecting") : t("owner.cta")}
      </GoogleButton>
      {error && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {error}
        </p>
      )}
      <p className="mt-4 text-center text-xs text-muted-foreground">{t("owner.fine")}</p>
    </div>
  );
}
