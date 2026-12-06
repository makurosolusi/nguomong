import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runCli, type Io } from "..";
import "./doctor";

type Report = { ok: boolean; checks: { id: string; status: string; detail: string }[] };

/** A currently free port (the doctor probe must not collide with the real server on 3000). */
function freePort(): number {
  const s = Bun.listen({ hostname: "127.0.0.1", port: 0, socket: { data() {} } });
  const p = s.port;
  s.stop(true);
  return p;
}

let dir: string;
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), "doctor-"))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

async function doctor(args: string[], env: Record<string, string> = {}) {
  const out: string[] = [];
  const io: Io = { out: (t) => void out.push(t), err: () => {}, isTTY: false };
  const ctx = { compiled: false, cwd: dir, execDir: "/opt", isTTY: false };
  const code = await runCli(["doctor", ...args], { DATA_DIR: dir, ASSETS_DIR: join(dir, "assets"), PORT: String(freePort()), ...env }, io, ctx);
  return { code, out: out.join("\n") };
}

describe("doctor", () => {
  test("--json is valid JSON with one entry per check", async () => {
    const r = await doctor(["--json"]);
    const report = JSON.parse(r.out) as Report;
    expect(report.checks.map((c) => c.id)).toEqual(["data-dir", "database", "port", "config", "assets", "runtime", "oauth", "smtp", "base-url"]);
    for (const c of report.checks) expect(["ok", "warn", "fail"]).toContain(c.status);
    expect(report.checks.find((c) => c.id === "data-dir")?.status).not.toBe("fail");
    expect(report.checks.find((c) => c.id === "base-url")?.detail).toContain("skipped");
    expect(r.code).toBe(report.ok ? 0 : 1);
  });

  test("a busy port fails and exits 69", async () => {
    const holder = Bun.listen({ hostname: "127.0.0.1", port: 0, socket: { data() {} } });
    try {
      const r = await doctor(["--json"], { HOST: "127.0.0.1", PORT: String(holder.port) });
      const port = (JSON.parse(r.out) as Report).checks.find((c) => c.id === "port");
      expect(port?.status).toBe("fail");
      expect(port?.detail).toContain("already in use");
      expect(r.code).toBe(69);
    } finally {
      holder.stop(true);
    }
  });

  test("half-configured Google OAuth fails with a hint; text output shows it", async () => {
    const r = await doctor([], { GOOGLE_CLIENT_ID: "abc" });
    expect(r.out).toMatch(/FAIL\s+oauth\s+GOOGLE_CLIENT_SECRET is missing/);
    expect(r.out).toContain("set both or neither");
    expect(r.code).toBe(1);
  });

  test("an unreachable BASE_URL only warns", async () => {
    const r = await doctor(["--json"], { BASE_URL: "http://127.0.0.1:1" });
    expect((JSON.parse(r.out) as Report).checks.find((x) => x.id === "base-url")?.status).toBe("warn");
  });
});
