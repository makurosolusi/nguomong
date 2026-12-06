import { join } from "node:path";
import { ASSET_MANIFEST, AssetManager, type AssetProgress, type AssetStatus } from "../../assets";
import type { AppConfig } from "../../config";
import { detectContext } from "../../config";
import type { Logger } from "../../logger";
import { TtsEngine } from "../engine";
import { loadOrt } from "../runtime";
import type { SpeechEngine } from "./pipeline";
import { summarizeAssets, type ServiceState } from "./state";

const PROGRESS_LOG_MS = 5000;
const PROGRESS_PUSH_MS = 500;

export interface ClosableEngine extends SpeechEngine {
  close(): Promise<void>;
}

/** The slice of AssetManager that startup uses; tests inject a fake. */
export interface AssetSource {
  check(): Promise<AssetStatus>;
  pull(onProgress?: (p: AssetProgress) => void, signal?: AbortSignal): Promise<AssetStatus>;
  modelDir(): string;
}

type StartupConfig = Pick<AppConfig, "assetsAutoDownload">;

export function createAssetManager(config: Pick<AppConfig, "assetsDir" | "modelBaseUrls">): AssetManager {
  // Runtime libs are only fetched for compiled builds: from source, onnxruntime-node already carries its own.
  const platform = detectContext().compiled ? `${process.platform}-${process.arch}` : undefined;
  return new AssetManager({ dir: config.assetsDir, manifest: ASSET_MANIFEST, baseUrls: config.modelBaseUrls, platform });
}

/** Loads the ONNX runtime (from `ASSETS_DIR/runtime` only when compiled) and starts the worker pool. */
export async function createEngine(
  config: Pick<AppConfig, "assetsDir" | "ttsWorkers" | "ttsThreads" | "ttsQueueMax" | "ttsRequestTimeoutMs">,
  modelDir: string,
  logger?: Logger,
): Promise<TtsEngine> {
  await loadOrt(detectContext().compiled ? { runtimeDir: join(config.assetsDir, "runtime") } : {});
  return TtsEngine.create({
    modelDir, workers: config.ttsWorkers, threads: config.ttsThreads, queueMax: config.ttsQueueMax, timeoutMs: config.ttsRequestTimeoutMs,
    log: logger && ((level, msg, fields) => logger[level](msg, fields)),
  });
}

export interface Startup {
  /** Settles when the initial check (and, when a download starts, its completion and engine load) is done. */
  done: Promise<void>;
  stop(): Promise<void>;
}

/** What /api/ready and the SSE stream may show: a stable code plus a human sentence. Causes (URLs, paths) stay in the server log. */
const PUBLIC_ERRORS = {
  assetDownload: "asset_download_failed: Downloading the model files failed. Check the server log.",
  assetCheck: "asset_check_failed: Checking the model files failed. Check the server log.",
  engineStart: "engine_start_failed: The voice engine failed to start. Check the server log.",
} as const;

const errMessage = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * Checks assets, downloads missing ones in the background (when allowed), then loads the engine and flips the
 * state to ready. Never throws: failures land in `state` and the log so HTTP stays up (SPEC 2.2).
 */
export function startBackground(opts: {
  config: StartupConfig;
  state: ServiceState;
  logger: Logger;
  assets: AssetSource;
  makeEngine: () => Promise<ClosableEngine>;
}): Startup {
  const { config, state, logger, assets } = opts;
  const abort = new AbortController();
  let lastStatus: AssetStatus = { ready: false, files: [] };
  let pulling: Promise<void> | undefined;
  let engineLoading: Promise<void> | undefined;
  let engine: ClosableEngine | undefined;

  const loadEngine = () => {
    engineLoading ??= (async () => {
      state.engineState = "loading";
      try {
        engine = await opts.makeEngine();
        state.engine = engine;
        state.engineState = "ready";
        logger.info("engine ready", { workers: engine.stats().workers });
      } catch (e) {
        state.engineState = "error";
        state.engineError = PUBLIC_ERRORS.engineStart;
        logger.error("engine failed to start", { error: errMessage(e) });
      }
    })();
    return engineLoading;
  };

  const publish = async (status: AssetStatus, extra: { downloading: boolean; error?: string; speeds?: Map<string, AssetProgress> }) => {
    lastStatus = status;
    state.setAssets(summarizeAssets(status, extra));
    if (status.ready && !extra.downloading) await loadEngine();
  };

  const pull = async () => {
    const speeds = new Map<string, AssetProgress>();
    let lastPush = 0;
    let lastLog = 0;
    const onProgress = (p: AssetProgress) => {
      speeds.set(p.path, p);
      const now = Date.now();
      if (now - lastPush < PROGRESS_PUSH_MS) return;
      lastPush = now;
      const view = summarizeAssets(lastStatus, { downloading: true, speeds });
      state.setAssets(view);
      if (now - lastLog >= PROGRESS_LOG_MS) {
        lastLog = now;
        logger.info("downloading assets", { done: view.bytesDone, total: view.bytesTotal, bytesPerSec: view.bytesPerSec, etaSec: view.etaSec });
      }
    };
    try {
      logger.info("asset download started");
      const status = await assets.pull(onProgress, abort.signal);
      await publish(status, { downloading: false });
      logger.info("asset download finished", { ready: status.ready });
    } catch (e) {
      logger.error("asset download failed", { error: errMessage(e) });
      await publish(lastStatus, { downloading: false, error: PUBLIC_ERRORS.assetDownload });
    }
  };

  const startPull = (): boolean => {
    if (pulling || state.assetsView().ready) return false;
    pulling = pull().finally(() => {
      pulling = undefined;
    });
    return true;
  };
  state.startPull = startPull;

  const done = (async () => {
    try {
      await publish(await assets.check(), { downloading: false });
    } catch (e) {
      logger.error("asset check failed", { error: errMessage(e) });
      state.setAssets({ ...state.assetsView(), state: "error", error: PUBLIC_ERRORS.assetCheck });
      return;
    }
    if (!state.assetsView().ready && config.assetsAutoDownload) {
      startPull();
      await pulling;
    }
  })();

  return {
    done,
    async stop() {
      abort.abort();
      await pulling;
      await engineLoading;
      await engine?.close();
    },
  };
}
