import { ArrowLeft, ArrowRight } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../../components/ui";

interface HeaderProps {
  icon: ReactNode;
  title: string;
  body?: string;
}

/** Step title; takes focus when the step changes so keyboard and screen-reader users land at the top of the new step. */
export function StepHeader({ icon, title, body }: HeaderProps) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => ref.current?.focus({ preventScroll: true }), []);
  return (
    <header className="mb-6 flex items-start gap-3">
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/12 text-primary" aria-hidden="true">
        {icon}
      </span>
      <div className="min-w-0 space-y-1">
        <h2 ref={ref} tabIndex={-1} className="font-display text-xl font-bold tracking-tight outline-none">
          {title}
        </h2>
        {body && <p className="text-sm text-muted-foreground">{body}</p>}
      </div>
    </header>
  );
}

interface NavProps {
  onBack?: () => void;
  /** Omit when the step has its own submit button. */
  onNext?: () => void;
  /** Makes the next button submit its surrounding form instead of calling `onNext`. */
  submit?: boolean;
  nextLabel?: string;
  nextDisabled?: boolean;
  busy?: boolean;
  /** Secondary action shown between back and next (e.g. skip). */
  extra?: ReactNode;
}

/** Back / next row. The next button is disabled while `busy`, so a step cannot be submitted twice. */
export function StepNav({ onBack, onNext, submit, nextLabel, nextDisabled, busy, extra }: NavProps) {
  const { t } = useTranslation("setup");
  return (
    <footer className="mt-8 flex flex-wrap items-center gap-3 border-t border-border pt-5">
      {onBack && (
        <Button variant="ghost" onClick={onBack} disabled={busy}>
          <ArrowLeft className="size-4" aria-hidden="true" />
          {t("common.back")}
        </Button>
      )}
      <div className="ml-auto flex flex-wrap items-center gap-2">
        {extra}
        {(submit || onNext) && (
          <Button variant="gradient" type={submit ? "submit" : "button"} onClick={submit ? undefined : onNext} loading={busy} disabled={nextDisabled}>
            {nextLabel ?? t("common.next")}
            <ArrowRight className="size-4" aria-hidden="true" />
          </Button>
        )}
      </div>
    </footer>
  );
}
