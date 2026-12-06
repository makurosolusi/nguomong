import { Languages } from "lucide-react";
import { useTranslation } from "react-i18next";
import { isLocale, LOCALES, setLocale } from "../../i18n";
import "./shell.strings";

/** Language picker backed by the app's `setLocale` (persisted, sets <html lang>). */
export function LanguageSwitcher() {
  const { t, i18n } = useTranslation("shell");
  return (
    <label className="relative inline-flex items-center">
      <Languages className="pointer-events-none absolute left-2.5 size-4 text-muted-foreground" aria-hidden="true" />
      <span className="sr-only">{t("language.label")}</span>
      <select
        value={isLocale(i18n.language) ? i18n.language : "en"}
        onChange={(e) => isLocale(e.target.value) && setLocale(e.target.value)}
        className="input !w-auto !py-1.5 !pl-8 font-mono text-xs uppercase"
      >
        {LOCALES.map((l) => (
          <option key={l} value={l}>
            {l}
          </option>
        ))}
      </select>
    </label>
  );
}
