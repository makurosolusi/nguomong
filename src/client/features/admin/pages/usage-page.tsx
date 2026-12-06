import { AlertTriangle, BarChart3 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { USAGE_RANGES, type UsageQuery } from "../../../../shared/admin.schema";
import { Button, Pagination, Skeleton, Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow, Tabs, TabsList, TabsTrigger, cn, pageCount, rowRange } from "../../../components/ui";
import { Initial, PageHeader } from "../components/page-bits";
import { useAdminUsage } from "../lib/admin-queries";
import { compact, formatAudio, share } from "../lib/kpi";
import "../admin.strings";

const PAGE_SIZE = 20;
type Range = UsageQuery["range"];

/** `/admin/usage`: per-user request, character and audio totals for a selectable period. */
export function UsagePage() {
  const { t, i18n } = useTranslation("admin");
  const lng = i18n.language;
  const [range, setRange] = useState<Range>("7d");
  const [page, setPage] = useState(1);
  const query = useAdminUsage({ range, limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE });
  const rows = query.data?.items;
  const total = query.data?.total ?? 0;
  const nf = new Intl.NumberFormat(lng);
  const { from, to } = rowRange(page, PAGE_SIZE, total);
  const pageRequests = rows?.reduce((s, r) => s + r.requests, 0) ?? 0;
  const maxRequests = rows?.reduce((m, r) => Math.max(m, r.requests), 0) ?? 0;
  const sum = (pick: (r: NonNullable<typeof rows>[number]) => number) => rows?.reduce((s, r) => s + pick(r), 0) ?? 0;
  const cols = 5;

  return (
    <div className="mx-auto grid w-full max-w-6xl gap-6 p-4 sm:p-6">
      <PageHeader
        title={t("usage.title")}
        subtitle={t("usage.subtitle")}
        actions={
          <Tabs value={range} onValueChange={(v) => { setRange(v as Range); setPage(1); }}>
            <TabsList aria-label={t("usage.range")}>
              {USAGE_RANGES.map((r) => (
                <TabsTrigger key={r} value={r}>{t(`usage.ranges.${r}`)}</TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        }
      />

      <div className="overflow-hidden rounded-xl border border-border bg-card/80 backdrop-blur-sm">
        <Table>
          <TableCaption className="sr-only">{t("usage.caption")}</TableCaption>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>{t("usage.columns.user")}</TableHead>
              <TableHead className="text-right">{t("usage.columns.requests")}</TableHead>
              <TableHead className="hidden text-right sm:table-cell">{t("usage.columns.chars")}</TableHead>
              <TableHead className="hidden text-right md:table-cell">{t("usage.columns.audio")}</TableHead>
              <TableHead className="hidden text-right md:table-cell">{t("usage.columns.errors")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody aria-busy={query.isPending || undefined} className={cn("transition-opacity duration-200", query.isFetching && !query.isPending && "opacity-60")}>
            {query.error && !query.data ? (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={cols}>
                  <div role="alert" className="grid justify-items-center gap-2 py-10 text-center">
                    <AlertTriangle className="size-6 text-destructive" aria-hidden="true" />
                    <p className="font-medium">{t("common.loadError")}</p>
                    <p className="max-w-sm text-sm text-muted-foreground">{query.error.message}</p>
                    <Button size="sm" variant="outline" onClick={() => void query.refetch()}>{t("common.retry")}</Button>
                  </div>
                </TableCell>
              </TableRow>
            ) : !rows ? (
              Array.from({ length: 6 }, (_, i) => (
                <TableRow key={i} className="hover:bg-transparent">
                  {Array.from({ length: cols }, (_, j) => (
                    <TableCell key={j} className={j > 1 ? (j > 2 ? "hidden md:table-cell" : "hidden sm:table-cell") : undefined}>
                      <Skeleton className={j === 0 ? "w-3/4" : "ml-auto w-1/2"} />
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : rows.length === 0 ? (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={cols}>
                  <div className="grid justify-items-center gap-2 py-12 text-center">
                    <BarChart3 className="size-8 text-muted-foreground" aria-hidden="true" />
                    <p className="font-medium">{t("usage.empty.title")}</p>
                    <p className="max-w-sm text-sm text-muted-foreground">{t("usage.empty.hint")}</p>
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              rows.map((r, i) => (
                <TableRow key={r.userId ?? `anon-${i}`}>
                  <TableCell>
                    <div className="flex min-w-0 items-center gap-3">
                      <Initial name={r.name ?? "?"} />
                      <div className="grid min-w-0">
                        <span className="truncate font-medium">{r.name ?? t("usage.anonymous")}</span>
                        {r.email && <span className="truncate text-xs text-muted-foreground">{r.email}</span>}
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    <div className="grid justify-items-end gap-1">
                      {nf.format(r.requests)}
                      <div className="h-1 w-20 overflow-hidden rounded-full bg-border" role="img" aria-label={`${t("usage.columns.share")}: ${new Intl.NumberFormat(lng, { style: "percent", maximumFractionDigits: 0 }).format(share(r.requests, pageRequests))}`}>
                        <div className="h-full rounded-full bg-primary" style={{ width: `${share(r.requests, maxRequests) * 100}%` }} />
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="hidden text-right tabular-nums sm:table-cell">{compact(r.chars, lng)}</TableCell>
                  <TableCell className="hidden text-right tabular-nums md:table-cell">{formatAudio(r.audioMs, lng)}</TableCell>
                  <TableCell className={cn("hidden text-right tabular-nums md:table-cell", r.errors > 0 && "text-destructive")}>{nf.format(r.errors)}</TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
          {rows && rows.length > 0 && (
            <tfoot className="border-t border-border bg-secondary/60">
              <TableRow className="hover:bg-transparent">
                <TableCell className="font-medium">{t("usage.totals")}</TableCell>
                <TableCell className="text-right font-semibold tabular-nums">{nf.format(pageRequests)}</TableCell>
                <TableCell className="hidden text-right tabular-nums sm:table-cell">{compact(sum((r) => r.chars), lng)}</TableCell>
                <TableCell className="hidden text-right tabular-nums md:table-cell">{formatAudio(sum((r) => r.audioMs), lng)}</TableCell>
                <TableCell className="hidden text-right tabular-nums md:table-cell">{nf.format(sum((r) => r.errors))}</TableCell>
              </TableRow>
            </tfoot>
          )}
        </Table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
        <span aria-live="polite">{t("usage.range_", { from, to, total })}</span>
        <Pagination page={page} pageCount={pageCount(total, PAGE_SIZE)} onPageChange={setPage} />
      </div>
    </div>
  );
}
