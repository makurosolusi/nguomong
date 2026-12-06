import { z } from "zod";
import { LOCALES } from "../../../../shared/setup.schema";

/** Looks up a message key (`errors.appName`) in the active language. */
type Translate = (key: string) => string;

/** Product name used before the owner picks one. */
export const DEFAULT_APP_NAME = "Nguomong";

// The three schemas mirror WizardDraftSchema, GoogleCredentialsSchema and PasswordClaimSchema
// (shared/setup.schema.ts) with translated messages, so the server stays the final judge.

export function basicsSchema(msg: Translate) {
  return z.object({
    appName: z.string().trim().min(1, msg("errors.appName")).max(80, msg("errors.appName")),
    baseUrl: z.string().trim().pipe(z.url({ protocol: /^https?$/, error: msg("errors.baseUrl") })),
    defaultLocale: z.enum(LOCALES),
  });
}
export type BasicsValues = z.infer<ReturnType<typeof basicsSchema>>;

export function googleSchema(msg: Translate) {
  return z.object({
    clientId: z.string().trim().min(10, msg("errors.clientId")).max(200, msg("errors.clientId")),
    clientSecret: z.string().trim().min(10, msg("errors.clientSecret")).max(200, msg("errors.clientSecret")),
  });
}
export type GoogleValues = z.infer<ReturnType<typeof googleSchema>>;

export function passwordSchema(msg: Translate) {
  return z.object({
    name: z.string().trim().min(1, msg("errors.name")).max(80, msg("errors.name")),
    email: z.string().trim().pipe(z.email(msg("errors.email"))),
    password: z.string().min(8, msg("errors.password")).max(200, msg("errors.password")),
  });
}
export type PasswordValues = z.infer<ReturnType<typeof passwordSchema>>;
