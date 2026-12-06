import { useTranslation } from "react-i18next";
import { Outlet } from "react-router";
import { Orb } from "../components/orb";
import { Brand } from "../components/shell/brand";
import { LanguageSwitcher } from "../components/shell/language-switcher";
import "../components/shell/shell.strings";
import { ThemeToggle } from "../components/shell/theme-toggle";

/** Floating orbs behind the card: pure decoration, static under reduced motion (the `float` class is neutralised there). */
const BACKDROP_ORBS = [
  { hues: [268, 190], size: 360, pos: "-top-24 -left-24", delay: "0s" },
  { hues: [300, 230], size: 220, pos: "top-1/3 -right-16", delay: "-1.7s" },
  { hues: [195, 280], size: 280, pos: "-bottom-28 left-1/4", delay: "-3.1s" },
] as const;

/** Centered auth card on an animated orb backdrop, for /login, /register and the password flows. */
export function PublicLayout() {
  const { t } = useTranslation("shell");
  return (
    <div className="relative isolate flex min-h-dvh flex-col overflow-hidden">
      <a href="#main-content" className="sr-only z-[60] rounded-xl bg-surface px-4 py-2 text-sm font-medium focus:not-sr-only focus:fixed focus:top-3 focus:left-3">
        {t("skip")}
      </a>
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 opacity-45 blur-2xl dark:opacity-35">
        {BACKDROP_ORBS.map((o) => (
          <span key={o.pos} className={`absolute ${o.pos}`} style={{ animationDelay: o.delay }}>
            <Orb hues={[...o.hues]} size={o.size} floating />
          </span>
        ))}
      </div>
      <header className="flex items-center justify-between px-4 py-4 sm:px-8">
        <Brand />
        <div className="flex items-center gap-2">
          <LanguageSwitcher />
          <ThemeToggle />
        </div>
      </header>
      <main id="main-content" tabIndex={-1} className="grid flex-1 place-items-center px-4 pb-16 outline-none">
        <div className="glass rise w-full max-w-md p-6 sm:p-8">
          <Outlet />
        </div>
      </main>
      <p className="px-4 pb-6 text-center text-xs text-muted">{t("public.tagline")}</p>
    </div>
  );
}
