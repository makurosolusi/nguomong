# SPIKE: do not merge. Supertonic 3 TTS in-process in Bun (onnxruntime-node)

Port of upstream `nodejs/helper.js` (UnicodeProcessor, TextToSpeech._infer, chunkText, writeWavFile) from
https://github.com/supertone-oss-archive/supertonic (main) into `synth.ts`. Same math; flat Float32Arrays, batch=1, speed 1.0.
`onnxruntime-node` pinned 1.31.1 (npm latest at spike time). Model read from `~/.wibu/tts/model` (override `TTS_MODEL_DIR`).

## Run
    bun install
    bun bench.ts [threads] [steps] [--write] [--loop]   # --write -> out/bun_M1.wav
    bun loop.ts 2        # event-loop starvation on main thread
    bun loop3.ts         # same, inference inside a Worker
    # baseline (tts-go serve, see `tts-go docs` section 12)
    export ONNXRUNTIME_LIB=~/.wibu/tts/libonnxruntime.1.26.0.dylib TTS_MODEL_DIR=~/.wibu/tts/model
    tts-go serve --socket $SOCK --voice M1 --lang id &  bun ttsgo_client.ts $SOCK --write
    bun build --compile smoke.ts --outfile /some/empty/dir/smoke

## Results (M1, id, 8 steps, M1 8-core, machine noisy: +-25% run to run)
Sentence = 17 words (8.22 s audio). Paragraph = 7 sentences (52.4 s audio), synthesized sentence by sentence.

| | load | warm-up | first-sentence | paragraph total | RTF (sent / para) | peak RSS |
|---|---|---|---|---|---|---|
| Bun, threads=2 | 0.9-1.1 s | 2.2-3.4 s | 2.2-3.6 s | 15-18.8 s | 0.26-0.44 / 0.29-0.36 | ~600 MB |
| Bun, threads=default(8) | 0.9-1.1 s | 2.1-5.3 s | 2.0-2.6 s | 16-21.6 s | 0.24-0.32 / 0.30-0.41 | ~470 MB (in-proc) |
| tts-go serve (warm) | ~0.7 s (log) | n/a | 2.8-3.1 s | 19.5-24.6 s | 0.34-0.37 / 0.37-0.47 | ~185 MB (serve idle-ish) |
| tts-go CLI one-shot | in-run | in-run | n/a | 21.8 s wall | n/a | 508 MB |

Threads (8 steps): 1 -> RTF 0.47, 2 -> 0.26-0.29, 4 -> 0.32-0.40, 8 -> 0.32-0.41. Two is best on this box (4 and 8 oversubscribe).
Steps 4, threads 2: RTF 0.18-0.23, first sentence 1.85 s, but peak hits 1.46 (clipping) and RMS rises 0.05 -> 0.085, so quality at 4 is doubtful.

## Event loop
Main thread: `session.run()` returns in ~0 ms but timers starve: 9 ticks instead of ~224, max gap 283-359 ms
(same in Node 26: gap 928 ms), regardless of intraOp threads. In a Bun `Worker` (`loop3.ts`): 206/225 ticks, max gap 12 ms. Use a Worker.

## Compile
`bun build --compile` embeds the `.node` but fails at runtime: `dlopen ... Library not loaded: @rpath/libonnxruntime.1.dylib`
(the binding is extracted to `$TMPDIR/.bun-*.node`, and its dylib is not extracted with it). Works with
`libonnxruntime.1.dylib` (45 MB) next to the binary plus `DYLD_FALLBACK_LIBRARY_PATH=<that dir>`; prints `OK samples 64512`.
Model files are never embedded (read from disk anyway).

## Correctness
Audio duration identical to tts-go (8.22 s sentence, 52.38 s paragraph via serve), RMS 0.048-0.050 vs tts-go 0.0485/0.0494, peak 0.45-0.6, no silence.
Not verified by ear. Noise uses Math.random (not seedable like tts-go --seed). tts-go `--level full` text normalization is not ported (digits/abbreviations untested).
