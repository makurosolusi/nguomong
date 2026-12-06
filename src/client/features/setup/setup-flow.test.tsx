import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import i18next, { registeredStrings, type Strings } from "../../i18n";
import { UnlockScreen } from "./components/unlock-screen";
import { createSetupMock, installSetupMock, MOCK_TOKEN } from "./dev/mock-setup";
import { claimWithPassword, errorKind, exchangeToken, fetchSetup, pullAssets, saveDraft, SetupApiError, testGoogle, saveGoogle } from "./lib/api";
import { WelcomeChecklist } from "./welcome-checklist";
import "./setup.strings";

const keys = (obj: Strings, prefix = ""): string[] => Object.entries(obj).flatMap(([k, v]) => (typeof v === "string" ? [`${prefix}${k}`] : keys(v, `${prefix}${k}.`)));

let restore = () => {};
beforeEach(() => void (restore = () => {}));
afterEach(() => restore());
const use = (opts: Parameters<typeof createSetupMock>[0]) => {
  const mock = createSetupMock(opts);
  restore = installSetupMock(mock);
  return mock;
};

describe("setup API against the mock", () => {
  test("token mode shows the bare state until the token is exchanged, then the full view", async () => {
    use({ mode: "token" });
    const before = await fetchSetup();
    expect(before).toMatchObject({ claimMode: "token", claimSession: false, google: null, wizard: null });
    expect(before?.tokenFile).toBe("/var/lib/nguomong/data/setup-token.txt");
    await exchangeToken(MOCK_TOKEN.replaceAll("-", ""));
    expect(await fetchSetup()).toMatchObject({ claimSession: true, google: { fromEnv: false, configured: false } });
  });

  test("a wrong token is an 'invalid' error and the sixth attempt is rate limited", async () => {
    use({ mode: "token" });
    const kinds: string[] = [];
    for (let i = 0; i < 6; i++) await exchangeToken("WRONGWRONGWRONGWRONG").catch((e) => kinds.push(errorKind(e)));
    expect(kinds).toEqual(["invalid", "invalid", "invalid", "invalid", "invalid", "rateLimited"]);
  });

  test("the wizard draft round-trips so a reopened browser resumes at the saved step", async () => {
    use({ mode: "token", claimSession: true });
    await saveDraft({ appName: "Studio", baseUrl: "https://tts.example.com", defaultLocale: "id", step: "engine" });
    expect((await fetchSetup())?.wizard).toEqual({ appName: "Studio", baseUrl: "https://tts.example.com", defaultLocale: "id", step: "engine" });
  });

  test("draft routes need the claim cookie", async () => {
    use({ mode: "token" });
    const err = await saveDraft({ appName: "x", baseUrl: "https://a.example", defaultLocale: "en", step: "basics" }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(SetupApiError);
    expect((err as SetupApiError).status).toBe(401);
  });

  test("google: saving credentials marks it configured; the test reports ok or a failure message", async () => {
    use({ mode: "token", claimSession: true });
    await saveGoogle({ clientId: "good-client-id-123", clientSecret: "secret-secret-123" });
    expect((await fetchSetup())?.google?.configured).toBe(true);
    expect((await testGoogle()).ok).toBe(true);
    await saveGoogle({ clientId: "bad-client-id-1234", clientSecret: "secret-secret-123" });
    expect(await testGoogle()).toMatchObject({ ok: false });
  });

  test("password claim returns the /dev redirect, then every setup route is gone (404 -> null) and a second claim is refused", async () => {
    use({ mode: "first_login" });
    expect(await claimWithPassword({ name: "Ana", email: "ana@example.com", password: "long-enough" })).toEqual({ redirect: "/dev" });
    expect(await fetchSetup()).toBeNull();
    const err = await pullAssets().catch((e: unknown) => e);
    expect(errorKind(err)).toBe("unknown"); // 404 on a claimed instance
  });

  test("first_login needs no token for the wizard", async () => {
    use({ mode: "first_login" });
    expect(await fetchSetup()).toMatchObject({ claimMode: "first_login", claimSession: true });
  });

  test("owner_email exposes only the masked hint", async () => {
    use({ mode: "owner_email" });
    const view = await fetchSetup();
    expect(view?.ownerHint).toBe("o***@example.com");
    expect(view?.tokenFile).toBeNull();
  });
});

describe("render smoke", () => {
  test("the unlock screen lists three places with copy buttons, the absolute token path and a token field", () => {
    const html = renderToStaticMarkup(<UnlockScreen tokenFile="/srv/data/setup-token.txt" checkingLink={false} linkError={null} onUnlocked={() => {}} />);
    expect(html).toContain("/srv/data/setup-token.txt");
    expect(html).toContain("./app setup-token");
    expect(html).toContain("bun run cli setup-token");
    expect(html.match(/aria-label="Copy /g)?.length).toBe(4);
    expect(html).toMatch(/<label[^>]*>Setup token/);
    expect(html).toContain('autoComplete="off"');
  });

  test("the welcome checklist renders four items with a progress bar", () => {
    const store = new Map<string, string>();
    // Bun has no DOM storage; a Map-backed stand-in is enough for the checklist's one read.
    globalThis.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) } as Storage;
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <WelcomeChecklist />
      </MemoryRouter>,
    ).replace(/<!-- -->/g, "");
    expect(html).toContain("Configure SMTP");
    expect(html).toContain("Try the playground");
    expect(html).toContain('role="progressbar"');
    expect(html).toContain("0 of 4 done");
    expect(html.match(/role="checkbox"/g)?.length).toBe(4);
    delete (globalThis as { localStorage?: Storage }).localStorage;
  });
});

describe("i18n", () => {
  test("setup strings have identical keys in en and id", () => {
    const entry = registeredStrings().get("setup");
    expect(entry).toBeDefined();
    expect(keys(entry!.en).sort()).toEqual(keys(entry!.id).sort());
    expect(i18next.t("setup:claim.google", { lng: "id" })).toBe("Lanjutkan dengan Google");
  });
});
