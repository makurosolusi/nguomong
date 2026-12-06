import clsx from "clsx";
import { useTranslation } from "react-i18next";
import { useAppFormat } from "../lib/use-app-format";
import { useReady } from "../../playground/hooks/use-server-state";
import { engineChip } from "../lib/engine.logic";

const TONE = { ok: "bg-chart-2", warm: "bg-chart-2 animate-pulse", bad: "bg-destructive", idle: "bg-muted-foreground animate-pulse" } as const;

/** A status pill fed by /api/ready: ready, warming up (with download percent), or error. */
export function EngineChip() {
  const { t } = useTranslation("app");
  const f = useAppFormat();
  const { state } = useReady();
  const chip = engineChip(state);
  const label =
    chip.kind === "warming" && chip.fraction !== null ? t("engine.warmingPct", { pct: f.percent(chip.fraction) }) : t(`engine.${chip.kind}`);
  return (
    <span role="status" className="inline-flex items-center gap-2 rounded-full border border-border bg-secondary/70 px-3 py-1 text-xs font-medium">
      <span aria-hidden="true" className={clsx("size-2 rounded-full", TONE[chip.tone])} />
      {label}
      {chip.kind === "ready" && chip.queued > 0 && <span className="text-muted-foreground">{t("engine.queued", { count: chip.queued })}</span>}
    </span>
  );
}
