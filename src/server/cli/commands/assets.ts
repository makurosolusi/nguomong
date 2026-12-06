import type { AssetProgress, AssetStatus } from "../../assets";
import { createAssetManager } from "../../tts/service/bootstrap";
import { CliError, registerHandler, type CommandContext } from "../registry";

const EXIT_UNAVAILABLE = 69; // sysexits EX_UNAVAILABLE: network/download failure
const BAR_WIDTH = 24;
const mb = (n: number) => (n / 1_048_576).toFixed(1);

function report(status: AssetStatus, { json, io }: CommandContext): void {
  if (json) return io.out(JSON.stringify(status, null, 2));
  const w = Math.max(...status.files.map((f) => f.path.length));
  for (const f of status.files) io.out(`${f.state.padEnd(11)} ${`${mb(f.size)} MB`.padStart(10)}  ${f.path.padEnd(w)}`);
  const ready = status.files.filter((f) => f.state === "ready").length;
  io.out(`${ready}/${status.files.length} files ready${status.ready ? "" : " (run 'assets pull' or 'assets import <dir>')"}`);
}

/** One-line progress bar on a TTY; silent otherwise (and with --json/--quiet). `size` = bytes still to fetch. */
function progressPrinter(ctx: CommandContext, size: number): { onProgress?: (p: AssetProgress) => void; end(): void } {
  if (!ctx.io.isTTY || ctx.json || ctx.quiet) return { end() {} };
  const files = new Map<string, AssetProgress>();
  return {
    onProgress(p) {
      files.set(p.path, p);
      const all = [...files.values()];
      const done = all.reduce((n, f) => n + f.bytesDone, 0);
      const speed = all.reduce((n, f) => n + (f.bytesDone < f.size ? f.bytesPerSec : 0), 0);
      const frac = size ? Math.min(1, done / size) : 0;
      const bar = "#".repeat(Math.round(frac * BAR_WIDTH)).padEnd(BAR_WIDTH, ".");
      process.stderr.write(`\r[${bar}] ${(frac * 100).toFixed(0).padStart(3)}%  ${mb(done)}/${mb(size)} MB  ${mb(speed)} MB/s `);
    },
    end: () => void process.stderr.write("\n"),
  };
}

registerHandler(["assets", "status"], async (ctx) => report(await createAssetManager(ctx.config).check(), ctx));

registerHandler(["assets", "verify"], async (ctx) => {
  const status = await createAssetManager(ctx.config).verify();
  report(status, ctx);
  return status.ready ? 0 : 1;
});

registerHandler(["assets", "import"], async (ctx) => {
  const status = await createAssetManager(ctx.config).importFrom(ctx.args[0] as string);
  report(status, ctx);
  return status.ready ? 0 : 1;
});

registerHandler(["assets", "pull"], async (ctx) => {
  const manager = createAssetManager(ctx.config);
  const todo = (await manager.check()).files.filter((f) => f.state !== "ready").reduce((n, f) => n + f.size, 0);
  const bar = progressPrinter(ctx, todo);
  try {
    const status = await manager.pull(bar.onProgress);
    bar.end();
    report(status, ctx);
    return status.ready ? 0 : 1;
  } catch (cause) {
    bar.end();
    throw new CliError(`asset download failed: ${cause instanceof Error ? cause.message : String(cause)}`, EXIT_UNAVAILABLE);
  }
});
