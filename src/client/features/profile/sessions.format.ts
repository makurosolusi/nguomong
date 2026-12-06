/** A session row as better-auth's `list-sessions` returns it (dates arrive as Date objects from the client). */
export interface SessionRow {
  id: string;
  token: string;
  userAgent?: string | null;
  ipAddress?: string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface DeviceInfo {
  browser: string | null;
  os: string | null;
}

// Order matters: Edge/Opera UAs also contain "Chrome", Chrome UAs also contain "Safari".
const BROWSERS: [RegExp, string][] = [
  [/Edg(e|A|iOS)?\//, "Edge"],
  [/OPR\/|Opera/, "Opera"],
  [/Firefox\/|FxiOS\//, "Firefox"],
  [/Chrome\/|CriOS\//, "Chrome"],
  [/Safari\//, "Safari"],
];
// iPhone/iPad UAs contain "like Mac OS X" and Android UAs contain "Linux", so the specific names come first.
const SYSTEMS: [RegExp, string][] = [
  [/iPhone|iPad|iPod/, "iOS"],
  [/Android/, "Android"],
  [/Windows/, "Windows"],
  [/Mac OS X|Macintosh/, "macOS"],
  [/CrOS/, "ChromeOS"],
  [/Linux/, "Linux"],
];

/** Browser and OS names from a User-Agent string; either is null when not recognised. */
export function parseDevice(userAgent: string | null | undefined): DeviceInfo {
  const ua = userAgent ?? "";
  return { browser: BROWSERS.find(([re]) => re.test(ua))?.[1] ?? null, os: SYSTEMS.find(([re]) => re.test(ua))?.[1] ?? null };
}

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["day", 86_400_000],
  ["hour", 3_600_000],
  ["minute", 60_000],
];
const JUST_NOW_MS = 45_000;

/** "5 minutes ago" style text in `locale`; null for "just now" so the caller can use its own wording. */
export function relativeTime(at: Date | string, now: number, locale: string): string | null {
  const diff = new Date(at).getTime() - now;
  if (Math.abs(diff) < JUST_NOW_MS) return null;
  const fmt = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  const [unit, ms] = UNITS.find(([, size]) => Math.abs(diff) >= size) ?? UNITS[UNITS.length - 1] ?? ["minute", 60_000];
  return fmt.format(Math.round(diff / ms), unit);
}

/** The current session first, then the most recently active. Does not mutate the input. */
export function sortSessions<T extends SessionRow>(rows: readonly T[], currentId: string | null): T[] {
  const time = (r: SessionRow) => new Date(r.updatedAt).getTime();
  return [...rows].sort((a, b) => Number(b.id === currentId) - Number(a.id === currentId) || time(b) - time(a));
}
