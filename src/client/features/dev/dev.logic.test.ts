import { describe, expect, test } from "bun:test";
import {
  auditTone, flattenPages, formatUptime, groupSettings, initials, isSettingDirty, liveUptime, logsQuery, mergeById, relativeTime, settingBaseline, settingGroup, settingInputKind, sourceLabel,
} from "./dev.logic";
import type { DevSetting } from "./dev.types";

const setting = (over: Partial<DevSetting>): DevSetting => ({
  key: "port", env: "PORT", description: "HTTP port.", type: "integer", value: "3000", secret: false,
  source: { kind: "default", detail: "default" }, lockedBy: null, restartRequired: false, editable: true, scope: "runtime", ...over,
});

describe("settings input mapping", () => {
  test("picks the control from type, secrecy and known enums", () => {
    expect(settingInputKind(setting({ type: "boolean" }))).toBe("bool");
    expect(settingInputKind(setting({ type: "integer" }))).toBe("number");
    expect(settingInputKind(setting({ key: "logLevel", type: "enum" }))).toBe("enum");
    expect(settingInputKind(setting({ key: "unknownEnum", type: "enum" }))).toBe("text");
    expect(settingInputKind(setting({ type: "list" }))).toBe("text");
    expect(settingInputKind(setting({ type: "string", secret: true }))).toBe("secret");
  });

  test("a secret is a secret even when its type is boolean-like", () => {
    expect(settingInputKind(setting({ type: "boolean", secret: true }))).toBe("secret");
  });
});

describe("settings dirty state", () => {
  test("unset and empty markers start as an empty draft", () => {
    expect(settingBaseline(setting({ value: "(unset)" }))).toBe("");
    expect(settingBaseline(setting({ value: "(empty)" }))).toBe("");
    expect(settingBaseline(setting({ value: "3000" }))).toBe("3000");
  });

  test("dirty only when the draft differs from the stored value", () => {
    const s = setting({ value: "3000" });
    expect(isSettingDirty(s, "3000")).toBe(false);
    expect(isSettingDirty(s, "3001")).toBe(true);
    expect(isSettingDirty(setting({ value: "(unset)" }), "")).toBe(false);
    expect(isSettingDirty(setting({ value: "(unset)" }), "x")).toBe(true);
  });

  test("a secret is dirty only once something is typed; the masked value is never the baseline", () => {
    const s = setting({ secret: true, type: "string", value: "****" });
    expect(settingBaseline(s)).toBe("");
    expect(isSettingDirty(s, "")).toBe(false);
    expect(isSettingDirty(s, "hunter2")).toBe(true);
  });

  test("source label names flags with the flag, env sources by their detail", () => {
    expect(sourceLabel({ kind: "flag", detail: "--port" })).toBe("flag --port");
    expect(sourceLabel({ kind: "env", detail: "PORT" })).toBe("PORT");
    expect(sourceLabel({ kind: "envfile", detail: ".env.production" })).toBe(".env.production");
  });
});

describe("settings grouping and search", () => {
  const items = [setting({ key: "port" }), setting({ key: "smtpHost", env: "SMTP_HOST", description: "Mail server." }), setting({ key: "ttsWorkers", env: "TTS_WORKERS" }), setting({ key: "mystery", env: "MYSTERY" })];

  test("keys land in their group, unknown ones in other", () => {
    expect(settingGroup("port")).toBe("server");
    expect(settingGroup("smtpHost")).toBe("mail");
    expect(settingGroup("ttsWorkers")).toBe("voice");
    expect(settingGroup("logLevel")).toBe("logging");
    expect(settingGroup("mystery")).toBe("other");
  });

  test("groups come out in display order and empty ones are dropped", () => {
    expect(groupSettings(items, "", null).map(([g]) => g)).toEqual(["server", "voice", "mail", "other"]);
  });

  test("search matches key, env name and description, case-insensitively", () => {
    expect(groupSettings(items, "SMTP", null).flatMap(([, s]) => s.map((x) => x.key))).toEqual(["smtpHost"]);
    expect(groupSettings(items, "mail server", null).flatMap(([, s]) => s.map((x) => x.key))).toEqual(["smtpHost"]);
    expect(groupSettings(items, "nothing-matches", null)).toEqual([]);
  });

  test("a group filter keeps only that group", () => {
    expect(groupSettings(items, "", "voice").map(([g]) => g)).toEqual(["voice"]);
  });
});

describe("cursor pagination merge", () => {
  test("flattenPages keeps page order and drops a row seen twice", () => {
    const pages = [{ items: [{ id: 9 }, { id: 8 }] }, { items: [{ id: 8 }, { id: 7 }] }];
    expect(flattenPages(pages, (r) => r.id).map((r) => r.id)).toEqual([9, 8, 7]);
    expect(flattenPages(undefined, (r: { id: number }) => r.id)).toEqual([]);
  });

  test("mergeById unions newest-first, replaces same ids and caps the length", () => {
    const merged = mergeById([{ id: 5, v: "old" }, { id: 4, v: "a" }], [{ id: 7, v: "new" }, { id: 5, v: "fresh" }], 3);
    expect(merged).toEqual([{ id: 7, v: "new" }, { id: 5, v: "fresh" }, { id: 4, v: "a" }]);
    expect(mergeById(merged, [{ id: 8, v: "x" }], 3).map((r) => r.id)).toEqual([8, 7, 5]);
  });
});

describe("log level filter", () => {
  test("level and text go to the query, empty values and the cursor rules are respected", () => {
    expect(logsQuery({ level: "warn", q: " timeout ", limit: 100 })).toBe("?level=warn&q=timeout&limit=100");
    expect(logsQuery({ q: "   " })).toBe("");
    expect(logsQuery({ cursor: 42 })).toBe("?cursor=42");
    expect(logsQuery({ level: "error", cursor: null })).toBe("?level=error");
  });
});

describe("uptime formatting", () => {
  test("shows the most significant units", () => {
    expect(formatUptime(5)).toBe("5s");
    expect(formatUptime(65)).toBe("1m 05s");
    expect(formatUptime(3725)).toBe("1h 02m 05s");
    expect(formatUptime(3 * 86_400 + 4 * 3600 + 12 * 60 + 59)).toBe("3d 4h 12m");
  });

  test("never negative or fractional", () => {
    expect(formatUptime(-3)).toBe("0s");
    expect(formatUptime(59.9)).toBe("59s");
  });

  test("live uptime advances from the fetch time and ignores a clock that went backwards", () => {
    expect(liveUptime(100, 1_000, 4_500)).toBe(103.5);
    expect(liveUptime(100, 5_000, 4_000)).toBe(100);
  });
});

describe("small helpers", () => {
  test("relative time in both locales", () => {
    const now = Date.UTC(2026, 11, 6, 12, 0, 0);
    expect(relativeTime(now - 5 * 60_000, now, "en")).toBe("5 minutes ago");
    expect(relativeTime(now - 5 * 60_000, now, "id")).toBe("5 menit yang lalu");
    expect(relativeTime(new Date(now - 2 * 86_400_000).toISOString(), now, "en")).toBe("2 days ago");
  });

  test("initials come from the name, else the email", () => {
    expect(initials("Ana Maria Lopez", "a@x.io")).toBe("AM");
    expect(initials("", "budi@x.io")).toBe("B");
  });

  test("audit tone", () => {
    expect(auditTone("user.delete")).toBe("danger");
    expect(auditTone("user.unban")).toBe("accent");
    expect(auditTone("settings.update")).toBe("success");
    expect(auditTone("something.else")).toBe("neutral");
  });
});
