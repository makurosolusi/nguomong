import { Check, PartyPopper, X } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { Button, cn } from "../../../components/ui";
import { useDevT } from "../dev.strings";

const DISMISS_KEY = "nguomong.dev.welcome.dismissed";
const MANUAL_KEY = "nguomong.dev.welcome.done";
export const API_DOCS_HREF = "/api/docs";

interface Item {
  id: string;
  done: boolean;
  /** Only manual items can be ticked by the user. */
  manual?: boolean;
  action?: { to: string; external?: boolean };
}

const read = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null; // storage blocked (private mode): the checklist still works for this visit
  }
};
const write = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // storage blocked: the tick lasts until reload, which is acceptable for a hint list
  }
};

/** First-run checklist on /dev: items tick themselves from live status, or by hand for the ones the server cannot know. */
export function WelcomeChecklist({ claimed, engineReady, smtpConfigured }: { claimed: boolean; engineReady: boolean; smtpConfigured: boolean }) {
  const tr = useDevT();
  const [dismissed, setDismissed] = useState(() => read(DISMISS_KEY) === "1");
  const [manual, setManual] = useState<string[]>(() => (read(MANUAL_KEY) ?? "").split(",").filter(Boolean));
  if (dismissed) return null;

  const mark = (id: string) => {
    const next = manual.includes(id) ? manual.filter((m) => m !== id) : [...manual, id];
    setManual(next);
    write(MANUAL_KEY, next.join(","));
  };
  const items: Item[] = [
    { id: "claimed", done: claimed },
    { id: "engine", done: engineReady },
    { id: "smtp", done: smtpConfigured, action: { to: "/dev/settings?q=smtp" } },
    { id: "review", done: manual.includes("review"), manual: true, action: { to: "/dev/settings" } },
    { id: "docs", done: manual.includes("docs"), manual: true, action: { to: API_DOCS_HREF, external: true } },
  ];
  const done = items.filter((i) => i.done).length;
  const dismiss = () => {
    write(DISMISS_KEY, "1");
    setDismissed(true);
  };

  return (
    <section aria-labelledby="welcome-title" className="relative overflow-hidden rounded-card border border-accent/30 bg-surface/80 p-5 sm:p-6">
      <div className="pointer-events-none absolute -top-24 -right-24 size-64 rounded-full bg-[image:var(--grad)] opacity-15 blur-3xl" aria-hidden="true" />
      <div className="relative flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <PartyPopper className="size-6 text-accent-text" aria-hidden="true" />
          <div>
            <h2 id="welcome-title" className="font-display text-lg font-semibold">{tr("welcome.title")}</h2>
            <p className="text-sm text-muted">{tr("welcome.subtitle")}</p>
          </div>
        </div>
        <Button variant="ghost" size="icon" className="-mt-1 -mr-2 size-8" onClick={dismiss} aria-label={tr("welcome.dismiss")}>
          <X className="size-4" aria-hidden="true" />
        </Button>
      </div>
      <div className="relative mt-4" aria-live="polite">
        <div className="mb-3 flex items-center gap-3">
          <div role="progressbar" aria-valuemin={0} aria-valuemax={items.length} aria-valuenow={done} className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2">
            <div className="h-full rounded-full bg-[image:var(--grad)] transition-[width] duration-500" style={{ width: `${(done / items.length) * 100}%` }} />
          </div>
          <span className="text-xs text-muted tabular-nums">{tr("welcome.progress", { done, total: items.length })}</span>
        </div>
        <ul className="grid gap-2 md:grid-cols-2">
          {items.map((item) => (
            <li key={item.id} className={cn("flex items-start gap-3 rounded-xl border border-line bg-surface-2/50 p-3 transition-colors", item.done && "border-ok/30")}>
              <button
                type="button"
                role="checkbox"
                aria-checked={item.done}
                aria-label={tr(`welcome.items.${item.id}.title`)}
                disabled={!item.manual}
                onClick={() => mark(item.id)}
                className={cn(
                  "mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border transition-colors disabled:cursor-default",
                  item.done ? "border-transparent bg-ok text-[color:var(--grad-ink)]" : "border-line hover:border-accent/60",
                )}
              >
                {item.done && <Check className="size-3.5" strokeWidth={3} aria-hidden="true" />}
              </button>
              <div className="min-w-0 flex-1">
                <p className={cn("text-sm font-medium", item.done && "text-muted line-through decoration-muted/50")}>{tr(`welcome.items.${item.id}.title`)}</p>
                <p className="text-xs text-muted">{tr(`welcome.items.${item.id}.body`)}</p>
                {!item.done && item.action && (
                  <WelcomeLink item={item} label={tr(`welcome.items.${item.id}.action`)} onVisit={item.manual ? () => !item.done && mark(item.id) : undefined} />
                )}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function WelcomeLink({ item, label, onVisit }: { item: Item; label: string; onVisit?: () => void }) {
  const cls = "mt-1.5 inline-block text-xs font-semibold text-accent-text underline-offset-4 hover:underline";
  const to = item.action?.to ?? "/";
  return item.action?.external ? (
    <a href={to} target="_blank" rel="noreferrer" className={cls} onClick={onVisit}>{label}</a>
  ) : (
    <Link to={to} className={cls} onClick={onVisit}>{label}</Link>
  );
}
