import clsx from "clsx";
import { Check } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Outlet } from "react-router";
import { Brand } from "../components/shell/brand";
import { LanguageSwitcher } from "../components/shell/language-switcher";
import "../components/shell/shell.strings";
import { ThemeToggle } from "../components/shell/theme-toggle";

interface Props {
  /** Translated step labels, in order. */
  steps: string[];
  /** Zero-based index of the step on screen. */
  current: number;
}

/** First-run frame: a stepper above the wizard card. The setup step components render inside <Outlet />. */
export function SetupLayout({ steps, current }: Props) {
  const { t } = useTranslation("shell");
  const label = steps[current] ?? "";
  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main-content" className="sr-only z-[60] rounded-xl bg-card px-4 py-2 text-sm font-medium focus:not-sr-only focus:fixed focus:top-3 focus:left-3">
        {t("skip")}
      </a>
      <header className="flex items-center justify-between px-4 py-4 sm:px-8">
        <Brand />
        <div className="flex items-center gap-2">
          <LanguageSwitcher />
          <ThemeToggle />
        </div>
      </header>
      <main id="main-content" tabIndex={-1} className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-8 px-4 pt-6 pb-16 outline-none">
        <div className="space-y-5">
          <h1 className="font-display text-2xl font-bold tracking-tight">{t("setup.title")}</h1>
          <ol aria-label={t("setup.steps")} className="flex items-center gap-2">
            {steps.map((step, i) => {
              const done = i < current;
              const on = i === current;
              return (
                <li key={step} aria-current={on ? "step" : undefined} className="flex flex-1 items-center gap-2 last:flex-none">
                  <span
                    className={clsx(
                      "grid size-8 shrink-0 place-items-center rounded-full border text-xs font-semibold transition-colors duration-200",
                      done && "border-transparent text-primary-foreground",
                      on && "border-primary text-foreground",
                      !done && !on && "border-border text-muted-foreground",
                    )}
                    style={done ? { background: "var(--primary)" } : undefined}
                  >
                    {done ? <Check className="size-4" aria-hidden="true" /> : i + 1}
                    <span className="sr-only">{step}</span>
                  </span>
                  {i < steps.length - 1 && <span className="h-0.5 flex-1 rounded-full" style={{ background: done ? "var(--primary)" : "var(--border)" }} aria-hidden="true" />}
                </li>
              );
            })}
          </ol>
          <p className="text-sm text-muted-foreground" aria-live="polite">
            {t("setup.progress", { current: current + 1, total: steps.length, label })}
          </p>
        </div>
        <div className="glass rise p-6 sm:p-8">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
