import clsx from "clsx";
import { Monitor, Moon, Sun } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useTheme, type ThemePref } from "../../lib/use-theme";
import "./shell.strings";

const OPTIONS = [
  { value: "dark", icon: Moon, label: "theme.dark" },
  { value: "light", icon: Sun, label: "theme.light" },
  { value: "system", icon: Monitor, label: "theme.system" },
] as const satisfies readonly { value: ThemePref; icon: unknown; label: string }[];

/** Light / dark / system switch, persisted by `useTheme` (no flash: index.html applies it before paint). */
export function ThemeToggle({ className }: { className?: string }) {
  const { t } = useTranslation("shell");
  const { pref, setPref } = useTheme();
  return (
    <div role="group" aria-label={t("theme.label")} className={clsx("flex rounded-xl border border-border bg-secondary/70 p-0.5", className)}>
      {OPTIONS.map(({ value, icon: Icon, label }) => (
        <button
          key={value}
          type="button"
          aria-pressed={pref === value}
          aria-label={t(label)}
          title={t(label)}
          onClick={() => setPref(value)}
          className={clsx(
            "grid size-8 place-items-center rounded-[0.65rem] transition-colors duration-150",
            pref === value ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          <Icon className="size-4" aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}
