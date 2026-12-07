import { ROLES, type Role } from "../../../../shared/roles";
import { USER_SORTS, type UserListQuery } from "../../../../shared/admin.schema";
import type { TableState } from "../../../components/ui/data-table.logic";

type UserSort = (typeof USER_SORTS)[number];
const isSort = (id: string): id is UserSort => USER_SORTS.some((s) => s === id);
const isRole = (v: string): v is Role => ROLES.some((r) => r === v);

export type UserQueryParams = Partial<Record<keyof UserListQuery, string>>;

/** Table state -> `GET /api/admin/users` query. Unknown sort ids and filter values are dropped, never sent. */
export function userListQuery(state: TableState): UserQueryParams {
  const q: UserQueryParams = {
    limit: String(state.pageSize),
    offset: String((state.page - 1) * state.pageSize),
  };
  const search = state.search.trim();
  if (search) q.search = search;
  const role = state.filters.role;
  if (role && isRole(role)) q.role = role;
  const banned = state.filters.banned;
  if (banned === "true" || banned === "false") q.banned = banned;
  if (state.filters.approval === "pending") q.approval = "pending";
  if (state.sort && isSort(state.sort.id)) {
    q.sort = state.sort.id;
    q.order = state.sort.dir;
  }
  return q;
}
