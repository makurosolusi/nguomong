import clsx from "clsx";
import { Loader2, TimerReset } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import type { Clock } from "../hooks/use-player-clock";
import type { Phase, Take } from "../hooks/use-synthesis";
import { exportTake, saveBlob, takeFileName } from "../lib/download";
import type { Settings } from "../lib/settings";
import { CodePanel } from "./code-panel";
import { MetricsTimeline } from "./metrics-timeline";
import { Transport } from "./transport";
import { Waveform } from "./waveform";

type Tab = "listen" | "code";

interface Props {
  take: Take | null;
  phase: Phase;
  clock: Clock;
  retryIn: number;
  themeKey: string;
  text: string;
  settings: Settings;
  authRequired: boolean;
  apiKey: string | null;
  onToggle: () => void;
  onCancelRetry: () => void;
}

export function playbackStatus(phase: Phase, clock: Clock): string {
  if (phase === "streaming") return clock.playing ? "player.status.streaming" : "player.status.connecting";
  if (phase === "done") return clock.ended ? "player.status.done" : clock.playing ? "player.status.playing" : "player.status.paused";
  return `player.status.${phase}`;
}

export function PlayerCard({ take, phase, clock, retryIn, themeKey, text, settings, authRequired, apiKey, onToggle, onCancelRetry }: Props) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<Tab>("listen");
  const busy = phase === "connecting" || phase === "streaming" || phase === "retrying";
  const statusKey = playbackStatus(phase, clock);

  const download = async () => {
    if (!take?.pcm) return;
    try {
      const { blob, ext } = await exportTake({ pcm: take.pcm, sampleRate: take.sampleRate, text: take.text, settings: take.settings, apiKey });
      const name = takeFileName(take.settings.voice, ext);
      saveBlob(blob, name);
      toast.success(t("player.downloaded", { name }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="glass rise space-y-4 p-4 sm:p-5" style={{ "--i": 2 } as React.CSSProperties}>
      <div className="flex items-center gap-3">
        <div role="tablist" aria-label={t("player.title")} className="flex rounded-xl border border-border bg-secondary/70 p-0.5">
          {(["listen", "code"] as const).map((k) => (
            <button
              key={k}
              type="button"
              role="tab"
              id={`tab-${k}`}
              aria-selected={tab === k}
              aria-controls={`tabpanel-${k}`}
              tabIndex={tab === k ? 0 : -1}
              onClick={() => setTab(k)}
              onKeyDown={(e) => {
                if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
                  const next = k === "listen" ? "code" : "listen";
                  setTab(next);
                  document.getElementById(`tab-${next}`)?.focus();
                }
              }}
              className={clsx("rounded-[0.65rem] px-4 py-1.5 text-sm font-medium transition-colors duration-150", tab === k ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
            >
              {t(`player.${k}`)}
            </button>
          ))}
        </div>
        <span className="flex-1" />
        <p className="flex items-center gap-2 text-xs text-muted-foreground" role="status" aria-live="polite">
          {busy && <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />}
          {phase === "retrying" ? t(statusKey, { count: retryIn }) : t(statusKey)}
        </p>
      </div>

      <div id="tabpanel-listen" role="tabpanel" aria-labelledby="tab-listen" hidden={tab !== "listen"} className="space-y-4">
        <div className="relative">
          <Waveform player={take?.player ?? null} streaming={phase === "streaming"} themeKey={themeKey} className="h-36 sm:h-44" />
          {!take && (
            <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center gap-1 pb-1 text-center">
              <p className="font-display text-base font-semibold">{t("player.idleTitle")}</p>
              <p className="max-w-xs px-4 text-xs text-muted-foreground">{t("player.idleBody")}</p>
            </div>
          )}
          {phase === "retrying" && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 rounded-xl bg-background/80 backdrop-blur-sm">
              <TimerReset className="size-6 text-primary" aria-hidden="true" />
              <p className="font-medium">{t("player.status.retrying", { count: retryIn })}</p>
              <button type="button" className="btn" onClick={onCancelRetry}>
                {t("errors.cancelRetry")}
              </button>
            </div>
          )}
        </div>
        <Transport clock={clock} enabled={!!take && clock.duration > 0} onToggle={onToggle} onDownload={() => void download()} downloadFormat={take?.settings.format ?? settings.format} downloadEnabled={!!take?.pcm} />
        {take?.metrics && <MetricsTimeline metrics={take.metrics} />}
      </div>

      <div id="tabpanel-code" role="tabpanel" aria-labelledby="tab-code" hidden={tab !== "code"}>
        <CodePanel text={text} settings={settings} authRequired={authRequired} />
      </div>
    </div>
  );
}
