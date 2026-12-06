import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { Role } from "../../../../shared/roles";
import { Badge, Button } from "../../../components/ui";

/** Page title block with an optional action area that wraps under the title on narrow screens. */
export function PageHeader({ title, subtitle, actions }: { title: string; subtitle: string; actions?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div className="grid gap-1">
        <h1 className="font-display text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h1>
        <p className="max-w-2xl text-sm text-muted">{subtitle}</p>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

const ROLE_VARIANT = { user: "neutral", admin: "accent", super_admin: "success" } as const;

/** Role chip; the top role reads "Developer". */
export function RoleBadge({ role }: { role: Role }) {
  const { t } = useTranslation("admin");
  return <Badge variant={ROLE_VARIANT[role]}>{t(`role.${role}`)}</Badge>;
}

/** Round initial avatar with a gradient seeded by the name, so rows are scannable. */
export function Initial({ name }: { name: string }) {
  const hue = [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
  return (
    <span
      aria-hidden="true"
      className="grid size-9 shrink-0 place-items-center rounded-full text-sm font-semibold text-[color:var(--grad-ink)]"
      style={{ backgroundImage: `linear-gradient(135deg, hsl(${hue} 85% 78%), hsl(${(hue + 60) % 360} 85% 68%))` }}
    >
      {name.trim().charAt(0).toUpperCase() || "?"}
    </span>
  );
}

/** Error panel with retry, used when a whole page query fails. */
export function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  const { t } = useTranslation("admin");
  return (
    <div role="alert" className="grid justify-items-center gap-3 rounded-card border border-[color:var(--danger-edge)] bg-[color:var(--danger-soft)] p-8 text-center">
      <p className="font-medium text-danger">{t("common.loadError")}</p>
      <p className="max-w-md text-sm text-muted">{message}</p>
      <Button variant="outline" onClick={onRetry}>
        {t("common.retry")}
      </Button>
    </div>
  );
}
