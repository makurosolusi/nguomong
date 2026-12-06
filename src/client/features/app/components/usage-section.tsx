import { BarChart3 } from "lucide-react";
import { useMemo, useReducer } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router";
import { DataTable, type Column } from "../../../components/data-table";
import { Label, Select, initialTableState, tableReducer } from "../../../components/ui";
import { USAGE_RANGES } from "../../../../shared/admin.schema";
import { usePagedUsage } from "../lib/app-queries";
import { sourceLabel } from "../lib/source-label";
import { useAppFormat } from "../lib/use-app-format";
import type { UsageRow } from "../lib/usage.logic";

const DEFAULT_RANGE = "30d";
const PAGE_SIZES = [10, 20, 50];

/** Per-key, per-day usage with a range picker and server-side paging (`GET /api/me/usage`). */
export function UsageSection({ keyNames }: { keyNames: ReadonlyMap<string, string> }) {
  const { t } = useTranslation("app");
  const f = useAppFormat();
  const [params, setParams] = useSearchParams();
  const asked = params.get("range");
  const range = USAGE_RANGES.find((r) => r === asked) ?? DEFAULT_RANGE;
  const [state, dispatch] = useReducer(tableReducer, undefined, () => initialTableState({ pageSize: PAGE_SIZES[0] }));
  const q = usePagedUsage(range, state.pageSize, (state.page - 1) * state.pageSize);

  const columns = useMemo<Column<UsageRow>[]>(
    () => [
      { id: "day", header: t("usage.col.day"), cell: (r) => <span className="tabular-nums">{f.day(r.day)}</span> },
      { id: "source", header: t("usage.col.source"), cell: (r) => <span className="font-medium">{sourceLabel(r.subject, keyNames, t)}</span> },
      { id: "requests", header: t("usage.col.requests"), className: "text-right tabular-nums", cell: (r) => f.number(r.requests) },
      { id: "chars", header: t("usage.col.chars"), className: "text-right tabular-nums", cell: (r) => f.number(r.chars) },
      { id: "audio", header: t("usage.col.audio"), className: "text-right tabular-nums", cell: (r) => t("kpi.audioValue", { value: f.minutes(r.audioMs) }) },
      { id: "errors", header: t("usage.col.errors"), className: "text-right tabular-nums", cell: (r) => <span className={r.errors > 0 ? "text-danger" : "text-muted"}>{f.number(r.errors)}</span> },
    ],
    [t, f, keyNames],
  );

  const pickRange = (next: string) => {
    dispatch({ type: "page", page: 1 });
    setParams((p) => {
      const n = new URLSearchParams(p);
      n.set("range", next);
      return n;
    }, { replace: true });
  };

  return (
    <section aria-labelledby="usage-title" className="grid gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="usage-title" className="font-display text-lg font-semibold">{t("usage.title")}</h2>
          <p className="text-sm text-muted">{t("usage.subtitle")}</p>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="usage-range" className="field-label">{t("usage.range")}</Label>
          <Select id="usage-range" className="w-44" value={range} onValueChange={pickRange} options={USAGE_RANGES.map((r) => ({ value: r, label: t(`usage.ranges.${r}`) }))} />
        </div>
      </div>
      {/* ponytail: DataTable always renders a search box and /api/me/usage has no search param; hidden here until DataTable gets a `searchable={false}` prop. */}
      <div className="[&_div:has(>input[type=search])]:hidden">
        <DataTable
          columns={columns}
          rows={q.data?.items}
          total={q.data?.total ?? 0}
          state={state}
          dispatch={dispatch}
          rowKey={(r) => `${r.day}|${r.subject}`}
          loading={q.isPending}
          fetching={q.isFetching && !q.isPending}
          error={q.isError ? t("usage.error") : null}
          onRetry={() => void q.refetch()}
          caption={t("usage.caption")}
          pageSizes={PAGE_SIZES}
          empty={
            <div className="grid justify-items-center gap-2">
              <BarChart3 className="size-7 text-muted" aria-hidden="true" />
              <p className="font-medium">{t("usage.empty.title")}</p>
              <p className="max-w-sm text-sm text-muted">{t("usage.empty.body")}</p>
            </div>
          }
        />
      </div>
    </section>
  );
}
