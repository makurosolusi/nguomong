import { zodResolver } from "@hookform/resolvers/zod";
import { MailCheck } from "lucide-react";
import { useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Button, Input, RhfField } from "../../components/ui";
import { AuthFrame, FormAlert } from "./auth-ui";
import { authClient, callAuth } from "./auth.client";
import { authErrorKey, authErrorMessage, type AuthFailure } from "./auth.errors";
import { forgotSchema, type ForgotValues } from "./auth.schema";
import "./auth.strings";
import { useAuthT } from "./use-auth-t";

/** Hosts where the dev server runs without an email transport: the reset link is only in the server log. */
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** `/forgot-password`: the outcome is always the same neutral message, so it never reveals whether an account exists. */
export function ForgotPasswordPage() {
  const { t } = useTranslation("auth");
  const tr = useAuthT();
  const [sent, setSent] = useState(false);
  const [failure, setFailure] = useState<AuthFailure | null>(null);
  const schema = useMemo(() => forgotSchema(tr), [tr]);
  const form = useForm<ForgotValues>({ resolver: zodResolver(schema), defaultValues: { email: "" } });

  const submit = form.handleSubmit(async (values) => {
    setFailure(null);
    const res = await callAuth(() => authClient.requestPasswordReset({ email: values.email, redirectTo: "/reset-password" }));
    // Only transport problems are shown; any server answer reads as "sent" (no account enumeration).
    if (!res.ok && ["network", "rateLimited"].includes(authErrorKey(res.failure) ?? "")) return setFailure(res.failure);
    setSent(true);
  });

  if (sent) {
    return (
      <AuthFrame title={t("forgot.sentTitle")}>
        <div className="grid justify-items-start gap-4">
          <MailCheck className="size-8 text-primary" aria-hidden="true" />
          <p className="text-sm text-muted-foreground">{t("forgot.sentBody")}</p>
          {LOCAL_HOSTS.has(location.hostname) && <p className="rounded-lg border border-dashed border-border px-3 py-2 text-xs text-muted-foreground">{t("forgot.localHint")}</p>}
          <Button asChild variant="outline" size="lg" className="w-full">
            <Link to="/login">{t("forgot.back")}</Link>
          </Button>
        </div>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame title={t("forgot.title")} subtitle={t("forgot.subtitle")}>
      <form onSubmit={(e) => void submit(e)} noValidate className="grid gap-4">
        {failure && (
          <FormAlert>
            <p>{authErrorMessage(failure, tr)}</p>
          </FormAlert>
        )}
        <RhfField control={form.control} name="email" label={t("login.email")} required>
          {(c, field) => <Input {...c} {...field} type="email" autoComplete="email" inputMode="email" autoFocus />}
        </RhfField>
        <Button type="submit" variant="gradient" size="lg" loading={form.formState.isSubmitting}>
          {t("forgot.submit")}
        </Button>
      </form>
      <p className="text-center text-sm">
        <Link to="/login" className="font-medium text-primary underline-offset-4 hover:underline">
          {t("forgot.back")}
        </Link>
      </p>
    </AuthFrame>
  );
}
