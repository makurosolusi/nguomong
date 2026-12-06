// Compiles the single-file binary: `bun scripts/build.ts [--target <os-arch>|all] [outfile]`.
// Without --target it builds for the host into dist/nguomong; with one it writes dist/nguomong-<os>-<arch>[.exe].
// The `bun build --compile` CLI does not load bunfig's `[serve.static]` plugins, so the playground's
// Tailwind stylesheet would ship unprocessed; the JS API lets us pass the plugin explicitly.
import tailwind from "bun-plugin-tailwind";
import pkg from "../package.json";

// D12: no android target. darwin-x64 is absent because onnxruntime-node 1.31.1 ships no macOS x64 addon or lib.
export const TARGETS = ["linux-x64", "linux-arm64", "darwin-arm64", "windows-x64"] as const;
type Target = (typeof TARGETS)[number];

export const outfileFor = (t: Target) => `dist/nguomong-${t}${t.startsWith("windows") ? ".exe" : ""}`;

async function build(target: Target | undefined, outfile: string): Promise<void> {
  const git = (...a: string[]) => {
    try {
      return Bun.spawnSync(["git", ...a]).stdout.toString().trim();
    } catch {
      return ""; // no git binary (Docker build stage) or not a checkout: the commit shows as "unknown"
    }
  };
  const dirty = git("status", "--porcelain") ? "-dirty" : "";
  const result = await Bun.build({
    // The engine spawns `new Worker(new URL("./worker.ts", import.meta.url))`, so the worker is a second entry named worker.ts.
    entrypoints: ["src/server/main.ts", "src/server/tts/engine/worker.ts"],
    naming: { entry: "[name].[ext]" },
    // The binary must not read .env* from the cwd either: our own loader owns config precedence.
    compile: { outfile, autoloadDotenv: false, ...(target && { target: `bun-${target}` as const }) },
    minify: true,
    plugins: [tailwind],
    define: {
      NGUOMONG_BUILD_COMMIT: JSON.stringify((git("rev-parse", "--short=12", "HEAD") || "unknown") + dirty),
      NGUOMONG_BUILD_DATE: JSON.stringify(new Date().toISOString()),
    },
  });
  if (!result.success) {
    for (const log of result.logs) console.error(log);
    throw new Error(`build failed for ${target ?? "host"} (${outfile})`);
  }
  console.log(`built ${outfile} (v${pkg.version})`);
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const i = args.indexOf("--target");
  const t = i >= 0 ? args.splice(i, 2)[1] : undefined;
  try {
    if (t === "all") for (const x of TARGETS) await build(x, outfileFor(x));
    else if (t) {
      if (!(TARGETS as readonly string[]).includes(t)) throw new Error(`unknown target "${t}"; use one of: ${TARGETS.join(", ")}, all`);
      await build(t as Target, args[0] ?? outfileFor(t as Target));
    } else await build(undefined, args[0] ?? "dist/nguomong");
  } catch (e) {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  }
}
