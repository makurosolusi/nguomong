import { describe, expect, test } from "bun:test";
import type { Translate } from "../auth/auth.schema";
import { canUnlink } from "./accounts.logic";
import { AVATAR_MAX_CHARS, AVATAR_MAX_SIDE, checkAvatarValue, fitWithin } from "./avatar.logic";
import { profileSchema } from "./profile.schema";
import { isNotFresh } from "./reauth";
import { parseDevice, relativeTime, sortSessions } from "./sessions.format";

// test-only: echo the key so assertions do not depend on copy
const t: Translate = (key) => key;

const CHROME_MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
const SAFARI_IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
const EDGE_WIN = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36 Edg/126.0.0.0";
const FIREFOX_ANDROID = "Mozilla/5.0 (Android 14; Mobile; rv:127.0) Gecko/127.0 Firefox/127.0";

describe("session formatting", () => {
  test("parses browser and OS, checking the specific names first", () => {
    expect(parseDevice(CHROME_MAC)).toEqual({ browser: "Chrome", os: "macOS" });
    expect(parseDevice(SAFARI_IPHONE)).toEqual({ browser: "Safari", os: "iOS" });
    expect(parseDevice(EDGE_WIN)).toEqual({ browser: "Edge", os: "Windows" });
    expect(parseDevice(FIREFOX_ANDROID)).toEqual({ browser: "Firefox", os: "Android" });
    expect(parseDevice(null)).toEqual({ browser: null, os: null });
  });

  test("relative time picks the largest fitting unit and hides sub-minute noise", () => {
    const now = Date.parse("2026-12-06T12:00:00Z");
    expect(relativeTime(new Date(now - 10_000), now, "en")).toBeNull();
    expect(relativeTime(new Date(now - 5 * 60_000), now, "en")).toBe("5 minutes ago");
    expect(relativeTime(new Date(now - 3 * 3_600_000), now, "en")).toBe("3 hours ago");
    expect(relativeTime(new Date(now - 2 * 86_400_000).toISOString(), now, "en")).toBe("2 days ago");
    expect(relativeTime(new Date(now - 5 * 60_000), now, "id")).toBe("5 menit yang lalu");
  });

  test("current session sorts first, then newest activity, without mutating input", () => {
    const row = (id: string, updatedAt: string) => ({ id, token: id, createdAt: updatedAt, updatedAt });
    const input = [row("old", "2026-01-01"), row("cur", "2025-01-01"), row("new", "2026-06-01")];
    expect(sortSessions(input, "cur").map((r) => r.id)).toEqual(["cur", "new", "old"]);
    expect(input.map((r) => r.id)).toEqual(["old", "cur", "new"]);
  });
});

describe("avatar", () => {
  test("accepts empty, https links and small image data URLs", () => {
    expect(checkAvatarValue("")).toBe("ok");
    expect(checkAvatarValue("https://x.io/a.png")).toBe("ok");
    expect(checkAvatarValue("data:image/jpeg;base64,AAAA")).toBe("ok");
  });

  test("rejects scripts, non-images and oversized values", () => {
    expect(checkAvatarValue("javascript:alert(1)")).toBe("invalid");
    expect(checkAvatarValue("data:text/html;base64,AAAA")).toBe("invalid");
    expect(checkAvatarValue("data:image/svg+xml;base64,AAAA")).toBe("invalid");
    expect(checkAvatarValue("not a url")).toBe("invalid");
    expect(checkAvatarValue(`data:image/png;base64,${"A".repeat(AVATAR_MAX_CHARS)}`)).toBe("tooLong");
  });

  test("fitWithin scales down keeping ratio and never upscales", () => {
    expect(fitWithin(1000, 500, AVATAR_MAX_SIDE)).toEqual({ width: AVATAR_MAX_SIDE, height: 96 });
    expect(fitWithin(100, 50, AVATAR_MAX_SIDE)).toEqual({ width: 100, height: 50 });
  });
});

describe("profile form", () => {
  const ok = { name: "Ana", image: "", locale: "id", theme: "dark" };
  test("accepts valid values and rejects bad locale, theme, name and avatar", () => {
    expect(profileSchema(t).safeParse(ok).success).toBe(true);
    expect(profileSchema(t).safeParse({ ...ok, locale: "fr" }).success).toBe(false);
    expect(profileSchema(t).safeParse({ ...ok, theme: "neon" }).success).toBe(false);
    expect(profileSchema(t).safeParse({ ...ok, name: "  " }).success).toBe(false);
    expect(profileSchema(t).safeParse({ ...ok, image: "javascript:x" }).error?.issues[0]?.message).toBe("profile:validation.avatar.invalid");
  });
});

describe("accounts", () => {
  const pw = { id: "a1", providerId: "credential" };
  const g = { id: "a2", providerId: "google" };
  test("the last sign-in method cannot be unlinked", () => {
    expect(canUnlink([g], "google")).toBe(false);
    expect(canUnlink([pw, g], "google")).toBe(true);
    expect(canUnlink([pw], "google")).toBe(false);
  });
});

describe("stale-session detection", () => {
  test("flags both better-auth codes for a not-fresh session and nothing else", () => {
    expect(isNotFresh({ code: "SESSION_EXPIRED", status: 403 })).toBe(true);
    expect(isNotFresh({ code: "SESSION_NOT_FRESH", status: 403 })).toBe(true);
    expect(isNotFresh({ code: "INVALID_PASSWORD", status: 400 })).toBe(false);
    expect(isNotFresh({ status: 0 })).toBe(false);
  });
});
