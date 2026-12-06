import { renderBanner } from "../cli/banner";
import { APP_NAME, APP_VERSION } from "../cli/help";
import { authWarnings } from "../http/auth";
import type { RunningServer } from "../main";

/** The startup banner for a running server (printed once by `serve`). */
export function startupBanner(running: Pick<RunningServer, "url" | "state" | "services">, opts: { warnings?: string[]; color?: boolean } = {}): string {
  const { config, runtime, dbPath } = running.services;
  const assets = running.state.assetsView();
  return renderBanner({
    name: APP_NAME,
    version: APP_VERSION,
    mode: config.nodeEnv,
    urls: [running.url],
    dataDir: config.dataDir,
    dbPath,
    sources: runtime?.sources,
    assets: assets.state,
    warnings: [...(opts.warnings ?? []), ...authWarnings(config)],
    color: opts.color,
  });
}
