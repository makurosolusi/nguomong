import { zodResolver } from "@hookform/resolvers/zod";
import { useId, useMemo } from "react";
import { useForm, useWatch } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Button, Checkbox, Label, PasswordStrength, RhfField } from "../../components/ui";
import { PasswordInput } from "../auth/auth-ui";
import { authClient, callAuth } from "../auth/auth.client";
import { authErrorMessage } from "../auth/auth.errors";
import { changePasswordSchema, type ChangePasswordValues } from "../auth/auth.schema";
import { useAuthT } from "../auth/use-auth-t";
import "./profile.strings";
import { isNotFresh, useReauth } from "./reauth";

const EMPTY: ChangePasswordValues = { current: "", password: "", confirm: "", revokeOthers: false };

/** Change-password form; a wrong current password lands on that field, other server errors in a toast. */
export function PasswordForm({ email }: { email: string }) {
  const { t } = useTranslation("profile");
  const tr = useAuthT();
  const schema = useMemo(() => changePasswordSchema(tr), [tr]);
  const form = useForm<ChangePasswordValues>({ resolver: zodResolver(schema), defaultValues: EMPTY });
  const [password, revokeOthers] = useWatch({ control: form.control, name: ["password", "revokeOthers"] });
  const revokeId = useId();
  const reauth = useReauth(email);

  const submit = form.handleSubmit(async function send(v: ChangePasswordValues): Promise<void> {
    const res = await callAuth(() => authClient.changePassword({ currentPassword: v.current, newPassword: v.password, revokeOtherSessions: v.revokeOthers }));
    if (res.ok) {
      toast.success(t("password.changed"));
      return form.reset(EMPTY);
    }
    if (isNotFresh(res.failure)) return reauth.ask(() => void send(v));
    const message = authErrorMessage(res.failure, tr);
    if (res.failure.code === "INVALID_PASSWORD") form.setError("current", { message });
    else toast.error(message);
  });

  return (
    <>
      <form onSubmit={(e) => void submit(e)} noValidate className="grid max-w-md gap-4">
        <header>
          <h2 className="font-display text-lg font-semibold">{t("password.title")}</h2>
          <p className="text-sm text-muted-foreground">{t("password.description")}</p>
        </header>
        <RhfField control={form.control} name="current" label={t("password.current")} required>
          {(c, field) => <PasswordInput {...c} {...field} autoComplete="current-password" />}
        </RhfField>
        <RhfField control={form.control} name="password" label={t("password.next")} required>
          {(c, field) => <PasswordInput {...c} {...field} autoComplete="new-password" />}
        </RhfField>
        <PasswordStrength password={password} />
        <RhfField control={form.control} name="confirm" label={t("password.confirm")} required>
          {(c, field) => <PasswordInput {...c} {...field} autoComplete="new-password" />}
        </RhfField>
        <div className="flex items-center gap-2">
          <Checkbox id={revokeId} checked={revokeOthers} onCheckedChange={(v) => form.setValue("revokeOthers", v === true)} />
          <Label htmlFor={revokeId}>{t("password.revokeOthers")}</Label>
        </div>
        <Button type="submit" variant="gradient" loading={form.formState.isSubmitting} className="w-fit">
          {t("password.submit")}
        </Button>
      </form>
      {reauth.dialog}
    </>
  );
}
