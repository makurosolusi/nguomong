import clsx from "clsx";
import type { KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { activeItemId, type NavGroup } from "./nav.config";
import "./shell.strings";

interface Props {
  groups: NavGroup[];
  pathname: string;
  /** Icon rail: labels become tooltips. */
  collapsed?: boolean;
  /** Called after a link is chosen (closes the mobile sheet). */
  onNavigate?: () => void;
}

/** Grouped nav links. Up/Down/Home/End move focus between links; the active one carries `aria-current="page"`. */
export function SidebarNav({ groups, pathname, collapsed = false, onNavigate }: Props) {
  const { t } = useTranslation("shell");
  const active = activeItemId(groups.flatMap((g) => g.items), pathname);

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    const keys = ["ArrowDown", "ArrowUp", "Home", "End"];
    if (!keys.includes(e.key)) return;
    const links = [...e.currentTarget.querySelectorAll<HTMLElement>("a[data-nav]")];
    const at = links.indexOf(document.activeElement as HTMLElement);
    const next = e.key === "Home" ? 0 : e.key === "End" ? links.length - 1 : (at + (e.key === "ArrowDown" ? 1 : -1) + links.length) % links.length;
    e.preventDefault();
    links[next]?.focus();
  };

  return (
    <nav aria-label={t("a11y.primaryNav")} onKeyDown={onKeyDown} className="flex flex-col gap-5">
      {groups.map((group) => (
        <div key={group.id} className="flex flex-col gap-1">
          <p className={clsx("px-3 text-[0.68rem] font-semibold tracking-widest text-muted-foreground uppercase", collapsed && "sr-only")}>{t(group.labelKey)}</p>
          {collapsed && group.id !== groups[0]?.id && <hr className="mx-3 border-border" aria-hidden="true" />}
          {group.items.map((item) => {
            const label = t(item.labelKey);
            const isActive = item.id === active;
            const Icon = item.icon;
            const cls = clsx(
              "group relative flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium outline-offset-0 transition-colors duration-150",
              isActive ? "bg-secondary text-foreground" : "text-muted-foreground hover:bg-secondary/70 hover:text-foreground",
              collapsed && "justify-center px-0",
            );
            const inner = (
              <>
                {isActive && <span className="absolute inset-y-2 left-0 w-0.5 rounded-full" style={{ background: "var(--primary)" }} aria-hidden="true" />}
                <Icon className={clsx("size-[1.15rem] shrink-0", isActive && "text-primary")} aria-hidden="true" />
                <span className={clsx("truncate", collapsed && "sr-only")}>{label}</span>
              </>
            );
            return item.external ? (
              <a key={item.id} data-nav href={item.to} title={collapsed ? label : undefined} className={cls} onClick={onNavigate}>
                {inner}
              </a>
            ) : (
              <Link key={item.id} data-nav to={item.to} title={collapsed ? label : undefined} aria-current={isActive ? "page" : undefined} className={cls} onClick={onNavigate}>
                {inner}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}
