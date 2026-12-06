import { useQuery, useQueryClient } from "@tanstack/react-query";
import { KeyRound } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { ConfirmDialog } from "../../components/confirm-dialog";
import { Badge, Button, Skeleton } from "../../components/ui";
import { authClient, callAuth } from "../auth/auth.client";
import { authErrorMessage } from "../auth/auth.errors";
import { GoogleMark } from "../auth/auth-ui";
import { useAuthMeta } from "../auth/use-auth-meta";
import { useAuthT } from "../auth/use-auth-t";
import { canUnlink, type LinkedAccount } from "./accounts.logic";
import "./profile.strings";

const ACCOUNTS_KEY = ["auth", "accounts"] as const;
const GOOGLE = "google";
const CREDENTIAL = "credential";
const PROFILE_ACCOUNTS_URL = "/profile?tab=accounts";

async function loadAccounts(): Promise<LinkedAccount[]> {
  const res = await callAuth(() => authClient.listAccounts());
  if (!res.ok) throw new Error(res.failure.message ?? "list-accounts failed");
  return res.data;
}

/** Sign-in methods: the password and Google; the last remaining method cannot be removed. */
export function AccountsTab() {
  const { t } = useTranslation("profile");
  const tr = useAuthT();
  const qc = useQueryClient();
  const meta = useAuthMeta();
  const [confirm, setConfirm] = useState(false);
  const [linking, setLinking] = useState(false);
  const { data, isPending, error, refetch } = useQuery({ queryKey: ACCOUNTS_KEY, queryFn: loadAccounts, retry: false });

  const google = data?.find((a) => a.providerId === GOOGLE);
  const hasPassword = data?.some((a) => a.providerId === CREDENTIAL) ?? false;
  const unlinkable = data && google ? canUnlink(data, GOOGLE) : false;

  const connect = async () => {
    setLinking(true);
    const res = await callAuth(() => authClient.linkSocial({ provider: GOOGLE, callbackURL: PROFILE_ACCOUNTS_URL }));
    if (!res.ok) {
      setLinking(false);
      toast.error(authErrorMessage(res.failure, tr));
    }
  };

  const disconnect = async () => {
    if (!google) return;
    const res = await callAuth(() => authClient.unlinkAccount({ accountId: google.id }));
    if (!res.ok) throw new Error(authErrorMessage(res.failure, tr));
    toast.success(t("accounts.disconnected"));
    await qc.invalidateQueries({ queryKey: ACCOUNTS_KEY });
  };

  return (
    <section aria-labelledby="accounts-title" className="grid max-w-xl gap-4">
      <header>
        <h2 id="accounts-title" className="font-display text-lg font-semibold">
          {t("accounts.title")}
        </h2>
        <p className="text-sm text-muted-foreground">{t("accounts.description")}</p>
      </header>
      {isPending && <Skeleton className="h-16" aria-busy="true" />}
      {error && (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-destructive">
          {t("accounts.loadFailed")}
          <Button variant="outline" size="sm" onClick={() => void refetch()}>
            {t("sessions.retry")}
          </Button>
        </div>
      )}
      {data && (
        <ul className="grid gap-2">
          <li className="flex items-center gap-3 rounded-xl border border-border bg-card/70 p-3">
            <KeyRound className="size-5 text-muted-foreground" aria-hidden="true" />
            <span className="flex-1 text-sm font-medium">{t("accounts.password")}</span>
            <Badge variant={hasPassword ? "success" : "neutral"}>{hasPassword ? t("accounts.connected") : t("accounts.notConnected")}</Badge>
          </li>
          {(meta.google || google) && (
            <li className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card/70 p-3">
              <GoogleMark />
              <span className="flex-1 text-sm font-medium">{t("accounts.google")}</span>
              {google ? (
                unlinkable ? (
                  <Button variant="outline" size="sm" onClick={() => setConfirm(true)}>
                    {t("accounts.disconnect")}
                  </Button>
                ) : (
                  <Badge variant="accent">{t("accounts.onlyMethod")}</Badge>
                )
              ) : (
                <Button variant="outline" size="sm" loading={linking} onClick={() => void connect()}>
                  {t("accounts.connect")}
                </Button>
              )}
            </li>
          )}
        </ul>
      )}
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={t("accounts.disconnectTitle")}
        description={t("accounts.disconnectBody")}
        confirmLabel={t("accounts.disconnect")}
        destructive
        onConfirm={disconnect}
      />
    </section>
  );
}
