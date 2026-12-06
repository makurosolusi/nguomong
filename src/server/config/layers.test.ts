import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "../cli/args";
import {
  CONFIG_DEFS, ConfigError, ConfigRuntime, configDocsMarkdown, configFlagSpecs, envExample, formatValue, loadConfig, memorySettingsStore,
  parseEnvFile, type ConfigContext,
} from ".";

let dir: string;
const ctx = (): ConfigContext => ({ compiled: false, cwd: dir, execDir: dir, isTTY: false });
const write = (name: string, body: string) => writeFileSync(join(dir, name), body);
const load = (argv: string[], env: Record<string, string> = {}, settings?: Record<string, string>) => loadConfig(argv, env, ctx(), settings);
const clean = () => {
  for (const f of [".env", ".env.local", ".env.development", ".env.development.local", ".env.production", "a.env", "b.env"]) rmSync(join(dir, f), { force: true });
};

beforeAll(() => void (dir = mkdtempSync(join(tmpdir(), "ngm-cfg-"))));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("precedence matrix: each layer beats the next", () => {
  test("flag > env > -e file > auto file > db > default", () => {
    const settings = { PORT: "1006" };
    expect(load([], {}, settings).config.port).toBe(1006);
    expect(load([], {}, settings).sources.port).toEqual({ kind: "db", detail: "settings" });
    write(".env", "PORT=1005");
    expect(load([], {}, settings).config.port).toBe(1005);
    expect(load([], {}, settings).sources.port).toEqual({ kind: "autoenv", detail: ".env" });
    write("a.env", "PORT=1004");
    expect(load(["-e", "a.env"], {}, settings).sources.port).toEqual({ kind: "envfile", detail: "a.env" });
    expect(load(["-e", "a.env"], {}, settings).config.port).toBe(1004);
    expect(load(["-e", "a.env"], { PORT: "1003" }, settings).sources.port.kind).toBe("env");
    expect(load(["-e", "a.env", "-p", "1002"], { PORT: "1003" }, settings).sources.port).toEqual({ kind: "flag", detail: "--port" });
    expect(load(["-e", "a.env", "-p", "1002"], { PORT: "1003" }, settings).config.port).toBe(1002);
    clean();
  });

  test("without a db value the default applies", () => {
    expect(load([]).sources.port).toEqual({ kind: "default", detail: "default" });
  });
});

describe("env files", () => {
  test("-e is repeatable and a later file wins", () => {
    write("a.env", "PORT=2001\nHOST=a.test");
    write("b.env", "PORT=2002");
    const r = load(["-e", "a.env", "--env", "b.env"]);
    expect(r.config.port).toBe(2002);
    expect(r.config.host).toBe("a.test");
    expect(load(["-e", "b.env", "-e", "a.env"]).config.port).toBe(2001);
    clean();
  });

  test("a missing -e file is a config error; a missing auto file is not", () => {
    expect(() => load(["-e", "nope.env"])).toThrow("env file nope.env: not found");
    expect(load([]).config.port).toBe(3000);
  });

  test("auto order: .env < .env.local < .env.{mode} < .env.{mode}.local", () => {
    write(".env", "PORT=1\nHOST=h1\nLOG_LEVEL=warn\nTTS_WORKERS=2");
    write(".env.local", "PORT=2\nHOST=h2\nLOG_LEVEL=error");
    write(".env.development", "PORT=3\nHOST=h3");
    write(".env.development.local", "PORT=4");
    const c = load([]).config;
    expect([c.port, c.host, c.logLevel, c.ttsWorkers]).toEqual([4, "h3", "error", 2]);
    clean();
  });

  test("mode comes from flag > env > .env, and picks the mode files", () => {
    write(".env", "NODE_ENV=production");
    write(".env.production", "PORT=5001");
    write(".env.development", "PORT=5002");
    expect(load([]).config.port).toBe(5001);
    expect(load([], { NODE_ENV: "development" }).config.port).toBe(5002);
    expect(load(["--mode", "development"], { NODE_ENV: "production" }).config.port).toBe(5002);
    clean();
  });

  test("--no-env-file skips auto files but not -e files", () => {
    write(".env", "PORT=6001");
    write("a.env", "HOST=a.test");
    const r = load(["--no-env-file", "-e", "a.env"]);
    expect(r.config.port).toBe(3000);
    expect(r.config.host).toBe("a.test");
    clean();
  });

  test("an empty value in a file falls through to the next layer", () => {
    write(".env", "PORT=6002");
    write(".env.local", "PORT=");
    expect(load([]).config.port).toBe(6002);
    clean();
  });
});

describe("env file parser", () => {
  test("KEY=VALUE, export, comments, quotes, escapes, empty values", () => {
    const m = parseEnvFile(
      ['# comment', 'A=1', 'export B = two words # trailing', "C='lit #eral \\n'", 'D="line\\nbreak \\"q\\" \\\\"', 'E=', 'F="x" # c', "G=a=b", "", "H=\"multi", "line\""].join("\n"),
      "t.env",
    );
    expect(Object.fromEntries(m)).toEqual({ A: "1", B: "two words", C: "lit #eral \\n", D: 'line\nbreak "q" \\', E: "", F: "x", G: "a=b", H: "multi\nline" });
  });

  test("no interpolation", () => {
    expect(parseEnvFile("A=1\nB=${A}", "t.env").get("B")).toBe("${A}");
  });

  test("errors name file:line", () => {
    expect(() => parseEnvFile("A=1\nnonsense", "x.env")).toThrow("x.env:2: expected KEY=VALUE");
    expect(() => parseEnvFile("\n\n1BAD=x", "x.env")).toThrow("x.env:3: invalid variable name");
    expect(() => parseEnvFile("A=1\nB=\"open\nstill", "x.env")).toThrow("x.env:2: unterminated");
    expect(() => parseEnvFile('A="x" y', "x.env")).toThrow("x.env:1: unexpected text after the closing quote");
    expect(() => parseEnvFile("A=1\nB 2", "x.env")).toThrow(ConfigError);
  });

  test("a malformed auto file stops boot naming the file and line", () => {
    write(".env.local", "PORT=1\n???");
    expect(() => load([])).toThrow(".env.local:2:");
    clean();
  });
});

describe("validation messages and rules", () => {
  test("exit 78 names the env file", () => {
    write(".env.local", "PORT=abc");
    try {
      load([]);
      throw new Error("should have thrown");
    } catch (e) {
      expect((e as ConfigError).exitCode).toBe(78);
      expect((e as ConfigError).message).toBe('PORT="abc" from .env.local: expected integer 1-65535');
    }
    write("a.env", "PORT=abc");
    expect(() => load(["-e", "a.env"])).toThrow('PORT="abc" from a.env:');
    clean();
  });

  test("boot-scope keys ignore DB settings; runtime keys take them", () => {
    const c = load([], {}, { LOG_FORMAT: "pretty", NODE_ENV: "production", DB_PATH: "/x.db", LOG_LEVEL: "debug" });
    expect(c.config.logFormat).toBe("json");
    expect(c.config.nodeEnv).toBe("development");
    expect(c.config.dbPath).toBe(join(dir, "data", "app.db"));
    expect(c.config.logLevel).toBe("debug");
  });

  test("an invalid DB value is skipped with a warning, not fatal", () => {
    const r = load([], {}, { PORT: "abc" });
    expect(r.config.port).toBe(3000);
    expect(r.warnings[0]).toContain("PORT");
  });

  test("CLAIM_MODE=first-login: development only, never with TRUST_PROXY", () => {
    expect(load([], { CLAIM_MODE: "first-login" }).config.claimMode).toBe("first-login");
    expect(() => load([], { CLAIM_MODE: "first-login", NODE_ENV: "production" })).toThrow(/CLAIM_MODE="first-login" from env: .*NODE_ENV is "production"/);
    expect(() => load(["--claim-mode", "first-login", "--trust-proxy"])).toThrow(/from flag --claim-mode: .*TRUST_PROXY=true/);
    expect(load([], { CLAIM_MODE: "token", NODE_ENV: "production" }).config.claimMode).toBe("token");
  });

  test("Phase 2 keys parse", () => {
    const c = load(["--db", "x.db", "--owner-email", "a@b.co, c@d.co"], { DEFAULT_LOCALE: "id", SMTP_PORT: "587", DISABLE_SIGNUP: "true", BASE_URL: "https://x.test" }).config;
    expect(c.dbPath).toBe(join(dir, "x.db"));
    expect(c.ownerEmail).toEqual(["a@b.co", "c@d.co"]);
    expect([c.defaultLocale, c.smtpPort, c.disableSignup, c.corsOrigins, c.rateLimitEnabled]).toEqual(["id", 587, true, ["https://x.test"], true]);
    expect(() => load([], { DEFAULT_LOCALE: "fr" })).toThrow(ConfigError);
    expect(() => load([], { BETTER_AUTH_SECRET: "short" })).toThrow("BETTER_AUTH_SECRET=\"****\"");
  });
});

describe("masking and generated output", () => {
  test("secrets are masked unless revealed", () => {
    const def = CONFIG_DEFS.find((d) => d.env === "SMTP_PASS") as (typeof CONFIG_DEFS)[number];
    expect(formatValue(def, "hunter2")).toBe("****");
    expect(formatValue(def, "hunter2", true)).toBe("hunter2");
  });

  test("env example and docs list every key; secrets flagged; flags parse", () => {
    const ex = envExample();
    const docs = configDocsMarkdown();
    for (const d of CONFIG_DEFS) {
      expect(ex).toContain(`# ${d.env}=`);
      expect(docs).toContain(`\`${d.env}\``);
    }
    expect(CONFIG_DEFS.filter((d) => d.secret).map((d) => d.env).sort()).toEqual(
      ["BETTER_AUTH_SECRET", "GOOGLE_CLIENT_SECRET", "SETUP_ADMIN_PASSWORD", "SETUP_TOKEN", "SMTP_PASS", "TTS_API_KEYS"],
    );
    expect(parseArgs(["-e", "a", "-e", "b", "--no-env-file"], configFlagSpecs()).values).toEqual({ envFile: ["a", "b"], autoEnvFile: false });
  });
});

describe("ConfigRuntime", () => {
  test("withSettings applies the DB layer; reload reports changed keys and emits", async () => {
    const store = memorySettingsStore({ LOG_LEVEL: "debug" });
    const rt = new ConfigRuntime({ flags: {}, env: { TTS_WORKERS: "3" }, ctx: ctx() });
    expect(rt.config.logLevel).toBe("info");
    const boot = await rt.withSettings(store);
    expect(boot.changed).toEqual(["logLevel"]);
    expect(rt.sources.logLevel.kind).toBe("db");

    const seen: string[][] = [];
    rt.onChange((c) => seen.push(c.changed));
    await store.set("LOG_LEVEL", "warn");
    await store.set("PORT", "4100");
    await store.set("TTS_WORKERS", "9"); // env wins: no change
    const change = await rt.reload();
    expect(change.changed.sort()).toEqual(["logLevel", "port"]);
    expect(change.restartRequired).toEqual(["port"]);
    expect(seen).toHaveLength(1);
    expect(rt.config.ttsWorkers).toBe(3);

    expect((await rt.reload()).changed).toEqual([]);
    expect(seen).toHaveLength(1);
    await store.unset("PORT");
    expect((await rt.reload()).changed).toEqual(["port"]);
  });

  test("reload before withSettings is a programming error", async () => {
    await expect(new ConfigRuntime({ flags: {}, env: {}, ctx: ctx() }).reload()).rejects.toThrow("withSettings");
  });
});
