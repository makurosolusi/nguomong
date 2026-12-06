import { AlertTriangle, ArrowDown, ArrowUp, ArrowUpDown, MoreHorizontal, Search, SearchX, X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Button } from "./ui/button";
import { cn } from "./ui/cn";
import { hasActiveQuery, type TableAction, type TableState } from "./ui/data-table.logic";
import { Skeleton } from "./ui/display";
import { Input } from "./ui/field";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "./ui/menus";
import { Pagination } from "./ui/nav";
import { pageCount, rowRange } from "./ui/pagination.logic";
import { Select, type SelectOption } from "./ui/select";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "./ui/table";
import { useDebouncedCallback } from "./ui/use-debounced-callback";
import { useUiT } from "./ui/ui.strings";

const ALL = "__all__"; // Radix Select forbids an empty-string item value
const SKELETON_ROWS_MAX = 8;
const SEARCH_DEBOUNCE_MS = 300;
const DEFAULT_PAGE_SIZES = [10, 20, 50];

export interface Column<T> {
  id: string;
  /** Already-translated header text. */
  header: string;
  cell: (row: T) => ReactNode;
  /** Header becomes a button that cycles asc -> desc -> none. */
  sortable?: boolean;
  /** Adds a select above the table that sets `filters[id]`. */
  filter?: { label: string; options: SelectOption[] };
  className?: string;
}

export interface RowAction {
  label: string;
  onSelect: () => void;
  destructive?: boolean;
  icon?: ReactNode;
}

export interface DataTableProps<T> {
  columns: Column<T>[];
  /** The current page of rows; undefined until the first response. */
  rows: T[] | undefined;
  /** Total rows matching the query, across all pages. */
  total: number;
  state: TableState;
  dispatch: (action: TableAction) => void;
  rowKey: (row: T) => string;
  /** First load (no rows yet): shows skeleton rows. */
  loading?: boolean;
  /** Refetching with rows on screen: dims them without layout shift. */
  fetching?: boolean;
  /** Error message to show instead of rows; `onRetry` renders the retry button. */
  error?: string | null;
  onRetry?: () => void;
  /** Accessible table name (rendered as a visually hidden caption). */
  caption: string;
  searchPlaceholder?: string;
  /** Shown when the table is empty and no search/filter is active. */
  empty?: ReactNode;
  /** Returning an empty list hides the actions button for that row. */
  rowActions?: (row: T) => RowAction[];
  /** Accessible name of a row's actions button, e.g. "Actions for Ana". */
  rowActionsLabel?: (row: T) => string;
  pageSizes?: number[];
  /** Show the search box (default true); turn off when the endpoint has no search parameter. */
  searchable?: boolean;
  /** Extra controls placed beside the search box. */
  toolbar?: ReactNode;
}

/** Server-side paginated table: the caller owns `state` (see `tableReducer`) and fetches rows for it. */
export function DataTable<T>(props: DataTableProps<T>) {
  const { columns, rows, total, state, dispatch, rowKey, loading, fetching, error, onRetry, caption, searchPlaceholder, empty, rowActions, rowActionsLabel, pageSizes = DEFAULT_PAGE_SIZES, searchable = true, toolbar } = props;
  const tr = useUiT();
  const [query, setQuery] = useState(state.search);
  const pushSearch = useDebouncedCallback((search: string) => dispatch({ type: "search", search: search.trim() }), SEARCH_DEBOUNCE_MS);
  const pages = pageCount(total, state.pageSize);
  const { from, to } = rowRange(state.page, state.pageSize, total);
  const hasActions = Boolean(rowActions);
  const colCount = columns.length + (hasActions ? 1 : 0);
  const filterable = columns.filter((c) => c.filter);
  const sizeOptions = pageSizes.map((n) => ({ value: String(n), label: String(n) }));

  // A deletion or a narrower query can leave the current page past the end; pull it back.
  useEffect(() => {
    if (!loading && !error) dispatch({ type: "clamp", total });
  }, [total, state.pageSize, loading, error, dispatch]);

  const clearAll = () => {
    setQuery("");
    pushSearch.cancel();
    dispatch({ type: "reset" });
  };

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-end gap-3">
        {searchable && (
          <div className="relative min-w-52 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input
              type="search"
              value={query}
              aria-label={tr("table.search")}
              placeholder={searchPlaceholder ?? tr("table.search")}
              className="pl-9"
              onChange={(e) => {
                setQuery(e.target.value);
                pushSearch(e.target.value);
              }}
            />
          </div>
        )}
        {filterable.map((c) => (
          <Select
            key={c.id}
            aria-label={c.filter?.label}
            className="w-40"
            value={state.filters[c.id] ?? ALL}
            onValueChange={(v) => dispatch({ type: "filter", id: c.id, value: v === ALL ? null : v })}
            options={[{ value: ALL, label: `${c.filter?.label}: ${tr("table.allFilter")}` }, ...(c.filter?.options ?? [])]}
          />
        ))}
        {toolbar}
      </div>

      <div className="overflow-hidden rounded-xl border border-border bg-card/80 backdrop-blur-sm">
        <Table>
          <TableCaption className="sr-only">{caption}</TableCaption>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              {columns.map((c) => (
                <SortableHead key={c.id} column={c} state={state} dispatch={dispatch} />
              ))}
              {hasActions && (
                <TableHead className="w-12">
                  <span className="sr-only">{tr("table.rowActions")}</span>
                </TableHead>
              )}
            </TableRow>
          </TableHeader>
          <TableBody aria-busy={loading || fetching || undefined} className={cn("transition-opacity duration-200", fetching && "opacity-60")}>
            {error ? (
              <StateRow cols={colCount} role="alert" icon={<AlertTriangle className="size-6 text-destructive" aria-hidden="true" />} title={tr("table.errorTitle")} hint={error}>
                {onRetry && (
                  <Button size="sm" variant="outline" onClick={onRetry}>
                    {tr("table.retry")}
                  </Button>
                )}
              </StateRow>
            ) : loading || !rows ? (
              Array.from({ length: Math.min(state.pageSize, SKELETON_ROWS_MAX) }, (_, i) => (
                <TableRow key={i} className="hover:bg-transparent">
                  {Array.from({ length: colCount }, (_, j) => (
                    <TableCell key={j}>
                      <Skeleton className={j === 0 ? "w-3/4" : "w-1/2"} />
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : rows.length === 0 ? (
              hasActiveQuery(state) ? (
                <StateRow cols={colCount} icon={<SearchX className="size-6 text-muted-foreground" aria-hidden="true" />} title={tr("table.noResults")} hint={tr("table.noResultsHint")}>
                  <Button size="sm" variant="outline" onClick={clearAll}>
                    <X className="size-3.5" aria-hidden="true" />
                    {tr("table.clearFilters")}
                  </Button>
                </StateRow>
              ) : (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={colCount} className="py-12 text-center">
                    {empty ?? <span className="text-muted-foreground">{tr("table.noResults")}</span>}
                  </TableCell>
                </TableRow>
              )
            ) : (
              rows.map((row) => {
                const actions = rowActions?.(row) ?? [];
                return (
                  <TableRow key={rowKey(row)}>
                    {columns.map((c) => (
                      <TableCell key={c.id} className={c.className}>
                        {c.cell(row)}
                      </TableCell>
                    ))}
                    {hasActions && (
                      <TableCell className="w-12 py-2 text-right">
                        {actions.length > 0 && <RowMenu actions={actions} label={rowActionsLabel?.(row) ?? tr("table.rowActions")} />}
                      </TableCell>
                    )}
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
        <div className="flex items-center gap-3">
          <span aria-live="polite">{tr("table.range", { from, to, total })}</span>
          <Select
            aria-label={tr("table.rowsPerPage")}
            className="h-8 w-20 text-xs"
            value={String(state.pageSize)}
            onValueChange={(v) => dispatch({ type: "pageSize", pageSize: Number(v) })}
            options={sizeOptions}
          />
        </div>
        <Pagination page={state.page} pageCount={pages} onPageChange={(page) => dispatch({ type: "page", page })} />
      </div>
    </div>
  );
}

function SortableHead<T>({ column, state, dispatch }: { column: Column<T>; state: TableState; dispatch: DataTableProps<T>["dispatch"] }) {
  const tr = useUiT();
  const dir = state.sort?.id === column.id ? state.sort.dir : null;
  if (!column.sortable) return <TableHead className={column.className}>{column.header}</TableHead>;
  const Icon = dir === "asc" ? ArrowUp : dir === "desc" ? ArrowDown : ArrowUpDown;
  return (
    <TableHead aria-sort={dir === "asc" ? "ascending" : dir === "desc" ? "descending" : "none"} className={column.className}>
      <button
        type="button"
        onClick={() => dispatch({ type: "sort", id: column.id })}
        aria-label={`${tr("table.sortBy", { column: column.header })}${dir ? ` (${tr(dir === "asc" ? "table.sortedAsc" : "table.sortedDesc")})` : ""}`}
        className="-mx-2 inline-flex items-center gap-1.5 rounded-md px-2 py-1 uppercase transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
      >
        {column.header}
        <Icon className={cn("size-3.5", dir ? "text-primary" : "opacity-60")} aria-hidden="true" />
      </button>
    </TableHead>
  );
}

function RowMenu({ actions, label }: { actions: RowAction[]; label: string }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="size-8" aria-label={label}>
          <MoreHorizontal className="size-4" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {actions.map((a) => (
          <DropdownMenuItem key={a.label} destructive={a.destructive} onSelect={a.onSelect}>
            {a.icon}
            {a.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function StateRow({ cols, icon, title, hint, role, children }: { cols: number; icon: ReactNode; title: string; hint: string; role?: "alert"; children?: ReactNode }) {
  return (
    <TableRow className="hover:bg-transparent">
      <TableCell colSpan={cols}>
        <div role={role} className="grid justify-items-center gap-2 py-10 text-center">
          {icon}
          <p className="font-medium">{title}</p>
          <p className="max-w-sm text-sm text-muted-foreground">{hint}</p>
          {children}
        </div>
      </TableCell>
    </TableRow>
  );
}
