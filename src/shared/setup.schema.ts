import { z } from "zod";
import { InstanceStateSchema } from "./session.schema";

/** How this instance may be claimed: verified Google email = OWNER_EMAIL, setup token + claim cookie, or first login from loopback in development. */
export const CLAIM_MODES = ["owner_email", "token", "first_login"] as const;
export const ClaimModeSchema = z.enum(CLAIM_MODES);
export type ClaimMode = z.infer<typeof ClaimModeSchema>;

/** `GET /api/setup/state` (only while unclaimed). The token itself never appears in any response. */
export const SetupStateSchema = z.object({
  state: InstanceStateSchema,
  claimMode: ClaimModeSchema,
  /** Masked OWNER_EMAIL (`o***@example.com`), or null when unset. */
  ownerHint: z.string().nullable(),
  /** Absolute path of `setup-token.txt`, or null when the mode has no token. */
  tokenFile: z.string().nullable(),
});
export type SetupState = z.infer<typeof SetupStateSchema>;
