import clsx from "clsx";
import { Loader2, Play, Volume2 } from "lucide-react";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { Orb } from "../../../components/orb";
import { Panel } from "../../../components/form-controls";
import type { usePreview } from "../hooks/use-preview";
import type { VoiceId } from "../lib/settings";
import { VOICES, type VoiceInfo } from "../lib/voices";

const HOVER_DELAY_MS = 350; // avoids a request storm when the pointer sweeps across the grid

type Preview = ReturnType<typeof usePreview>;

interface Props {
  /** Voices the server offers (GET /api/meta); names and orbs are the playground's own. */
  voices: { id: string; gender: "female" | "male" }[];
  value: VoiceId;
  onChange: (v: VoiceId) => void;
  lang: string;
  preview: Preview;
  /** True while the main player is audible: hover previews stay quiet then. */
  mutePreviews: boolean;
}

export function VoiceGrid({ voices, value, onChange, lang, preview, mutePreviews }: Props) {
  const { t } = useTranslation();
  const hover = useRef<ReturnType<typeof setTimeout> | null>(null);
  const previewLang = lang === "id" ? "id" : "en";
  const startPreview = (v: VoiceInfo) => preview.play(v.id, lang, t("voices.previewText", { name: v.name, lng: previewLang }));
  const offered = voices.flatMap((o) => {
    const info = VOICES.find((v) => v.id === o.id);
    return info ? [{ ...info, gender: o.gender }] : [];
  });
  const level = preview.player ? () => preview.player?.level() ?? 0 : undefined;

  return (
    <Panel className="rise space-y-3" >
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="field-label" id="voice-title">
          {t("voices.title")}
        </h2>
        <span className="text-xs text-muted">{t("voices.hint")}</span>
      </div>
      <div role="radiogroup" aria-labelledby="voice-title" className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-5">
        {offered.map((v, i) => {
          const selected = v.id === value;
          const playing = preview.voice === v.id && !preview.loading;
          const loading = preview.voice === v.id && preview.loading;
          return (
            <div
              key={v.id}
              style={{ "--i": i } as React.CSSProperties}
              onPointerEnter={(e) => {
                if (e.pointerType !== "mouse" || mutePreviews) return;
                hover.current = setTimeout(() => void startPreview(v), HOVER_DELAY_MS);
              }}
              onPointerLeave={() => {
                if (hover.current) clearTimeout(hover.current);
                if (preview.voice === v.id) preview.stop();
              }}
              className={clsx(
                "rise group relative rounded-2xl border p-3 transition-[border-color,background,transform,box-shadow] duration-200 ease-out has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent",
                selected ? "border-accent bg-accent/10 shadow-[0_0_0_1px_var(--accent-a),0_12px_32px_-16px_var(--accent-a)]" : "border-line bg-surface-2/40 hover:-translate-y-0.5 hover:border-accent/50",
              )}
            >
              <label className="flex cursor-pointer flex-col items-center gap-2 text-center">
                <input
                  type="radio"
                  name="voice"
                  className="sr-only"
                  checked={selected}
                  onChange={() => onChange(v.id)}
                />
                <span className="relative">
                  {playing && <span className="pulse-ring absolute inset-0" aria-hidden="true" />}
                  <Orb hues={v.hues} size={56} level={level} active={playing} floating={selected} />
                </span>
                <span className="text-sm font-semibold">{v.name}</span>
                <span className="font-mono text-[0.7rem] text-muted">
                  {v.id} · {v.gender === "female" ? t("voices.female") : t("voices.male")}
                </span>
              </label>
              <button
                type="button"
                onClick={() => (playing || loading ? preview.stop() : void startPreview(v))}
                aria-label={loading ? t("voices.previewLoading", { name: v.name }) : playing ? t("voices.previewing", { name: v.name }) : t("voices.preview", { name: v.name })}
                aria-pressed={playing}
                className="icon-btn absolute top-1.5 right-1.5 !size-8 opacity-70 group-hover:opacity-100 focus-visible:opacity-100"
              >
                {loading ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : playing ? (
                  <Volume2 className="size-4" aria-hidden="true" />
                ) : (
                  <Play className="size-4" aria-hidden="true" />
                )}
              </button>
            </div>
          );
        })}
      </div>
    </Panel>
  );
}
