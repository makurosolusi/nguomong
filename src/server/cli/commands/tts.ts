import { resolve } from "node:path";
import { resolveVoice } from "../../routes/speech.parse";
import { LANGS, STEPS_RANGE } from "../../tts/engine";
import { wavHeader } from "../../tts/audio";
import { createAssetManager, createEngine } from "../../tts/service/bootstrap";
import { EmptyInputError } from "../../tts/service";
import { SpeechPipeline } from "../../tts/service/pipeline";
import { CliError, registerHandler } from "../registry";

const EXIT_UNAVAILABLE = 69;
const EXIT_USAGE = 2;
const DEFAULT_OUT = "out.wav";
const DEFAULT_VOICE = "F1";

/** `tts say`: runs the engine in-process (no HTTP) and writes a complete WAV file. */
registerHandler(["tts", "say"], async ({ args, flags, config, io }) => {
  const voice = resolveVoice(String(flags.voice ?? DEFAULT_VOICE), config.ttsVoiceAliases);
  if (!voice) throw new CliError(`unknown voice "${String(flags.voice)}"`, EXIT_USAGE);
  const lang = String(flags.lang ?? config.defaultTtsLang);
  if (!LANGS.includes(lang)) throw new CliError(`unsupported language "${lang}"`, EXIT_USAGE);

  const steps = flags.steps === undefined ? config.ttsDefaultSteps : Number(flags.steps); // --tts-steps (global) still sets the default
  if (!Number.isInteger(steps) || steps < STEPS_RANGE.min || steps > STEPS_RANGE.max)
    throw new CliError(`--steps must be an integer in ${STEPS_RANGE.min}..${STEPS_RANGE.max}: got "${String(flags.steps)}"`, EXIT_USAGE);

  const assets = createAssetManager(config);
  if (!(await assets.check()).ready) throw new CliError("model assets are missing: run 'assets pull' or 'assets import <dir>' first", EXIT_UNAVAILABLE);

  const out = resolve(String(flags.out ?? DEFAULT_OUT));
  const engine = await createEngine({ ...config, ttsWorkers: 1 }, assets.modelDir());
  try {
    const started = performance.now();
    const { pipeline } = await SpeechPipeline.start(engine, {
      input: args[0] as string, voice, lang, steps, speed: 1, normalize: "full", format: "wav",
    }).catch((e: unknown) => {
      if (e instanceof EmptyInputError) throw new CliError("the text has nothing speakable", EXIT_USAGE);
      throw e;
    });
    const parts: Uint8Array[] = [];
    let bytes = 0;
    for (let p = await pipeline.next(); p; p = await pipeline.next()) {
      parts.push(p.bytes);
      bytes += p.bytes.length;
    }
    await Bun.write(out, Buffer.concat([wavHeader(pipeline.sampleRate, 1, bytes), ...parts]));
    io.out(`${out} (${(bytes / 2 / pipeline.sampleRate).toFixed(2)} s audio, ${((performance.now() - started) / 1000).toFixed(2)} s)`);
  } finally {
    await engine.close();
  }
});
