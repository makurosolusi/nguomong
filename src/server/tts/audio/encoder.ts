import { floatToS16le, wavHeader } from "./pcm";
import { Resampler } from "./resampler";

export type AudioFormat = "wav" | "pcm";
export interface Encoder {
  contentType: string;
  header(): Uint8Array;
  encode(pcm: Float32Array): Uint8Array;
}

const PCM_RATE = 24000; // OpenAI's raw PCM rate

/** Incremental encoder: pcm = 24 kHz s16le (resampled, stateful), wav = inRate s16le behind a streaming header. */
export function createEncoder(format: AudioFormat, inRate: number): Encoder {
  if (format === "wav") {
    return {
      contentType: "audio/wav",
      header: () => wavHeader(inRate, 1, "stream"),
      encode: floatToS16le,
    };
  }
  const resampler = new Resampler(inRate, PCM_RATE);
  return {
    contentType: "audio/pcm",
    header: () => new Uint8Array(0),
    encode: (pcm) => floatToS16le(resampler.process(pcm)),
  };
}
