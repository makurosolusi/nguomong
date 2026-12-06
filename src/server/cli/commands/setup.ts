import { localUrl } from "../../http/base-url";
import { z } from "zod";
import { AuthHolder } from "../../auth/auth.holder";
import { resolveSecret } from "../../auth/secret";
import type { AppConfig } from "../../config";
import { migrate, ensureInstanceRow, openDb, type AppDb } from "../../db";
import { createLogger } from "../../logger";
import { createClaimPort } from "../../setup/claim.hooks";
import { resolveClaimMode } from "../../setup/claim-mode";
import { claimWithPassword } from "../../setup/headless";
import { addStoredOwnerEmail, isClaimed, storedOwnerEmails } from "../../setup/instance.service";
import { ensureSetupToken } from "../../setup/setup-token";
import type { FlagSpec } from "../args";
import { password, readStdinSecret } from "../prompt";
import { addCommand, CliError, type CommandContext } from "../registry";

const EXIT_USAGE = 2;
const ALREADY_CLAIMED = "Instance already claimed";
const strFlag = (name: string): FlagSpec => ({ name, long: name, type: "string" });
const regenerateFlag: FlagSpec = { name: "regenerate", long: "regenerate", type: "bool" };
const stdinFlag: FlagSpec = { name: "password-stdin", long: "password-stdin", type: "bool" };

/** Opens the (migrated) database for the command and closes it afterwards. */
async function withDb<T>(config: AppConfig, fn: (db: AppDb) => Promise<T> | T): Promise<T> {
  const db = openDb(config.dbPath);
  try {
    migrate(db);
    ensureInstanceRow(db);
    return await fn(db);
  } finally {
    db.$client.close();
  }
}

const setupUrl = (c: AppConfig, token: string): string => `${c.baseUrl ?? localUrl(c.host, c.port)}/setup?token=${token}`;

addCommand(
  {
    path: ["setup-token"], summary: "Print the one-time setup token and claim link while the instance is unclaimed",
    flags: [regenerateFlag], flagHelp: ["--regenerate  Issue a new token (invalidates the old one)"],
    examples: ["nguomong setup-token", "nguomong setup-token --regenerate"],
  },
  (ctx) => withDb(ctx.config, (db) => {
    const { config } = ctx;
    if (isClaimed(db)) throw new CliError(ALREADY_CLAIMED, 1);
    const mode = resolveClaimMode(config, [...config.ownerEmail, ...storedOwnerEmails(db)]);
    if (mode !== "token") throw new CliError(`This instance is claimed in ${mode} mode; it has no setup token.`, 1);
    const regenerate = ctx.flags.regenerate === true;
    if (regenerate && config.setupToken) throw new CliError("SETUP_TOKEN is preset; change the variable instead of regenerating.", 1);
    const info = ensureSetupToken(db, { dataDir: config.dataDir, preset: config.setupToken, force: regenerate });
    if (!info) throw new CliError(ALREADY_CLAIMED, 1);
    const url = setupUrl(config, info.token);
    const file = config.setupToken ? null : info.file;
    if (ctx.json) return void ctx.io.out(JSON.stringify({ token: info.token, url, file, expiresAt: info.expiresAt.toISOString() }));
    ctx.io.out(`Setup token: ${info.token}`);
    ctx.io.out(`Claim link:  ${url}`);
    if (file) ctx.io.out(`Token file:  ${file}`);
    ctx.io.out(`Expires:     ${info.expiresAt.toISOString()}`);
  }),
);

async function claimWithEmail(ctx: CommandContext, db: AppDb, email: string): Promise<void> {
  const { config, flags } = ctx;
  const secret = flags["password-stdin"] === true ? await readStdinSecret() : await password("Password", { isTTY: ctx.io.isTTY });
  const logger = createLogger({ level: config.logLevel, format: config.logFormat });
  const claim = createClaimPort({ db, config: () => config, logger });
  const holder = new AuthHolder(config, { db, logger, secret: resolveSecret(config.betterAuthSecret, config.dataDir), claim });
  const name = typeof flags.name === "string" ? flags.name : (email.split("@")[0] ?? email);
  try {
    await claimWithPassword(holder, claim, { email, name, password: secret, init: { method: "cli", cookieValid: false } });
  } catch (e) {
    throw new CliError(`Claim failed: ${e instanceof Error ? e.message : String(e)}`, 1);
  }
  ctx.io.out(ctx.json ? JSON.stringify({ claimed: true, email }) : `Instance claimed. ${email} is now the super_admin.`);
}

addCommand(
  {
    path: ["claim"], summary: "Claim this instance from the server: create the super_admin, or pre-register the owner's Google email",
    flags: [strFlag("email"), strFlag("name"), strFlag("google"), stdinFlag],
    flagHelp: ["--email <e>        Create the super_admin with a password account", "--name <n>         Display name (default: the part before @)", "--google <email>   Pre-register the owner Google email (like OWNER_EMAIL, saved in the DB)", "--password-stdin  Read the password from stdin"],
    examples: ["nguomong claim --email me@example.com", "echo \"$PW\" | nguomong claim --email me@example.com --password-stdin", "nguomong claim --google me@gmail.com"],
  },
  (ctx) => withDb(ctx.config, async (db) => {
    const { email, google } = ctx.flags;
    if ((typeof email === "string") === (typeof google === "string")) throw new CliError("Pass exactly one of --email <email> or --google <email>.", EXIT_USAGE);
    const address = String(email ?? google);
    if (!z.email().safeParse(address).success) throw new CliError(`"${address}" is not an email address.`, EXIT_USAGE);
    if (isClaimed(db)) throw new CliError(ALREADY_CLAIMED, 1);
    if (typeof email === "string") return claimWithEmail(ctx, db, email);
    addStoredOwnerEmail(db, address);
    ctx.io.out(ctx.json ? JSON.stringify({ ownerEmail: address }) : `Registered ${address} as the owner. The next matching Google sign-in claims the instance.`);
  }),
);
