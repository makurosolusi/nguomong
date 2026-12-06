import { describe, expect, test } from "bun:test";
import { renderBanner, summarizeSources, type BannerInput } from "./banner";
import { colorEnabled, stripAnsi } from "./color";
import type { ConfigSources } from "../config";

const base: BannerInput = {
  name: "nguomong", version: "0.2.0", mode: "production", urls: ["http://localhost:3000", "http://192.168.1.5:3000"],
  dataDir: "/srv/data", dbPath: "/srv/data/app.db", assets: "ready",
};

describe("renderBanner", () => {
  test("shows version, mode, urls, paths and assets", () => {
    const out = renderBanner(base);
    for (const s of ["nguomong 0.2.0", "production", "http://localhost:3000", "http://192.168.1.5:3000", "/srv/data", "/srv/data/app.db", "ready"]) expect(out).toContain(s);
    expect(out).not.toContain("Setup token");
  });

  test("setup box holds the token, claim URL and token file in an aligned box", () => {
    const out = renderBanner({ ...base, setup: { token: "ABCD-1234-EFGH", claimUrl: "http://x/setup?token=ABCD-1234-EFGH", tokenFile: "/srv/data/setup-token.txt" } });
    for (const s of ["ABCD-1234-EFGH", "Claim it: http://x/setup?token=", "/srv/data/setup-token.txt", "nguomong setup-token"]) expect(out).toContain(s);
    const boxLines = out.split("\n").filter((l) => l.startsWith("|") || l.startsWith("+"));
    expect(boxLines.length).toBeGreaterThan(4);
    expect(new Set(boxLines.map((l) => l.length)).size).toBe(1);
  });

  test("setup box hints at the no-shell options and stays aligned with colour on", () => {
    const out = renderBanner({ ...base, color: true, setup: { token: "ABCD-1234-EFGH", claimUrl: "http://x/setup?token=ABCD-1234-EFGH" } });
    expect(stripAnsi(out)).toContain("No shell access? Set SETUP_ADMIN_EMAIL and SETUP_ADMIN_PASSWORD (or SETUP_TOKEN) and restart.");
    const boxLines = stripAnsi(out).split("\n").filter((l) => l.startsWith("|") || l.startsWith("+"));
    expect(new Set(boxLines.map((l) => l.length)).size).toBe(1);
  });

  test("config sources are summarised by count, never by value", () => {
    const sources = {
      port: { kind: "flag", detail: "--port" }, host: { kind: "env", detail: "HOST" }, dataDir: { kind: "default", detail: "default" },
      setupToken: { kind: "env", detail: "SETUP_TOKEN" }, logLevel: { kind: "autoenv", detail: ".env.local" },
    } as unknown as ConfigSources;
    expect(summarizeSources(sources)).toBe("1 flag, 2 env, 1 default, 1 .env.local");
    expect(renderBanner({ ...base, sources })).toContain("1 flag, 2 env");
  });

  test("warnings are listed; color adds escapes that strip back to the same text", () => {
    const input = { ...base, warnings: ["first-login claim mode is on"], setup: { token: "T-1" } };
    const plain = renderBanner(input);
    expect(plain).toContain("warning: first-login claim mode is on");
    expect(plain).not.toContain("\x1b[");
    const colored = renderBanner({ ...input, color: true });
    expect(colored).toContain("\x1b[");
    expect(stripAnsi(colored)).toBe(plain);
  });
});

describe("colorEnabled", () => {
  test("only on a TTY without NO_COLOR, TERM=dumb or --no-color", () => {
    expect(colorEnabled(true, {})).toBe(true);
    expect(colorEnabled(false, {})).toBe(false);
    expect(colorEnabled(true, { NO_COLOR: "1" })).toBe(false);
    expect(colorEnabled(true, { TERM: "dumb" })).toBe(false);
    expect(colorEnabled(true, {}, false)).toBe(false);
  });
});
