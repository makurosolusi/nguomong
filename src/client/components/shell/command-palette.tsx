import clsx from "clsx";
import { CornerDownLeft, Search } from "lucide-react";
import { Dialog } from "radix-ui";
import { useMemo, useState, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import type { NavGroup, NavItem } from "./nav.config";
import { filterPalette } from "./palette-filter";
import "./shell.strings";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  groups: NavGroup[];
}

/** ⌘K palette: type to filter the nav, arrows to move, Enter to go. Combobox + listbox semantics. */
export function CommandPalette({ open, onOpenChange, groups }: Props) {
  const { t } = useTranslation("shell");
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(0);

  const entries = useMemo(
    () => groups.flatMap((g) => g.items.map((item) => ({ id: item.id, label: t(item.labelKey), keywords: `${t(g.labelKey)} ${item.to}`, item }))),
    [groups, t],
  );
  const results = useMemo(() => filterPalette(entries, query), [entries, query]);
  const at = Math.min(cursor, Math.max(results.length - 1, 0));

  const go = (item: NavItem) => {
    onOpenChange(false);
    if (item.external) window.location.assign(item.to);
    else void navigate(item.to);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (results.length === 0) return;
      setCursor((at + (e.key === "ArrowDown" ? 1 : -1) + results.length) % results.length);
    } else if (e.key === "Enter") {
      const hit = results[at];
      if (hit) go(hit.item);
    }
  };

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) {
          setQuery("");
          setCursor(0);
        }
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm" />
        <Dialog.Content aria-describedby={undefined} className="glass fixed top-[12vh] left-1/2 z-50 w-[min(34rem,calc(100vw-1.5rem))] -translate-x-1/2 overflow-hidden">
          <Dialog.Title className="sr-only">{t("palette.title")}</Dialog.Title>
          <div className="flex items-center gap-3 border-b border-border px-4">
            <Search className="size-4 text-muted-foreground" aria-hidden="true" />
            <input
              autoFocus
              role="combobox"
              aria-expanded="true"
              aria-controls="shell-palette-list"
              aria-activedescendant={results[at] ? `shell-palette-${results[at].id}` : undefined}
              aria-label={t("palette.title")}
              placeholder={t("palette.placeholder")}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setCursor(0);
              }}
              onKeyDown={onKeyDown}
              className="h-12 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
          </div>
          <ul id="shell-palette-list" role="listbox" aria-label={t("palette.title")} className="max-h-[50vh] overflow-y-auto p-1.5">
            {results.map((r, i) => {
              const Icon = r.item.icon;
              return (
                <li
                  key={r.id}
                  id={`shell-palette-${r.id}`}
                  role="option"
                  aria-selected={i === at}
                  onMouseMove={() => setCursor(i)}
                  onClick={() => go(r.item)}
                  className={clsx("flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-sm", i === at ? "bg-secondary text-foreground" : "text-muted-foreground")}
                >
                  <Icon className="size-4" aria-hidden="true" />
                  <span className="flex-1 truncate">{r.label}</span>
                  <span className="hidden text-xs text-muted-foreground sm:inline">{t(groups.find((g) => g.items.includes(r.item))?.labelKey ?? "")}</span>
                  {i === at && <CornerDownLeft className="size-3.5" aria-hidden="true" />}
                </li>
              );
            })}
          </ul>
          <div aria-live="polite" className={clsx("px-4 py-6 text-center text-sm text-muted-foreground", results.length > 0 && "sr-only")}>
            {results.length === 0 ? t("palette.empty", { query }) : t("palette.results", { count: results.length })}
          </div>
          <p className="hidden border-t border-border px-4 py-2 text-xs text-muted-foreground sm:block">{t("palette.hint")}</p>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
