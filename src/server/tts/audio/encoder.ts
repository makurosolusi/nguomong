import { createMp3Encoder } from "./mp3-encoder";
import { createOpusEncoder } from "./opus-encoder";
import { concat } from "./ogg";
import { floatToS16le, wavHeader } from "./pcm";
import { Resampler } from "./resampler";

export type AudioFormat = "wav" | "pcm" | "opus" | "mp3";
export interface Encoder {
  contentType: string;
  header(): Uint8Array;
  encode(pcm: Float32Array): Uint8Array;
  /** Bytes still buffered at end of stream (pcm: resampler tail; wav: empty; opus/mp3: codec tail). Call once, last. */
  flush(): Uint8Array;
}

/** Output rate of every non-wav format: OpenAI's raw PCM rate, a native Opus rate and a valid MPEG-2 (LSF) MP3 rate. */
export const OUTPUT_RATE = 24000;
/** Voice-tuned defaults: Opus is transparent for speech at 32 kbps; MP3 wants ~64 kbps at 24 kHz. */
export const OPUS_BITRATE = 32000;
export const MP3_KBPS = 64;
const OGG_VENDOR = "nguomong";

/** Resamples every chunk to OUTPUT_RATE (stateful) before handing it to `core`. */
function resampled(core: Encoder, inRate: number): Encoder {
  const resampler = new Resampler(inRate, OUTPUT_RATE);
  let flushed = false;
  return {
    contentType: core.contentType,
    header: () => core.header(),
    encode: (pcm) => core.encode(resampler.process(pcm)),
    flush() {
      if (flushed) return new Uint8Array(0);
      flushed = true;
      return concat([core.encode(resampler.flush()), core.flush()]);
    },
  };
}

const PCM_CORE: Encoder = {
  contentType: "audio/pcm",
  header: () => new Uint8Array(0),
  encode: floatToS16le,
  flush: () => new Uint8Array(0),
};

/** Incremental encoder: pcm = 24 kHz s16le, wav = inRate s16le behind a streaming header, opus/mp3 = 24 kHz compressed. */
export function createEncoder(format: AudioFormat, inRate: number): Encoder {
  switch (format) {
    case "wav":
      return {
        contentType: "audio/wav",
        header: () => wavHeader(inRate, 1, "stream"),
        encode: floatToS16le,
        flush: () => new Uint8Array(0),
      };
    case "pcm":
      return resampled(PCM_CORE, inRate);
    case "opus":
      return resampled(createOpusEncoder(OUTPUT_RATE, OPUS_BITRATE, OGG_VENDOR), inRate);
    case "mp3":
      return resampled(createMp3Encoder(OUTPUT_RATE, MP3_KBPS), inRate);
  }
}
