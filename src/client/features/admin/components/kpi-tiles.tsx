import { ArrowDownRight, ArrowRight, ArrowUpRight, Minus, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { ROLES } from "../../../../shared/roles";
import type { AdminStats } from "../../../../shared/admin.schema";
import { Card, Skeleton, cn } from "../../../components/ui";
import { share, trendBars, trendDelta } from "../lib/kpi";

const FLAT_BAND = 0.02;

/** Tile frame: icon chip, label, big value, free-form footer. */
export function Tile({ icon: Icon, label, value, children, className }: { icon: LucideIcon; label: string; value: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <Card className={cn("grid content-start gap-3 p-5 transition-[border-color,transform] duration-200 hover:border-primary/50 motion-safe:hover:-translate-y-0.5", className)}>
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <span className="grid size-7 place-items-center rounded-lg bg-primary text-primary-foreground">
          <Icon className="size-4" aria-hidden="true" />
        </span>
        {label}
      </div>
      <p className="font-display text-3xl font-semibold tracking-tight tabular-nums">{value}</p>
      {children}
    </Card>
  );
}

export function TileSkeleton({ className }: { className?: string }) {
  return (
    <Card className={cn("grid gap-3 p-5", className)} aria-hidden="true">
      <Skeleton className="h-7 w-1/2" />
      <Skeleton className="h-9 w-2/3" />
      <Skeleton className="h-3 w-full" />
    </Card>
  );
}

/** Today vs the 7-day daily average: two bars and a delta chip, plus the 7-day total. */
export function TrendFooter({ today, week, weekText }: { today: number; week: number; weekText: string }) {
  const { t, i18n } = useTranslation("admin");
  const delta = trendDelta(today, week);
  const bars = trendBars(today, week);
  const flat = delta !== null && Math.abs(delta) < FLAT_BAND;
  const Arrow = delta === null || flat ? Minus : delta > 0 ? ArrowUpRight : ArrowDownRight;
  const pct = delta === null ? "" : new Intl.NumberFormat(i18n.language, { style: "percent", maximumFractionDigits: 0, signDisplay: "exceptZero" }).format(delta);
  return (
    <div className="grid gap-2">
      <div className="grid gap-1" role="img" aria-label={delta === null ? t("overview.kpi.noData") : flat ? t("overview.kpi.flat") : t("overview.kpi.vsAverage", { delta: pct })}>
        <div className="h-1.5 overflow-hidden rounded-full bg-border">
          <div className="h-full rounded-full bg-primary transition-[width] duration-500 ease-out" style={{ width: `${bars.today}%` }} />
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-border">
          <div className="h-full rounded-full bg-muted-foreground/50 transition-[width] duration-500 ease-out" style={{ width: `${bars.average}%` }} />
        </div>
      </div>
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1">
          <Arrow className={cn("size-3.5", delta !== null && !flat && (delta > 0 ? "text-chart-2" : "text-destructive"))} aria-hidden="true" />
          {delta === null ? t("overview.kpi.noData") : flat ? t("overview.kpi.flat") : t("overview.kpi.vsAverage", { delta: pct })}
        </span>
        <span className="tabular-nums">{weekText}</span>
      </div>
    </div>
  );
}

const ROLE_COLOR = { user: "var(--chart-2)", admin: "var(--primary)", super_admin: "var(--chart-2)" } as const;

/** Stacked bar of accounts by role with a legend (never colour alone). */
export function RoleSplit({ stats }: { stats: AdminStats["users"] }) {
  const { t, i18n } = useTranslation("admin");
  const nf = new Intl.NumberFormat(i18n.language);
  return (
    <div className="grid gap-2">
      <div className="flex h-2 gap-0.5 overflow-hidden rounded-full bg-border" role="img" aria-label={t("overview.roles")}>
        {ROLES.map((r) => (
          <div key={r} className="h-full transition-[width] duration-500 ease-out" style={{ width: `${share(stats.byRole[r] ?? 0, stats.total) * 100}%`, background: ROLE_COLOR[r] }} />
        ))}
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {ROLES.map((r) => (
          <li key={r} className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-full" style={{ background: ROLE_COLOR[r] }} aria-hidden="true" />
            {t(`role.${r}`)} <span className="font-medium text-foreground tabular-nums">{nf.format(stats.byRole[r] ?? 0)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Large link card to another admin page. */
export function QuickLink({ to, icon: Icon, title, hint }: { to: string; icon: LucideIcon; title: string; hint: string }) {
  return (
    <Link
      to={to}
      className="group flex items-center gap-3 rounded-xl border border-border bg-card/80 p-4 transition-[border-color,background] duration-200 hover:border-primary/60 hover:bg-secondary focus-visible:outline-2 focus-visible:outline-ring"
    >
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-secondary text-primary group-hover:bg-primary group-hover:text-primary-foreground">
        <Icon className="size-5" aria-hidden="true" />
      </span>
      <span className="grid min-w-0 flex-1">
        <span className="font-medium">{title}</span>
        <span className="line-clamp-2 text-sm text-muted-foreground">{hint}</span>
      </span>
      <ArrowRight className="size-4 text-muted-foreground transition-transform duration-200 group-hover:translate-x-1" aria-hidden="true" />
    </Link>
  );
}
