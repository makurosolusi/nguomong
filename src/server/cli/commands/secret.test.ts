import { afterEach, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runCli, type Io } from "..";
import { resolveSecret } from "../../auth/secret";
import { migrate, openDb } from "../../db";
import { listAudit } from "../../audit";
import "./secret";

const dirs: string[] = [];
afterEach(() => void dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

async function run(args: string[], dir: string, env: Record<string, string> = {}) {
  const err: string[] = [];
  const out: string[] = [];
  const io: Io = { out: (t) => void out.push(t), err: (t) => void err.push(t), isTTY: false };
  const code = await runCli(["secret", "rotate", ...args, "-d", dir], env, io, { compiled: false, cwd: dir, execDir: dir, isTTY: false });
  return { code, out: out.join("\n"), err: err.join("\n") };
}
const tmp = () => {
  const d = mkdtempSync(join(tmpdir(), "ngm-secret-"));
  dirs.push(d);
  return d;
};

test("without a terminal and without --yes it exits 2 and leaves the secret alone", async () => {
  const dir = tmp();
  const before = resolveSecret(undefined, dir);
  const r = await run([], dir);
  expect(r.code).toBe(2);
  expect(r.err).toContain("--yes");
  expect(readFileSync(join(dir, "secret.key"), "utf8").trim()).toBe(before);
});

test("--yes rotates the secret file and writes an audit row", async () => {
  const dir = tmp();
  const before = resolveSecret(undefined, dir);
  const r = await run(["--yes"], dir);
  expect(r.code).toBe(0);
  expect(r.out).toContain("Restart");
  expect(readFileSync(join(dir, "secret.key"), "utf8").trim()).not.toBe(before);
  const db = openDb(join(dir, "app.db"));
  migrate(db);
  expect(listAudit(db).items[0]).toMatchObject({ action: "secret.rotate" });
  db.$client.close();
});

test("refuses when BETTER_AUTH_SECRET is configured", async () => {
  const dir = tmp();
  const r = await run(["--yes"], dir, { BETTER_AUTH_SECRET: "x".repeat(40) });
  expect(r.code).toBe(2);
  expect(r.err).toContain("BETTER_AUTH_SECRET");
  expect(existsSync(join(dir, "secret.key"))).toBe(false);
});
