import { AlertTriangle, RefreshCw, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Button, Skeleton, cn } from "../../../components/ui";
import { useDevT } from "../dev.strings";

/** Page title block shared by every /dev page: gradient icon tile, title, subtitle and an actions slot. */
export function PageHeader({ icon: Icon, title, subtitle, actions }: { icon: LucideIcon; title: string; subtitle: string; actions?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div className="flex min-w-0 items-center gap-3.5">
        <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-[image:var(--grad)] text-[color:var(--grad-ink)] shadow-[0_10px_30px_-12px_var(--accent-a)]">
          <Icon className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-semibold tracking-tight">{title}</h1>
          <p className="text-sm text-muted">{subtitle}</p>
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

/** Error panel with a retry button; `message` is shown verbatim. */
export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const tr = useDevT();
  return (
    <div role="alert" className="card grid place-items-center gap-3 p-10 text-center">
      <AlertTriangle className="size-8 text-danger" aria-hidden="true" />
      <div>
        <p className="font-display font-semibold">{tr("common.errorTitle")}</p>
        <p className="mt-1 max-w-prose text-sm text-muted">{message}</p>
      </div>
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry}>
          <RefreshCw className="size-3.5" aria-hidden="true" />
          {tr("common.retry")}
        </Button>
      )}
    </div>
  );
}

/** Friendly empty panel: an icon, one headline and an optional hint. */
export function EmptyState({ icon: Icon, title, hint, children }: { icon: LucideIcon; title: string; hint?: string; children?: ReactNode }) {
  return (
    <div className="card grid place-items-center gap-2 p-10 text-center">
      <span className="grid size-12 place-items-center rounded-full bg-surface-2 text-muted">
        <Icon className="size-6" aria-hidden="true" />
      </span>
      <p className="font-display font-semibold">{title}</p>
      {hint && <p className="max-w-sm text-sm text-muted">{hint}</p>}
      {children}
    </div>
  );
}

/** Stack of skeleton rows used while a list loads. */
export function ListSkeleton({ rows = 6, className }: { rows?: number; className?: string }) {
  return (
    <div className={cn("grid gap-2", className)} aria-busy="true">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-16 w-full rounded-xl" />
      ))}
    </div>
  );
}

/** Warning-toned callout (amber), used for "not configured" and "restart required" notices. */
export function Notice({ icon: Icon = AlertTriangle, title, children, action }: { icon?: LucideIcon; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div role="status" className="flex flex-wrap items-center gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
      <Icon className="size-5 shrink-0 text-amber-600 dark:text-amber-300" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-amber-800 dark:text-amber-200">{title}</p>
        {children && <p className="text-amber-900/80 dark:text-amber-100/80">{children}</p>}
      </div>
      {action}
    </div>
  );
}
