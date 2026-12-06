import { zodResolver } from "@hookform/resolvers/zod";
import { ShieldCheck } from "lucide-react";
import { useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { Button, Input, PasswordStrength, RhfField } from "../../../components/ui";
import { redirectToBaseOrigin } from "../../../lib/base-url";
import { errorKind, claimWithPassword } from "../lib/api";
import { startGoogleClaim } from "../lib/auth-client";
import { passwordSchema, type PasswordValues } from "../lib/forms";
import type { Wizard } from "../hooks/use-wizard";
import { GoogleButton } from "./google-button";
import { StepHeader, StepNav } from "./step-frame";

interface Props {
  wizard: Wizard;
  /** Effective base URL (empty when unknown); Google starts from its origin so the state cookie and the callback share one host. */
  baseUrl: string;
  /** Called with the server's redirect target after a password claim; Google leaves the page instead. */
  onClaimed: (redirect: string) => void;
  onAlreadyClaimed: () => void;
}

/** Step 5: claim with Google (primary) or, secondarily, with email and password. */
export function ClaimStep({ wizard, baseUrl, onClaimed, onAlreadyClaimed }: Props) {
  const { t } = useTranslation("setup");
  const [usePassword, setUsePassword] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [googleError, setGoogleError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const schema = useMemo(() => passwordSchema((k) => t(k)), [t]);
  const { control, handleSubmit, watch, formState } = useForm<PasswordValues>({ resolver: zodResolver(schema), defaultValues: { name: "", email: "", password: "" }, mode: "onTouched" });

  const google = async () => {
    setGoogleBusy(true);
    setGoogleError(null);
    if (baseUrl && redirectToBaseOrigin(baseUrl)) return; // navigating to the base URL host first
    try {
      await startGoogleClaim();
      // Stay busy: the browser is navigating to Google, and a second click must not start another flow.
    } catch (err) {
      setGoogleBusy(false);
      setGoogleError(t("claim.googleFailed", { message: err instanceof Error ? err.message : String(err) }));
    }
  };

  const submit = handleSubmit(async (values) => {
    setPasswordError(null);
    try {
      onClaimed((await claimWithPassword(values)).redirect);
    } catch (err) {
      const kind = errorKind(err);
      if (kind === "alreadyClaimed") return onAlreadyClaimed();
      setPasswordError(t("claim.failed", { message: kind === "network" ? t("claim.network") : err instanceof Error ? err.message : String(err) }));
    }
  });

  return (
    <div>
      <StepHeader icon={<ShieldCheck className="size-5" />} title={t("claim.title")} body={t("claim.body")} />

      {!usePassword ? (
        <div className="grid gap-4">
          <GoogleButton onClick={() => void google()} loading={googleBusy} disabled={!wizard.googleReady}>
            {googleBusy ? t("claim.redirecting") : t("claim.google")}
          </GoogleButton>
          {!wizard.googleReady && <p className="text-sm text-muted-foreground">{t("claim.googleMissing")}</p>}
          {googleError && (
            <p role="alert" className="text-sm text-destructive">
              {googleError}
            </p>
          )}
          <Button variant="link" className="mx-auto" onClick={() => setUsePassword(true)}>
            {t("claim.usePassword")}
          </Button>
        </div>
      ) : (
        <form onSubmit={(e) => void submit(e)} noValidate className="grid gap-5">
          <RhfField control={control} name="name" label={t("claim.name")} required>
            {(w, field) => <Input {...w} {...field} autoComplete="name" />}
          </RhfField>
          <RhfField control={control} name="email" label={t("claim.email")} required>
            {(w, field) => <Input {...w} {...field} type="email" autoComplete="email" inputMode="email" />}
          </RhfField>
          <RhfField control={control} name="password" label={t("claim.password")} required>
            {(w, field) => <Input {...w} {...field} type="password" autoComplete="new-password" />}
          </RhfField>
          <PasswordStrength password={watch("password")} />
          {passwordError && (
            <p role="alert" className="text-sm text-destructive">
              {passwordError}
            </p>
          )}
          <Button type="submit" variant="gradient" size="lg" loading={formState.isSubmitting}>
            {formState.isSubmitting ? t("claim.creating") : t("claim.passwordSubmit")}
          </Button>
          <Button variant="link" className="mx-auto" onClick={() => setUsePassword(false)}>
            {t("claim.useGoogle")}
          </Button>
        </form>
      )}

      <StepNav onBack={wizard.back} />
    </div>
  );
}
