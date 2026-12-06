import { useQueryClient } from "@tanstack/react-query";
import { Eye, Search, ShieldCheck, Users } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useRouteLoaderData } from "react-router";
import { toast } from "sonner";
import { ROLES, ROLE_LABELS, type Role } from "../../../../shared/roles";
import type { Session } from "../../../../shared/session.schema";
import { Toaster } from "../../../components/toaster";
import { ConfirmDialog } from "../../../components/confirm-dialog";
import { Avatar, AvatarFallback, Badge, Button, Input, Select, Tooltip, TooltipContent, TooltipProvider, TooltipTrigger, cn } from "../../../components/ui";
import { SESSION_KEY } from "../../../routes/session";
import { SHELL_ROUTE_ID } from "../../../routes/shell-route";
import { EmptyState, ErrorState, ListSkeleton, PageHeader } from "../components/page-chrome";
import { initials, relativeTime } from "../dev.logic";
import { devKeys, impersonateUser, setUserRole, useDevUsers } from "../dev.queries";
import { useDevT } from "../dev.strings";
import type { DevUser } from "../dev.types";

const ROLE_OPTIONS = ROLES.map((value) => ({ value, label: ROLE_LABELS[value] }));

type Pending = { kind: "role"; user: DevUser; role: Role } | { kind: "impersonate"; user: DevUser };

/** /dev/users: change roles (with a confirm step) and start impersonating a user. */
export function DevUsersPage() {
  const tr = useDevT();
  const { i18n } = useTranslation();
  const qc = useQueryClient();
  const session = useRouteLoaderData(SHELL_ROUTE_ID) as Session | undefined;
  const me = session?.user?.id;
  const { users, isPending, isError, error, refetch, hasNextPage, fetchNextPage, isFetchingNextPage } = useDevUsers();
  const [q, setQ] = useState("");
  const [pending, setPending] = useState<Pending | null>(null);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return needle ? users.filter((u) => `${u.name} ${u.email}`.toLowerCase().includes(needle)) : users;
  }, [users, q]);

  const confirm = async () => {
    if (!pending) return;
    const { user } = pending;
    if (pending.kind === "role") {
      await setUserRole(user.id, pending.role);
      await qc.invalidateQueries({ queryKey: devKeys.users });
      await qc.invalidateQueries({ queryKey: ["dev", "audit"] });
      toast.success(tr("users.changeRole.toast", { name: user.name || user.email, role: ROLE_LABELS[pending.role] }));
      return;
    }
    await impersonateUser(user.id);
    await qc.invalidateQueries({ queryKey: SESSION_KEY });
    window.location.assign("/"); // full reload so every cache and loader starts as the impersonated user
  };

  return (
    <TooltipProvider delayDuration={150}>
    <div className="mx-auto w-full max-w-5xl">
      <PageHeader icon={Users} title={tr("users.title")} subtitle={tr("users.subtitle")} />
      <div className="relative mb-4 max-w-md">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
        <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr("users.search")} aria-label={tr("users.search")} className="pl-9" />
      </div>

      {isError ? (
        <ErrorState message={error.message} onRetry={() => void refetch()} />
      ) : isPending ? (
        <ListSkeleton />
      ) : users.length === 0 ? (
        <EmptyState icon={Users} title={tr("users.empty")} />
      ) : shown.length === 0 ? (
        <EmptyState icon={Search} title={tr("users.noMatch", { q })} />
      ) : (
        <>
          <p className="mb-2 text-xs text-muted" aria-live="polite">{tr("users.count", { count: shown.length })}</p>
          <ul className="grid gap-2">
            {shown.map((u) => (
              <UserRow key={u.id} user={u} isMe={u.id === me} locale={i18n.language} onRole={(role) => setPending({ kind: "role", user: u, role })} onImpersonate={() => setPending({ kind: "impersonate", user: u })} />
            ))}
          </ul>
          {hasNextPage && (
            <div className="mt-4 grid place-items-center">
              <Button variant="outline" loading={isFetchingNextPage} onClick={() => void fetchNextPage()}>{tr("common.loadMore")}</Button>
            </div>
          )}
        </>
      )}

      <ConfirmDialog
        open={pending !== null}
        onOpenChange={(open) => !open && setPending(null)}
        destructive={pending?.kind === "role" && pending.user.role === "super_admin"}
        title={pending?.kind === "role" ? tr("users.changeRole.title", { name: pending.user.name || pending.user.email }) : tr("users.impersonateDialog.title", { name: pending?.user.name || pending?.user.email })}
        description={
          pending?.kind === "role"
            ? tr("users.changeRole.body", { name: pending.user.name || pending.user.email, from: ROLE_LABELS[pending.user.role], to: ROLE_LABELS[pending.role] })
            : tr("users.impersonateDialog.body", { name: pending?.user.name, email: pending?.user.email })
        }
        confirmLabel={pending?.kind === "role" ? tr("users.changeRole.confirm") : tr("users.impersonateDialog.confirm")}
        onConfirm={confirm}
      />
    </div>
      <Toaster />
    </TooltipProvider>
  );
}

interface RowProps {
  user: DevUser;
  isMe: boolean;
  locale: string;
  onRole: (role: Role) => void;
  onImpersonate: () => void;
}

function UserRow({ user, isMe, locale, onRole, onImpersonate }: RowProps) {
  const tr = useDevT();
  const name = user.name || user.email;
  const blocked = user.role === "super_admin" ? tr("users.cannotImpersonate") : isMe ? tr("users.cannotSelf") : null;
  return (
    <li className="card flex flex-wrap items-center gap-x-4 gap-y-3 p-3.5 sm:p-4">
      <div className="flex min-w-0 flex-1 basis-56 items-center gap-3">
        <Avatar className="size-10">
          <AvatarFallback className={cn("bg-[image:var(--grad)] text-xs font-semibold text-[color:var(--grad-ink)]")}>{initials(user.name, user.email)}</AvatarFallback>
        </Avatar>
        <div className="min-w-0">
          <p className="flex items-center gap-2 truncate font-medium">
            <span className="truncate">{user.name || user.email}</span>
            {isMe && <Badge variant="accent">{tr("common.you")}</Badge>}
            {user.banned && <Badge variant="danger">{tr("users.banned")}</Badge>}
          </p>
          <p className="truncate text-sm text-muted">{user.email}</p>
          <p className="text-xs text-muted">{tr("users.joined", { time: relativeTime(user.createdAt, Date.now(), locale) })}</p>
        </div>
      </div>
      <div className="flex items-center gap-2">
        {user.role === "super_admin" && <ShieldCheck className="size-4 text-ok" aria-hidden="true" />}
        <Select value={user.role} onValueChange={(v) => v !== user.role && onRole(v as Role)} options={ROLE_OPTIONS} aria-label={tr("users.roleFor", { name })} className="h-9 w-36" />
      </div>
      <Tooltip>
        <TooltipTrigger asChild>
          {/* a disabled button swallows hover, so the tooltip hangs off a wrapper */}
          <span>
            <Button variant="outline" size="sm" disabled={blocked !== null} onClick={onImpersonate} aria-label={tr("users.impersonateFor", { name })}>
              <Eye className="size-4" aria-hidden="true" />
              {tr("users.impersonate")}
            </Button>
          </span>
        </TooltipTrigger>
        {blocked && <TooltipContent>{blocked}</TooltipContent>}
      </Tooltip>
    </li>
  );
}
