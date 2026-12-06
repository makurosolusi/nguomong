import { UserPlus, UsersRound } from "lucide-react";
import { useMemo, useReducer, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router";
import { toast } from "sonner";
import type { AdminUser } from "../../../../shared/admin.schema";
import { ConfirmDialog } from "../../../components/confirm-dialog";
import { DataTable, type Column } from "../../../components/data-table";
import { Badge, Button, initialTableState, tableReducer } from "../../../components/ui";
import { BanDialog } from "../components/ban-dialog";
import { CreateUserDialog } from "../components/create-user-dialog";
import { useActor } from "../components/admin-layout";
import { Initial, PageHeader, RoleBadge } from "../components/page-bits";
import { UserRowActions } from "../components/user-row-actions";
import { useAdminUsers, useBanUser, useCreateUser, useDeleteUser, useUnbanUser } from "../lib/admin-queries";
import type { RowAction } from "../lib/user-policy";
import { userListQuery } from "../lib/user-query";
import "../admin.strings";

type Pending = { action: RowAction; user: AdminUser } | null;

/** `/admin/users`: searchable, filterable, sortable user table with ban / unban / delete and account creation. */
export function UsersPage() {
  const { t, i18n } = useTranslation("admin");
  const actor = useActor();
  const [params] = useSearchParams();
  const [state, dispatch] = useReducer(tableReducer, params.get("banned") === "true", (banned) => initialTableState(banned ? { filters: { banned: "true" } } : {}));
  const query = useAdminUsers(userListQuery(state));
  const ban = useBanUser();
  const unban = useUnbanUser();
  const remove = useDeleteUser();
  const create = useCreateUser();
  const [pending, setPending] = useState<Pending>(null);
  const [creating, setCreating] = useState(false);

  const date = useMemo(() => new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium" }), [i18n.language]);
  const roleOptions = (["user", "admin", "super_admin"] as const).map((r) => ({ value: r, label: t(`role.${r}`) }));

  const columns: Column<AdminUser>[] = [
    {
      id: "name",
      header: t("users.columns.user"),
      sortable: true,
      cell: (u) => (
        <div className="flex min-w-0 items-center gap-3">
          <Initial name={u.name} />
          <div className="grid min-w-0">
            <span className="flex items-center gap-2 font-medium">
              <span className="truncate">{u.name}</span>
              {u.id === actor.id && <Badge variant="accent">{t("users.you")}</Badge>}
            </span>
            <span className="truncate text-xs text-muted-foreground md:hidden">{u.email}</span>
            <span className="mt-1 flex flex-wrap gap-1 sm:hidden">{u.role !== "user" && <RoleBadge role={u.role} />}{u.banned && <Badge variant="danger">{t("users.status.banned")}</Badge>}</span>
          </div>
        </div>
      ),
    },
    { id: "email", header: t("users.columns.email"), sortable: true, className: "hidden md:table-cell", cell: (u) => <span className="text-muted-foreground">{u.email}</span> },
    { id: "role", header: t("users.columns.role"), sortable: true, className: "hidden sm:table-cell", filter: { label: t("users.filters.role"), options: roleOptions }, cell: (u) => <RoleBadge role={u.role} /> },
    {
      id: "banned",
      header: t("users.columns.status"),
      filter: { label: t("users.filters.status"), options: [{ value: "true", label: t("users.filters.banned") }, { value: "false", label: t("users.filters.active") }] },
      className: "hidden sm:table-cell",
      cell: (u) =>
        u.banned ? (
          <div className="grid gap-0.5" title={u.banReason ? t("users.status.reason", { reason: u.banReason }) : undefined}>
            <Badge variant="danger" className="w-fit">{t("users.status.banned")}</Badge>
            <span className="text-xs text-muted-foreground">{u.banExpires ? t("users.status.until", { date: date.format(u.banExpires) }) : t("users.status.forever")}</span>
          </div>
        ) : (
          <Badge variant="success">{t("users.status.active")}</Badge>
        ),
    },
    { id: "createdAt", header: t("users.columns.joined"), sortable: true, className: "hidden lg:table-cell", cell: (u) => <span className="text-muted-foreground tabular-nums">{date.format(u.createdAt)}</span> },
    { id: "actions", header: t("users.columns.actions"), className: "w-24 text-right", cell: (u) => <UserRowActions user={u} actor={actor} onAction={(action, user) => setPending({ action, user })} /> },
  ];

  const done = (key: "banned" | "unbanned" | "deleted", name: string) => toast.success(t(`users.toast.${key}`, { name }));
  const fail = (e: unknown) => {
    toast.error(t("users.toast.failed", { message: e instanceof Error ? e.message : String(e) }));
    throw e;
  };
  const target = pending?.user;

  return (
    <div className="mx-auto grid w-full max-w-6xl gap-6 p-4 sm:p-6">
      <PageHeader
        title={t("users.title")}
        subtitle={t("users.subtitle")}
        actions={
          <Button variant="gradient" onClick={() => setCreating(true)}>
            <UserPlus className="size-4" aria-hidden="true" />
            {t("users.create")}
          </Button>
        }
      />

      <DataTable
        columns={columns}
        rows={query.data?.items}
        total={query.data?.total ?? 0}
        state={state}
        dispatch={dispatch}
        rowKey={(u) => u.id}
        loading={query.isPending}
        fetching={query.isFetching && !query.isPending}
        error={query.error && !query.data ? query.error.message : null}
        onRetry={() => void query.refetch()}
        caption={t("users.caption")}
        searchPlaceholder={t("users.search")}
        empty={
          <div className="grid justify-items-center gap-2">
            <UsersRound className="size-8 text-muted-foreground" aria-hidden="true" />
            <p className="font-medium">{t("users.empty.title")}</p>
            <p className="text-sm text-muted-foreground">{t("users.empty.hint")}</p>
          </div>
        }
      />

      <BanDialog
        name={pending?.action === "ban" ? (target?.name ?? null) : null}
        onClose={() => setPending(null)}
        onConfirm={async (body) => {
          if (!target) return;
          await ban.mutateAsync({ id: target.id, body }).catch(fail);
          done("banned", target.name);
        }}
      />
      <ConfirmDialog
        open={pending?.action === "unban"}
        onOpenChange={(open) => !open && setPending(null)}
        title={t("users.unban.title", { name: target?.name })}
        description={t("users.unban.description")}
        confirmLabel={t("users.unban.confirm")}
        onConfirm={async () => {
          if (!target) return;
          await unban.mutateAsync({ id: target.id }).catch(fail);
          done("unbanned", target.name);
        }}
      />
      <ConfirmDialog
        open={pending?.action === "delete"}
        onOpenChange={(open) => !open && setPending(null)}
        title={t("users.delete.title", { name: target?.name })}
        description={t("users.delete.description")}
        confirmLabel={t("users.delete.confirm")}
        destructive
        typedConfirmation={target?.email}
        onConfirm={async () => {
          if (!target) return;
          await remove.mutateAsync({ id: target.id }).catch(fail);
          done("deleted", target.name);
        }}
      />
      <CreateUserDialog
        open={creating}
        onOpenChange={setCreating}
        actorRole={actor.role}
        onCreate={async (body) => {
          await create.mutateAsync(body);
          toast.success(t("users.toast.created", { name: body.name }));
        }}
      />
    </div>
  );
}
