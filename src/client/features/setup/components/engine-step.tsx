import { CheckCircle2, Cpu, RefreshCw } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Orb } from "../../../components/orb";
import { Button } from "../../../components/ui";
import { useFormat } from "../../../lib/use-format";
import { assetFraction } from "../../playground/lib/assets";
import type { Wizard } from "../hooks/use-wizard";
import { StepHeader, StepNav } from "./step-frame";

const WAKING_HUES: [number, number] = [268, 190];
const READY_HUES: [number, number] = [160, 190];

/** Step 3: downloads the model. Reads as "the engine is waking up", with progress, speed, ETA and retry. */
export function EngineStep({ wizard }: { wizard: Wizard }) {
  const { t } = useTranslation("setup");
  const fmt = useFormat();
  const { assets, starting, startError, pull } = wizard.assets;
  const ready = assets?.ready ?? false;
  const failed = assets?.state === "error" || startError !== null;
  const fraction = assets ? assetFraction(assets) : 0;
  const downloading = assets?.state === "downloading";

  return (
    <div>
      <StepHeader icon={<Cpu className="size-5" />} title={t("engine.title")} body={t("engine.body")} />

      <div className="flex flex-col items-center gap-4 py-2 text-center">
        <div className="relative">
          {!ready && !failed && <span className="pulse-ring absolute inset-0" aria-hidden="true" />}
          <Orb hues={ready ? READY_HUES : WAKING_HUES} size={96} floating={!failed} className={ready ? "" : failed ? "opacity-50 grayscale" : ""} />
        </div>
        <p className="font-display text-lg font-semibold" role="status" aria-live="polite">
          {ready ? t("engine.ready") : t("engine.waking")}
        </p>
      </div>

      <div className="mt-4 space-y-2" role="status" aria-live="off">
        <div className="flex items-center justify-between text-sm">
          <span className="font-medium">{t("engine.files")}</span>
          <span className="flex items-center gap-1.5 font-mono text-xs tabular-nums text-muted-foreground">
            {ready ? (
              <>
                <CheckCircle2 className="size-3.5 text-chart-2" aria-hidden="true" />
                {t("engine.done")}
              </>
            ) : assets && assets.bytesTotal > 0 ? (
              `${fmt.bytes(assets.bytesDone)} / ${fmt.bytes(assets.bytesTotal)}`
            ) : (
              t("engine.waiting")
            )}
          </span>
        </div>
        <div
          className="relative h-2.5 overflow-hidden rounded-full bg-secondary"
          role="progressbar"
          aria-label={t("engine.files")}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(fraction * 100)}
        >
          <div className="h-full rounded-full transition-[width] duration-500 ease-out" style={{ width: `${fraction * 100}%`, background: "var(--primary)" }} />
          {downloading && <div className="sheen absolute inset-0" aria-hidden="true" />}
        </div>
        {downloading && assets.bytesPerSec > 0 && (
          <p className="flex justify-between font-mono text-xs tabular-nums text-muted-foreground">
            <span>{t("engine.speed", { speed: fmt.bytes(assets.bytesPerSec) })}</span>
            {assets.etaSec !== null && <span>{t("engine.eta", { time: fmt.eta(assets.etaSec) })}</span>}
          </p>
        )}
      </div>

      {failed && (
        <div role="alert" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive">
          <span className="min-w-0 flex-1">{t("engine.failed", { message: startError ?? assets?.error ?? "" })}</span>
          <Button variant="destructive" size="sm" onClick={() => void pull()} loading={starting}>
            <RefreshCw className="size-3.5" aria-hidden="true" />
            {starting ? t("engine.starting") : t("engine.retry")}
          </Button>
        </div>
      )}
      {!ready && !failed && <p className="mt-4 text-xs text-muted-foreground">{t("engine.background")}</p>}

      <StepNav
        onBack={wizard.back}
        onNext={() => void wizard.advance()}
        busy={wizard.saving}
        nextDisabled={!ready}
        extra={
          !ready && (
            <Button variant="ghost" onClick={() => void wizard.advance()} disabled={wizard.saving}>
              {t("common.skip")}
            </Button>
          )
        }
      />
    </div>
  );
}
