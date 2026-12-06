import { postSpeech, speechPayload } from "./api";
import { buildWav } from "./pcm";
import type { AudioFormat, Settings } from "./settings";

export interface Playable {
  pcm: Uint8Array;
  sampleRate: number;
}

/** Packs received PCM into the chosen file format (WAV is assembled client-side). */
export function encodeTake(take: Playable, format: AudioFormat): { blob: Blob; ext: string } {
  const bytes = format === "wav" ? buildWav(take.pcm, take.sampleRate) : take.pcm;
  return { blob: new Blob([bytes as BlobPart], { type: format === "wav" ? "audio/wav" : "application/octet-stream" }), ext: format };
}

/** Opus and MP3 are encoded by the server only; WAV and PCM are packed from the received samples. */
export const isServerEncoded = (format: AudioFormat): boolean => format === "opus" || format === "mp3";

export interface ExportInput extends Playable {
  text: string;
  settings: Settings;
  apiKey: string | null;
}

/** Produces the download file; compressed formats are synthesised again by the server (a random seed gives a different take). */
export async function exportTake({ text, settings, apiKey, ...take }: ExportInput): Promise<{ blob: Blob; ext: string }> {
  if (!isServerEncoded(settings.format)) return encodeTake(take, settings.format);
  const res = await postSpeech(speechPayload(text, settings, "file"), apiKey, new AbortController().signal);
  return { blob: await res.blob(), ext: settings.format };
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
