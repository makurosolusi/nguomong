import { z } from "zod";

/** Mirrors `minPasswordLength` in the server's auth build (auth.build.ts). */
export const MIN_PASSWORD_LENGTH = 8;
/** better-auth's default `maxPasswordLength`. */
export const MAX_PASSWORD_LENGTH = 128;
export const MAX_NAME_LENGTH = 80;

export type Translate = (key: string, vars?: Record<string, unknown>) => string;

const email = (t: Translate) => z.string().trim().min(1, t("auth:validation.emailRequired")).pipe(z.email(t("auth:validation.emailInvalid")));
const newPassword = (t: Translate) =>
  z.string().min(MIN_PASSWORD_LENGTH, t("auth:validation.passwordShort", { min: MIN_PASSWORD_LENGTH })).max(MAX_PASSWORD_LENGTH, t("auth:validation.passwordLong", { max: MAX_PASSWORD_LENGTH }));
const confirmField = (t: Translate) => z.string().min(1, t("auth:validation.confirmRequired"));

/** Cross-field check: `confirm` must equal `password`. */
function matching<S extends z.ZodType<{ password: string; confirm: string }>>(t: Translate, schema: S) {
  return schema.refine((v) => v.password === v.confirm, { path: ["confirm"], message: t("auth:validation.passwordMismatch") });
}

export const loginSchema = (t: Translate) => z.object({ email: email(t), password: z.string().min(1, t("auth:validation.passwordRequired")) });
export const registerSchema = (t: Translate) =>
  z.object({
    name: z.string().trim().min(1, t("auth:validation.nameRequired")).max(MAX_NAME_LENGTH, t("auth:validation.nameLong", { max: MAX_NAME_LENGTH })),
    email: email(t),
    password: newPassword(t),
  });
export const forgotSchema = (t: Translate) => z.object({ email: email(t) });
export const resetSchema = (t: Translate) => matching(t, z.object({ password: newPassword(t), confirm: confirmField(t) }));
export const changePasswordSchema = (t: Translate) =>
  matching(t, z.object({ current: z.string().min(1, t("auth:validation.passwordRequired")), password: newPassword(t), confirm: confirmField(t), revokeOthers: z.boolean() }));

export type LoginValues = z.infer<ReturnType<typeof loginSchema>>;
export type RegisterValues = z.infer<ReturnType<typeof registerSchema>>;
export type ForgotValues = z.infer<ReturnType<typeof forgotSchema>>;
export type ResetValues = z.infer<ReturnType<typeof resetSchema>>;
export type ChangePasswordValues = z.infer<ReturnType<typeof changePasswordSchema>>;
