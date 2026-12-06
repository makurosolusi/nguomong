import { CONFIG_DEFS, envExample, formatValue } from "../../config";
import { APP_NAME, APP_VERSION } from "../help";
import { registerHandler, type CommandContext, type Io } from "../registry";

const DEFAULT_CTX = { compiled: false, cwd: ".", execDir: ".", isTTY: false };

function envList({ config, sources, json, io }: CommandContext): void {
  const rows = CONFIG_DEFS.map((d) => ({
    key: d.env,
    value: formatValue(d, config[d.key]),
    source: sources[d.key],
    default: d.defaultHint ?? formatValue(d, d.default(DEFAULT_CTX, {})),
    secret: d.secret,
    restartRequired: d.restartRequired,
  }));
  if (json) return io.out(JSON.stringify(rows, null, 2));
  const w = Math.max(...rows.map((r) => r.key.length));
  const v = Math.max(...rows.map((r) => r.value.length));
  for (const r of rows) io.out(`${r.key.padEnd(w)}  ${r.value.padEnd(v)}  ${r.source.padEnd(7)}  default: ${r.default}`);
}

export function printVersion(json: boolean, io: Io): void {
  if (!json) return io.out(`${APP_NAME} ${APP_VERSION}`);
  io.out(JSON.stringify({ name: APP_NAME, version: APP_VERSION, bun: Bun.version, platform: process.platform, arch: process.arch }));
}

registerHandler(["env", "list"], envList);
registerHandler(["env", "example"], ({ io }) => io.out(envExample().trimEnd()));
