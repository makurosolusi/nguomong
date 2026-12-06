import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { memorySettingsStore } from "../config";
import { runCli, type Io } from ".";
import { setSettingsStoreProvider } from "./commands/builtin";

let dir: string;
beforeAll(() => void (dir = mkdtempSync(join(tmpdir(), "ngm-cli-"))));
afterAll(() => {
  setSettingsStoreProvider(undefined);
  rmSync(dir, { recursive: true, force: true });
});

function run(argv: string[], env: Record<string, string> = {}) {
  const out: string[] = [];
  const err: string[] = [];
  const io: Io = { out: (t) => void out.push(t), err: (t) => void err.push(t), isTTY: false };
  const ctx = { compiled: false, cwd: dir, execDir: dir, isTTY: false };
  return runCli(argv, env, io, ctx).then((code) => ({ code, out: out.join("\n"), err: err.join("\n") }));
}

describe("env files through the CLI", () => {
  test("-e applies and exit 78 names the file", async () => {
    writeFileSync(join(dir, "bad.env"), "PORT=abc");
    const r = await run(["env", "list", "-e", "bad.env"]);
    expect(r.code).toBe(78);
    expect(r.err).toContain('PORT="abc" from bad.env: expected integer 1-65535');
    writeFileSync(join(dir, "good.env"), "PORT=4321");
    const ok = await run(["env", "list", "-e", "good.env", "--json"]);
    const port = JSON.parse(ok.out).find((r: { key: string }) => r.key === "PORT");
    expect(port.value).toBe("4321");
    expect(port.source).toEqual({ kind: "envfile", detail: "good.env" });
  });

  test("help documents -e and --no-env-file", async () => {
    const r = await run(["--help"]);
    expect(r.out).toContain("--no-env-file");
    expect(r.out).toContain("-e, --env <path>");
    expect(r.out).toContain("OWNER_EMAIL");
  });
});

describe("config commands", () => {
  test("list masks secrets unless --reveal", async () => {
    const env = { SMTP_PASS: "hunter2" };
    const masked = await run(["config", "list"], env);
    expect(masked.code).toBe(0);
    expect(masked.out).toContain("SMTP_PASS");
    expect(masked.out).not.toContain("hunter2");
    expect((await run(["config", "list", "--reveal"], env)).out).toContain("hunter2");
    expect((await run(["config", "get", "smtp_pass"], env)).out).toBe("****");
    expect((await run(["config", "get", "SMTP_PASS", "--reveal"], env)).out).toBe("hunter2");
  });

  test("set, get, list and unset go through the injected store", async () => {
    const store = memorySettingsStore();
    setSettingsStoreProvider(() => store);
    expect((await run(["config", "set", "LOG_LEVEL", "debug"])).out).toContain("saved LOG_LEVEL");
    expect(await store.get("LOG_LEVEL")).toBe("debug");
    expect((await run(["config", "get", "LOG_LEVEL"])).out).toBe("debug");
    expect((await run(["config", "get", "LOG_LEVEL", "--json"])).out).toContain('"kind":"db"');
    expect((await run(["config", "unset", "LOG_LEVEL"])).out).toContain("removed");
    expect(await store.get("LOG_LEVEL")).toBeUndefined();
    expect((await run(["config", "get", "LOG_LEVEL"])).out).toBe("info");
  });

  test("set notes when the environment overrides the saved value", async () => {
    setSettingsStoreProvider(() => memorySettingsStore());
    const r = await run(["config", "set", "LOG_LEVEL", "warn"], { LOG_LEVEL: "error" });
    expect(r.out).toContain("ignored");
  });

  test("set refuses boot keys, bad values and unknown keys; secrets never echoed", async () => {
    setSettingsStoreProvider(() => memorySettingsStore());
    const boot = await run(["config", "set", "DATA_DIR", "/x"]);
    expect(boot.code).toBe(2);
    expect(boot.err).toContain("before the database opens");
    const bad = await run(["config", "set", "SMTP_PORT", "nope"]);
    expect(bad.code).toBe(2);
    expect(bad.err).toContain("expected integer 1-65535");
    const secret = await run(["config", "set", "BETTER_AUTH_SECRET", "short"]);
    expect(secret.err).not.toContain("short\"");
    const unknown = await run(["config", "get", "PROT"]);
    expect(unknown.code).toBe(2);
    expect(unknown.err).toContain("Did you mean PORT?");
  });

  test("set without a store fails clearly", async () => {
    setSettingsStoreProvider(undefined);
    const r = await run(["config", "set", "LOG_LEVEL", "debug"]);
    expect(r.code).toBe(1);
    expect(r.err).toContain("not available");
  });
});
