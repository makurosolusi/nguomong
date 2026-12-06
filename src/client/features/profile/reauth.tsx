import { ShieldCheck } from "lucide-react";
import { useId, useState, type FormEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router";
import { Button, Dialog, DialogContent, DialogDescription, DialogTitle, Label } from "../../components/ui";
import { loginUrl } from "../../routes/access";
import { PasswordInput } from "../auth/auth-ui";
import { authClient, callAuth, refreshSession } from "../auth/auth.client";
import { authErrorMessage, type AuthFailure } from "../auth/auth.errors";
import { useAuthT } from "../auth/use-auth-t";
import "./profile.strings";

/** better-auth refuses sensitive actions (delete account, change password, ...) when the session is older than `freshAge`; 1.7 answers SESSION_EXPIRED, older versions SESSION_NOT_FRESH. */
export const isNotFresh = (f: AuthFailure) => f.code === "SESSION_EXPIRED" || f.code === "SESSION_NOT_FRESH";

/**
 * "Please confirm it's you": re-enter the password (signs in again in place, which mints a fresh session) and the
 * refused action is retried; or sign out and come back to this page through /login.
 */
export function useReauth(email: string): { ask: (retry: () => unknown) => void; dialog: ReactNode } {
  const [retry, setRetry] = useState<(() => unknown) | null>(null);
  const ask = (fn: () => unknown) => setRetry(() => fn);
  const dialog = <ReauthDialog email={email} open={retry !== null} onClose={() => setRetry(null)} onConfirmed={() => void retry?.()} />;
  return { ask, dialog };
}

interface DialogProps {
  email: string;
  open: boolean;
  onClose: () => void;
  onConfirmed: () => void;
}

function ReauthDialog({ email, open, onClose, onConfirmed }: DialogProps) {
  const { t } = useTranslation("profile");
  const tr = useAuthT();
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const inputId = useId();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    setPassword("");
    setError(null);
    onClose();
  };

  const confirm = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await callAuth(() => authClient.signIn.email({ email, password }));
    setBusy(false);
    if (!res.ok) return setError(authErrorMessage(res.failure, tr));
    await refreshSession();
    close();
    onConfirmed();
  };

  // Accounts without a password (Google) cannot re-enter one: full sign-in, then back to this exact tab.
  const signInAgain = async () => {
    setBusy(true);
    await callAuth(() => authClient.signOut());
    await refreshSession();
    await navigate(loginUrl(pathname + search), { replace: true });
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && !busy && close()}>
      <DialogContent>
        <div className="grid gap-2">
          <DialogTitle className="flex items-center gap-2">
            <ShieldCheck className="size-5 text-primary" aria-hidden="true" />
            {t("reauth.title")}
          </DialogTitle>
          <DialogDescription>{t("reauth.body", { email })}</DialogDescription>
        </div>
        <form onSubmit={(e) => void confirm(e)} className="grid gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor={inputId}>{t("reauth.password")}</Label>
            <PasswordInput id={inputId} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" autoFocus aria-invalid={error ? true : undefined} aria-describedby={error ? `${inputId}-err` : undefined} />
          </div>
          <p id={`${inputId}-err`} role="alert" className={error ? "text-sm font-medium text-destructive" : "hidden"}>{error}</p>
          <Button type="submit" variant="gradient" loading={busy} disabled={password === ""}>{t("reauth.confirm")}</Button>
        </form>
        <p className="text-center text-sm text-muted-foreground">
          {t("reauth.noPassword")}{" "}
          <button type="button" disabled={busy} onClick={() => void signInAgain()} className="font-medium text-primary underline-offset-4 hover:underline disabled:opacity-60">
            {t("reauth.signInAgain")}
          </button>
        </p>
      </DialogContent>
    </Dialog>
  );
}
