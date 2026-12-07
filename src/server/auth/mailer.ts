import nodemailer, { type Transporter } from "nodemailer";
import type { AppConfig } from "../config";
import type { Logger } from "../logger";

export type SmtpConfig = Pick<AppConfig, "smtpHost" | "smtpPort" | "smtpUser" | "smtpPass" | "smtpFrom">;

export interface MailMessage {
  to: string;
  subject: string;
  /** What the mail is for, shown in the log line when SMTP is absent. */
  kind: "verify-email" | "reset-password" | "account-approved";
  /** The one-time link; logged in full only when no SMTP transport exists (prompt.md §6). */
  url: string;
  userId?: string;
}

export interface Mailer {
  /** False when SMTP_HOST is unset: mails are logged instead of sent (the /dev notice reads this). */
  readonly smtpConfigured: boolean;
  /** Sends or logs the mail; never throws (a failed mail must not fail the auth request). */
  send(msg: MailMessage): Promise<void>;
}

const DEFAULT_SMTP_PORT = 587;
const SMTPS_PORT = 465;

export function createMailer(cfg: SmtpConfig, logger: Logger, createTransport: (o: object) => Pick<Transporter, "sendMail"> = nodemailer.createTransport): Mailer {
  if (!cfg.smtpHost) {
    return {
      smtpConfigured: false,
      send: async (m) => logger.info(`SMTP not configured: ${m.kind} email not sent, open this link instead`, { kind: m.kind, userId: m.userId, link: m.url }),
    };
  }
  const port = cfg.smtpPort ?? DEFAULT_SMTP_PORT;
  const from = cfg.smtpFrom ?? cfg.smtpUser ?? `no-reply@${cfg.smtpHost}`;
  const transport = createTransport({
    host: cfg.smtpHost, port, secure: port === SMTPS_PORT,
    auth: cfg.smtpUser ? { user: cfg.smtpUser, pass: cfg.smtpPass } : undefined,
  });
  return {
    smtpConfigured: true,
    async send(m) {
      try {
        await transport.sendMail({ from, to: m.to, subject: m.subject, text: `${m.subject}\n\n${m.url}\n` });
      } catch (e) {
        // Only codes: an SMTP error message can echo the recipient address.
        const { code, responseCode } = e as { code?: unknown; responseCode?: unknown };
        logger.error("failed to send email", { kind: m.kind, userId: m.userId, code, responseCode });
      }
    },
  };
}
