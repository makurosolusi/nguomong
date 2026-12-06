import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import type { Role } from "../../../shared/roles";
import { devRequest, fetchReady, queryString } from "./dev.api";
import { flattenPages } from "./dev.logic";
import type { AuditItem, DevInfo, DevSetting, DevUser, Page } from "./dev.types";

export const INFO_REFRESH_MS = 30_000;
export const READY_POLL_MS = 3_000;
const PAGE_SIZE = 30;

export const devKeys = {
  info: ["dev", "info"] as const,
  ready: ["dev", "ready"] as const,
  users: ["dev", "users"] as const,
  settings: ["dev", "settings"] as const,
  audit: (action: string, actor: string) => ["dev", "audit", action, actor] as const,
};

export const useDevInfo = () => useQuery({ queryKey: devKeys.info, queryFn: ({ signal }) => devRequest<DevInfo>("GET", "/api/dev/info", undefined, signal), refetchInterval: INFO_REFRESH_MS });

/** Live engine and asset status; keeps polling while the page is open. */
export const useReady = () => useQuery({ queryKey: devKeys.ready, queryFn: ({ signal }) => fetchReady(signal), refetchInterval: READY_POLL_MS });

export const useDevSettings = () =>
  useQuery({ queryKey: devKeys.settings, queryFn: ({ signal }) => devRequest<{ items: DevSetting[] }>("GET", "/api/dev/settings", undefined, signal).then((r) => r.items) });

/** All users, fetched page by page with the string id cursor. */
export function useDevUsers() {
  const q = useInfiniteQuery({
    queryKey: devKeys.users,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) => devRequest<Page<DevUser, string>>("GET", `/api/dev/users${queryString({ limit: 100, cursor: pageParam })}`, undefined, signal),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  return { ...q, users: flattenPages(q.data?.pages, (u) => u.id) };
}

/** Audit rows newest first; `action` and `actor` are server-side filters. */
export function useAuditLog(action: string, actor: string) {
  const q = useInfiniteQuery({
    queryKey: devKeys.audit(action, actor),
    initialPageParam: undefined as number | undefined,
    queryFn: ({ pageParam, signal }) =>
      devRequest<Page<AuditItem>>("GET", `/api/dev/audit-log${queryString({ limit: PAGE_SIZE, cursor: pageParam, action, actor })}`, undefined, signal),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  return { ...q, rows: flattenPages(q.data?.pages, (r) => r.id) };
}

export const setUserRole = (id: string, role: Role) => devRequest<{ id: string; role: Role }>("POST", `/api/dev/users/${encodeURIComponent(id)}/role`, { role });
export const impersonateUser = (id: string) => devRequest<unknown>("POST", `/api/dev/users/${encodeURIComponent(id)}/impersonate`, {});
export const saveSetting = (key: string, value: string) => devRequest<{ restartRequired: boolean }>("PUT", `/api/dev/settings/${encodeURIComponent(key)}`, { value });
export const resetSetting = (key: string) => devRequest<{ restartRequired: boolean }>("DELETE", `/api/dev/settings/${encodeURIComponent(key)}`);
