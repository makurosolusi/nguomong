import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test } from "bun:test";
import { runCli, type Io } from "..";
import { createClaimPort } from "../../setup/claim.hooks";
import { claimWithPassword } from "../../setup/headless";
import { storedOwnerEmails } from "../../setup/instance.service";
import { AuthHolder } from "../../auth/auth.holder";
import { migrate, openDb } from "../../db";
import { logger } from "../../setup/setup.fixtures";
import "./setup";

const dirs: string[] = [];
afterEach(() => void dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

async function run(argv: string[], dir: string) {
  const out: string[] = [];
  const err: string[] = [];
  const io: Io = { out: (t) => void out.push(t), err: (t) => void err.push(t), isTTY: false };
  const code = await runCli([...argv, "-d", dir], {}, io, { compiled: false, cwd: dir, execDir: dir, isTTY: false });
  return { code, out: out.join("\n"), err: err.join("\n") };
}

const tmp = () => {
  const d = mkdtempSync(join(tmpdir(), "ngm-setupcli-"));
  dirs.push(d);
  return d;
};

test("setup-token prints token, link and file; --regenerate issues a new one", async () => {
  const dir = tmp();
  const first = JSON.parse((await run(["setup-token", "--json"], dir)).out);
  expect(first.url).toContain(`/setup?token=${first.token}`);
  expect(readFileSync(first.file, "utf8").trim()).toBe(first.token);
  expect(JSON.parse((await run(["setup-token", "--json"], dir)).out).token).toBe(first.token);
  expect(JSON.parse((await run(["setup-token", "--regenerate", "--json"], dir)).out).token).not.toBe(first.token);
});

test("claim --google pre-registers the owner email in the DB", async () => {
  const dir = tmp();
  const r = await run(["claim", "--google", "Me@Gmail.com"], dir);
  expect(r.code).toBe(0);
  const db = openDb(join(dir, "app.db"));
  expect(storedOwnerEmails(db)).toEqual(["Me@Gmail.com"]);
  db.$client.close();
  expect((await run(["setup-token"], dir)).err).toContain("owner_email mode");
});

test("claim needs exactly one of --email/--google and a valid address", async () => {
  const dir = tmp();
  expect((await run(["claim"], dir)).code).toBe(2);
  expect((await run(["claim", "--google", "not-an-email"], dir)).code).toBe(2);
});

test("after the claim: setup-token exits 1 'Instance already claimed', --regenerate and claim are refused, token file is gone", async () => {
  const dir = tmp();
  const { file } = JSON.parse((await run(["setup-token", "--json"], dir)).out);
  const db = openDb(join(dir, "app.db"));
  migrate(db);
  const config = { claimMode: "auto" as const, nodeEnv: "production" as const, trustProxy: false, ownerEmail: [], dataDir: dir };
  const claim = createClaimPort({ db, config: () => config, logger });
  const holder = new AuthHolder({ baseUrl: "http://localhost:3000", trustedOrigins: [], disableSignup: false, rateLimitEnabled: false }, { db, logger, secret: "x".repeat(40), claim });
  await claimWithPassword(holder, claim, { email: "a@example.com", name: "A", password: "correct horse battery", init: { method: "cli", cookieValid: false } });
  db.$client.close();
  expect(existsSync(file)).toBe(false);

  for (const argv of [["setup-token"], ["setup-token", "--regenerate"], ["claim", "--google", "b@example.com"], ["claim", "--email", "b@example.com"]]) {
    const r = await run(argv, dir);
    expect(r.code).toBe(1);
    expect(r.err).toContain("Instance already claimed");
  }
});
