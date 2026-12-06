import { useCallback, useEffect, useSyncExternalStore } from "react";

export type ThemePref = "dark" | "light" | "system";
const KEY = "nguomong.theme";

const isPref = (v: string | null): v is ThemePref => v === "dark" || v === "light" || v === "system";
const darkQuery = () => matchMedia("(prefers-color-scheme: dark)");

const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
const readPref = (): ThemePref => {
  const saved = localStorage.getItem(KEY);
  return isPref(saved) ? saved : "dark";
};

/** Theme preference (dark default) applied as a class on <html>; the inline script in index.html does the pre-paint pass. The preference is shared: every caller sees a change made by any other (header toggle, profile save, login). */
export function useTheme() {
  const pref = useSyncExternalStore(subscribe, readPref);
  const systemDark = useSyncExternalStore(
    (l) => {
      const mq = darkQuery();
      mq.addEventListener("change", l);
      return () => mq.removeEventListener("change", l);
    },
    () => darkQuery().matches,
  );
  const dark = pref === "dark" || (pref === "system" && systemDark);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
  }, [dark]);

  const setPref = useCallback((p: ThemePref) => {
    localStorage.setItem(KEY, p);
    emit();
  }, []);

  return { pref, setPref, resolved: dark ? ("dark" as const) : ("light" as const) };
}
