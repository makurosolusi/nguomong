import { ArrowUpRight, PartyPopper, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Button, Checkbox, cn } from "../../components/ui";
import { CHECKLIST_ITEMS, CHECKLIST_STORAGE_KEY, parseChecklist, toggleDone, type ChecklistId, type ChecklistState } from "./lib/checklist";
import "./setup.strings";

/** Welcome checklist shown on /dev after the claim. Progress and dismissal are remembered in this browser; `autoDone` items the server already knows are done count as ticked. */
export function WelcomeChecklist({ className, autoDone = [] }: { className?: string; autoDone?: readonly ChecklistId[] }) {
  const { t } = useTranslation("setup");
  const [state, setState] = useState<ChecklistState>(() => parseChecklist(localStorage.getItem(CHECKLIST_STORAGE_KEY)));
  useEffect(() => localStorage.setItem(CHECKLIST_STORAGE_KEY, JSON.stringify(state)), [state]);

  if (state.dismissed) return null;
  const total = CHECKLIST_ITEMS.length;
  const ticked = (id: ChecklistId) => state.done.includes(id) || autoDone.includes(id);
  const done = CHECKLIST_ITEMS.filter((i) => ticked(i.id)).length;
  const complete = done === total;
  const toggle = (id: ChecklistId) => setState((s) => toggleDone(s, id));

  return (
    <section aria-labelledby="welcome-title" className={cn("card relative p-5 sm:p-6", className)}>
      <Button variant="ghost" size="icon" className="absolute top-3 right-3 size-8" onClick={() => setState((s) => ({ ...s, dismissed: true }))} aria-label={t("welcome.dismiss")}>
        <X className="size-4" aria-hidden="true" />
      </Button>
      <div className="flex items-start gap-3 pr-8">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/12 text-primary" aria-hidden="true">
          <PartyPopper className="size-5" />
        </span>
        <div className="space-y-1">
          <h2 id="welcome-title" className="font-display text-lg font-bold tracking-tight">
            {t("welcome.title")}
          </h2>
          <p className="text-sm text-muted-foreground">{complete ? t("welcome.allDone") : t("welcome.subtitle")}</p>
        </div>
      </div>

      <div className="mt-4 flex items-center gap-3">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-secondary" role="progressbar" aria-label={t("welcome.progress", { done, total })} aria-valuemin={0} aria-valuemax={total} aria-valuenow={done}>
          <div className="h-full rounded-full transition-[width] duration-500 ease-out" style={{ width: `${(done / total) * 100}%`, background: "var(--primary)" }} />
        </div>
        <span className="font-mono text-xs tabular-nums text-muted-foreground" aria-live="polite">
          {t("welcome.progress", { done, total })}
        </span>
      </div>

      <ul className="mt-4 grid gap-2">
        {CHECKLIST_ITEMS.map(({ id, href }) => {
          const checked = ticked(id);
          const title = t(`welcome.${id}.title`);
          return (
            <li key={id} className="flex items-center gap-3 rounded-xl border border-border bg-secondary/40 p-3">
              <Checkbox checked={checked} onCheckedChange={() => toggle(id)} aria-label={t("welcome.markDone", { item: title })} />
              <div className="min-w-0 flex-1">
                <p className={cn("text-sm font-medium", checked && "text-muted-foreground line-through")}>{title}</p>
                <p className="text-xs text-muted-foreground">{t(`welcome.${id}.body`)}</p>
              </div>
              <Button asChild variant="outline" size="sm">
                <Link to={href} onClick={() => !checked && toggle(id)}>
                  {t("welcome.open")}
                  <ArrowUpRight className="size-3.5" aria-hidden="true" />
                </Link>
              </Button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
