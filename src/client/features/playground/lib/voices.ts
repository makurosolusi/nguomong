import type { VoiceId } from "./settings";

export interface VoiceInfo {
  id: VoiceId;
  name: string;
  gender: "female" | "male";
  /** Two hues (degrees) that tint this voice's orb inside the violet-cyan family. */
  hues: [number, number];
}

export const VOICES: readonly VoiceInfo[] = [
  { id: "F1", name: "Aurora", gender: "female", hues: [268, 190] },
  { id: "F2", name: "Luna", gender: "female", hues: [300, 230] },
  { id: "F3", name: "Maya", gender: "female", hues: [330, 270] },
  { id: "F4", name: "Nova", gender: "female", hues: [210, 160] },
  { id: "F5", name: "Sera", gender: "female", hues: [250, 320] },
  { id: "M1", name: "Atlas", gender: "male", hues: [225, 185] },
  { id: "M2", name: "Orion", gender: "male", hues: [260, 200] },
  { id: "M3", name: "Rowan", gender: "male", hues: [175, 120] },
  { id: "M4", name: "Kai", gender: "male", hues: [195, 280] },
  { id: "M5", name: "Zephyr", gender: "male", hues: [285, 215] },
];

export function voiceInfo(id: VoiceId): VoiceInfo {
  return VOICES.find((v) => v.id === id) ?? VOICES[0]!;
}

/** CSS background for a voice orb: a lit sphere blended from the voice's two hues. */
export function orbBackground([a, b]: [number, number]): string {
  return [
    "radial-gradient(circle at 30% 24%, hsl(0 0% 100% / .75), transparent 34%)",
    `radial-gradient(circle at 72% 78%, hsl(${b} 90% 62%), transparent 62%)`,
    `linear-gradient(145deg, hsl(${a} 85% 66%), hsl(${b} 85% 48%))`,
  ].join(", ");
}
