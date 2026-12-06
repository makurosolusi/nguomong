import clsx from "clsx";
import { Download, GitCompare, Play, RotateCcw, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Orb } from "../../../components/orb";
import { useFormat } from "../../../lib/use-format";
import { exportTake, saveBlob, takeFileName } from "../lib/download";
import type { HistoryEntry } from "../lib/history-store";
import { voiceInfo } from "../lib/voices";

interface Props {
  entries: HistoryEntry[];
  available: boolean;
  apiKey: string | null;
  activeId: string | null;
  compareIds: string[];
  onPlay: (e: HistoryEntry) => void;
  onReuse: (e: HistoryEntry) => void;
  onRemove: (id: string) => void;
  onToggleCompare: (id: string) => void;
}

export async function downloadEntry(entry: HistoryEntry, apiKey: string | null): Promise<void> {
  const pcm = new Uint8Array(await entry.pcm.arrayBuffer());
  const { blob, ext } = await exportTake({ pcm, sampleRate: entry.sampleRate, text: entry.text, settings: entry.settings, apiKey });
  saveBlob(blob, takeFileName(entry.settings.voice, ext, new Date(entry.createdAt)));
}

export function HistoryRail({ entries, available, apiKey, activeId, compareIds, onPlay, onReuse, onRemove, onToggleCompare }: Props) {
  const { t } = useTranslation();
  const fmt = useFormat();
  return (
    <section aria-labelledby="history-title" className="space-y-3">
      <h2 id="history-title" className="field-label">
        {t("history.title")}
      </h2>
      {entries.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">{available ? t("history.empty") : t("history.unavailable")}</p>
      ) : (
        <ul className="flex snap-x gap-3 overflow-x-auto pb-2">
          {entries.map((e, i) => {
            const v = voiceInfo(e.settings.voice);
            const picked = compareIds.includes(e.id);
            return (
              <li
                key={e.id}
                className={clsx(
                  "card w-72 shrink-0 snap-start space-y-2 p-3 transition-colors duration-200",
                  activeId === e.id && "border-primary",
                  picked && "ring-2 ring-ring-b",
                )}
              >
                <div className="flex items-center gap-2.5">
                  <Orb hues={v.hues} size={28} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{e.text}</p>
                    <p className="font-mono text-[0.7rem] text-muted-foreground">
                      {t("history.take", { n: fmt.number(entries.length - i) })} · {v.name} · {fmt.seconds(e.metrics.audioSec)} · {fmt.date(e.createdAt)}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <IconAction label={t("history.play")} onClick={() => onPlay(e)} icon={<Play className="size-4" aria-hidden="true" />} />
                  <IconAction label={t("history.download")} onClick={() => void downloadEntry(e, apiKey).catch((err: unknown) => toast.error(err instanceof Error ? err.message : String(err)))} icon={<Download className="size-4" aria-hidden="true" />} />
                  <IconAction label={t("history.reuse")} onClick={() => onReuse(e)} icon={<RotateCcw className="size-4" aria-hidden="true" />} />
                  <IconAction label={t("history.compare")} pressed={picked} onClick={() => onToggleCompare(e.id)} icon={<GitCompare className="size-4" aria-hidden="true" />} />
                  <span className="flex-1" />
                  <IconAction label={t("history.remove")} onClick={() => onRemove(e.id)} icon={<Trash2 className="size-4" aria-hidden="true" />} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function IconAction({ label, icon, onClick, pressed }: { label: string; icon: React.ReactNode; onClick: () => void; pressed?: boolean }) {
  return (
    <button type="button" className={clsx("icon-btn", pressed && "bg-chart-2/20 !text-foreground")} aria-label={label} title={label} aria-pressed={pressed} onClick={onClick}>
      {icon}
    </button>
  );
}
