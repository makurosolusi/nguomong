import type { FlagSpec } from "../args";
import { audit } from "../../audit";
import { rotateSecret } from "../../auth/secret";
import { migrate, openDb } from "../../db";
import { confirm } from "../prompt";
import { addCommand, CliError } from "../registry";

const EXIT_USAGE = 2;
const yesFlag: FlagSpec = { name: "yes", long: "yes", short: "y", type: "bool" };

addCommand(
  {
    path: ["secret", "rotate"], summary: "Replace the session signing secret; every signed-in user is logged out",
    flags: [yesFlag], flagHelp: ["-y, --yes  Skip the confirmation prompt"], examples: ["nguomong secret rotate --yes"],
  },
  (ctx) => {
    if (ctx.config.betterAuthSecret) {
      throw new CliError(
        `BETTER_AUTH_SECRET is configured (${ctx.sources.betterAuthSecret.detail}), so the generated secret file is not used. Change the value where it is set (environment variable or env file) and restart the server.`,
        EXIT_USAGE,
      );
    }
    ctx.io.err("Rotating the secret signs every user out (all sessions stop verifying).");
    if (!confirm("Rotate the secret?", { yes: ctx.flags.yes === true, isTTY: ctx.io.isTTY })) throw new CliError("aborted", 1);
    rotateSecret(ctx.config.dataDir);
    const db = openDb(ctx.config.dbPath);
    try {
      migrate(db);
      audit(db, { action: "secret.rotate", data: { via: "cli" } });
    } finally {
      db.$client.close();
    }
    ctx.io.out(ctx.json ? JSON.stringify({ rotated: true, restartRequired: true }) : "Secret rotated. Restart the server for it to take effect.");
  },
);
