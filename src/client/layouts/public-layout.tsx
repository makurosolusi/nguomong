import { useTranslation } from "react-i18next";
import { Outlet } from "react-router";
import { Brand } from "../components/shell/brand";
import { LanguageSwitcher } from "../components/shell/language-switcher";
import "../components/shell/shell.strings";
import { ThemeToggle } from "../components/shell/theme-toggle";

/** Centered auth card for /login, /register and the password flows. */
export function PublicLayout() {
  const { t } = useTranslation("shell");
  return (
    <div className="relative isolate flex min-h-dvh flex-col overflow-hidden">
      <a href="#main-content" className="sr-only z-[60] rounded-xl bg-card px-4 py-2 text-sm font-medium focus:not-sr-only focus:fixed focus:top-3 focus:left-3">
        {t("skip")}
      </a>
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
      <p className="px-4 pb-6 text-center text-xs text-muted-foreground">{t("public.tagline")}</p>
    </div>
  );
}
