import { afterEach, describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { authLookup } from "../boot/auth-lookup";
import { instanceState, user } from "../db/schema";
import { wizardSettingsOf } from "./instance.service";
import { boot, cleanup, lines, logger } from "./setup.fixtures";

afterEach(cleanup);

const setDraft = (b: ReturnType<typeof boot>, wizardJson: string) => b.db.update(instanceState).set({ wizardJson }).where(eq(instanceState.id, 1)).run();
const draft = (baseUrl: string) => JSON.stringify({ appName: "Suara", baseUrl, defaultLocale: "en", step: "basics" });

describe("wizardSettingsOf", () => {
  test("corrupt draft JSON yields no settings and a warning with context", () => {
    const b = boot();
    setDraft(b, "{not json");
    expect(wizardSettingsOf(b.db, logger)).toEqual({});
    const line = lines.find((l) => l.includes("wizard draft is not valid JSON")) ?? "";
    expect(line).toContain("\"level\":\"warn\"");
    expect(line).toContain("\"length\":9");
  });

  test("a non-http(s) baseUrl is never written; an https draft passes through", () => {
    const b = boot();
    setDraft(b, draft("ftp://example.com"));
    expect(wizardSettingsOf(b.db, logger)).toEqual({});
    expect(lines.some((l) => l.includes("not an http(s) URL"))).toBe(true);
    setDraft(b, draft("https://nguomong.example.com"));
    expect(wizardSettingsOf(b.db, logger)).toEqual({ APP_NAME: "Suara", BASE_URL: "https://nguomong.example.com", DEFAULT_LOCALE: "en" });
  });
});

describe("authLookup.verifyApiKey ban handling", () => {
  const seed = (b: ReturnType<typeof boot>, ban: { banned: boolean; banExpires: Date | null }) => {
    b.db.insert(user).values({ id: "u1", name: "U", email: "u1@example.com", role: "user", ...ban }).run();
    const holder = { current: { api: { verifyApiKey: async () => ({ valid: true, key: { id: "k1", referenceId: "u1" }, error: null }) } } };
    return authLookup(holder as never, b.db).verifyApiKey("key");
  };

  test("a permanent or future ban is banned; an expired temporary ban is not", async () => {
    expect(await seed(boot(), { banned: true, banExpires: null })).toMatchObject({ banned: true });
    expect(await seed(boot(), { banned: true, banExpires: new Date(Date.now() + 60_000) })).toMatchObject({ banned: true });
    expect(await seed(boot(), { banned: true, banExpires: new Date(Date.now() - 60_000) })).toMatchObject({ banned: false });
  });
});
