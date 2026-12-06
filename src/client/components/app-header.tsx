import clsx from "clsx";
import { Keyboard, Moon, Monitor, Sun } from "lucide-react";
import { useTranslation } from "react-i18next";
import { LOCALES, setLocale, isLocale } from "../i18n";
import { Orb } from "./orb";
import type { ThemePref } from "../lib/use-theme";

interface Props {
  themePref: ThemePref;
  onTheme: (p: ThemePref) => void;
  ready: boolean | null;
}

const THEMES = [
  { value: "dark", icon: Moon, label: "header.themeDark" },
  { value: "light", icon: Sun, label: "header.themeLight" },
  { value: "system", icon: Monitor, label: "header.themeSystem" },
] as const;

export function AppHeader({ themePref, onTheme, ready }: Props) {
  const { t, i18n } = useTranslation();
  return (
    <header className="mx-auto flex w-full max-w-7xl items-center gap-3 px-4 py-4 sm:px-6">
      <a href="/playground" className="flex items-center gap-3 rounded-xl">
        <Orb hues={[268, 190]} size={32} floating />
        <div className="leading-tight">
          <p className="font-display text-lg font-bold tracking-tight">{t("app.name")}</p>
          <p className="hidden text-xs text-muted-foreground sm:block">{t("app.tagline")}</p>
        </div>
      </a>
      <span className="flex-1" />
      {ready !== null && (
        <span className="hidden items-center gap-2 rounded-full border border-border px-3 py-1 text-xs text-muted-foreground sm:flex">
          <span className={clsx("size-2 rounded-full", ready ? "bg-chart-2" : "animate-pulse bg-chart-2")} aria-hidden="true" />
          {ready ? t("header.statusReady") : t("header.statusWarming")}
        </span>
      )}
      <span className="hidden items-center gap-1 text-muted-foreground lg:flex" title={t("header.shortcuts")} aria-label={t("header.shortcuts")}>
        <Keyboard className="size-4" aria-hidden="true" />
        <kbd className="kbd" title={t("shortcuts.generate")}>⌘/Ctrl ↵</kbd>
        <kbd className="kbd" title={t("shortcuts.playPause")}>Space</kbd>
        <kbd className="kbd" title={t("shortcuts.stop")}>Esc</kbd>
      </span>
      <select
        aria-label={t("header.language")}
        value={isLocale(i18n.language) ? i18n.language : "en"}
        onChange={(e) => isLocale(e.target.value) && setLocale(e.target.value)}
        className="input !w-auto !py-1.5 font-mono text-xs uppercase"
      >
        {LOCALES.map((l) => (
          <option key={l} value={l}>
            {l}
          </option>
        ))}
      </select>
      <div role="group" aria-label={t("header.theme")} className="flex rounded-xl border border-border bg-secondary/70 p-0.5">
        {THEMES.map(({ value, icon: Icon, label }) => (
          <button
            key={value}
            type="button"
            aria-pressed={themePref === value}
            aria-label={t(label)}
            title={t(label)}
            onClick={() => onTheme(value)}
            className={clsx(
              "grid size-8 place-items-center rounded-[0.65rem] transition-colors duration-150",
              themePref === value ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Icon className="size-4" aria-hidden="true" />
          </button>
        ))}
      </div>
    </header>
  );
}
