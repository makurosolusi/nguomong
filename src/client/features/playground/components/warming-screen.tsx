import { CheckCircle2, RefreshCw } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Orb } from "../../../components/orb";
import { useFormat } from "../../../lib/use-format";
import { pullAssets, type ReadyView } from "../lib/api";
import { assetFraction, warmingPhase } from "../lib/assets";
import type { ReadyInfo } from "../hooks/use-server-state";

interface Props {
  info: ReadyInfo;
  apiKey: string | null;
}

const EMPTY: ReadyView = {
  ready: false,
  assets: { ready: false, bytesDone: 0, bytesTotal: 0, bytesPerSec: 0, etaSec: null, state: "missing" },
  engine: { state: "idle", workers: 0, warm: 0, queued: 0, active: 0 },
};

/** Shown while the model downloads: reads as "engine warming up", not as an error. */
export function WarmingScreen({ info, apiKey }: Props) {
  const { t } = useTranslation();
  const fmt = useFormat();
  const [starting, setStarting] = useState(false);
  const { assets, engine } = info.state ?? EMPTY;
  const phase = warmingPhase(assets, engine);
  const fraction = assetFraction(assets);
  const canRetry = phase === "waiting" || assets.state === "error";

  const retry = async () => {
    setStarting(true);
    try {
      await pullAssets(apiKey);
      info.refresh();
    } catch (err) {
      toast.error(t("warming.failed", { message: err instanceof Error ? err.message : String(err) }));
    } finally {
      setStarting(false);
    }
  };

  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col items-center justify-center gap-8 px-5 py-12 text-center">
      <div className="relative">
        <span className="pulse-ring absolute inset-0" aria-hidden="true" />
        <Orb hues={[268, 190]} size={104} floating />
      </div>
      <div className="space-y-2">
        <h1 className="font-display text-3xl font-bold tracking-tight">{t("warming.title")}</h1>
        <p className="text-muted-foreground">{t("warming.body")}</p>
      </div>

      <div className="card w-full space-y-5 p-5 text-left" role="status" aria-live="polite">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-sm">
            <span className="font-medium">{t("warming.files")}</span>
            <span className="flex items-center gap-1.5 font-mono text-xs tabular-nums text-muted-foreground">
              {assets.ready ? (
                <>
                  <CheckCircle2 className="size-3.5 text-chart-2" aria-hidden="true" />
                  {t("warming.done")}
                </>
              ) : assets.bytesTotal > 0 ? (
                `${fmt.bytes(assets.bytesDone)} / ${fmt.bytes(assets.bytesTotal)}`
              ) : (
                t("warming.waiting")
              )}
            </span>
          </div>
          <div
            className="relative h-2.5 overflow-hidden rounded-full bg-secondary"
            role="progressbar"
            aria-label={t("warming.files")}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(fraction * 100)}
          >
            <div className="h-full rounded-full transition-[width] duration-500 ease-out" style={{ width: `${fraction * 100}%`, background: "var(--primary)" }} />
            {phase === "downloading" && <div className="sheen absolute inset-0" aria-hidden="true" />}
          </div>
          {phase === "downloading" && assets.bytesPerSec > 0 && (
            <p className="flex justify-between font-mono text-xs tabular-nums text-muted-foreground">
              <span>{t("warming.speed", { speed: fmt.bytes(assets.bytesPerSec) })}</span>
              {assets.etaSec !== null && <span>{t("warming.eta", { time: fmt.eta(assets.etaSec) })}</span>}
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-sm">
            <span className="font-medium">{t("warming.engine")}</span>
            <span className="flex items-center gap-1.5 font-mono text-xs tabular-nums text-muted-foreground">
              {engine.state === "ready" ? (
                <>
                  <CheckCircle2 className="size-3.5 text-chart-2" aria-hidden="true" />
                  {t("warming.done")}
                </>
              ) : engine.state === "loading" ? (
                t("warming.engineLoading")
              ) : (
                t("warming.engineIdle")
              )}
            </span>
          </div>
          <div className="relative h-2.5 overflow-hidden rounded-full bg-secondary" role="progressbar" aria-label={t("warming.engine")} aria-valuemin={0} aria-valuemax={100} aria-valuenow={engine.state === "ready" ? 100 : undefined}>
            <div className="h-full rounded-full transition-[width] duration-500 ease-out" style={{ width: engine.state === "ready" ? "100%" : engine.state === "loading" ? "35%" : "0%", background: "var(--primary)" }} />
            {phase === "loading" && <div className="sheen absolute inset-0" aria-hidden="true" />}
          </div>
          {engine.workers > 0 && engine.state !== "ready" && (
            <p className="font-mono text-xs tabular-nums text-muted-foreground">{t("warming.engineWorkers", { warm: engine.warm, workers: engine.workers })}</p>
          )}
        </div>

        {phase === "failed" && (
          <p role="alert" className="text-sm text-destructive">
            {assets.state === "error"
              ? t("warming.assetsFailed", { message: assets.error ?? "" })
              : t("warming.engineFailed", { message: engine.error ?? "" })}
          </p>
        )}
      </div>

      {canRetry && (
        <button type="button" className="btn-primary" onClick={retry} disabled={starting}>
          <RefreshCw className={starting ? "size-4 animate-spin" : "size-4"} aria-hidden="true" />
          {starting ? t("warming.retrying") : t("warming.retry")}
        </button>
      )}
      <p className="text-xs text-muted-foreground">{t("warming.manual")}</p>
    </main>
  );
}
