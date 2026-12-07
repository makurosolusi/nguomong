import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { verifyPassword } from "better-auth/crypto";
import { runCli, type Io } from "..";
import { openDb } from "../../db";
import { secretInput } from "./user";

let dir: string;
let stdin = "";
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "ngm-usercli-"));
  secretInput.readStdin = async () => stdin;
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

async function run(argv: string[], pw = "") {
  stdin = pw;
  const out: string[] = [];
  const err: string[] = [];
  const io: Io = { out: (t) => void out.push(t), err: (t) => void err.push(t), isTTY: false };
  const code = await runCli([...argv, "-d", dir], {}, io, { compiled: false, cwd: dir, execDir: dir, isTTY: false });
  return { code, out: out.join("\n"), err: err.join("\n") };
}

const query = <T>(sql: string): T[] => {
  const db = openDb(join(dir, "app.db"));
  try {
    return db.$client.query(sql).all() as T[];
  } finally {
    db.$client.close();
  }
};

test("create, list, set-role, ban, unban, delete: audited with method cli", async () => {
  expect((await run(["user", "create", "Boss@X.test", "--role", "super_admin", "--name", "Boss", "--password-stdin"], "longenough1")).code).toBe(0);
  expect((await run(["user", "create", "u@x.test", "--password-stdin"], "longenough1")).code).toBe(0);

  const list = JSON.parse((await run(["user", "list", "--json"])).out) as { email: string; role: string; banned: boolean }[];
  expect(list.map((u) => [u.email, u.role, u.banned])).toEqual([["boss@x.test", "super_admin", false], ["u@x.test", "user", false]]);

  expect((await run(["user", "set-role", "u@x.test", "admin"])).code).toBe(0);
  expect((await run(["user", "ban", "u@x.test", "--reason", "abuse", "--days", "2"])).code).toBe(0);
  expect(query<{ banned: number; ban_reason: string }>("SELECT banned, ban_reason FROM user WHERE email = 'u@x.test'")).toEqual([{ banned: 1, ban_reason: "abuse" }]);
  expect((await run(["user", "unban", "u@x.test"])).code).toBe(0);
  expect((await run(["user", "delete", "u@x.test", "--yes"])).code).toBe(0);
  expect(query("SELECT 1 FROM user WHERE email = 'u@x.test'")).toEqual([]);

  const audit = query<{ action: string; actor_user_id: string | null; data_json: string }>("SELECT action, actor_user_id, data_json FROM audit_log ORDER BY id");
  expect(audit.map((a) => a.action)).toEqual(["user.create", "user.create", "user.role_change", "user.ban", "user.unban", "user.delete"]);
  expect(audit.every((a) => a.actor_user_id === null && JSON.parse(a.data_json).method === "cli")).toBe(true);
});

test("create stores a verifiable credential; reset-password replaces it and revokes sessions", async () => {
  await run(["user", "create", "a@x.test", "--password-stdin"], "firstpassword");
  const hashOf = () => query<{ password: string }>("SELECT password FROM account WHERE provider_id = 'credential'")[0]?.password ?? "";
  expect(await verifyPassword({ hash: hashOf(), password: "firstpassword" })).toBe(true);

  const db = openDb(join(dir, "app.db"));
  db.$client.exec(`INSERT INTO session (id, expires_at, token, updated_at, user_id) SELECT 's', 9999999999999, 't', 1, id FROM user`);
  db.$client.close();

  expect((await run(["user", "reset-password", "a@x.test", "--password-stdin"], "secondpassword")).code).toBe(0);
  expect(await verifyPassword({ hash: hashOf(), password: "secondpassword" })).toBe(true);
  expect(await verifyPassword({ hash: hashOf(), password: "firstpassword" })).toBe(false);
  expect(query("SELECT 1 FROM session")).toEqual([]);
  expect(query<{ action: string }>("SELECT action FROM audit_log ORDER BY id").map((a) => a.action)).toEqual(["user.create", "user.password_reset"]);
});

test("the last super_admin cannot be demoted, banned or deleted from the CLI", async () => {
  await run(["user", "create", "boss@x.test", "--role", "super_admin", "--password-stdin"], "longenough1");
  for (const argv of [["user", "set-role", "boss@x.test", "admin"], ["user", "ban", "boss@x.test"], ["user", "delete", "boss@x.test", "--yes"]]) {
    const r = await run(argv);
    expect(r.code).toBe(1);
    expect(r.err).toContain("last super_admin");
  }
  expect(query<{ role: string }>("SELECT role FROM user")).toEqual([{ role: "super_admin" }]);

  await run(["user", "create", "two@x.test", "--role", "super_admin", "--password-stdin"], "longenough1");
  expect((await run(["user", "set-role", "boss@x.test", "user"])).code).toBe(0);
});

test("usage errors: bad role, short password, unknown user, delete without --yes, no password source", async () => {
  expect((await run(["user", "create", "a@x.test", "--role", "root", "--password-stdin"], "longenough1")).code).toBe(2);
  expect((await run(["user", "create", "a@x.test", "--password-stdin"], "short")).code).toBe(2);
  expect((await run(["user", "create", "a@x.test"])).code).toBe(2); // no terminal and no --password-stdin
  expect((await run(["user", "set-role", "a@x.test", "root"])).code).toBe(2);
  expect((await run(["user", "ban", "nobody@x.test", "--days", "0"])).code).toBe(2);
  const missing = await run(["user", "ban", "nobody@x.test"]);
  expect([missing.code, missing.err]).toEqual([1, expect.stringContaining("no user with email")]);
  await run(["user", "create", "a@x.test", "--password-stdin"], "longenough1");
  expect((await run(["user", "delete", "a@x.test"])).code).toBe(2);
  expect((await run(["user", "create", "a@x.test", "--password-stdin"], "longenough1")).code).toBe(1); // duplicate
});

test("user approve and user list --pending", async () => {
  await run(["user", "create", "w@x.test", "--password-stdin"], "longenough1");
  const db = openDb(join(dir, "app.db"));
  db.$client.exec("UPDATE user SET approval_status = 'pending' WHERE email = 'w@x.test'");
  db.$client.close();
  const pendingEmails = async () => (JSON.parse((await run(["user", "list", "--pending", "--json"])).out) as { email: string }[]).map((u) => u.email);
  expect(await pendingEmails()).toEqual(["w@x.test"]);
  expect((await run(["user", "approve", "w@x.test"])).code).toBe(0);
  expect(await pendingEmails()).toEqual([]);
  expect(query<{ action: string }>("SELECT action FROM audit_log WHERE action = 'user.approve'")).toHaveLength(1);
  expect((await run(["user", "approve", "w@x.test"])).out).toContain("already approved");
});
