import { ClipboardCheck, Pencil } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../../components/ui";
import { useFormat } from "../../../lib/use-format";
import { assetFraction } from "../../playground/lib/assets";
import type { Wizard } from "../hooks/use-wizard";
import type { SetupSnapshot } from "../lib/api";
import type { WizardStep } from "../lib/steps";
import { StepHeader, StepNav } from "./step-frame";

interface RowProps {
  label: string;
  /** Step the edit link jumps to; omit for rows that cannot be edited here. */
  editStep?: WizardStep;
  wizard: Wizard;
  children: ReactNode;
}

function Row({ label, editStep, wizard, children }: RowProps) {
  const { t } = useTranslation("setup");
  return (
    <div className="flex items-start gap-3 py-3">
      <dt className="w-28 shrink-0 text-sm text-muted-foreground sm:w-36">{label}</dt>
      <dd className="min-w-0 flex-1 text-sm font-medium break-words">{children}</dd>
      {editStep && wizard.steps.includes(editStep) && (
        <Button variant="ghost" size="sm" onClick={() => wizard.goTo(editStep)} aria-label={t("common.editWhat", { what: label })}>
          <Pencil className="size-3.5" aria-hidden="true" />
          {t("common.edit")}
        </Button>
      )}
    </div>
  );
}

/** Step 4: a summary of every choice, each with an edit link back to its step. */
export function ReviewStep({ wizard, snapshot }: { wizard: Wizard; snapshot: SetupSnapshot }) {
  const { t } = useTranslation("setup");
  const fmt = useFormat();
  const { assets } = wizard.assets;
  const google = snapshot.google?.fromEnv ? t("review.googleFromEnv") : wizard.googleReady ? t("review.googleOk") : t("review.googleNo");
  const engine = assets?.ready ? t("review.engineReady") : assets && assets.bytesDone > 0 ? t("review.engineLoading", { percent: fmt.percent(assetFraction(assets)) }) : t("review.engineNo");

  return (
    <div>
      <StepHeader icon={<ClipboardCheck className="size-5" />} title={t("review.title")} body={t("review.body")} />
      <dl className="divide-y divide-border rounded-xl border border-border bg-secondary/40 px-4">
        <Row label={t("review.appName")} editStep="basics" wizard={wizard}>
          {wizard.basics.appName}
        </Row>
        <Row label={t("review.baseUrl")} editStep="basics" wizard={wizard}>
          <span className="font-mono text-xs">{wizard.basics.baseUrl}</span>
        </Row>
        <Row label={t("review.locale")} editStep="basics" wizard={wizard}>
          {wizard.basics.defaultLocale === "id" ? t("basics.localeId") : t("basics.localeEn")}
        </Row>
        <Row label={t("review.google")} editStep="google" wizard={wizard}>
          {google}
        </Row>
        <Row label={t("review.engine")} editStep="engine" wizard={wizard}>
          {engine}
        </Row>
      </dl>
      <StepNav onBack={wizard.back} onNext={() => void wizard.advance()} busy={wizard.saving} />
    </div>
  );
}
