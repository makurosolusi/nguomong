import { CheckCircle2, RefreshCw } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Orb } from "../../../components/orb";
import { useFormat } from "../../../lib/use-format";
import { pullAssets } from "../lib/api";
import { summarizeAssets } from "../lib/assets";
import type { ReadyInfo } from "../hooks/use-server-state";

interface Props {
  info: ReadyInfo;
  apiKey: string | null;
}

/** Shown while the model downloads: reads as "engine warming up", not as an error. */
export function WarmingScreen({ info, apiKey }: Props) {
  const { t } = useTranslation();
  const fmt = useFormat();
  const [starting, setStarting] = useState(false);
  const files = info.state?.files ?? [];
  const summary = summarizeAssets(files, info.speeds);
  const stalled = files.length > 0 && !files.some((f) => f.state === "downloading") && summary.fraction < 1;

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
        <p className="text-muted">{t("warming.body")}</p>
      </div>

      <div className="card w-full space-y-4 p-5 text-left" role="status" aria-live="polite">
        {summary.groups.length === 0 && <p className="text-sm text-muted">{t("warming.waiting")}</p>}
        {summary.groups.map((g) => (
          <div key={g.id} className="space-y-1.5">
            <div className="flex items-center justify-between text-sm">
              <span className="font-medium">{t(`warming.${g.id}`)}</span>
              <span className="flex items-center gap-1.5 font-mono text-xs tabular-nums text-muted">
                {g.fraction >= 1 ? (
                  <>
                    <CheckCircle2 className="size-3.5 text-ok" aria-hidden="true" />
                    {t("warming.done")}
                  </>
                ) : (
                  `${fmt.bytes(g.bytesDone)} / ${fmt.bytes(g.size)}`
                )}
              </span>
            </div>
            <div
              className="relative h-2.5 overflow-hidden rounded-full bg-surface-2"
              role="progressbar"
              aria-label={t(`warming.${g.id}`)}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(g.fraction * 100)}
            >
              <div className="h-full rounded-full transition-[width] duration-500 ease-out" style={{ width: `${g.fraction * 100}%`, background: "var(--grad)" }} />
              {g.fraction < 1 && !stalled && <div className="sheen absolute inset-0" aria-hidden="true" />}
            </div>
          </div>
        ))}
        {summary.bytesPerSec > 0 && (
          <p className="flex justify-between font-mono text-xs tabular-nums text-muted">
            <span>{t("warming.speed", { speed: fmt.bytes(summary.bytesPerSec) })}</span>
            {summary.etaSec !== null && <span>{t("warming.eta", { time: fmt.eta(summary.etaSec) })}</span>}
          </p>
        )}
      </div>

      {(stalled || files.length === 0) && (
        <button type="button" className="btn-primary" onClick={retry} disabled={starting}>
          <RefreshCw className={starting ? "size-4 animate-spin" : "size-4"} aria-hidden="true" />
          {starting ? t("warming.retrying") : t("warming.retry")}
        </button>
      )}
      <p className="text-xs text-muted">{t("warming.manual")}</p>
    </main>
  );
}
