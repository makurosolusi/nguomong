import { Pause, Play, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Orb } from "../../../components/orb";
import { useFormat } from "../../../lib/use-format";
import { usePlayerClock } from "../hooks/use-player-clock";
import type { HistoryEntry } from "../lib/history-store";
import { PcmPlayer } from "../lib/player";
import { S16Decoder } from "../lib/pcm";
import { voiceInfo } from "../lib/voices";
import { rtfOf } from "./metrics-timeline";
import { Waveform } from "./waveform";

interface Props {
  entries: [HistoryEntry, HistoryEntry];
  themeKey: string;
  onClose: () => void;
  /** Called when a take starts so the main player can pause. */
  onPlayStart: () => void;
}

/** Two takes side by side with their own waveforms and numbers; only one plays at a time. */
export function ComparePanel({ entries, themeKey, onClose, onPlayStart }: Props) {
  const { t } = useTranslation();
  const [players, setPlayers] = useState<(PcmPlayer | null)[]>([null, null]);

  useEffect(() => {
    let alive = true;
    const created: PcmPlayer[] = [];
    void Promise.all(
      entries.map(async (e) => {
        const p = new PcmPlayer(e.sampleRate);
        created.push(p);
        const bytes = new Uint8Array(await e.pcm.arrayBuffer());
        if (!alive) return p;
        p.push(new S16Decoder().push(bytes));
        p.finish();
        await p.pause(); // loaded silently; the user presses play
        p.seek(0);
        return p;
      }),
    ).then((ps) => alive && setPlayers(ps));
    return () => {
      alive = false;
      for (const p of created) void p.close();
    };
  }, [entries]);

  const playOnly = async (index: number) => {
    onPlayStart();
    for (const [i, p] of players.entries()) {
      if (!p) continue;
      if (i === index) await p.resume();
      else await p.pause();
    }
  };

  return (
    <section aria-labelledby="compare-title" className="glass space-y-3 p-4">
      <div className="flex items-center justify-between">
        <h2 id="compare-title" className="field-label">
          {t("history.compareTitle")}
        </h2>
        <button type="button" className="icon-btn" onClick={onClose} aria-label={t("history.compareClose")}>
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {entries.map((e, i) => (
          <Take key={e.id} entry={e} label={i === 0 ? "A" : "B"} player={players[i] ?? null} themeKey={themeKey} onPlay={() => playOnly(i)} onPause={() => players[i]?.pause()} />
        ))}
      </div>
    </section>
  );
}

function Take({ entry, label, player, themeKey, onPlay, onPause }: { entry: HistoryEntry; label: string; player: PcmPlayer | null; themeKey: string; onPlay: () => void; onPause: () => void }) {
  const { t } = useTranslation();
  const fmt = useFormat();
  const clock = usePlayerClock(player);
  const v = voiceInfo(entry.settings.voice);
  const rtf = rtfOf(entry.metrics);
  return (
    <div className="space-y-2 rounded-xl border border-border bg-card/60 p-3">
      <div className="flex items-center gap-2">
        <span className="grid size-6 place-items-center rounded-md bg-secondary font-mono text-xs font-bold">{label}</span>
        <Orb hues={v.hues} size={22} />
        <span className="text-sm font-medium">{v.name}</span>
        <span className="ml-auto font-mono text-xs text-muted-foreground">
          {entry.settings.lang.toUpperCase()} · {fmt.decimal(entry.settings.speed, 2)}× · {entry.settings.steps}
        </span>
      </div>
      <Waveform player={player} streaming={false} themeKey={themeKey} className="h-16" />
      <div className="flex items-center gap-3 text-xs text-muted-foreground">
        <button type="button" className="btn !size-9 !rounded-full !p-0" onClick={clock.playing ? onPause : onPlay} disabled={!player} aria-label={clock.playing ? t("player.pause") : t("player.play")}>
          {clock.playing ? <Pause className="size-4" aria-hidden="true" /> : <Play className="size-4" aria-hidden="true" />}
        </button>
        <span className="font-mono tabular-nums">{fmt.clock(clock.position)}</span>
        <span className="flex-1" />
        <span className="font-mono">
          {t("metrics.ttfa")} {fmt.ms(entry.metrics.ttfaMs)}
        </span>
        <span className="font-mono">{rtf === null ? "" : t("metrics.rtf", { value: fmt.decimal(rtf, 2) })}</span>
      </div>
    </div>
  );
}
