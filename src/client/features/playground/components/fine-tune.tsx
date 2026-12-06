import { ChevronDown, Dices, RotateCcw, X } from "lucide-react";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { FieldLabel, Panel, Segmented, Switch } from "../../../components/form-controls";
import { useFormat } from "../../../lib/use-format";
import type { Meta } from "../lib/api";
import { SPEED_RANGE, STEPS_RANGE, type Settings } from "../lib/settings";

const MAX_SEED = 2_147_483_647;

interface Props {
  settings: Settings;
  onChange: (patch: Partial<Settings>) => void;
  langs: string[];
  limits: Meta["limits"];
  /** What "Reset" returns to: the server's advertised defaults. */
  defaults: Settings;
}

const pct = (v: number, min: number, max: number) => `${((v - min) / (max - min)) * 100}%`;

export function FineTune({ settings: s, onChange, langs, limits, defaults: d }: Props) {
  const { t } = useTranslation();
  const fmt = useFormat();
  const uid = useId();
  const id = (n: string) => `${uid}-${n}`;
  const speedRange = { ...SPEED_RANGE, min: limits.speed[0], max: limits.speed[1] };
  const stepsRange = { ...STEPS_RANGE, min: limits.steps[0], max: limits.steps[1] };
  const changed = s.speed !== d.speed || s.steps !== d.steps || s.seed !== d.seed || s.normalize !== d.normalize || s.format !== d.format || s.stream !== d.stream;

  return (
    <Panel className="rise !p-0">
      <details className="group">
        <summary className="flex cursor-pointer list-none items-center gap-3 rounded-xl px-4 py-3.5 sm:px-5 [&::-webkit-details-marker]:hidden">
          <h2 className="field-label !text-foreground">{t("fine.title")}</h2>
          <span className="truncate font-mono text-xs text-muted-foreground">
            {t("fine.summary", { lang: s.lang.toUpperCase(), speed: fmt.decimal(s.speed, 2), steps: s.steps })}
          </span>
          <span className="flex-1" />
          <ChevronDown className="size-4 text-muted-foreground transition-transform duration-200 group-open:rotate-180" aria-hidden="true" />
        </summary>

        <div className="grid gap-x-6 gap-y-5 border-t border-border p-4 sm:grid-cols-2 sm:p-5">
          <div className="space-y-2">
            <FieldLabel htmlFor={id("lang")} label={t("fine.lang")} tip={t("fine.langTip")} />
            <select id={id("lang")} className="input" value={s.lang} onChange={(e) => onChange({ lang: e.target.value })}>
              {langs.map((l) => (
                <option key={l} value={l}>
                  {l.toUpperCase()}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            <FieldLabel label={t("fine.normalize")} tip={t("fine.normalizeTip")} />
            <Segmented
              name={id("normalize")}
              label={t("fine.normalize")}
              value={s.normalize}
              onChange={(normalize) => onChange({ normalize })}
              options={[
                { value: "none", label: t("fine.normalizeNone") },
                { value: "basic", label: t("fine.normalizeBasic") },
                { value: "full", label: t("fine.normalizeFull") },
              ]}
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <FieldLabel htmlFor={id("speed")} label={t("fine.speed")} tip={t("fine.speedTip")} />
              <output htmlFor={id("speed")} className="font-mono text-sm tabular-nums">{fmt.decimal(s.speed, 2)}×</output>
            </div>
            <input
              id={id("speed")}
              type="range"
              className="range w-full"
              {...speedRange}
              value={s.speed}
              style={{ "--pct": pct(s.speed, speedRange.min, speedRange.max) } as React.CSSProperties}
              onChange={(e) => onChange({ speed: Number(e.target.value) })}
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <FieldLabel htmlFor={id("steps")} label={t("fine.steps")} tip={t("fine.stepsTip")} />
              <output htmlFor={id("steps")} className="font-mono text-sm tabular-nums">{s.steps}</output>
            </div>
            <input
              id={id("steps")}
              type="range"
              className="range w-full"
              {...stepsRange}
              value={s.steps}
              style={{ "--pct": pct(s.steps, stepsRange.min, stepsRange.max) } as React.CSSProperties}
              onChange={(e) => onChange({ steps: Number(e.target.value) })}
            />
          </div>

          <div className="space-y-2">
            <FieldLabel htmlFor={id("seed")} label={t("fine.seed")} tip={t("fine.seedTip")} />
            <div className="flex gap-2">
              <input
                id={id("seed")}
                inputMode="numeric"
                className="input font-mono"
                placeholder={t("fine.seedPlaceholder")}
                value={s.seed ?? ""}
                onChange={(e) => {
                  const n = Number.parseInt(e.target.value.replace(/\D/g, ""), 10);
                  onChange({ seed: Number.isFinite(n) ? Math.min(n, MAX_SEED) : null });
                }}
              />
              <button type="button" className="btn !px-2.5" aria-label={t("fine.seedRandomize")} title={t("fine.seedRandomize")} onClick={() => onChange({ seed: Math.floor(Math.random() * MAX_SEED) })}>
                <Dices className="size-4" aria-hidden="true" />
              </button>
              {s.seed !== null && (
                <button type="button" className="btn !px-2.5" aria-label={t("fine.seedClear")} title={t("fine.seedClear")} onClick={() => onChange({ seed: null })}>
                  <X className="size-4" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <FieldLabel label={t("fine.format")} tip={t("fine.formatTip")} />
            <Segmented
              name={id("format")}
              label={t("fine.format")}
              value={s.format}
              onChange={(format) => onChange({ format })}
              options={[
                { value: "wav", label: "WAV" },
                { value: "pcm", label: "PCM" },
                { value: "opus", label: "Opus" },
                { value: "mp3", label: "MP3" },
              ]}
            />
          </div>

          <div className="flex items-center justify-between gap-3 sm:col-span-2">
            <FieldLabel label={t("fine.stream")} tip={t("fine.streamTip")} />
            <Switch checked={s.stream} onChange={(stream) => onChange({ stream })} label={t("fine.stream")} />
          </div>

          {changed && (
            <div className="sm:col-span-2">
              <button type="button" className="btn" onClick={() => onChange({ ...d, voice: s.voice, lang: s.lang })}>
                <RotateCcw className="size-4" aria-hidden="true" />
                {t("fine.reset")}
              </button>
            </div>
          )}
        </div>
      </details>
    </Panel>
  );
}
