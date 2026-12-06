import { zodResolver } from "@hookform/resolvers/zod";
import { CheckCircle2, ExternalLink, Eye, EyeOff, KeyRound, XCircle } from "lucide-react";
import { useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { Button, Input, RhfField } from "../../../components/ui";
import { baseUrlOfRedirectUri, originDiffers } from "../../../lib/base-url";
import type { Wizard } from "../hooks/use-wizard";
import { saveGoogle, testGoogle } from "../lib/api";
import { googleSchema, type GoogleValues } from "../lib/forms";
import { CopyField } from "./copy-field";
import { StepHeader, StepNav } from "./step-frame";

const CONSOLE_URL = "https://console.cloud.google.com/apis/credentials";
const GUIDE_KEYS = ["g1", "g2", "g3", "g4", "g5"] as const;

type TestState = { kind: "idle" } | { kind: "testing" } | { kind: "ok" } | { kind: "fail"; message: string } | { kind: "error"; message: string };

interface Props {
  wizard: Wizard;
  redirectUri: string;
}

/** Step 2 (skipped when the credentials come from the environment): redirect URI, guide, credentials and a live test. */
export function GoogleStep({ wizard, redirectUri }: Props) {
  const { t } = useTranslation("setup");
  const baseUrl = baseUrlOfRedirectUri(redirectUri);
  const schema = useMemo(() => googleSchema((k) => t(k)), [t]);
  const { control, getValues, trigger } = useForm<GoogleValues>({ resolver: zodResolver(schema), defaultValues: { clientId: "", clientSecret: "" }, mode: "onTouched" });
  const [reveal, setReveal] = useState(false);
  const [test, setTest] = useState<TestState>({ kind: "idle" });

  const runTest = async () => {
    const { clientId, clientSecret } = getValues();
    const keepSaved = wizard.googleReady && !clientId && !clientSecret;
    if (!keepSaved && !(await trigger())) return;
    setTest({ kind: "testing" });
    try {
      if (!keepSaved) await saveGoogle(schema.parse({ clientId, clientSecret }));
      const result = await testGoogle();
      if (result.ok) wizard.markGoogleReady();
      setTest(result.ok ? { kind: "ok" } : { kind: "fail", message: result.message });
    } catch (err) {
      setTest({ kind: "error", message: err instanceof Error ? err.message : String(err) });
    }
  };

  const passed = test.kind === "ok" || (test.kind === "idle" && wizard.googleReady);
  return (
    <div>
      <StepHeader icon={<KeyRound className="size-5" />} title={t("google.title")} body={t("google.body")} />

      <div className="grid gap-2">
        <p className="text-sm font-medium">{t("google.redirectUri")}</p>
        <CopyField value={redirectUri} what={t("google.redirectUri")} />
        <p className="text-xs text-muted-foreground">{t("google.redirectHint")}</p>
        {originDiffers(baseUrl) && (
          <p role="alert" className="text-xs text-destructive">
            {t("google.originMismatch", { url: baseUrl })}
          </p>
        )}
      </div>

      <section className="mt-6 rounded-xl border border-border bg-secondary/40 p-4" aria-labelledby="google-guide">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 id="google-guide" className="text-sm font-semibold">
            {t("google.guideTitle")}
          </h3>
          <Button asChild variant="outline" size="sm">
            <a href={CONSOLE_URL} target="_blank" rel="noreferrer noopener">
              {t("google.openConsole")}
              <ExternalLink className="size-3.5" aria-hidden="true" />
            </a>
          </Button>
        </div>
        <ol className="grid gap-2.5 text-sm">
          {GUIDE_KEYS.map((key, i) => (
            <li key={key} className="flex gap-3">
              <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-primary/15 text-[0.7rem] font-semibold text-primary" aria-hidden="true">
                {i + 1}
              </span>
              <span className="text-muted-foreground">{t(`google.${key}`)}</span>
            </li>
          ))}
        </ol>
      </section>

      <form className="mt-6 grid gap-5" onSubmit={(e) => e.preventDefault()} noValidate>
        {wizard.googleReady && <p className="text-xs text-muted-foreground">{t("google.configured")}</p>}
        <RhfField control={control} name="clientId" label={t("google.clientId")} required={!wizard.googleReady}>
          {(w, field) => <Input {...w} {...field} autoComplete="off" spellCheck={false} className="font-mono text-xs" placeholder="1234567890-abc.apps.googleusercontent.com" />}
        </RhfField>
        <RhfField control={control} name="clientSecret" label={t("google.clientSecret")} description={t("google.secretHint")} required={!wizard.googleReady}>
          {(w, field) => (
            <div className="flex gap-2">
              <Input {...w} {...field} type={reveal ? "text" : "password"} autoComplete="off" spellCheck={false} className="min-w-0 flex-1 font-mono text-xs" />
              <Button variant="outline" size="icon" onClick={() => setReveal((r) => !r)} aria-pressed={reveal} aria-label={reveal ? t("google.hideSecret") : t("google.showSecret")}>
                {reveal ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
              </Button>
            </div>
          )}
        </RhfField>

        <div className="flex flex-wrap items-center gap-3">
          <Button variant="secondary" onClick={() => void runTest()} loading={test.kind === "testing"}>
            {test.kind === "testing" ? t("google.testing") : t("google.test")}
          </Button>
          <p role="status" aria-live="polite" className="flex min-w-0 flex-1 items-start gap-2 text-sm">
            {test.kind === "ok" && (
              <>
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-chart-2" aria-hidden="true" />
                <span className="text-chart-2">{t("google.testOk")}</span>
              </>
            )}
            {(test.kind === "fail" || test.kind === "error") && (
              <>
                <XCircle className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
                <span className="text-destructive">{t(test.kind === "fail" ? "google.testFail" : "google.testError", { message: test.message })}</span>
              </>
            )}
            {test.kind === "idle" && <span className="text-muted-foreground">{passed ? t("google.configured") : t("google.testIdle")}</span>}
          </p>
        </div>
      </form>

      <StepNav
        onBack={wizard.back}
        onNext={() => void wizard.advance()}
        busy={wizard.saving}
        nextDisabled={!passed}
        extra={
          !passed && (
            <Button variant="ghost" onClick={() => void wizard.advance()} disabled={wizard.saving}>
              {t("common.skip")}
            </Button>
          )
        }
      />
    </div>
  );
}
