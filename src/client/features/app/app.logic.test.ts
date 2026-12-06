import { describe, expect, test } from "bun:test";
import { registeredStrings, type Strings } from "../../i18n";
import "./app.strings";
import { engineChip } from "./lib/engine.logic";
import { relativeParts, windowParts } from "./lib/format.logic";
import { snippetWithKey } from "./lib/key-snippets";
import { INITIAL_REVEAL, needsCloseConfirm, revealReducer, type RevealState } from "./lib/key-reveal.logic";
import { dayPart, firstName, pendingSteps } from "./lib/onboarding.logic";
import { sparkline } from "./lib/sparkline.logic";
import { aggregateKpis, dailySeries, hasPlaygroundUse, lastDays, parseSubject, type UsageRow } from "./lib/usage.logic";

const NOW = new Date("2026-12-06T10:00:00Z");
const row = (day: string, subject: string, requests: number, chars = requests * 10, audioMs = requests * 1000, errors = 0): UsageRow => ({ day, subject, requests, chars, audioMs, errors });

describe("usage aggregation", () => {
  const rows = [
    row("2026-12-06", "key:a", 3), row("2026-12-06", "session:u", 2),
    row("2026-12-04", "key:a", 5), row("2026-11-29", "key:a", 100), // outside the 7-day window
  ];

  test("lastDays is oldest first and ends today (UTC)", () => {
    expect(lastDays(NOW, 3)).toEqual(["2026-12-04", "2026-12-05", "2026-12-06"]);
  });

  test("KPIs sum today and the trailing 7 days, ignoring older rows", () => {
    const k = aggregateKpis(rows, NOW);
    expect(k.today).toEqual({ requests: 5, chars: 50, audioMs: 5000, errors: 0 });
    expect(k.week.requests).toBe(10);
    expect(k.series.map((p) => p.requests)).toEqual([0, 0, 0, 0, 5, 0, 5]);
    expect(k.series).toHaveLength(7);
  });

  test("an empty response yields zero KPIs and a full zero series", () => {
    const k = aggregateKpis([], NOW);
    expect(k.week).toEqual({ requests: 0, chars: 0, audioMs: 0, errors: 0 });
    expect(dailySeries([], NOW, 7).every((p) => p.requests === 0)).toBe(true);
  });

  test("subjects are classified and playground use needs a real request", () => {
    expect(parseSubject("key:abc")).toEqual({ kind: "key", keyId: "abc" });
    expect(parseSubject("session:u1").kind).toBe("session");
    expect(parseSubject("config:0").kind).toBe("other");
    expect(hasPlaygroundUse(rows)).toBe(true);
    expect(hasPlaygroundUse([row("2026-12-06", "session:u", 0)])).toBe(false);
  });
});

describe("sparkline path math", () => {
  test("maps min to the bottom and max to the top, left to right", () => {
    const s = sparkline([0, 10, 5], 100, 20, 0);
    expect(s.line).toBe("M0 20 L50 0 L100 10");
    expect(s.area).toBe("M0 20 L50 0 L100 10 L100 20 L0 20 Z");
    expect(s.points).toEqual([{ x: 0, y: 20 }, { x: 50, y: 0 }, { x: 100, y: 10 }]);
  });

  test("padding keeps the stroke inside the box", () => {
    expect(sparkline([0, 1], 100, 20, 2).line).toBe("M2 18 L98 2");
  });

  test("a flat series is a centered line, one point is a dot, empty draws nothing", () => {
    expect(sparkline([0, 0, 0], 100, 20, 0).line).toBe("M0 10 L50 10 L100 10");
    expect(sparkline([7], 100, 20, 0).points).toEqual([{ x: 50, y: 10 }]);
    expect(sparkline([], 100, 20)).toEqual({ line: "", area: "", points: [] });
  });
});

describe("key reveal-once state machine", () => {
  const created = { type: "created", keyId: "k1", secret: "ngm_secret", name: "CI" } as const;

  test("form -> creating -> revealed -> closed", () => {
    let s: RevealState = INITIAL_REVEAL;
    s = revealReducer(s, { type: "submit" });
    expect(s.phase).toBe("creating");
    s = revealReducer(s, created);
    expect(s).toEqual({ phase: "revealed", keyId: "k1", secret: "ngm_secret", name: "CI", copied: false });
    expect(needsCloseConfirm(s)).toBe(true);
    s = revealReducer(s, { type: "copied" });
    expect(needsCloseConfirm(s)).toBe(false);
    s = revealReducer(s, { type: "done" });
    expect(s).toEqual({ phase: "closed" }); // the secret is gone from state
  });

  test("a second submit while creating is ignored and a failure returns to the form", () => {
    const creating = revealReducer(INITIAL_REVEAL, { type: "submit" });
    expect(revealReducer(creating, { type: "submit" })).toBe(creating);
    expect(revealReducer(creating, { type: "failed" }).phase).toBe("form");
  });

  test("a stray created event cannot reveal from the form, and done cannot interrupt creating", () => {
    expect(revealReducer(INITIAL_REVEAL, created)).toBe(INITIAL_REVEAL);
    const creating = revealReducer(INITIAL_REVEAL, { type: "submit" });
    expect(revealReducer(creating, { type: "done" })).toBe(creating);
  });
});

describe("snippets with a key", () => {
  const origin = "https://tts.example.com";
  const secret = "ngm_abc123";

  test("curl uses the origin and the bearer key", () => {
    const s = snippetWithKey("curl", origin, secret);
    expect(s).toContain(`curl ${origin}/v1/audio/speech`);
    expect(s).toContain(`Authorization: Bearer ${secret}`);
    expect(s).not.toContain("NGUOMONG_API_KEY");
  });

  test("python and javascript inline the key as a string literal", () => {
    const py = snippetWithKey("python", origin, secret);
    expect(py).toContain(`api_key="${secret}"`);
    expect(py).not.toContain("NGUOMONG_API_KEY");
    const js = snippetWithKey("javascript", origin, secret);
    expect(js).toContain(`apiKey: "${secret}"`);
    expect(js).toContain(`baseURL: "${origin}/v1"`);
  });
});

describe("onboarding helpers", () => {
  test("steps disappear as they are done and the list empties when all are", () => {
    expect(pendingSteps({ hasKey: false, triedPlayground: false, openedDocs: false })).toEqual(["key", "playground", "docs"]);
    expect(pendingSteps({ hasKey: true, triedPlayground: false, openedDocs: true })).toEqual(["playground"]);
    expect(pendingSteps({ hasKey: true, triedPlayground: true, openedDocs: true })).toEqual([]);
  });

  test("greeting part and first name", () => {
    expect([dayPart(6), dayPart(12), dayPart(18), dayPart(23)]).toEqual(["morning", "afternoon", "evening", "evening"]);
    expect(firstName("Ana Putri", "a@x.io")).toBe("Ana");
    expect(firstName("  ", "budi@x.io")).toBe("budi");
  });
});

describe("engine chip and relative time", () => {
  const assets = { ready: false, bytesDone: 100, bytesTotal: 400, bytesPerSec: 0, etaSec: null, state: "downloading" as const };
  const engine = { state: "idle" as const, workers: 0, warm: 0, queued: 0, active: 0 };

  test("chip follows /api/ready: checking, warming with fraction, ready, error", () => {
    expect(engineChip(null).kind).toBe("checking");
    expect(engineChip({ ready: false, assets, engine })).toMatchObject({ kind: "warming", fraction: 0.25 });
    expect(engineChip({ ready: true, assets: { ...assets, ready: true, state: "ready" }, engine: { ...engine, state: "ready", queued: 2 } })).toMatchObject({ kind: "ready", queued: 2 });
    expect(engineChip({ ready: false, assets, engine: { ...engine, state: "error" } }).kind).toBe("error");
  });

  test("relativeParts picks the largest whole unit and windowParts the cleanest", () => {
    const now = Date.parse("2026-12-06T10:00:00Z");
    expect(relativeParts(now - 3 * 3_600_000, now)).toEqual({ value: -3, unit: "hour" });
    expect(relativeParts(now + 19 * 86_400_000, now)).toEqual({ value: 19, unit: "day" });
    expect(relativeParts(now - 10_000, now)).toEqual({ value: 0, unit: "second" });
    expect(windowParts(60_000)).toEqual({ unit: "minutes", count: 1 });
    expect(windowParts(7_200_000)).toEqual({ unit: "hours", count: 2 });
    expect(windowParts(1500)).toEqual({ unit: "seconds", count: 2 });
  });
});

describe("app strings", () => {
  const keys = (o: Strings, p = ""): string[] => Object.entries(o).flatMap(([k, v]) => (typeof v === "string" ? [p + k] : keys(v, `${p}${k}.`)));
  test("en and id have identical keys", () => {
    const ns = registeredStrings().get("app");
    expect(ns).toBeDefined();
    expect(keys(ns!.id).sort()).toEqual(keys(ns!.en).sort());
  });
});
