import { useCallback, useEffect, useState } from "react";

export type ThemePref = "dark" | "light" | "system";
const KEY = "nguomong.theme";

const isPref = (v: string | null): v is ThemePref => v === "dark" || v === "light" || v === "system";
const systemDark = () => matchMedia("(prefers-color-scheme: dark)").matches;

/** Theme preference (dark default) applied as a class on <html>; the inline script in index.html does the pre-paint pass. */
export function useTheme() {
  const [pref, setPrefState] = useState<ThemePref>(() => {
    const saved = localStorage.getItem(KEY);
    return isPref(saved) ? saved : "dark";
  });
  const [dark, setDark] = useState(() => pref === "dark" || (pref === "system" && systemDark()));

  useEffect(() => {
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const isDark = pref === "dark" || (pref === "system" && mq.matches);
      document.documentElement.classList.toggle("dark", isDark);
      setDark(isDark);
    };
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [pref]);

  const setPref = useCallback((p: ThemePref) => {
    localStorage.setItem(KEY, p);
    setPrefState(p);
  }, []);

  return { pref, setPref, resolved: dark ? ("dark" as const) : ("light" as const) };
}
