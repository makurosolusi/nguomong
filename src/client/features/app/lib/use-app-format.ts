import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useFormat } from "../../../lib/use-format";
import { relativeParts } from "./format.logic";

/** Locale-aware formatting for the app pages: numbers, calendar days, and relative times. */
export function useAppFormat() {
  const base = useFormat();
  const { i18n } = useTranslation();
  const lng = i18n.language;
  return useMemo(() => {
    const rel = new Intl.RelativeTimeFormat(lng, { numeric: "auto", style: "long" });
    const dayFmt = new Intl.DateTimeFormat(lng, { month: "short", day: "numeric", timeZone: "UTC" });
    const dateFmt = new Intl.DateTimeFormat(lng, { year: "numeric", month: "short", day: "numeric" });
    return {
      ...base,
      /** `2026-12-06` (a UTC day key) as "Dec 6". */
      day: (key: string) => dayFmt.format(new Date(`${key}T00:00:00Z`)),
      date: (ms: number) => dateFmt.format(ms),
      /** "5 minutes ago", "in 3 days"; a time inside the same minute reads as "now". */
      relative: (ms: number, now = Date.now()) => {
        const { value, unit } = relativeParts(ms, now);
        return rel.format(value, unit);
      },
      minutes: (audioMs: number) => base.decimal(audioMs / 60_000, audioMs >= 600_000 ? 0 : 1),
    };
  }, [base, lng]);
}
