import { BookOpen, Check, KeyRound, Sparkles, type LucideIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { API_DOCS_PATH } from "../../../components/shell/nav.config";
import { Button } from "../../../components/ui";
import { FLAG_DOCS, FLAG_PLAYGROUND, ONBOARDING_STEPS, writeFlag, type OnboardingStep } from "../lib/onboarding.logic";

const ICONS: Record<OnboardingStep, LucideIcon> = { key: KeyRound, playground: Sparkles, docs: BookOpen };

interface Props {
  pending: readonly OnboardingStep[];
  /** Called after a card records a click-based step, so the parent re-reads its flags. */
  onFlag: () => void;
  onCreateKey: () => void;
}

/** Setup cards for the steps still open; finished ones are not rendered, so the section vanishes when all are done. */
export function OnboardingCards({ pending, onFlag, onCreateKey }: Props) {
  const { t } = useTranslation("app");
  if (pending.length === 0) return null;
  const done = ONBOARDING_STEPS.length - pending.length;

  const action = (step: OnboardingStep) => {
    const cta = t(`onboarding.${step}.cta`);
    if (step === "key") return <Button variant="gradient" size="sm" onClick={onCreateKey}>{cta}</Button>;
    if (step === "playground") {
      return (
        <Button asChild variant="secondary" size="sm">
          <Link to="/playground" onClick={() => { writeFlag(localStorage, FLAG_PLAYGROUND); onFlag(); }}>{cta}</Link>
        </Button>
      );
    }
    return (
      <Button asChild variant="secondary" size="sm">
        <a href={API_DOCS_PATH} target="_blank" rel="noreferrer" onClick={() => { writeFlag(localStorage, FLAG_DOCS); onFlag(); }}>{cta}</a>
      </Button>
    );
  };

  return (
    <section aria-labelledby="onboarding-title" className="grid gap-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="onboarding-title" className="font-display text-lg font-semibold">{t("onboarding.title")}</h2>
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums">
          <Check className="size-3.5 text-chart-2" aria-hidden="true" />
          {t("onboarding.progress", { done, total: ONBOARDING_STEPS.length })}
        </span>
      </div>
      <ul className="grid gap-3 md:grid-cols-3">
        {pending.map((step, i) => {
          const Icon = ICONS[step];
          return (
            <li key={step} className="card rise grid content-between gap-4 p-5" style={{ "--i": i } as React.CSSProperties}>
              <div className="grid gap-2">
                <span className="grid size-9 place-items-center rounded-xl bg-secondary text-primary"><Icon className="size-[1.1rem]" aria-hidden="true" /></span>
                <h3 className="font-display text-base font-semibold">{t(`onboarding.${step}.title`)}</h3>
                <p className="text-sm text-muted-foreground">{t(`onboarding.${step}.body`)}</p>
              </div>
              <div>{action(step)}</div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
