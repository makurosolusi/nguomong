import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import type { AdminUser, BanBody, RejectBody } from "../../../../shared/admin.schema";
import type { OffsetPage } from "../../../../shared/page.schema";
import { adminApi, type UsageParams } from "./admin-api";
import type { UserQueryParams } from "./user-query";

const USERS = ["admin", "users"] as const;
const DAY_MS = 86_400_000;

export const useAdminStats = () => useQuery({ queryKey: ["admin", "stats"], queryFn: adminApi.stats });

/** One page of users; keeps the previous page on screen while the next one loads. */
export const useAdminUsers = (params: UserQueryParams) =>
  useQuery({ queryKey: [...USERS, params], queryFn: () => adminApi.users(params), placeholderData: keepPreviousData });

export const useAdminUsage = (params: UsageParams) =>
  useQuery({ queryKey: ["admin", "usage", params], queryFn: () => adminApi.usage(params), placeholderData: keepPreviousData });

type UserPage = OffsetPage<AdminUser>;
type Snapshot = [readonly unknown[], UserPage | undefined][];

/** Applies `edit` to every cached users page and returns the previous values so a failed call can roll back. */
async function patchUserPages(qc: QueryClient, edit: (page: UserPage) => UserPage): Promise<Snapshot> {
  await qc.cancelQueries({ queryKey: USERS });
  const snapshot = qc.getQueriesData<UserPage>({ queryKey: USERS });
  qc.setQueriesData<UserPage>({ queryKey: USERS }, (page) => (page ? edit(page) : page));
  return snapshot;
}

const mapUser = (id: string, patch: (u: AdminUser) => AdminUser) => (page: UserPage): UserPage => ({
  ...page,
  items: page.items.map((u) => (u.id === id ? patch(u) : u)),
});

/** Wires optimistic edit + rollback + refetch for one user mutation. */
function useUserMutation<V extends { id: string }>(mutationFn: (v: V) => Promise<unknown>, edit: (v: V) => (page: UserPage) => UserPage) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn,
    onMutate: (v: V) => patchUserPages(qc, edit(v)),
    onError: (_e, _v, snapshot) => snapshot?.forEach(([key, data]) => qc.setQueryData(key, data)),
    onSettled: () => Promise.all([qc.invalidateQueries({ queryKey: USERS }), qc.invalidateQueries({ queryKey: ["admin", "stats"] })]),
  });
}

/** Ban shows the badge at once; the server's response replaces it on refetch. */
export const useBanUser = () =>
  useUserMutation<{ id: string; body: BanBody }>(
    ({ id, body }) => adminApi.ban(id, body),
    ({ id, body }) =>
      mapUser(id, (u) => ({
        ...u,
        banned: true,
        banReason: body.reason ?? null,
        banExpires: body.expiresInDays ? Date.now() + body.expiresInDays * DAY_MS : null,
      })),
  );

/** Approve flips the badge at once; on the Pending tab the row leaves when the list refetches. */
export const useApproveUser = () =>
  useUserMutation<{ id: string }>(({ id }) => adminApi.approve(id), ({ id }) => mapUser(id, (u) => ({ ...u, approvalStatus: "approved" })));

/** Reject bans the account with the reason, so the row shows as banned straight away. */
export const useRejectUser = () =>
  useUserMutation<{ id: string; body: RejectBody }>(
    ({ id, body }) => adminApi.reject(id, body),
    ({ id, body }) => mapUser(id, (u) => ({ ...u, banned: true, banReason: body.reason ?? null, banExpires: null })),
  );

export const useUnbanUser = () =>
  useUserMutation<{ id: string }>(({ id }) => adminApi.unban(id), ({ id }) => mapUser(id, (u) => ({ ...u, banned: false, banReason: null, banExpires: null })));

/** Delete drops the row at once and restores it if the server refuses. */
export const useDeleteUser = () =>
  useUserMutation<{ id: string }>(({ id }) => adminApi.remove(id), ({ id }) => (page) => ({
    ...page,
    items: page.items.filter((u) => u.id !== id),
    total: Math.max(0, page.total - 1),
  }));

/** Creating cannot be optimistic (the server assigns the id); it refetches the lists instead. */
export function useCreateUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: adminApi.createUser,
    onSuccess: () => Promise.all([qc.invalidateQueries({ queryKey: USERS }), qc.invalidateQueries({ queryKey: ["admin", "stats"] })]),
  });
}
