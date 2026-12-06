import { useCallback } from "react";
import { isLocale, setLocale } from "../../i18n";
import { useTheme, type ThemePref } from "../../lib/use-theme";

const isTheme = (v: unknown): v is ThemePref => v === "light" || v === "dark" || v === "system";

/** Returns a function that applies a signed-in user's saved language and theme to this browser (unset values are left alone). */
export function useApplyPrefs() {
  const { setPref } = useTheme();
  return useCallback(
    (user: { locale?: string | null; theme?: string | null }) => {
      if (isLocale(user.locale)) setLocale(user.locale);
      if (isTheme(user.theme)) setPref(user.theme);
    },
    [setPref],
  );
}
