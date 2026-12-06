import { buildWav } from "./pcm";
import type { AudioFormat } from "./settings";

export interface Playable {
  pcm: Uint8Array;
  sampleRate: number;
}

/** Packs received PCM into the chosen file format (WAV is assembled client-side). */
export function encodeTake(take: Playable, format: AudioFormat): { blob: Blob; ext: string } {
  const bytes = format === "wav" ? buildWav(take.pcm, take.sampleRate) : take.pcm;
  return { blob: new Blob([bytes as BlobPart], { type: format === "wav" ? "audio/wav" : "application/octet-stream" }), ext: format };
}

export function saveBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function takeFileName(voice: string, ext: string, at = new Date()): string {
  const stamp = at.toISOString().slice(0, 19).replace(/[:T]/g, "-");
  return `nguomong-${voice}-${stamp}.${ext}`;
}
