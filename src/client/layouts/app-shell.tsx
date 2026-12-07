import clsx from "clsx";
import { Menu, PanelLeftClose, PanelLeftOpen, Search, X } from "lucide-react";
import { Dialog } from "radix-ui";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Outlet, useLocation } from "react-router";
import { Brand } from "../components/shell/brand";
import { Breadcrumbs } from "../components/shell/breadcrumb-trail";
import { CommandPalette } from "../components/shell/command-palette";
import { ImpersonationBanner } from "../components/shell/impersonation-banner";
import { LanguageSwitcher } from "../components/shell/language-switcher";
import { navFor } from "../components/shell/nav.config";
import type { SessionProvider } from "../components/shell/session";
import "../components/shell/shell.strings";
import { SidebarNav } from "../components/shell/sidebar-nav";
import { usePendingBadges } from "../components/shell/use-pending-badges";
import { useSidebarCollapsed } from "../components/shell/sidebar-state";
import { ThemeToggle } from "../components/shell/theme-toggle";
import { UserMenu } from "../components/shell/user-menu";

export const MAIN_CONTENT_ID = "main-content";

/** Layout for every signed-in page: collapsible sidebar, top bar, ⌘K palette, impersonation banner. Renders the matched child route in <Outlet />. */
export function AppShell({ session }: { session: SessionProvider }) {
  const { t } = useTranslation("shell");
  const { pathname } = useLocation();
  const [collapsed, toggleCollapsed] = useSidebarCollapsed();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const mainRef = useRef<HTMLElement>(null);
  const firstRender = useRef(true);
  const groups = useMemo(() => navFor(session.user.role, session.user.approvalStatus), [session.user.role, session.user.approvalStatus]);
  const badges = usePendingBadges(session.user);
  const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

  // Move focus to the page on route change so keyboard and screen-reader users start at the new content.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    mainRef.current?.focus({ preventScroll: true });
    mainRef.current?.scrollTo?.({ top: 0 });
  }, [pathname]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="flex min-h-dvh flex-col">
      <a href={`#${MAIN_CONTENT_ID}`} className="sr-only z-[60] rounded-xl bg-card px-4 py-2 text-sm font-medium focus:not-sr-only focus:fixed focus:top-3 focus:left-3">
        {t("skip")}
      </a>
      {session.impersonatedBy && <ImpersonationBanner name={session.user.name} onStopImpersonating={session.stopImpersonating} />}
      <div className="flex min-h-0 flex-1">
        <aside
          className={clsx(
            "sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-border bg-card/60 backdrop-blur-md transition-[width] duration-200 ease-out md:flex",
            collapsed ? "w-[4.5rem]" : "w-64",
          )}
        >
          <div className={clsx("flex h-16 items-center px-4", collapsed && "justify-center px-0")}>
            <Brand compact={collapsed} />
          </div>
          <div className="flex-1 overflow-y-auto px-3 py-2">
            <SidebarNav groups={groups} pathname={pathname} collapsed={collapsed} badges={badges} />
          </div>
          <div className={clsx("flex p-3", collapsed && "justify-center")}>
            <button type="button" onClick={toggleCollapsed} aria-expanded={!collapsed} aria-label={collapsed ? t("sidebar.expand") : t("sidebar.collapse")} title={collapsed ? t("sidebar.expand") : t("sidebar.collapse")} className="icon-btn">
              {collapsed ? <PanelLeftOpen className="size-[1.15rem]" aria-hidden="true" /> : <PanelLeftClose className="size-[1.15rem]" aria-hidden="true" />}
            </button>
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 flex h-16 items-center gap-2 border-b border-border bg-background/70 px-3 backdrop-blur-md sm:gap-3 sm:px-6">
            <Dialog.Root open={sheetOpen} onOpenChange={setSheetOpen}>
              <Dialog.Trigger aria-label={t("a11y.openMenu")} className="icon-btn md:hidden">
                <Menu className="size-5" aria-hidden="true" />
              </Dialog.Trigger>
              <Dialog.Portal>
                <Dialog.Overlay className="fixed inset-0 z-40 bg-black/55 backdrop-blur-sm" />
                <Dialog.Content aria-describedby={undefined} className="glass fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col !rounded-none !rounded-r-card">
                  <Dialog.Title className="sr-only">{t("a11y.mobileNav")}</Dialog.Title>
                  <div className="flex h-16 items-center justify-between px-4">
                    <Brand />
                    <Dialog.Close aria-label={t("a11y.closeMenu")} className="icon-btn">
                      <X className="size-5" aria-hidden="true" />
                    </Dialog.Close>
                  </div>
                  <div className="flex-1 overflow-y-auto px-3 py-2">
                    <SidebarNav groups={groups} pathname={pathname} badges={badges} onNavigate={() => setSheetOpen(false)} />
                  </div>
                  <div className="border-t border-border p-3 sm:hidden">
                    <ThemeToggle className="w-fit" />
                  </div>
                </Dialog.Content>
              </Dialog.Portal>
            </Dialog.Root>

            <Breadcrumbs pathname={pathname} />
            <span className="flex-1" />
            <button type="button" onClick={() => setPaletteOpen(true)} aria-label={t("palette.trigger")} className="btn !gap-2.5 !px-3 !py-1.5 text-muted-foreground">
              <Search className="size-4" aria-hidden="true" />
              <span className="hidden sm:inline">{t("palette.trigger")}</span>
              <kbd className="kbd hidden sm:inline">{isMac ? "⌘K" : "Ctrl K"}</kbd>
            </button>
            <LanguageSwitcher />
            <ThemeToggle className="hidden sm:flex" />
            <UserMenu user={session.user} onSignOut={session.signOut} />
          </header>

          <main id={MAIN_CONTENT_ID} ref={mainRef} tabIndex={-1} className="flex-1 px-4 py-6 outline-none sm:px-6">
            <Outlet />
          </main>
        </div>
      </div>
      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} groups={groups} />
    </div>
  );
}
