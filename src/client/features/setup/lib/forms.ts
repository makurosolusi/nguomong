import { z } from "zod";
import { LOCALES } from "../../../../shared/setup.schema";

/** Looks up a message key (`errors.appName`) in the active language. */
type Translate = (key: string) => string;

/** Product name used before the owner picks one. */
export const DEFAULT_APP_NAME = "Nguomong";

// The three schemas mirror WizardDraftSchema, GoogleCredentialsSchema and PasswordClaimSchema
// (shared/setup.schema.ts) with translated messages, so the server stays the final judge.

export function basicsSchema(t: Translate) {
  return z.object({
    appName: z.string().trim().min(1, t("errors.appName")).max(80, t("errors.appName")),
    baseUrl: z.string().trim().pipe(z.url({ protocol: /^https?$/, error: t("errors.baseUrl") })),
    defaultLocale: z.enum(LOCALES),
  });
}
export type BasicsValues = z.infer<ReturnType<typeof basicsSchema>>;

export function googleSchema(t: Translate) {
  return z.object({
    clientId: z.string().trim().min(10, t("errors.clientId")).max(200, t("errors.clientId")),
    clientSecret: z.string().trim().min(10, t("errors.clientSecret")).max(200, t("errors.clientSecret")),
  });
}
export type GoogleValues = z.infer<ReturnType<typeof googleSchema>>;

export function passwordSchema(t: Translate) {
  return z.object({
    name: z.string().trim().min(1, t("errors.name")).max(80, t("errors.name")),
    email: z.string().trim().pipe(z.email(t("errors.email"))),
    password: z.string().min(8, t("errors.password")).max(200, t("errors.password")),
  });
}
export type PasswordValues = z.infer<ReturnType<typeof passwordSchema>>;
