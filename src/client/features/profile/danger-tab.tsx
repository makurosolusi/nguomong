import { TriangleAlert } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import type { SessionUser } from "../../../shared/session.schema";
import { ConfirmDialog } from "../../components/confirm-dialog";
import { Button } from "../../components/ui";
import { authClient, callAuth, refreshSession } from "../auth/auth.client";
import { authErrorMessage } from "../auth/auth.errors";
import { useAuthT } from "../auth/use-auth-t";
import "./profile.strings";
import { isNotFresh, useReauth } from "./reauth";

const HTTP_NOT_FOUND = 404;

/** Delete account behind a type-your-email confirmation; server refusals (disabled, last super admin) show inside the dialog. */
export function DangerTab({ user }: { user: SessionUser }) {
  const { t } = useTranslation("profile");
  const tr = useAuthT();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const reauth = useReauth(user.email);

  const remove = async (): Promise<void> => {
    const res = await callAuth(() => authClient.deleteUser({}));
    if (!res.ok) {
      if (isNotFresh(res.failure)) // Closes this dialog, asks for the password, then retries; the dialog is gone by then, so a refusal becomes a toast.
      return reauth.ask(() => remove().catch((e: unknown) => void toast.error(e instanceof Error ? e.message : String(e))));
      // better-auth answers 404 while `user.deleteUser.enabled` is off; a super admin guard on the server replies with its own text.
      if (res.failure.status === HTTP_NOT_FOUND) throw new Error(t("danger.unavailable"));
      throw new Error(authErrorMessage(res.failure, tr));
    }
    await refreshSession();
    await navigate("/login", { replace: true });
  };

  return (
    <section aria-labelledby="danger-title" className="grid max-w-xl gap-4 rounded-card border border-[color:var(--danger-edge)] bg-[color:var(--danger-soft)] p-5">
      <header className="flex items-start gap-3">
        <TriangleAlert className="mt-0.5 size-5 shrink-0 text-danger" aria-hidden="true" />
        <div>
          <h2 id="danger-title" className="font-display text-lg font-semibold text-danger">
            {t("danger.title")}
          </h2>
          <p className="text-sm text-fg/80">{t("danger.description")}</p>
        </div>
      </header>
      <Button variant="destructive" className="w-fit" onClick={() => setOpen(true)}>
        {t("danger.button")}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={t("danger.dialogTitle")}
        description={t("danger.dialogBody", { email: user.email })}
        confirmLabel={t("danger.confirm")}
        destructive
        typedConfirmation={user.email}
        onConfirm={remove}
      />
      {reauth.dialog}
    </section>
  );
}
