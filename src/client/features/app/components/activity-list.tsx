import { Activity, KeyRound, Sparkles } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Card, Skeleton } from "../../../components/ui";
import { Orb } from "../../../components/orb";
import { sourceLabel } from "../lib/source-label";
import { useAppFormat } from "../lib/use-app-format";
import { parseSubject, type UsageRow } from "../lib/usage.logic";

const RECENT = 5;

interface Props {
  rows: readonly UsageRow[] | undefined;
  loading: boolean;
  /** Key id -> key name, to label `key:<id>` subjects. */
  keyNames: ReadonlyMap<string, string>;
}

/** The latest per-day rows, newest first (the server already orders them). */
export function ActivityList({ rows, loading, keyNames }: Props) {
  const { t } = useTranslation("app");
  const f = useAppFormat();
  const recent = (rows ?? []).filter((r) => r.requests > 0).slice(0, RECENT);

  return (
    <Card className="grid content-start gap-3 p-5" aria-labelledby="activity-title" role="region">
      <div className="flex items-center justify-between gap-3">
        <h2 id="activity-title" className="font-display text-lg font-semibold">{t("activity.title")}</h2>
        <Link to="/app/keys?tab=usage" className="text-xs font-medium text-primary hover:underline">{t("activity.viewAll")}</Link>
      </div>
      {loading ? (
        <div className="grid gap-2" aria-busy="true">
          {[0, 1, 2].map((i) => <Skeleton key={i} className="h-12 w-full" />)}
        </div>
      ) : recent.length === 0 ? (
        <div className="grid justify-items-center gap-3 py-6 text-center">
          <Orb hues={[268, 190]} size={44} floating />
          <p className="max-w-xs text-sm text-muted-foreground">{t("activity.empty")}</p>
        </div>
      ) : (
        <ul className="grid divide-y divide-border">
          {recent.map((r) => {
            const kind = parseSubject(r.subject).kind;
            const Icon = kind === "session" ? Sparkles : kind === "key" ? KeyRound : Activity;
            return (
              <li key={`${r.day}-${r.subject}`} className="flex items-center gap-3 py-2.5">
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-secondary text-primary"><Icon className="size-4" aria-hidden="true" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{sourceLabel(r.subject, keyNames, t)}</span>
                  <span className="block truncate text-xs text-muted-foreground">{t("activity.line", { requests: f.number(r.requests), chars: f.number(r.chars) })}</span>
                </span>
                <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{f.day(r.day)}</span>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
