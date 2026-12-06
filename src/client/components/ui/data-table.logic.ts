import { clampPage, pageCount } from "./pagination.logic";

export type SortDir = "asc" | "desc";

/** Everything the server needs to produce one page of rows. */
export interface TableState {
  /** 1-based. */
  page: number;
  pageSize: number;
  sort: { id: string; dir: SortDir } | null;
  search: string;
  /** Column id -> selected value; absent = no filter. */
  filters: Record<string, string>;
}

export type TableAction =
  | { type: "page"; page: number }
  | { type: "pageSize"; pageSize: number }
  | { type: "sort"; id: string }
  | { type: "search"; search: string }
  | { type: "filter"; id: string; value: string | null }
  | { type: "clamp"; total: number }
  | { type: "reset" };

export const DEFAULT_PAGE_SIZE = 20;

export function initialTableState(overrides: Partial<TableState> = {}): TableState {
  return { page: 1, pageSize: DEFAULT_PAGE_SIZE, sort: null, search: "", filters: {}, ...overrides };
}

/** Sorting cycles asc -> desc -> none; any change that alters the result set returns to page 1. */
export function tableReducer(state: TableState, action: TableAction): TableState {
  switch (action.type) {
    case "page":
      return { ...state, page: Math.max(1, Math.floor(action.page)) };
    case "pageSize":
      return { ...state, pageSize: action.pageSize, page: 1 };
    case "sort": {
      const cur = state.sort;
      const next = cur?.id !== action.id ? { id: action.id, dir: "asc" as const } : cur.dir === "asc" ? { id: action.id, dir: "desc" as const } : null;
      return { ...state, sort: next, page: 1 };
    }
    case "search":
      return state.search === action.search ? state : { ...state, search: action.search, page: 1 };
    case "filter": {
      const filters = { ...state.filters };
      if (action.value === null) delete filters[action.id];
      else filters[action.id] = action.value;
      return { ...state, filters, page: 1 };
    }
    case "clamp": {
      const page = clampPage(state.page, pageCount(action.total, state.pageSize));
      return page === state.page ? state : { ...state, page };
    }
    case "reset":
      return initialTableState({ pageSize: state.pageSize });
  }
}

/** True when a search or filter narrows the result (decides between "empty" and "no results"). */
export function hasActiveQuery(state: TableState): boolean {
  return state.search.trim() !== "" || Object.keys(state.filters).length > 0;
}
