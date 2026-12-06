// Compiles the single-file binary: `bun scripts/build.ts [outfile]` (default dist/nguomong).
// The `bun build --compile` CLI does not load bunfig's `[serve.static]` plugins, so the playground's
// Tailwind stylesheet would ship unprocessed; the JS API lets us pass the plugin explicitly.
import tailwind from "bun-plugin-tailwind";

const outfile = process.argv[2] ?? "dist/nguomong";

const result = await Bun.build({
  // The engine spawns `new Worker(new URL("./worker.ts", import.meta.url))`, so the worker is a second entry named worker.ts.
  entrypoints: ["src/server/main.ts", "src/server/tts/engine/worker.ts"],
  naming: { entry: "[name].[ext]" },
  // The binary must not read .env* from the cwd either: our own loader owns config precedence.
  compile: { outfile, autoloadDotenv: false },
  minify: true,
  plugins: [tailwind],
});

if (!result.success) {
  for (const log of result.logs) console.error(log);
  process.exit(1);
}
console.log(`built ${outfile}`);
