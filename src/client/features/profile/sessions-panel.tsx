import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Globe, Laptop, LogOut, Smartphone } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { ConfirmDialog } from "../../components/confirm-dialog";
import { Badge, Button, Skeleton } from "../../components/ui";
import { authClient, callAuth } from "../auth/auth.client";
import { authErrorMessage, type AuthFailure } from "../auth/auth.errors";
import { useAuthT } from "../auth/use-auth-t";
import "./profile.strings";
import { isNotFresh, useReauth } from "./reauth";
import { parseDevice, relativeTime, sortSessions, type SessionRow } from "./sessions.format";

const SESSIONS_KEY = ["auth", "sessions"] as const;

class SessionsError extends Error {
  constructor(readonly failure: AuthFailure) {
    super(failure.message ?? "Could not load sessions");
  }
}

async function loadSessions(): Promise<{ rows: SessionRow[]; currentId: string | null }> {
  const [list, current] = await Promise.all([callAuth(() => authClient.listSessions()), callAuth(() => authClient.getSession())]);
  if (!list.ok) throw new SessionsError(list.failure);
  return { rows: list.data, currentId: current.ok ? current.data.session.id : null };
}

const MOBILE = new Set(["iOS", "Android"]);

/** Active sessions: device, IP, last activity, revoke one, revoke all others. */
export function SessionsPanel({ email }: { email: string }) {
  const { t, i18n } = useTranslation("profile");
  const tr = useAuthT();
  const qc = useQueryClient();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmOthers, setConfirmOthers] = useState(false);
  const reauth = useReauth(email);
  const { data, error, isPending, refetch } = useQuery({ queryKey: SESSIONS_KEY, queryFn: loadSessions, retry: false });

  const revoke = async (row: SessionRow): Promise<void> => {
    setBusyId(row.id);
    const res = await callAuth(() => authClient.revokeSession({ token: row.token }));
    setBusyId(null);
    if (!res.ok && isNotFresh(res.failure)) return reauth.ask(() => revoke(row));
    if (!res.ok) {
      toast.error(authErrorMessage(res.failure, tr));
      return;
    }
    toast.success(t("sessions.revoked"));
    await qc.invalidateQueries({ queryKey: SESSIONS_KEY });
  };

  const revokeOthers = async (): Promise<void> => {
    const res = await callAuth(() => authClient.revokeOtherSessions());
    if (!res.ok && isNotFresh(res.failure)) return reauth.ask(revokeOthers);
    if (!res.ok) throw new Error(authErrorMessage(res.failure, tr));
    toast.success(t("sessions.revokedOthers"));
    await qc.invalidateQueries({ queryKey: SESSIONS_KEY });
  };

  const rows = data ? sortSessions(data.rows, data.currentId) : [];
  const others = rows.filter((r) => r.id !== data?.currentId).length;

  return (
    <section aria-labelledby="sessions-title" className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="sessions-title" className="font-display text-lg font-semibold">
            {t("sessions.title")}
          </h2>
          <p className="text-sm text-muted-foreground">{t("sessions.description")}</p>
        </div>
        {others > 0 && (
          <Button variant="outline" size="sm" onClick={() => setConfirmOthers(true)}>
            <LogOut className="size-4" aria-hidden="true" />
            {t("sessions.revokeOthers")}
          </Button>
        )}
      </header>

      {isPending && (
        <div className="grid gap-2" aria-busy="true">
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
        </div>
      )}
      {error && (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-destructive/50 bg-destructive/10 px-3 py-2.5 text-sm text-destructive">
          <span>{error instanceof SessionsError ? authErrorMessage(error.failure, tr) : t("sessions.loadFailed")}</span>
          {error instanceof SessionsError && isNotFresh(error.failure) ? (
            <Button variant="outline" size="sm" onClick={() => reauth.ask(() => void refetch())}>
              {t("reauth.confirm")}
            </Button>
          ) : (
            <Button variant="outline" size="sm" onClick={() => void refetch()}>
              {t("sessions.retry")}
            </Button>
          )}
        </div>
      )}
      <ul className="grid grid-cols-[minmax(0,1fr)] gap-2">
        {rows.map((row) => {
          const current = row.id === data?.currentId;
          const { browser, os } = parseDevice(row.userAgent);
          const label = browser && os ? t("sessions.device", { browser, os }) : browser ? t("sessions.deviceBrowser", { browser }) : os ? t("sessions.deviceOs", { os }) : t("sessions.unknownDevice");
          const when = relativeTime(row.updatedAt, Date.now(), i18n.language);
          const Icon = os && MOBILE.has(os) ? Smartphone : os ? Laptop : Globe;
          return (
            <li key={row.id} className="flex items-center gap-3 rounded-xl border border-border bg-card/70 p-3">
              <Icon className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                  <span className="truncate">{label}</span>
                  {current && <Badge variant="accent">{t("sessions.thisDevice")}</Badge>}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {row.ipAddress ? t("sessions.ip", { ip: row.ipAddress }) : t("sessions.noIp")} · {when ? t("sessions.lastActive", { when }) : t("sessions.justNow")}
                </p>
              </div>
              {!current && (
                <Button variant="ghost" size="sm" loading={busyId === row.id} onClick={() => void revoke(row)} aria-label={`${t("sessions.revoke")}: ${label}`}>
                  {t("sessions.revoke")}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      {data && others === 0 && <p className="text-sm text-muted-foreground">{t("sessions.empty")}</p>}

      <ConfirmDialog
        open={confirmOthers}
        onOpenChange={setConfirmOthers}
        title={t("sessions.revokeOthersTitle")}
        description={t("sessions.revokeOthersBody")}
        confirmLabel={t("sessions.revokeOthers")}
        destructive
        onConfirm={revokeOthers}
      />
      {reauth.dialog}
    </section>
  );
}
