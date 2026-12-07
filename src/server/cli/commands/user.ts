import { isRole, ROLES, type Role } from "../../../shared/roles";
import { MIN_PASSWORD_LENGTH, type AdminUser } from "../../../shared/admin.schema";
import { PAGE_LIMIT_MAX } from "../../../shared/page.schema";
import { migrate, openDb, type AppDb } from "../../db";
import { approveUser, banUser, createUser, deleteUser, findUserByEmail, setUserPassword, setUserRole, unbanUser, type Actor } from "../../guards";
import { createMailer } from "../../auth/mailer";
import { createLogger } from "../../logger";
import { listUsers } from "../../guards/admin.queries";
import { ApiError } from "../../http/errors";
import type { FlagSpec } from "../args";
import { confirm, password, readStdinSecret } from "../prompt";
import { addCommand, CliError, type CommandContext } from "../registry";

const EXIT_USAGE = 2;
const CLI_ACTOR: Actor = { userId: null, method: "cli" };
const EMAIL_USAGE = "<email>";

const yesFlag: FlagSpec = { name: "yes", long: "yes", short: "y", type: "bool" };
const stdinFlag: FlagSpec = { name: "passwordStdin", long: "password-stdin", type: "bool" };
const stdinHelp = "--password-stdin  Read the password from stdin (no prompt)";

/** Opens the migrated database for one command; the CLI works on the file directly so it still works when nobody can log in. */
async function withDb<T>(ctx: CommandContext, fn: (db: AppDb) => T | Promise<T>): Promise<T> {
  const db = openDb(ctx.config.dbPath);
  try {
    migrate(db);
    return await fn(db);
  } catch (e) {
    if (e instanceof ApiError) throw new CliError(e.message, 1);
    throw e;
  } finally {
    db.$client.close();
  }
}

function requireUser(db: AppDb, email: string) {
  const u = findUserByEmail(db, email);
  if (!u) throw new CliError(`no user with email ${email}`, 1);
  return u;
}

async function readPassword(ctx: CommandContext, message: string): Promise<string> {
  const value = ctx.flags.passwordStdin === true ? await secretInput.readStdin() : await password(message, { isTTY: ctx.io.isTTY });
  if (value.length < MIN_PASSWORD_LENGTH) throw new CliError(`password must be at least ${MIN_PASSWORD_LENGTH} characters`, EXIT_USAGE);
  return value;
}

/** Test seam: where `--password-stdin` reads from. */
export const secretInput = { readStdin: (): Promise<string> => readStdinSecret() };

const say = (ctx: CommandContext, human: string, data: Record<string, unknown>) => ctx.io.out(ctx.json ? JSON.stringify(data) : human);

addCommand({
  path: ["user", "list"], summary: "List accounts", flags: [{ name: "pending", long: "pending", type: "bool" }],
  flagHelp: ["--pending  Only accounts waiting for approval"], examples: ["nguomong user list --json", "nguomong user list --pending"],
}, (ctx) =>
  withDb(ctx, (db) => {
    const users: AdminUser[] = [];
    for (let offset = 0; ; offset += PAGE_LIMIT_MAX) {
      const page = listUsers(db, { limit: PAGE_LIMIT_MAX, offset, sort: "createdAt", order: "asc", approval: ctx.flags.pending === true ? "pending" : undefined });
      users.push(...page.items);
      if (offset + PAGE_LIMIT_MAX >= page.total) break;
    }
    if (ctx.json) return void ctx.io.out(JSON.stringify(users.map(({ id, email, name, role, banned, approvalStatus }) => ({ id, email, name, role, banned, approvalStatus }))));
    for (const u of users) ctx.io.out(`${u.email}\t${u.role}${u.approvalStatus === "pending" ? "\tpending" : ""}${u.banned ? "\tbanned" : ""}\t${u.name}`);
  }),
);

addCommand(
  {
    path: ["user", "create"], summary: "Create a verified account", usage: EMAIL_USAGE, minArgs: 1, maxArgs: 1,
    flags: [{ name: "name", long: "name", type: "string" }, { name: "role", long: "role", type: "string" }, stdinFlag],
    flagHelp: ["--name <name>  Display name (default: the part before @)", `--role <role>  ${ROLES.join(" | ")} (default: user)`, stdinHelp],
    examples: ["printf '%s' \"$PW\" | nguomong user create me@x.com --role super_admin --password-stdin"],
  },
  async (ctx) => {
    const email = (ctx.args[0] as string).toLowerCase();
    const role = typeof ctx.flags.role === "string" ? ctx.flags.role : "user";
    if (!isRole(role)) throw new CliError(`unknown role "${role}" (expected ${ROLES.join(", ")})`, EXIT_USAGE);
    const name = typeof ctx.flags.name === "string" ? ctx.flags.name : (email.split("@")[0] ?? email);
    const pw = await readPassword(ctx, `Password for ${email}`);
    const created = await withDb(ctx, (db) => createUser(db, CLI_ACTOR, { email, name, password: pw, role }));
    say(ctx, `created ${created.email} (${created.role})`, created);
  },
);

addCommand(
  { path: ["user", "delete"], summary: "Delete an account (never the last super_admin)", usage: EMAIL_USAGE, minArgs: 1, maxArgs: 1, flags: [yesFlag], flagHelp: ["-y, --yes  Skip the confirmation prompt"], examples: ["nguomong user delete old@x.com --yes"] },
  (ctx) =>
    withDb(ctx, (db) => {
      const u = requireUser(db, ctx.args[0] as string);
      if (!confirm(`Delete ${u.email} and all their API keys?`, { yes: ctx.flags.yes === true, isTTY: ctx.io.isTTY })) throw new CliError("aborted", 1);
      deleteUser(db, CLI_ACTOR, u.id);
      say(ctx, `deleted ${u.email}`, { deleted: u.email });
    }),
);

addCommand(
  {
    path: ["user", "reset-password"], summary: "Set a new password and sign the user out everywhere (recovery path)", usage: EMAIL_USAGE, minArgs: 1, maxArgs: 1,
    flags: [stdinFlag], flagHelp: [stdinHelp], examples: ["nguomong user reset-password me@x.com"],
  },
  async (ctx) => {
    const email = (ctx.args[0] as string).toLowerCase();
    const pw = await readPassword(ctx, `New password for ${email}`);
    await withDb(ctx, (db) => setUserPassword(db, CLI_ACTOR, requireUser(db, email).id, pw));
    say(ctx, `password reset for ${email}`, { reset: email });
  },
);

addCommand(
  { path: ["user", "set-role"], summary: "Change a role (the last super_admin cannot be demoted)", usage: "<email> <role>", minArgs: 2, maxArgs: 2, examples: ["nguomong user set-role me@x.com super_admin"] },
  (ctx) => {
    const role = ctx.args[1] as string;
    if (!isRole(role)) throw new CliError(`unknown role "${role}" (expected ${ROLES.join(", ")})`, EXIT_USAGE);
    return withDb(ctx, (db) => {
      const u = requireUser(db, ctx.args[0] as string);
      setUserRole(db, CLI_ACTOR, u.id, role as Role);
      say(ctx, `${u.email} is now ${role}`, { email: u.email, role });
    });
  },
);

addCommand(
  {
    path: ["user", "ban"], summary: "Ban an account and end its sessions", usage: EMAIL_USAGE, minArgs: 1, maxArgs: 1,
    flags: [{ name: "reason", long: "reason", type: "string" }, { name: "days", long: "days", type: "string" }],
    flagHelp: ["--reason <text>  Shown to admins", "--days <n>       Ban for n days (default: until unbanned)"], examples: ["nguomong user ban spam@x.com --reason abuse --days 30"],
  },
  (ctx) => {
    const days = typeof ctx.flags.days === "string" ? Number(ctx.flags.days) : undefined;
    if (days !== undefined && !(Number.isInteger(days) && days >= 1)) throw new CliError("--days expects a positive whole number", EXIT_USAGE);
    return withDb(ctx, (db) => {
      const u = requireUser(db, ctx.args[0] as string);
      banUser(db, CLI_ACTOR, u.id, { reason: typeof ctx.flags.reason === "string" ? ctx.flags.reason : undefined, expiresInDays: days });
      say(ctx, `banned ${u.email}`, { banned: u.email });
    });
  },
);

addCommand({ path: ["user", "unban"], summary: "Lift a ban", usage: EMAIL_USAGE, minArgs: 1, maxArgs: 1, examples: ["nguomong user unban a@x.com"] }, (ctx) =>
  withDb(ctx, (db) => {
    const u = requireUser(db, ctx.args[0] as string);
    unbanUser(db, CLI_ACTOR, u.id);
    say(ctx, `unbanned ${u.email}`, { unbanned: u.email });
  }),
);

addCommand({ path: ["user", "approve"], summary: "Approve a pending account (emails the user when SMTP and BASE_URL are set)", usage: EMAIL_USAGE, minArgs: 1, maxArgs: 1, examples: ["nguomong user approve new@x.com"] }, (ctx) =>
  withDb(ctx, async (db) => {
    const u = requireUser(db, ctx.args[0] as string);
    const res = approveUser(db, CLI_ACTOR, u.id);
    const { smtpHost, baseUrl } = ctx.config;
    if (res.changed && smtpHost && baseUrl) {
      const logger = createLogger({ level: "error", format: "json", write: (line) => ctx.io.err(line) });
      await createMailer(ctx.config, logger).send({ to: res.email, subject: "Your account was approved", kind: "account-approved", url: `${baseUrl.replace(/\/+$/, "")}/app`, userId: u.id });
    }
    say(ctx, res.changed ? `approved ${u.email}` : `${u.email} was already approved`, { approved: u.email, changed: res.changed });
  }),
);
