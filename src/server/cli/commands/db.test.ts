import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runCli, type Io } from "..";
import "./db";

const dirs: string[] = [];
afterEach(() => void dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

async function run(argv: string[], dir: string) {
  const out: string[] = [];
  const err: string[] = [];
  const io: Io = { out: (t) => void out.push(t), err: (t) => void err.push(t), isTTY: false };
  const code = await runCli([...argv, "-d", dir], {}, io, { compiled: false, cwd: dir, execDir: dir, isTTY: false });
  return { code, out: out.join("\n"), err: err.join("\n") };
}

test("migrate status/up, db backup and restore through the CLI", async () => {
  const dir = mkdtempSync(join(tmpdir(), "ngm-dbcli-"));
  dirs.push(dir);

  const before = JSON.parse((await run(["migrate", "status", "--json"], dir)).out);
  expect(before.applied).toBe(0);
  expect(before.pending.length).toBe(before.total);

  expect((await run(["migrate", "up"], dir)).code).toBe(0);
  const after = JSON.parse((await run(["migrate", "--json"], dir)).out);
  expect(after.pending).toEqual([]);

  const bak = join(dir, "x.db");
  expect((await run(["db", "backup", bak], dir)).code).toBe(0);

  const noYes = await run(["db", "restore", bak], dir);
  expect(noYes.code).toBe(2);
  expect(noYes.err).toContain("--yes");
  expect((await run(["db", "restore", bak, "--yes"], dir)).code).toBe(0);

  expect((await run(["migrate", "bogus"], dir)).code).toBe(2);
});
