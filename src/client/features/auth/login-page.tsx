import { zodResolver } from "@hookform/resolvers/zod";
import { useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { Link, useLocation, useNavigate } from "react-router";
import { toast } from "sonner";
import { Button, Input, RhfField } from "../../components/ui";
import { useApplyPrefs } from "./apply-prefs";
import { AuthFrame, FormAlert, GoogleMark, PasswordInput } from "./auth-ui";
import { authClient, callAuth, refreshSession } from "./auth.client";
import { authErrorMessage, isUnverified, type AuthFailure } from "./auth.errors";
import { afterAuthTarget, withRedirect } from "./auth.redirect";
import { loginSchema, type LoginValues } from "./auth.schema";
import "./auth.strings";
import { redirectToBaseOrigin } from "../../lib/base-url";
import { useAuthMeta } from "./use-auth-meta";
import { useAuthT } from "./use-auth-t";

/** `/login`: email + password, optional Google, inline errors, resend for unverified emails. */
export function LoginPage() {
  const { t } = useTranslation("auth");
  const tr = useAuthT();
  const { search } = useLocation();
  const navigate = useNavigate();
  const applyPrefs = useApplyPrefs();
  const meta = useAuthMeta();
  const [failure, setFailure] = useState<AuthFailure | null>(null);
  const [resending, setResending] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const schema = useMemo(() => loginSchema(tr), [tr]);
  const form = useForm<LoginValues>({ resolver: zodResolver(schema), defaultValues: { email: "", password: "" } });
  const { isSubmitting } = form.formState;
  const target = afterAuthTarget(search);

  const submit = form.handleSubmit(async (values) => {
    setFailure(null);
    const res = await callAuth(() => authClient.signIn.email(values));
    if (!res.ok) return setFailure(res.failure);
    applyPrefs(res.data.user);
    await refreshSession();
    await navigate(target, { replace: true });
  });

  const google = async () => {
    if (meta.baseUrl && redirectToBaseOrigin(meta.baseUrl)) return; // Google returns to the base URL host; start there so the state cookie matches
    setGoogleBusy(true);
    setFailure(null);
    const res = await callAuth(() => authClient.signIn.social({ provider: "google", callbackURL: target, errorCallbackURL: withRedirect("/login", search) }));
    if (!res.ok) {
      setFailure(res.failure);
      setGoogleBusy(false);
    }
  };

  const resend = async () => {
    setResending(true);
    const res = await callAuth(() => authClient.sendVerificationEmail({ email: form.getValues("email"), callbackURL: "/login" }));
    setResending(false);
    if (res.ok) toast.success(t("login.resent"));
    else setFailure(res.failure);
  };

  return (
    <AuthFrame title={t("login.title")} subtitle={t("login.subtitle")}>
      <form onSubmit={(e) => void submit(e)} noValidate className="grid gap-4">
        {failure && (
          <FormAlert>
            <p>{authErrorMessage(failure, tr)}</p>
            {isUnverified(failure) && (
              <Button type="button" variant="outline" size="sm" loading={resending} onClick={() => void resend()} className="w-fit">
                {resending ? t("login.resending") : t("login.resend")}
              </Button>
            )}
          </FormAlert>
        )}
        <RhfField control={form.control} name="email" label={t("login.email")} required>
          {(c, field) => <Input {...c} {...field} type="email" autoComplete="username" inputMode="email" autoFocus />}
        </RhfField>
        <RhfField control={form.control} name="password" label={t("login.password")} required>
          {(c, field) => <PasswordInput {...c} {...field} autoComplete="current-password" />}
        </RhfField>
        <div className="-mt-2 text-right">
          <Link to="/forgot-password" className="text-xs text-primary underline-offset-4 hover:underline">
            {t("login.forgot")}
          </Link>
        </div>
        <Button type="submit" variant="gradient" size="lg" loading={isSubmitting}>
          {t("login.submit")}
        </Button>
      </form>
      {meta.google && (
        <>
          <div className="flex items-center gap-3 text-xs text-muted-foreground" aria-hidden="true">
            <span className="h-px flex-1 bg-border" />
            {t("or")}
            <span className="h-px flex-1 bg-border" />
          </div>
          <Button variant="outline" size="lg" loading={googleBusy} onClick={() => void google()}>
            <GoogleMark />
            {t("google")}
          </Button>
        </>
      )}
      <p className="text-center text-sm text-muted-foreground">
        {t("login.noAccount")}{" "}
        <Link to={withRedirect("/register", search)} className="font-medium text-primary underline-offset-4 hover:underline">
          {t("login.createAccount")}
        </Link>
      </p>
    </AuthFrame>
  );
}
