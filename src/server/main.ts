import { mkdirSync } from "node:fs";
import { createApp } from "./app";
import { authPlugin } from "./auth/auth.holder";
import type { ClaimPort } from "./auth/claim-port";
import { cliSettingsStore } from "./boot/cli-settings";
import { startupBanner } from "./boot/banner";
import { composeServices, type Services } from "./boot/services";
import { runCli, registerServe } from "./cli";
import { APP_VERSION } from "./cli/help";
import "./cli/commands";
import { setSettingsStoreProvider } from "./cli/commands/builtin";
import { activeRuntime, type AppConfig, type ConfigRuntime } from "./config";
import { authWarnings } from "./http/auth";
import { RateLimiter } from "./http/rate-limit";
import { MAX_REQUEST_BODY_BYTES } from "./routes/speech.parse";
import { createLogger, type Logger } from "./logger";
import {
  createAssetManager, createEngine, startBackground,
  type AssetSource, type ClosableEngine, type Startup,
} from "./tts/service/bootstrap";
import { ServiceState } from "./tts/service/state";

/** How long in-flight streams may keep running after SIGINT/SIGTERM before connections are cut. */
export const SHUTDOWN_GRACE_MS = 30_000;
/** How long the banner waits for the first asset check so it shows a real asset state, not the initial "missing". */
const BANNER_ASSETS_WAIT_MS = 2_000;

export interface RunningServer {
  url: string;
  state: ServiceState;
  startup: Startup;
  services: Services;
  /** Stops accepting, lets in-flight streams finish (up to the grace period), then closes the engine. */
  stop(): Promise<void>;
}

export interface ServerDeps {
  logger?: Logger;
  assets?: AssetSource;
  makeEngine?: () => Promise<ClosableEngine>;
  limiter?: RateLimiter;
  /** Config runtime of this process; when given, DB settings are applied and auth follows config changes. */
  runtime?: ConfigRuntime;
  claim?: ClaimPort;
}

const displayHost = (h: string) => (h === "0.0.0.0" || h === "::" ? "localhost" : h);

/** Starts HTTP immediately; assets download and engine load continue in the background. */
export async function startServer(initial: AppConfig, deps: ServerDeps = {}): Promise<RunningServer> {
  const logger = deps.logger ?? createLogger({ level: initial.logLevel, format: initial.logFormat });
  const services = await composeServices(initial, { runtime: deps.runtime, logger, claim: deps.claim });
  const config = services.config;
  mkdirSync(config.assetsDir, { recursive: true });
  const assets = deps.assets ?? createAssetManager(config);
  const state = new ServiceState();
  const app = createApp({
    config, state, logger, limiter: deps.limiter,
    auth: services.auth, usage: services.usage, plugins: [authPlugin(services.holder)],
  });
  app.listen({ hostname: config.host, port: config.port, idleTimeout: config.idleTimeoutSec, maxRequestBodySize: MAX_REQUEST_BODY_BYTES });
  const bun = app.server ?? undefined;
  const url = `http://${displayHost(config.host)}:${bun?.port ?? config.port}`;

  const startup = startBackground({
    config, state, logger, assets,
    makeEngine: deps.makeEngine ?? (() => createEngine(config, assets.modelDir(), logger)),
  });
  logger.info(`nguomong ${APP_VERSION} listening`, { mode: config.nodeEnv, url, dataDir: config.dataDir, auth: config.ttsApiKeys.length ? "api-key" : "loopback-only" });
  for (const w of authWarnings(config)) logger.warn(w);
  void startup.done.then(() => logger.info("startup finished", { assets: state.assetsView().state, engine: state.engineState }));

  let stopping: Promise<void> | undefined;
  const stop = () =>
    (stopping ??= (async () => {
      logger.info("shutting down", { graceMs: SHUTDOWN_GRACE_MS });
      let timer: ReturnType<typeof setTimeout> | undefined;
      const cutoff = new Promise<"timeout">((r) => (timer = setTimeout(() => r("timeout"), SHUTDOWN_GRACE_MS)));
      // stop(false): no new connections, in-flight streams run to completion; after the grace period cut what is left.
      const outcome = await Promise.race([bun?.stop(false).then(() => "drained" as const), cutoff]);
      clearTimeout(timer);
      if (outcome === "timeout") await bun?.stop(true);
      try {
        await startup.stop();
      } finally {
        services.close(); // flushes buffered usage, then closes the DB
      }
      logger.info("stopped");
    })());
  return { url, state, startup, services, stop };
}

// `bun --hot` re-evaluates this module: stop the previous instance before starting a new one.
const hot = globalThis as { __nguomong?: { stop(): Promise<void>; off(): void } };

setSettingsStoreProvider(cliSettingsStore);

registerServe(async ({ config, io, color }) => {
  await hot.__nguomong?.stop();
  hot.__nguomong?.off();
  const runtime = activeRuntime();
  const running = await startServer(config, { runtime });
  await Promise.race([running.startup.done, new Promise((r) => setTimeout(r, BANNER_ASSETS_WAIT_MS).unref())]);
  io.err(startupBanner(running, { warnings: runtime?.warnings, color }));
  return new Promise<number>((resolve) => {
    const onSignal = () => {
      off();
      void running.stop().then(() => resolve(0));
    };
    const off = () => {
      process.off("SIGINT", onSignal);
      process.off("SIGTERM", onSignal);
    };
    process.on("SIGINT", onSignal);
    process.on("SIGTERM", onSignal);
    hot.__nguomong = { stop: running.stop, off };
  });
});

if (import.meta.main) process.exit(await runCli(process.argv.slice(2)));
