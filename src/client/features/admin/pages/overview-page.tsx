import { AudioLines, BarChart3, Ban, RefreshCw, Type, UserCheck, Users, Waves } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Button, cn } from "../../../components/ui";
import { PageHeader, LoadError } from "../components/page-bits";
import { QuickLink, RoleSplit, Tile, TileSkeleton, TrendFooter } from "../components/kpi-tiles";
import { useAdminStats } from "../lib/admin-queries";
import { compact, formatAudio, share } from "../lib/kpi";
import "../admin.strings";

/** `/admin`: account and usage KPIs with quick links. */
export function OverviewPage() {
  const { t, i18n } = useTranslation("admin");
  const lng = i18n.language;
  const { data, error, isPending, isFetching, refetch } = useAdminStats();
  const nf = new Intl.NumberFormat(lng);
  const pct = new Intl.NumberFormat(lng, { style: "percent", maximumFractionDigits: 1 });

  return (
    <div className="mx-auto grid w-full max-w-6xl gap-6 p-4 sm:p-6">
      <PageHeader
        title={t("overview.title")}
        subtitle={t("overview.subtitle")}
        actions={
          <Button variant="outline" size="sm" onClick={() => void refetch()} disabled={isFetching} aria-label={t("common.refresh")}>
            <RefreshCw className={cn("size-3.5", isFetching && "motion-safe:animate-spin")} aria-hidden="true" />
            {t("common.refresh")}
          </Button>
        }
      />

      {error && !data ? (
        <LoadError message={error.message} onRetry={() => void refetch()} />
      ) : (
        <section aria-label={t("overview.title")} aria-busy={isPending} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-6">
          {!data ? (
            Array.from({ length: 6 }, (_, i) => <TileSkeleton key={i} className="xl:col-span-2" />)
          ) : (
            <>
              <Tile icon={Users} label={t("overview.kpi.users")} value={nf.format(data.users.total)} className="xl:col-span-2">
                <RoleSplit stats={data.users} />
              </Tile>
              <Tile icon={UserCheck} label={t("overview.kpi.pending")} value={nf.format(data.pendingCount)} className="xl:col-span-2">
                <p className="text-xs text-muted-foreground">{data.pendingCount === 0 ? t("overview.kpi.pendingNone") : t("overview.kpi.pendingHint")}</p>
                {data.pendingCount > 0 && (
                  <Link to="/admin/users?approval=pending" className="w-fit rounded-md text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring">
                    {t("overview.kpi.pendingReview")}
                  </Link>
                )}
              </Tile>
              <Tile icon={Ban} label={t("overview.kpi.banned")} value={nf.format(data.users.banned)} className="xl:col-span-2">
                <div className="h-2 overflow-hidden rounded-full bg-border" role="img" aria-label={t("overview.kpi.banned")}>
                  <div className="h-full rounded-full bg-destructive transition-[width] duration-500 ease-out" style={{ width: `${share(data.users.banned, data.users.total) * 100}%` }} />
                </div>
                <p className="text-xs text-muted-foreground">
                  {data.users.banned === 0 ? t("overview.kpi.bannedNone") : t("overview.kpi.bannedHint", { share: pct.format(share(data.users.banned, data.users.total)) })}
                </p>
              </Tile>
              <Tile icon={Waves} label={t("overview.kpi.requests")} value={nf.format(data.usage.today.requests)} className="xl:col-span-2">
                <TrendFooter today={data.usage.today.requests} week={data.usage.last7d.requests} weekText={`${t("overview.kpi.week")}: ${nf.format(data.usage.last7d.requests)}`} />
              </Tile>
              <Tile icon={Type} label={t("overview.kpi.chars")} value={compact(data.usage.today.chars, lng)} className="xl:col-span-2">
                <TrendFooter today={data.usage.today.chars} week={data.usage.last7d.chars} weekText={`${t("overview.kpi.week")}: ${compact(data.usage.last7d.chars, lng)}`} />
              </Tile>
              <Tile icon={AudioLines} label={t("overview.kpi.audio")} value={formatAudio(data.usage.today.audioMs, lng)} className="xl:col-span-2">
                <TrendFooter today={data.usage.today.audioMs} week={data.usage.last7d.audioMs} weekText={`${t("overview.kpi.week")}: ${formatAudio(data.usage.last7d.audioMs, lng)}`} />
              </Tile>
            </>
          )}
        </section>
      )}

      <section aria-labelledby="admin-links" className="grid gap-3">
        <h2 id="admin-links" className="font-display text-lg font-semibold">
          {t("overview.links.title")}
        </h2>
        <div className="grid gap-3 md:grid-cols-3">
          <QuickLink to="/admin/users" icon={Users} title={t("overview.links.users")} hint={t("overview.links.usersHint")} />
          <QuickLink to="/admin/users?banned=true" icon={Ban} title={t("overview.links.banned")} hint={t("overview.links.bannedHint")} />
          <QuickLink to="/admin/usage" icon={BarChart3} title={t("overview.links.usage")} hint={t("overview.links.usageHint")} />
        </div>
      </section>
    </div>
  );
}
