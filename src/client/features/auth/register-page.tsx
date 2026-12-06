import { zodResolver } from "@hookform/resolvers/zod";
import { MailCheck, Lock } from "lucide-react";
import { useMemo, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { Link, useLocation, useNavigate } from "react-router";
import { Button, Input, PasswordStrength, RhfField } from "../../components/ui";
import { isLocale } from "../../i18n";
import { AuthFrame, FormAlert, GoogleMark, PasswordInput } from "./auth-ui";
import { authClient, callAuth, refreshSession } from "./auth.client";
import { authErrorMessage, isSignupDisabled, type AuthFailure } from "./auth.errors";
import { afterAuthTarget, withRedirect } from "./auth.redirect";
import { registerSchema, type RegisterValues } from "./auth.schema";
import "./auth.strings";
import { redirectToBaseOrigin } from "../../lib/base-url";
import { useAuthMeta } from "./use-auth-meta";
import { useAuthT } from "./use-auth-t";

/** `/register`: name, email, password with strength meter; handles closed sign-up and the verify-your-email outcome. */
export function RegisterPage() {
  const { t, i18n } = useTranslation("auth");
  const tr = useAuthT();
  const { search } = useLocation();
  const navigate = useNavigate();
  const meta = useAuthMeta();
  const [failure, setFailure] = useState<AuthFailure | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [googleBusy, setGoogleBusy] = useState(false);
  const schema = useMemo(() => registerSchema(tr), [tr]);
  const form = useForm<RegisterValues>({ resolver: zodResolver(schema), defaultValues: { name: "", email: "", password: "" } });
  const password = useWatch({ control: form.control, name: "password" });
  const target = afterAuthTarget(search);
  const closed = meta.signupDisabled || (failure !== null && isSignupDisabled(failure));

  const submit = form.handleSubmit(async (values) => {
    setFailure(null);
    const locale = isLocale(i18n.language) ? i18n.language : undefined;
    const res = await callAuth(() => authClient.signUp.email({ ...values, locale }));
    if (!res.ok) return setFailure(res.failure);
    if (!res.data.token) return setSentTo(values.email);
    await refreshSession();
    await navigate(target, { replace: true });
  });

  const google = async () => {
    if (meta.baseUrl && redirectToBaseOrigin(meta.baseUrl)) return; // Google returns to the base URL host; start there so the state cookie matches
    setGoogleBusy(true);
    const res = await callAuth(() => authClient.signIn.social({ provider: "google", callbackURL: target, requestSignUp: true, errorCallbackURL: withRedirect("/register", search) }));
    if (!res.ok) {
      setFailure(res.failure);
      setGoogleBusy(false);
    }
  };

  if (sentTo) {
    return (
      <AuthFrame title={t("register.checkInbox")}>
        <div className="grid justify-items-start gap-4">
          <MailCheck className="size-8 text-primary" aria-hidden="true" />
          <p className="text-sm text-muted-foreground">{t("register.verifyBody", { email: sentTo })}</p>
          <Button asChild variant="gradient" size="lg" className="w-full">
            <Link to={withRedirect("/login", search)}>{t("register.backToLogin")}</Link>
          </Button>
        </div>
      </AuthFrame>
    );
  }

  if (closed) {
    return (
      <AuthFrame title={t("register.disabledTitle")}>
        <div className="grid justify-items-start gap-4">
          <Lock className="size-8 text-muted-foreground" aria-hidden="true" />
          <p className="text-sm text-muted-foreground">{t("register.disabledBody")}</p>
          <Button asChild variant="outline" size="lg" className="w-full">
            <Link to={withRedirect("/login", search)}>{t("register.backToLogin")}</Link>
          </Button>
        </div>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame title={t("register.title")} subtitle={t("register.subtitle")}>
      <form onSubmit={(e) => void submit(e)} noValidate className="grid gap-4">
        {failure && (
          <FormAlert>
            <p>{authErrorMessage(failure, tr)}</p>
          </FormAlert>
        )}
        <RhfField control={form.control} name="name" label={t("register.name")} required>
          {(c, field) => <Input {...c} {...field} autoComplete="name" autoFocus />}
        </RhfField>
        <RhfField control={form.control} name="email" label={t("register.email")} required>
          {(c, field) => <Input {...c} {...field} type="email" autoComplete="email" inputMode="email" />}
        </RhfField>
        <RhfField control={form.control} name="password" label={t("register.password")} required>
          {(c, field) => <PasswordInput {...c} {...field} autoComplete="new-password" />}
        </RhfField>
        <PasswordStrength password={password} />
        <Button type="submit" variant="gradient" size="lg" loading={form.formState.isSubmitting}>
          {t("register.submit")}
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
        {t("register.haveAccount")}{" "}
        <Link to={withRedirect("/login", search)} className="font-medium text-primary underline-offset-4 hover:underline">
          {t("register.signIn")}
        </Link>
      </p>
    </AuthFrame>
  );
}
