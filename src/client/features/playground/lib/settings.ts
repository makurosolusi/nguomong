import { AUDIO_FORMATS, type SpeechFormat } from "../../../../shared/tts.schema";

export const VOICE_IDS = ["F1", "F2", "F3", "F4", "F5", "M1", "M2", "M3", "M4", "M5"] as const;
export type VoiceId = (typeof VOICE_IDS)[number];
export type NormalizeLevel = "none" | "basic" | "full";
export type AudioFormat = SpeechFormat;

export interface Settings {
  voice: VoiceId;
  lang: string;
  speed: number;
  steps: number;
  /** null = random noise seed. */
  seed: number | null;
  normalize: NormalizeLevel;
  format: AudioFormat;
  stream: boolean;
}

export const MAX_INPUT_CHARS = 4096;
export const SPEED_RANGE = { min: 0.5, max: 2, step: 0.05 } as const;
export const STEPS_RANGE = { min: 1, max: 16, step: 1 } as const;
export const MODEL_ID = "supertonic-3";
export const FALLBACK_LANGS = ["id", "en"] as const;

export const DEFAULT_SETTINGS: Settings = {
  voice: "F1",
  lang: "en",
  speed: 1,
  steps: 8,
  seed: null,
  normalize: "full",
  format: "wav",
  stream: true,
};

const STORAGE_KEY = "nguomong.settings.v1";

export const hasSavedSettings = (storage: Pick<Storage, "getItem">): boolean => storage.getItem(STORAGE_KEY) !== null;

/** The server's advertised defaults (GET /api/meta) laid over the built-in ones; unknown voices are ignored. */
export function settingsFromMeta(d: { voice: string; lang: string; steps: number; speed: number; format: AudioFormat }): Settings {
  return { ...DEFAULT_SETTINGS, voice: VOICE_IDS.find((v) => v === d.voice) ?? DEFAULT_SETTINGS.voice, lang: d.lang, steps: d.steps, speed: d.speed, format: d.format };
}

/** Reads saved settings, falling back field by field so old or hand-edited values never break the page. */
export function loadSettings(storage: Pick<Storage, "getItem">): Settings {
  try {
    const raw: unknown = JSON.parse(storage.getItem(STORAGE_KEY) ?? "{}");
    if (typeof raw !== "object" || raw === null) return DEFAULT_SETTINGS;
    const r = raw as Record<string, unknown>;
    const d = DEFAULT_SETTINGS;
    const num = (v: unknown, min: number, max: number, fb: number) =>
      typeof v === "number" && v >= min && v <= max ? v : fb;
    return {
      voice: VOICE_IDS.find((v) => v === r.voice) ?? d.voice,
      lang: typeof r.lang === "string" && r.lang ? r.lang : d.lang,
      speed: num(r.speed, SPEED_RANGE.min, SPEED_RANGE.max, d.speed),
      steps: num(r.steps, STEPS_RANGE.min, STEPS_RANGE.max, d.steps),
      seed: typeof r.seed === "number" && Number.isInteger(r.seed) ? r.seed : null,
      normalize: r.normalize === "none" || r.normalize === "basic" || r.normalize === "full" ? r.normalize : d.normalize,
      format: AUDIO_FORMATS.find((f) => f === r.format) ?? d.format,
      stream: typeof r.stream === "boolean" ? r.stream : d.stream,
    };
  } catch {
    // Corrupt JSON in localStorage: start from defaults rather than blocking the page.
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(storage: Pick<Storage, "setItem">, s: Settings): void {
  storage.setItem(STORAGE_KEY, JSON.stringify(s));
}
