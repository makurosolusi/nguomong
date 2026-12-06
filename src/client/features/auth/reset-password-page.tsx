import { zodResolver } from "@hookform/resolvers/zod";
import { LinkIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useSearchParams } from "react-router";
import { toast } from "sonner";
import { Button, PasswordStrength, RhfField } from "../../components/ui";
import { AuthFrame, FormAlert, PasswordInput } from "./auth-ui";
import { authClient, callAuth } from "./auth.client";
import { authErrorMessage, type AuthFailure } from "./auth.errors";
import { resetSchema, type ResetValues } from "./auth.schema";
import "./auth.strings";
import { useAuthT } from "./use-auth-t";

/** `/reset-password?token=`: new password + confirmation; a missing/expired token shows a "request a new link" state. */
export function ResetPasswordPage() {
  const { t } = useTranslation("auth");
  const tr = useAuthT();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get("token");
  const linkBroken = !token || params.has("error");
  const [failure, setFailure] = useState<AuthFailure | null>(null);
  const schema = useMemo(() => resetSchema(tr), [tr]);
  const form = useForm<ResetValues>({ resolver: zodResolver(schema), defaultValues: { password: "", confirm: "" } });
  const password = useWatch({ control: form.control, name: "password" });

  const submit = form.handleSubmit(async (values) => {
    if (!token) return;
    setFailure(null);
    const res = await callAuth(() => authClient.resetPassword({ newPassword: values.password, token }));
    if (!res.ok) return setFailure(res.failure);
    toast.success(t("reset.done"));
    await navigate("/login", { replace: true });
  });

  if (linkBroken || failure?.code === "INVALID_TOKEN") {
    return (
      <AuthFrame title={t("reset.invalidTitle")}>
        <div className="grid justify-items-start gap-4">
          <LinkIcon className="size-8 text-muted-foreground" aria-hidden="true" />
          <p className="text-sm text-muted-foreground">{t("reset.invalidBody")}</p>
          <Button asChild variant="gradient" size="lg" className="w-full">
            <Link to="/forgot-password">{t("reset.requestNew")}</Link>
          </Button>
        </div>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame title={t("reset.title")} subtitle={t("reset.subtitle")}>
      <form onSubmit={(e) => void submit(e)} noValidate className="grid gap-4">
        {failure && (
          <FormAlert>
            <p>{authErrorMessage(failure, tr)}</p>
          </FormAlert>
        )}
        <RhfField control={form.control} name="password" label={t("reset.password")} required>
          {(c, field) => <PasswordInput {...c} {...field} autoComplete="new-password" autoFocus />}
        </RhfField>
        <PasswordStrength password={password} />
        <RhfField control={form.control} name="confirm" label={t("reset.confirm")} required>
          {(c, field) => <PasswordInput {...c} {...field} autoComplete="new-password" />}
        </RhfField>
        <Button type="submit" variant="gradient" size="lg" loading={form.formState.isSubmitting}>
          {t("reset.submit")}
        </Button>
      </form>
    </AuthFrame>
  );
}
