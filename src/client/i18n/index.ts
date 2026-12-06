import i18next from "i18next";
import { initReactI18next } from "react-i18next";
import { en } from "./en";
import { id } from "./id";

export const LOCALES = ["en", "id"] as const;
export type Locale = (typeof LOCALES)[number];
export const LANG_STORAGE_KEY = "nguomong.lang";

export function isLocale(v: unknown): v is Locale {
  return LOCALES.some((l) => l === v);
}

function initialLocale(): Locale {
  const saved = typeof localStorage === "undefined" ? null : localStorage.getItem(LANG_STORAGE_KEY);
  return isLocale(saved) ? saved : "en";
}

void i18next.use(initReactI18next).init({
  lng: initialLocale(),
  fallbackLng: "en",
  resources: { en: { translation: en }, id: { translation: id } },
  interpolation: { escapeValue: false }, // React already escapes
  returnNull: false,
});

/** A nested dictionary of translated strings. */
export interface Strings {
  [key: string]: string | Strings;
}

const registered = new Map<string, Record<Locale, Strings>>();

/** Adds a feature's strings as i18next namespace `ns` (use `useTranslation(ns)`). Both locales are required. */
export function registerStrings(ns: string, strings: Record<Locale, Strings>): void {
  registered.set(ns, strings);
  for (const locale of LOCALES) i18next.addResourceBundle(locale, ns, strings[locale], true, true);
}

/** Every namespace added with `registerStrings`, so a test can check en/id parity. */
export function registeredStrings(): ReadonlyMap<string, Record<Locale, Strings>> {
  return registered;
}

/** Switches the UI language and remembers it. */
export function setLocale(locale: Locale): void {
  localStorage.setItem(LANG_STORAGE_KEY, locale);
  document.documentElement.lang = locale;
  void i18next.changeLanguage(locale);
}

export default i18next;
