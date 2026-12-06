import clsx from "clsx";
import { Gauge } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useFormat } from "../../../lib/use-format";
import type { HistoryMetrics } from "../lib/history-store";

/** Real-time factor: generation time per second of audio. */
export function rtfOf(m: HistoryMetrics): number | null {
  return m.audioSec > 0 ? m.totalMs / 1000 / m.audioSec : null;
}

/** Queue wait, first audio and total drawn as proportional segments of one bar, plus an RTF badge. */
export function MetricsTimeline({ metrics }: { metrics: HistoryMetrics }) {
  const { t } = useTranslation();
  const fmt = useFormat();
  const queue = metrics.queueWaitMs ?? 0;
  const synth = Math.max(0, metrics.ttfaMs - queue);
  const rest = Math.max(0, metrics.totalMs - metrics.ttfaMs);
  const total = Math.max(1, queue + synth + rest);
  const rtf = rtfOf(metrics);
  const segments = [
    { key: "queue", label: t("metrics.queue"), ms: queue, color: "bg-muted-foreground/60" },
    { key: "ttfa", label: t("metrics.ttfa"), ms: metrics.ttfaMs, width: synth, color: "bg-primary" },
    { key: "total", label: t("metrics.total"), ms: metrics.totalMs, width: rest, color: "bg-chart-2" },
  ];

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h3 className="field-label">{t("metrics.title")}</h3>
        {rtf !== null && (
          <span
            title={t("metrics.rtfTip")}
            className={clsx(
              "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-xs font-semibold",
              rtf <= 1 ? "border-chart-2/50 bg-chart-2/10 text-chart-2" : "border-destructive/50 bg-destructive/10 text-destructive",
            )}
          >
            <Gauge className="size-3.5" aria-hidden="true" />
            {t("metrics.rtf", { value: fmt.decimal(rtf, 2) })}
            <span className="sr-only">{rtf <= 1 ? t("metrics.fast") : t("metrics.slow")}</span>
          </span>
        )}
      </div>
      <div className="flex h-2.5 overflow-hidden rounded-full bg-secondary" role="img" aria-label={t("metrics.title")}>
        {segments.map((s) => (
          <span
            key={s.key}
            className={clsx(s.color, "origin-left transition-[width] duration-300 ease-out")}
            style={{ width: `${((s.width ?? s.ms) / total) * 100}%` }}
          />
        ))}
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-4">
        {[
          { label: t("metrics.queue"), value: metrics.queueWaitMs === null ? t("metrics.unknown") : fmt.ms(metrics.queueWaitMs), dot: "bg-muted-foreground/60" },
          { label: t("metrics.ttfa"), value: fmt.ms(metrics.ttfaMs), dot: "bg-primary" },
          { label: t("metrics.total"), value: fmt.ms(metrics.totalMs), dot: "bg-chart-2" },
          { label: t("metrics.audio"), value: fmt.seconds(metrics.audioSec), dot: "bg-foreground/70" },
        ].map((m) => (
          <div key={m.label}>
            <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className={clsx("size-2 rounded-full", m.dot)} aria-hidden="true" />
              {m.label}
            </dt>
            <dd className="font-mono tabular-nums">{m.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
