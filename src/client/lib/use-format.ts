import { useMemo } from "react";
import { useTranslation } from "react-i18next";

/** Locale-aware number, duration and size formatting bound to the active UI language. */
export function useFormat() {
  const { i18n } = useTranslation();
  const lng = i18n.language;
  return useMemo(() => {
    const dec = (n: number, digits: number) =>
      new Intl.NumberFormat(lng, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n);
    const unit = (n: number, u: string, digits: number) =>
      new Intl.NumberFormat(lng, { style: "unit", unit: u, unitDisplay: "narrow", maximumFractionDigits: digits }).format(n);
    return {
      number: (n: number) => new Intl.NumberFormat(lng).format(n),
      decimal: dec,
      /** 820 ms, 1.2 s */
      ms: (ms: number) => (ms < 1000 ? unit(Math.round(ms), "millisecond", 0) : unit(ms / 1000, "second", 1)),
      seconds: (s: number) => unit(s, "second", 1),
      /** m:ss.t clock for playback positions. */
      clock: (s: number) => {
        const m = Math.floor(s / 60);
        return `${m}:${dec(s - m * 60, 1).padStart(4, "0")}`;
      },
      /** Compact byte size. */
      bytes: (b: number) => {
        const mb = b / 1_048_576;
        return mb >= 1 ? unit(mb, "megabyte", mb >= 100 ? 0 : 1) : unit(b / 1024, "kilobyte", 0);
      },
      percent: (f: number) => new Intl.NumberFormat(lng, { style: "percent", maximumFractionDigits: 0 }).format(f),
      date: (t: number) => new Intl.DateTimeFormat(lng, { hour: "2-digit", minute: "2-digit", month: "short", day: "numeric" }).format(t),
      /** ETA like 1m 05s or 42s. */
      eta: (s: number) => (s >= 60 ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}` : unit(Math.ceil(s), "second", 0)),
    };
  }, [lng]);
}
