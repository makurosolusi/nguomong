import { ChevronRight, ScrollText, SearchX } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Badge, Button, Input, Select, cn } from "../../../components/ui";
import { UserRef } from "../components/user-ref";
import { EmptyState, ErrorState, ListSkeleton, PageHeader } from "../components/page-chrome";
import { AUDIT_ACTIONS, auditActionKey, auditTone, relativeTime } from "../dev.logic";
import { useAuditLog } from "../dev.queries";
import { useDevT } from "../dev.strings";
import type { AuditItem } from "../dev.types";

const ALL = "__all__"; // Radix Select forbids an empty-string item value
const ACTOR_DEBOUNCE_MS = 350;
const TONE_VARIANT = { neutral: "neutral", accent: "accent", success: "success", danger: "danger" } as const;

/** /dev/audit-log: newest-first infinite list with action and actor filters and expandable JSON. */
export function DevAuditPage() {
  const tr = useDevT();
  const [action, setAction] = useState("");
  const [actorInput, setActorInput] = useState("");
  const [actor, setActor] = useState("");
  const sentinel = useRef<HTMLDivElement>(null);
  const { rows, isPending, isError, error, refetch, hasNextPage, fetchNextPage, isFetchingNextPage, isFetching } = useAuditLog(action, actor);

  useEffect(() => {
    const id = setTimeout(() => setActor(actorInput.trim()), ACTOR_DEBOUNCE_MS);
    return () => clearTimeout(id);
  }, [actorInput]);

  // Infinite scroll: fetch the next page when the sentinel scrolls into view; the button below is the keyboard/no-IO fallback.
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !hasNextPage || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && !isFetchingNextPage && void fetchNextPage(), { rootMargin: "240px" });
    io.observe(el);
    return () => io.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage, rows.length]);

  const filtered = action !== "" || actor !== "";
  const options = [{ value: ALL, label: tr("audit.allActions") }, ...AUDIT_ACTIONS.map((a) => ({ value: a, label: tr(`audit.actions.${auditActionKey(a)}`) }))];

  return (
    <div className="mx-auto w-full max-w-4xl">
      <PageHeader icon={ScrollText} title={tr("audit.title")} subtitle={tr("audit.subtitle")} />
      <div className="mb-4 flex flex-wrap gap-3">
        <Select value={action || ALL} onValueChange={(v) => setAction(v === ALL ? "" : v)} options={options} aria-label={tr("audit.actionFilter")} className="h-10 w-full sm:w-64" />
        <Input value={actorInput} onChange={(e) => setActorInput(e.target.value)} placeholder={tr("audit.actorFilter")} aria-label={tr("audit.actorFilter")} spellCheck={false} className="w-full font-mono sm:w-72" />
      </div>

      {isError ? (
        <ErrorState message={error.message} onRetry={() => void refetch()} />
      ) : isPending ? (
        <ListSkeleton rows={6} />
      ) : rows.length === 0 ? (
        filtered ? <EmptyState icon={SearchX} title={tr("audit.noMatch")} /> : <EmptyState icon={ScrollText} title={tr("audit.empty")} hint={tr("audit.emptyHint")} />
      ) : (
        <>
          <ol className={cn("relative grid gap-2 transition-opacity", isFetching && !isFetchingNextPage && "opacity-60")}>
            {rows.map((row) => (
              <AuditRow key={row.id} row={row} />
            ))}
          </ol>
          <div ref={sentinel} className="mt-4 grid place-items-center">
            {hasNextPage ? (
              <Button variant="outline" size="sm" loading={isFetchingNextPage} onClick={() => void fetchNextPage()}>{tr("common.loadMore")}</Button>
            ) : (
              <p className="text-xs text-muted-foreground">{tr("common.endOfList")}</p>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function AuditRow({ row }: { row: AuditItem }) {
  const tr = useDevT();
  const { i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const label = tr(`audit.actions.${auditActionKey(row.action)}`, { defaultValue: row.action });
  const hasData = row.data !== null && row.data !== undefined;
  const absolute = new Date(row.createdAt).toLocaleString(i18n.language);
  return (
    <li className="card overflow-hidden">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-3 p-3.5 text-left transition-colors hover:bg-secondary/50"
      >
        <ChevronRight className={cn("size-4 shrink-0 text-muted-foreground transition-transform duration-200", open && "rotate-90")} aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={TONE_VARIANT[auditTone(row.action)]}>{label}</Badge>
            {row.targetType && <span className="truncate font-mono text-xs text-muted-foreground">{row.targetType}{row.targetId && row.targetType !== "user" ? `:${row.targetId}` : ""}</span>}
            {row.targetId && row.targetType === "user" && <UserRef id={row.targetId} name={row.targetName} email={row.targetEmail} className="text-xs text-muted-foreground" />}
          </div>
          <p className="mt-1 flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
            <span className="shrink-0">{tr("audit.actor")}:</span>
            {row.actorUserId ? <UserRef id={row.actorUserId} name={row.actorName} email={row.actorEmail} /> : tr("audit.system")}
            {row.ip && <span className="hidden shrink-0 font-mono sm:inline">· {row.ip}</span>}
          </p>
        </div>
        <time dateTime={new Date(row.createdAt).toISOString()} title={absolute} className="shrink-0 text-xs text-muted-foreground tabular-nums">
          {relativeTime(row.createdAt, Date.now(), i18n.language)}
        </time>
      </button>
      {open && (
        <div className="border-t border-border bg-secondary/40 p-3.5">
          {hasData ? (
            <pre className="max-h-72 overflow-auto rounded-lg bg-background/60 p-3 font-mono text-xs leading-relaxed">{JSON.stringify(row.data, null, 2)}</pre>
          ) : (
            <p className="text-xs text-muted-foreground">{tr("audit.noData")}</p>
          )}
          <p className="mt-2 text-[0.7rem] break-all text-muted-foreground">{absolute}{row.ip ? ` · ${row.ip}` : ""}{row.userAgent ? ` · ${row.userAgent}` : ""}</p>
        </div>
      )}
    </li>
  );
}
