import { Clock, Gauge, KeyRound, Trash2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { ConfirmDialog } from "../../../components/confirm-dialog";
import { Badge, Button } from "../../../components/ui";
import { windowParts } from "../lib/format.logic";
import { useDeleteKey } from "../lib/app-queries";
import { toMs, type ApiKey } from "../lib/keys-api";
import { useAppFormat } from "../lib/use-app-format";

/** Masked key: the stored prefix/start, then bullets. The full key is never available after creation. */
const masked = (k: ApiKey) => `${k.start ?? k.prefix ?? ""}${"•".repeat(10)}`;

function Meta({ icon: Icon, label, children }: { icon: typeof Clock; label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-1.5">
      <Icon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
      <dt className="sr-only">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/** One row per key; revoking asks for confirmation and cannot be submitted twice. */
export function KeysList({ keys }: { keys: readonly ApiKey[] }) {
  const { t } = useTranslation("app");
  const f = useAppFormat();
  const del = useDeleteKey();
  const [target, setTarget] = useState<ApiKey | null>(null);
  const now = Date.now();

  const rate = (k: ApiKey) => {
    if (!k.rateLimitEnabled || !k.rateLimitMax || !k.rateLimitTimeWindow) return t("keys.rateLimitNone");
    const w = windowParts(k.rateLimitTimeWindow);
    const key = { seconds: "keys.windowSeconds", minutes: "keys.windowMinutes", hours: "keys.windowHours" }[w.unit];
    return t("keys.rateLimit", { max: f.number(k.rateLimitMax), window: t(key, { count: w.count }) });
  };

  return (
    <>
      <ul className="grid gap-3" aria-label={t("keys.caption")}>
        {keys.map((k, i) => {
          const created = toMs(k.createdAt);
          const last = toMs(k.lastRequest);
          const expires = toMs(k.expiresAt);
          const expired = expires !== null && expires <= now;
          const name = k.name || t("keys.unnamed");
          return (
            <li key={k.id} className="card rise flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:gap-5 sm:p-5" style={{ "--i": Math.min(i, 8) } as React.CSSProperties}>
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-secondary text-primary"><KeyRound className="size-[1.1rem]" aria-hidden="true" /></span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="truncate font-display text-base font-semibold">{name}</h3>
                    {expired && <Badge variant="danger">{t("keys.expired")}</Badge>}
                  </div>
                  <code className="block truncate font-mono text-xs text-muted-foreground" title={t("keys.col.key")}>{masked(k)}</code>
                </div>
              </div>
              <dl className="grid grid-cols-2 gap-x-6 gap-y-1.5 text-xs text-muted-foreground sm:flex sm:flex-wrap sm:justify-end">
                <Meta icon={Clock} label={t("keys.col.created")}>{created ? f.date(created) : "-"}</Meta>
                <Meta icon={Clock} label={t("keys.col.lastUsed")}>{last ? f.relative(last, now) : t("keys.neverUsed")}</Meta>
                <Meta icon={Clock} label={t("keys.col.expires")}>{expires === null ? t("keys.never") : expired ? f.date(expires) : f.relative(expires, now)}</Meta>
                <Meta icon={Gauge} label={t("keys.col.rateLimit")}>{rate(k)}</Meta>
              </dl>
              <Button variant="destructive" size="sm" aria-label={t("keys.revokeLabel", { name })} onClick={() => setTarget(k)}>
                <Trash2 className="size-4" aria-hidden="true" />
                {t("keys.revoke")}
              </Button>
            </li>
          );
        })}
      </ul>
      <ConfirmDialog
        open={target !== null}
        onOpenChange={(o) => !o && setTarget(null)}
        title={t("revokeDialog.title")}
        description={t("revokeDialog.body", { name: target?.name || t("keys.unnamed") })}
        confirmLabel={t("revokeDialog.confirm")}
        destructive
        onConfirm={async () => {
          if (!target) return;
          await del.mutateAsync(target.id);
          toast.success(t("revokeDialog.done"));
        }}
      />
    </>
  );
}
