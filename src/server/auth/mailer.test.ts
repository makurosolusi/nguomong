import { expect, test } from "bun:test";
import { createLogger } from "../logger";
import { createMailer } from "./mailer";

test("a failed send logs only error codes, never the message (it can echo the recipient)", async () => {
  const lines: string[] = [];
  const logger = createLogger({ level: "info", format: "json", write: (l) => void lines.push(l) });
  const err = Object.assign(new Error("550 no such user secret-person@example.test"), { code: "EENVELOPE", responseCode: 550 });
  const mailer = createMailer({ smtpHost: "smtp.example.test" }, logger, () => ({ sendMail: async () => Promise.reject(err) }) as never);
  await mailer.send({ to: "secret-person@example.test", subject: "s", kind: "account-approved", url: "http://x.test/app", userId: "u1" });
  const out = lines.join("\n");
  expect(out).toContain("failed to send email");
  expect(out).toContain("EENVELOPE");
  expect(out).toContain("550");
  expect(out).not.toContain("secret-person");
});
