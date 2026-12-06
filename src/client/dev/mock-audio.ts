/** Dev-only synthetic "speech": voiced harmonics shaped by a syllable rhythm. Not meant to sound good, only plausible. */

export function splitSentences(text: string): string[] {
  return text.match(/[^.!?。]+[.!?。]*\s*/g)?.map((s) => s.trim()).filter(Boolean) ?? [text];
}

/** Base pitch (Hz) per voice id: F* higher, M* lower, each a little different. */
function pitchOf(voice: string): number {
  const n = Number(voice.slice(1)) || 1;
  return (voice.startsWith("F") ? 190 : 105) + n * 9;
}

export function synthesize(text: string, voice: string, speed: number, rate: number, seed = 1): Float32Array {
  const seconds = Math.max(0.5, (text.length * 0.062) / speed);
  const out = new Float32Array(Math.round(seconds * rate));
  const f0 = pitchOf(voice);
  const syllableHz = 4.2 * speed;
  let phase = 0;
  let wobble = seed;
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    wobble = (wobble * 16807) % 2147483647;
    // Intonation: slow drift plus a falling end of sentence.
    const pitch = f0 * (1 + 0.06 * Math.sin(t * 2.1) - 0.12 * (t / seconds)) * (1 + (wobble / 2147483647 - 0.5) * 0.004);
    phase += (2 * Math.PI * pitch) / rate;
    let s = 0;
    for (let h = 1; h <= 14; h++) s += Math.sin(phase * h) / h ** 1.15; // harmonic stack
    const syllable = Math.max(0, Math.sin(2 * Math.PI * syllableHz * t + Math.sin(t * 1.3) * 2)) ** 0.8;
    const edge = Math.min(1, t * 40, (seconds - t) * 40); // click-free fade in/out
    out[i] = s * 0.18 * syllable * edge;
  }
  return out;
}

export function toS16(samples: Float32Array): Uint8Array {
  const out = new Uint8Array(samples.length * 2);
  const view = new DataView(out.buffer);
  samples.forEach((v, i) => view.setInt16(i * 2, Math.max(-1, Math.min(1, v)) * 32767, true));
  return out;
}

export function wavFile(pcm: Uint8Array, rate: number): Uint8Array {
  const out = new Uint8Array(44 + pcm.length);
  const v = new DataView(out.buffer);
  const tag = (at: number, s: string) => [...s].forEach((c, i) => (out[at + i] = c.charCodeAt(0)));
  tag(0, "RIFF");
  v.setUint32(4, 36 + pcm.length, true);
  tag(8, "WAVEfmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  tag(36, "data");
  v.setUint32(40, pcm.length, true);
  out.set(pcm, 44);
  return out;
}
