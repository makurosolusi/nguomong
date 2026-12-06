import clsx from "clsx";
import { Eraser, Pencil, Sparkles, Square } from "lucide-react";
import { useRef, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Orb } from "../../../components/orb";
import { Panel } from "../../../components/form-controls";
import { useFormat } from "../../../lib/use-format";
import type { Clock } from "../hooks/use-player-clock";
import type { ChunkInfo } from "../lib/highlight";
import { Transcript } from "./transcript";

export const SAMPLES = [
  { key: "news", lang: "en" },
  { key: "story", lang: "id" },
  { key: "numbers", lang: "id" },
] as const;

interface Props {
  text: string;
  onText: (v: string) => void;
  onSample: (text: string, lang: string) => void;
  maxChars: number;
  generating: boolean;
  /** Live status shown beside the Stop button while generating. */
  status?: ReactNode;
  onGenerate: () => void;
  onStop: () => void;
  /** First run: no history and nothing generated yet. */
  firstRun: boolean;
  /** When set, the text is shown as a highlighted transcript instead of the editor. */
  transcript: { text: string; chunks: ChunkInfo[]; clock: Clock; onSeek: (s: number) => void } | null;
  onEdit: () => void;
  error: string | null;
}

export function Composer({ text, onText, onSample, maxChars, generating, status, onGenerate, onStop, firstRun, transcript, onEdit, error }: Props) {
  const { t } = useTranslation();
  const fmt = useFormat();
  const area = useRef<HTMLTextAreaElement>(null);
  const over = text.length > maxChars;
  const near = text.length > maxChars * 0.9;

  return (
    <Panel className="rise space-y-4">
      {firstRun && (
        <div className="flex items-center gap-3 rounded-xl border border-border bg-secondary/50 p-3">
          <Orb hues={[268, 190]} size={40} floating />
          <p className="text-sm text-muted-foreground">{t("composer.welcome")}</p>
        </div>
      )}
      <div className="flex items-center justify-between gap-2">
        <label htmlFor="composer-text" className="field-label">
          {t("composer.label")}
        </label>
        <span className={clsx("font-mono text-xs tabular-nums", over ? "text-destructive" : near ? "text-primary" : "text-muted-foreground")}>
          {t("composer.counter", { count: fmt.number(text.length), max: fmt.number(maxChars) })}
        </span>
      </div>

      {transcript ? (
        <div className="space-y-2">
          <Transcript text={transcript.text} chunks={transcript.chunks} position={transcript.clock.position} playing={transcript.clock.playing} onSeek={transcript.onSeek} />
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-muted-foreground">{t("composer.editHint")}</span>
            <button type="button" className="btn" onClick={onEdit}>
              <Pencil className="size-4" aria-hidden="true" />
              {t("composer.edit")}
            </button>
          </div>
        </div>
      ) : (
        <textarea
          id="composer-text"
          ref={area}
          value={text}
          onChange={(e) => onText(e.target.value)}
          placeholder={t("composer.placeholder")}
          rows={7}
          aria-invalid={over || undefined}
          aria-describedby={over ? "composer-over" : undefined}
          className="input min-h-40 resize-y text-base leading-7"
        />
      )}
      {over && (
        <p id="composer-over" role="alert" className="text-sm text-destructive">
          {t("composer.tooLong", { max: fmt.number(maxChars) })}
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-muted-foreground">{t("composer.samples")}</span>
        {SAMPLES.map((s) => (
          <button
            key={s.key}
            type="button"
            className="btn !rounded-full !px-3 !py-1 text-xs"
            onClick={() => {
              onSample(t(`samples.${s.key}Text`), s.lang);
              area.current?.focus();
            }}
          >
            <span className="font-mono text-[0.65rem] text-primary uppercase">{s.lang}</span>
            {t(`samples.${s.key}`)}
          </button>
        ))}
        <span className="flex-1" />
        {generating && status}
        {text && !generating && (
          <button type="button" className="icon-btn" onClick={() => (onText(""), area.current?.focus())} aria-label={t("composer.clear")} title={t("composer.clear")}>
            <Eraser className="size-4" aria-hidden="true" />
          </button>
        )}
        <GenerateButton generating={generating} disabled={over} onGenerate={onGenerate} onStop={onStop} className="max-lg:hidden" />
      </div>
    </Panel>
  );
}

export function GenerateButton({
  generating,
  disabled,
  onGenerate,
  onStop,
  className,
}: {
  generating: boolean;
  disabled?: boolean;
  onGenerate: () => void;
  onStop: () => void;
  className?: string;
}) {
  const { t } = useTranslation();
  return generating ? (
    <button type="button" className={clsx("btn-stop", className)} onClick={onStop} title={t("composer.stopHint")}>
      <Square className="size-4" fill="currentColor" aria-hidden="true" />
      {t("composer.stop")}
      <kbd className="kbd !border-destructive/40 !bg-transparent !text-destructive max-lg:hidden" aria-hidden="true">Esc</kbd>
    </button>
  ) : (
    <button type="button" className={clsx("btn-primary", className)} onClick={onGenerate} disabled={disabled} title="Ctrl/⌘ + Enter">
      <Sparkles className="size-4" aria-hidden="true" />
      {t("composer.generate")}
    </button>
  );
}
