import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createMailer } from "./mailer";
import { createLogger } from "../logger";
import { resolveSecret, rotateSecret } from "./secret";

const dirs: string[] = [];
const tmp = () => {
  const d = mkdtempSync(join(tmpdir(), "ngm-secret-"));
  dirs.push(d);
  return d;
};
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

test("generates once, persists 0600 and stays stable", () => {
  const dir = tmp();
  const a = resolveSecret(undefined, dir);
  expect(a.length).toBeGreaterThanOrEqual(32);
  expect(statSync(join(dir, "secret.key")).mode & 0o777).toBe(0o600);
  expect(resolveSecret(undefined, dir)).toBe(a);
});

test("a configured secret wins and writes nothing", () => {
  const dir = tmp();
  const configured = "c".repeat(40);
  expect(resolveSecret(configured, dir)).toBe(configured);
  expect(() => statSync(join(dir, "secret.key"))).toThrow();
});

test("rotate replaces the secret, keeps 0600", () => {
  const dir = tmp();
  const a = resolveSecret(undefined, dir);
  const b = rotateSecret(dir);
  expect(b).not.toBe(a);
  expect(resolveSecret(undefined, dir)).toBe(b);
  expect(readFileSync(join(dir, "secret.key"), "utf8").trim()).toBe(b);
  expect(statSync(join(dir, "secret.key")).mode & 0o777).toBe(0o600);
});

test("a truncated secret file is refused, not silently replaced", () => {
  const dir = tmp();
  resolveSecret(undefined, dir);
  writeFileSync(join(dir, "secret.key"), "short");
  expect(() => resolveSecret(undefined, dir)).toThrow(/fewer than/);
});

test("SMTP mailer sends through the transport and swallows failures with a log", async () => {
  const lines: string[] = [];
  const logger = createLogger({ level: "info", format: "json", write: (l) => void lines.push(l) });
  const sent: unknown[] = [];
  let fail = false;
  const mailer = createMailer({ smtpHost: "smtp.example.com", smtpPort: 465, smtpUser: "u", smtpPass: "hunter2", smtpFrom: "app@example.com" }, logger, (opts) => {
    sent.push(opts);
    return { sendMail: async () => { if (fail) throw new Error("boom"); return {} as never; } };
  });
  expect(mailer.smtpConfigured).toBe(true);
  expect(sent[0]).toMatchObject({ host: "smtp.example.com", port: 465, secure: true });
  await mailer.send({ to: "a@example.com", subject: "s", kind: "reset-password", url: "http://x/y" });
  fail = true;
  await mailer.send({ to: "a@example.com", subject: "s", kind: "reset-password", url: "http://x/y" });
  expect(lines.join("\n")).toContain("failed to send email");
  expect(lines.join("\n")).not.toContain("hunter2");
});
