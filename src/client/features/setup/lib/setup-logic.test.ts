import { describe, expect, test } from "bun:test";
import { frameFor } from "./frame";
import { basicsSchema, googleSchema, passwordSchema } from "./forms";
import { exchangeMagicLink } from "./magic-link";
import { entryScreen, nextStep, prevStep, resumeStep, stepsFor, WIZARD_STEPS } from "./steps";
import { groupToken, isCompleteToken, normalizeToken, readMagicToken, withoutToken } from "./token";
import { CHECKLIST_ITEMS, parseChecklist, toggleDone } from "./checklist";

const TOKEN = "K7QM-2VXD-9HTR-4WNB-6PLC-8ZFJ-3GYA-5SEU";
const PLAIN = TOKEN.replaceAll("-", "");
const t = (k: string) => k;

describe("step machine", () => {
  test("Google is skipped when its credentials come from the environment", () => {
    expect(stepsFor({ fromEnv: true })).toEqual(["basics", "engine", "review", "claim"]);
    expect(stepsFor({ fromEnv: false })).toEqual([...WIZARD_STEPS]);
    expect(stepsFor(null)).toEqual([...WIZARD_STEPS]);
  });

  test("resumes at the saved step and falls forward when that step no longer applies", () => {
    const all = stepsFor({ fromEnv: false });
    expect(resumeStep("engine", all)).toBe("engine");
    expect(resumeStep(undefined, all)).toBe("basics");
    expect(resumeStep("google", stepsFor({ fromEnv: true }))).toBe("engine");
    expect(resumeStep("claim", stepsFor({ fromEnv: true }))).toBe("claim");
  });

  test("next and back stay inside the list", () => {
    const steps = stepsFor({ fromEnv: true });
    expect(nextStep(steps, "basics")).toBe("engine");
    expect(nextStep(steps, "claim")).toBe("claim");
    expect(prevStep(steps, "engine")).toBe("basics");
    expect(prevStep(steps, "basics")).toBe("basics");
  });

  test("the first screen follows the claim mode", () => {
    expect(entryScreen("owner_email", false)).toBe("owner");
    expect(entryScreen("token", false)).toBe("unlock");
    expect(entryScreen("token", true)).toBe("wizard");
    expect(entryScreen("first_login", false)).toBe("wizard");
  });

  test("the stepper shows unlock only in token mode and marks everything done after the claim", () => {
    const steps = stepsFor({ fromEnv: true });
    expect(frameFor({ mode: "token", screen: "unlock", steps, step: "basics", done: false })).toEqual({ keys: ["unlock", "basics", "google", "engine", "review", "claim", "done"], current: 0 });
    expect(frameFor({ mode: "token", screen: "wizard", steps, step: "engine", done: false })).toEqual({ keys: ["unlock", "basics", "engine", "review", "claim", "done"], current: 2 });
    expect(frameFor({ mode: "first_login", screen: "wizard", steps, step: "basics", done: true }).current).toBe(4);
    expect(frameFor({ mode: "owner_email", screen: "owner", steps, step: "basics", done: false })).toEqual({ keys: ["signin"], current: 0 });
  });
});

describe("token handling", () => {
  test("normalises a bare, grouped, spaced or link-wrapped token to the same plain value", () => {
    for (const raw of [TOKEN, PLAIN, ` ${TOKEN.toLowerCase().toUpperCase()}\n`, TOKEN.replaceAll("-", " "), `http://localhost:3000/setup?token=${TOKEN}`, `/setup?x=1&token=${encodeURIComponent(TOKEN)}#top`]) {
      expect(normalizeToken(raw)).toBe(PLAIN);
    }
  });

  test("groups by four and is stable when applied twice", () => {
    expect(groupToken(PLAIN)).toBe(TOKEN);
    expect(groupToken(groupToken(PLAIN))).toBe(TOKEN);
    expect(groupToken("abc")).toBe("abc");
    expect(groupToken("")).toBe("");
  });

  test("a token needs at least 16 characters once normalised", () => {
    expect(isCompleteToken("ABCD-EFGH-IJKL-MNO")).toBe(false);
    expect(isCompleteToken("ABCD-EFGH-IJKL-MNOP")).toBe(true);
  });

  test("reads ?token= and strips only that parameter", () => {
    expect(readMagicToken(`?token=${TOKEN}`)).toBe(TOKEN);
    expect(readMagicToken("?token=")).toBeNull();
    expect(readMagicToken("")).toBeNull();
    expect(withoutToken({ pathname: "/setup", search: `?token=${TOKEN}&lang=id`, hash: "#a" })).toBe("/setup?lang=id#a");
    expect(withoutToken({ pathname: "/setup", search: `?token=${TOKEN}`, hash: "" })).toBe("/setup");
  });
});

describe("magic link exchange", () => {
  function setup(search: string, exchange: (token: string) => Promise<void>) {
    const replaced: string[] = [];
    const calls: string[] = [];
    const deps = {
      location: { pathname: "/setup", search, hash: "" },
      history: { state: { k: 1 }, replaceState: (_s: unknown, _u: string, url: string) => void replaced.push(url) },
      exchange: async (token: string) => {
        calls.push(token);
        await exchange(token);
      },
    };
    return { deps, replaced, calls };
  }

  test("removes the token from the address bar with replaceState, then exchanges it", async () => {
    const { deps, replaced, calls } = setup(`?token=${TOKEN}`, async () => {});
    const order: string[] = [];
    const original = deps.history.replaceState;
    deps.history.replaceState = (s, u, url) => (order.push("replace"), original(s, u, url));
    const exchange = deps.exchange;
    deps.exchange = (token) => (order.push("exchange"), exchange(token));
    expect(await exchangeMagicLink(deps)).toEqual({ status: "ok" });
    expect(replaced).toEqual(["/setup"]);
    expect(calls).toEqual([TOKEN]);
    expect(order).toEqual(["replace", "exchange"]);
  });

  test("a rejected token is still removed from the URL and reported", async () => {
    const boom = new Error("401");
    const { deps, replaced } = setup(`?token=${TOKEN}`, async () => Promise.reject(boom));
    expect(await exchangeMagicLink(deps)).toEqual({ status: "failed", error: boom });
    expect(replaced).toEqual(["/setup"]);
  });

  test("without a token nothing is replaced or sent", async () => {
    const { deps, replaced, calls } = setup("?lang=id", async () => {});
    expect(await exchangeMagicLink(deps)).toEqual({ status: "none" });
    expect(replaced).toEqual([]);
    expect(calls).toEqual([]);
  });
});

describe("form validation", () => {
  test("basics accepts http(s) URLs and rejects a blank name or a non-web URL", () => {
    const s = basicsSchema(t);
    expect(s.safeParse({ appName: " Studio ", baseUrl: "https://tts.example.com", defaultLocale: "id" }).data?.appName).toBe("Studio");
    const bad = s.safeParse({ appName: " ", baseUrl: "ftp://x.example", defaultLocale: "en" });
    expect(bad.success).toBe(false);
    expect(bad.error?.issues.map((i) => i.message).sort()).toEqual(["errors.appName", "errors.baseUrl"]);
    expect(s.safeParse({ appName: "a", baseUrl: "tts.example.com", defaultLocale: "en" }).success).toBe(false);
    expect(s.safeParse({ appName: "a".repeat(81), baseUrl: "http://localhost:3000", defaultLocale: "en" }).success).toBe(false);
  });

  test("google credentials need both fields of a plausible length", () => {
    const s = googleSchema(t);
    expect(s.safeParse({ clientId: "short", clientSecret: "also-short" }).success).toBe(false);
    expect(s.safeParse({ clientId: "123456-abc.apps.googleusercontent.com", clientSecret: "GOCSPX-abcdefghijk" }).success).toBe(true);
  });

  test("password claim checks name, email and an 8 character password", () => {
    const s = passwordSchema(t);
    const r = s.safeParse({ name: "", email: "nope", password: "short" });
    expect(r.error?.issues.map((i) => i.message).sort()).toEqual(["errors.email", "errors.name", "errors.password"]);
    expect(s.safeParse({ name: "Ana", email: "ana@example.com", password: "long-enough" }).success).toBe(true);
  });
});

describe("welcome checklist state", () => {
  test("survives garbage in storage and ignores unknown ids", () => {
    expect(parseChecklist(null)).toEqual({ done: [], dismissed: false });
    expect(parseChecklist("{oops")).toEqual({ done: [], dismissed: false });
    expect(parseChecklist(JSON.stringify({ done: ["smtp", "nope"], dismissed: true }))).toEqual({ done: ["smtp"], dismissed: true });
  });

  test("toggling marks and unmarks an item", () => {
    const once = toggleDone({ done: [], dismissed: false }, "admins");
    expect(once.done).toEqual(["admins"]);
    expect(toggleDone(once, "admins").done).toEqual([]);
    expect(CHECKLIST_ITEMS).toHaveLength(4);
  });
});
