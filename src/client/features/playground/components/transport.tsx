import { Download, Pause, Play, RotateCcw } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useFormat } from "../../../lib/use-format";
import type { Clock } from "../hooks/use-player-clock";

interface Props {
  clock: Clock;
  enabled: boolean;
  onToggle: () => void;
  onDownload: () => void;
  downloadFormat: string;
  downloadEnabled: boolean;
}

/** Play/pause, elapsed / total time and the download button. */
export function Transport({ clock, enabled, onToggle, onDownload, downloadFormat, downloadEnabled }: Props) {
  const { t } = useTranslation();
  const fmt = useFormat();
  const Icon = clock.ended ? RotateCcw : clock.playing ? Pause : Play;
  const label = clock.ended ? t("player.replay") : clock.playing ? t("player.pause") : t("player.play");
  return (
    <div className="flex items-center gap-3">
      <button
        type="button"
        onClick={onToggle}
        disabled={!enabled}
        aria-label={label}
        title={`${label} (Space)`}
        className="btn-primary size-12 shrink-0 !rounded-full !p-0"
      >
        <Icon className="size-5" aria-hidden="true" fill={Icon === Play ? "currentColor" : "none"} />
      </button>
      <output className="font-mono text-sm whitespace-nowrap tabular-nums text-muted-foreground" aria-hidden="true">
        <span className="text-foreground">{fmt.clock(clock.position)}</span> / {fmt.clock(clock.duration)}
      </output>
      <span className="flex-1" />
      <button type="button" className="btn" onClick={onDownload} disabled={!downloadEnabled}>
        <Download className="size-4" aria-hidden="true" />
        <span className="max-sm:sr-only">{t("player.download", { format: downloadFormat.toUpperCase() })}</span>
      </button>
    </div>
  );
}
