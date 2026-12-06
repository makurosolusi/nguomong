import { AlertTriangle, AudioLines, Hash, Send, type LucideIcon } from "lucide-react";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Button, Card, Skeleton } from "../../../components/ui";
import { useAppFormat } from "../lib/use-app-format";
import { aggregateKpis, msToMinutes, type Totals, type UsageRow } from "../lib/usage.logic";
import { Sparkline } from "./sparkline";

type Metric = "requests" | "chars" | "audioMs";
const METRICS: readonly { id: Metric; icon: LucideIcon; label: "requests" | "chars" | "audio" }[] = [
  { id: "requests", icon: Send, label: "requests" },
  { id: "chars", icon: Hash, label: "chars" },
  { id: "audioMs", icon: AudioLines, label: "audio" },
];

interface Props {
  rows: readonly UsageRow[] | undefined;
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  /** Injectable clock so a day boundary is testable. */
  now?: Date;
}

/** Today and 7-day tiles (requests, characters, audio minutes), each with a 7-day sparkline. */
export function KpiTiles({ rows, loading, error, onRetry, now }: Props) {
  const { t } = useTranslation("app");
  const f = useAppFormat();
  const kpis = useMemo(() => (rows ? aggregateKpis(rows, now ?? new Date()) : null), [rows, now]);

  if (error) {
    return (
      <Card className="flex flex-wrap items-center gap-3 p-5" role="alert">
        <AlertTriangle className="size-5 text-destructive" aria-hidden="true" />
        <p className="flex-1 text-sm">{t("kpi.error")}</p>
        <Button size="sm" onClick={onRetry}>{t("keys.retry")}</Button>
      </Card>
    );
  }

  const show = (m: Metric, totals: Totals) => (m === "audioMs" ? t("kpi.audioValue", { value: f.minutes(totals.audioMs) }) : f.number(totals[m]));

  return (
    <section aria-labelledby="kpi-title" className="grid gap-3">
      <div className="flex items-center justify-between gap-3">
        <h2 id="kpi-title" className="font-display text-lg font-semibold">{t("kpi.title")}</h2>
        <Button asChild variant="ghost" size="sm">
          <Link to="/app/keys?tab=usage">{t("kpi.details")}</Link>
        </Button>
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        {METRICS.map(({ id, icon: Icon, label }, i) => (
          <Card key={id} className="rise grid gap-3 p-5" style={{ "--i": i } as React.CSSProperties}>
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Icon className="size-4 text-primary" aria-hidden="true" />
              {t(`kpi.${label}`)}
            </div>
            {loading || !kpis ? (
              <div className="grid gap-3" aria-busy="true">
                <Skeleton className="h-9 w-24" />
                <Skeleton className="h-11 w-full" />
              </div>
            ) : (
              <>
                <div className="flex items-end justify-between gap-4">
                  <div>
                    <div className="font-display text-3xl font-semibold tabular-nums" data-testid={`kpi-today-${id}`}>{show(id, kpis.today)}</div>
                    <div className="text-xs text-muted-foreground">{t("kpi.today")}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-medium tabular-nums">{show(id, kpis.week)}</div>
                    <div className="text-xs text-muted-foreground">{t("kpi.week")}</div>
                  </div>
                </div>
                <Sparkline
                  values={kpis.series.map((p) => (id === "audioMs" ? msToMinutes(p[id]) : p[id]))}
                  labels={kpis.series.map((p) => `${f.day(p.day)}: ${show(id, p)}`)}
                  ariaLabel={`${t("kpi.trend", { metric: t(`kpi.${label}`) })}: ${kpis.series.map((p) => show(id, p)).join(", ")}`}
                />
              </>
            )}
          </Card>
        ))}
      </div>
    </section>
  );
}
