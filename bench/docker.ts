// Low-resource box test: linux-arm64 binary in debian:bookworm-slim with --cpus=2 and --memory=1g|2g.
// Usage: bun bench/docker.ts [build|run] ; needs a working `docker` (OrbStack: `orb start`). Not runnable without Docker.
// The binary is built into dist/bench-linux-arm64 (dist/ is git-ignored).
import { cpSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { f, paragraph, prepareDataDir, ROOT, speak, TEXTS, sleep } from "./harness";

const BUILD = join(ROOT, "dist/bench-linux-arm64");
const IMAGE = "debian:bookworm-slim";
const PORT = Number(process.env.BENCH_DOCKER_PORT ?? 39000);
const NAME = "nguomong-bench";

async function build() {
  mkdirSync(BUILD, { recursive: true });
  const r = await Bun.$`bun build --compile --minify --target=bun-linux-arm64 --entry-naming '[name].[ext]' src/server/main.ts src/server/tts/engine/worker.ts --outfile ${BUILD}/nguomong`.cwd(ROOT).nothrow();
  if (r.exitCode !== 0) throw new Error("linux-arm64 build failed");
}

async function run(memory: string) {
  const data = await prepareDataDir();
  const nodeBin = join(ROOT, "node_modules/onnxruntime-node/bin");
  const napi = (await Array.fromAsync(new Bun.Glob("napi-v*/linux/arm64").scan({ cwd: nodeBin })))[0];
  if (!napi) throw new Error("linux/arm64 onnxruntime-node runtime not found");
  cpSync(join(nodeBin, napi), join(data, "assets/runtime"), { recursive: true });
  await Bun.$`docker rm -f ${NAME}`.quiet().nothrow();
  await Bun.$`docker run -d --name ${NAME} --cpus=2 --memory=${memory} --memory-swap=${memory} -p ${PORT}:3000 -v ${data}:/data -v ${BUILD}:/app:ro -e DATA_DIR=/data -e ASSETS_AUTO_DOWNLOAD=false -e TTS_WORKERS=1 -e TTS_THREADS=2 ${IMAGE} /app/nguomong serve`.quiet();
  const url = `http://127.0.0.1:${PORT}`;
  try {
    for (let i = 0; i < 300 && !(await fetch(`${url}/api/ready`).then((r) => r.ok, () => false)); i++) await sleep(1000);
    console.log(`\n### ${memory}`);
    for (const [name, text] of [["2 sentences", TEXTS.two], ["4096 chars", paragraph()]] as const) {
      const s = await speak(url, text, { steps: 8 });
      const mem = (await Bun.$`docker stats --no-stream --format {{.MemUsage}} ${NAME}`.text()).trim();
      console.log(`${name}: status ${s.status} TTFA ${f(s.ttfa / 1000)} s total ${f(s.total / 1000)} s RTF ${f(s.rtf)} mem ${mem}`);
    }
    const oom = (await Bun.$`docker inspect -f {{.State.OOMKilled}} ${NAME}`.text()).trim();
    console.log(`OOMKilled: ${oom}`);
  } finally {
    await Bun.$`docker rm -f ${NAME}`.quiet().nothrow();
    await Bun.$`rm -rf ${data}`.quiet().nothrow();
  }
}

const mode = process.argv[2] ?? "run";
if (mode === "build" || !existsSync(join(BUILD, "nguomong"))) await build();
if (mode === "run") for (const m of ["1g", "2g"]) await run(m);
