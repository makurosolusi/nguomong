import { useMutation, useQuery, useQueryClient, keepPreviousData } from "@tanstack/react-query";
import { createKey, deleteKey, fetchUsage, listKeys, type ExpiryDays } from "./keys-api";
import { KPI_DAYS } from "./usage.logic";

const KEYS_KEY = ["app", "keys"] as const;
const USAGE_KEY = ["app", "usage"] as const;
/** The server caps `limit` at 100; seven days of a few keys fit in one page. */
export const DASHBOARD_USAGE_LIMIT = 100;

export const useKeys = () => useQuery({ queryKey: KEYS_KEY, queryFn: listKeys });

/** Last-7-days rows for the dashboard (KPIs, sparkline, recent activity). */
export const useWeekUsage = () => useQuery({ queryKey: [...USAGE_KEY, "week"], queryFn: () => fetchUsage(`${KPI_DAYS}d`, DASHBOARD_USAGE_LIMIT, 0) });

/** One page of the usage table; the previous page stays on screen while the next loads. */
export const usePagedUsage = (range: string, limit: number, offset: number) =>
  useQuery({ queryKey: [...USAGE_KEY, range, limit, offset], queryFn: () => fetchUsage(range, limit, offset), placeholderData: keepPreviousData });

export function useCreateKey() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { name: string; expiryDays: ExpiryDays }) => createKey(v.name, v.expiryDays),
    onSuccess: () => qc.invalidateQueries({ queryKey: KEYS_KEY }),
  });
}

export function useDeleteKey() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: deleteKey,
    onSuccess: () => qc.invalidateQueries({ queryKey: KEYS_KEY }),
  });
}
