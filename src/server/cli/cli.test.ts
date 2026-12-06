import { describe, expect, test } from "bun:test";
import { CliError, registerHandler, registerServe, runCli, type Io } from ".";
import { COMMANDS } from "./registry";

function run(argv: string[], env: Record<string, string> = {}) {
  const out: string[] = [];
  const err: string[] = [];
  const io: Io = { out: (t) => void out.push(t), err: (t) => void err.push(t), isTTY: false };
  const ctx = { compiled: false, cwd: "/work", execDir: "/opt", isTTY: false };
  return runCli(argv, env, io, ctx).then((code) => ({ code, out: out.join("\n"), err: err.join("\n") }));
}

describe("help and version", () => {
  test("root help lists every command and config key", async () => {
    const r = await run(["--help"]);
    expect(r.code).toBe(0);
    for (const c of COMMANDS) expect(r.out).toContain(c.path.join(" "));
    expect(r.out).toContain("PORT");
    expect(r.out).toContain("Examples:");
  });

  test("every command supports -h", async () => {
    for (const c of COMMANDS) {
      const r = await run([...c.path, "-h"]);
      expect(r.code).toBe(0);
      expect(r.out).toContain("Usage:");
    }
  });

  test("-v and --version --json", async () => {
    expect((await run(["-v"])).out).toMatch(/^nguomong \d+\.\d+\.\d+$/);
    const j = JSON.parse((await run(["--version", "--json"])).out);
    expect(j).toMatchObject({ name: "nguomong", platform: process.platform });
    expect(typeof j.bun).toBe("string");
  });

  test("version command survives a broken config", async () => {
    expect((await run(["version"], { PORT: "abc" })).code).toBe(0);
  });
});

describe("dispatch and exit codes", () => {
  test("unknown command suggests, exit 2", async () => {
    const r = await run(["sevre"]);
    expect(r.code).toBe(2);
    expect(r.err).toContain('Did you mean "serve"?');
  });

  test("unknown flag exits 2 with suggestion", async () => {
    const r = await run(["--prt", "1"]);
    expect(r.code).toBe(2);
    expect(r.err).toContain("Did you mean --port?");
  });

  test("group without subcommand prints help, exit 2", async () => {
    const r = await run(["assets"]);
    expect(r.code).toBe(2);
    expect(r.out).toContain("assets pull");
  });

  test("wrong argument count and foreign flags exit 2", async () => {
    expect((await run(["assets", "import"])).code).toBe(2);
    expect((await run(["env", "list", "--voice", "F1"])).code).toBe(2);
  });

  test("config error exits 78 before running the handler", async () => {
    expect((await run(["env", "list"], { PORT: "abc" })).code).toBe(78);
  });

  test("missing handler is a plain error", async () => {
    expect((await run(["assets", "verify"])).code).toBe(1);
  });

  test("serve is the default command and gets resolved config", async () => {
    let seen: unknown;
    registerServe((c) => {
      seen = c.config.port;
    });
    expect((await run(["-p", "9001"])).code).toBe(0);
    expect(seen).toBe(9001);
  });

  test("handler gets args/flags; CliError sets exit code", async () => {
    registerHandler(["assets", "pull"], () => {
      throw new CliError("network down", 69);
    });
    const r = await run(["assets", "pull"]);
    expect(r.code).toBe(69);
    expect(r.err).toContain("network down");
    registerHandler(["tts", "say"], (c) => (c.args[0] === "hi" && c.flags.voice === "F1" && c.flags.out === "a.wav" ? 0 : 3));
    expect((await run(["tts", "say", "hi", "--voice=F1", "-o", "a.wav"])).code).toBe(0);
  });

  test("tts say accepts --steps; --tts-steps stays a global config flag", async () => {
    let steps: unknown;
    let defaultSteps: unknown;
    registerHandler(["tts", "say"], (c) => {
      steps = c.flags.steps;
      defaultSteps = c.config.ttsDefaultSteps;
    });
    expect((await run(["tts", "say", "hi", "--steps", "4"])).code).toBe(0);
    expect(steps).toBe("4");
    expect((await run(["tts", "say", "hi", "--tts-steps", "6"])).code).toBe(0);
    expect(steps).toBeUndefined();
    expect(defaultSteps).toBe(6);
  });
});

describe("env commands", () => {
  test("env list --json masks secrets and reports sources", async () => {
    const r = await run(["env", "list", "--json", "-p", "81"], { TTS_API_KEYS: "sk-live-abcd1234" });
    expect(r.out).not.toContain("abcd1234");
    const rows = JSON.parse(r.out) as { key: string; value: string; source: unknown }[];
    expect(rows.find((x) => x.key === "TTS_API_KEYS")).toMatchObject({ value: "****", source: { kind: "env", detail: "env" } });
    expect(rows.find((x) => x.key === "PORT")).toMatchObject({ value: "81", source: { kind: "flag", detail: "--port" } });
  });

  test("env example prints every key", async () => {
    const r = await run(["env", "example"]);
    for (const k of ["PORT", "HOST", "DATA_DIR", "TTS_API_KEYS", "TTS_VOICE_ALIASES", "TRUST_PROXY"]) expect(r.out).toContain(`# ${k}=`);
  });
});
