import { describe, expect, test } from "bun:test";
import { baseUrlOfRedirectUri, canonicalOrigin, originDiffers, redirectToBaseOrigin } from "./base-url";

const here = (href: string) => {
  const u = new URL(href);
  const seen: string[] = [];
  return { loc: { hostname: u.hostname, origin: u.origin, pathname: u.pathname, search: u.search, hash: u.hash, replace: (to: string) => void seen.push(to) } as unknown as Location, seen };
};

describe("base URL helpers", () => {
  test.each([
    ["http://127.0.0.1:3000", "http://localhost:3000"],
    ["http://[::1]:3000", "http://localhost:3000"],
    ["https://tts.example.com", "https://tts.example.com"],
  ])("canonicalOrigin %s", (o, want) => expect(canonicalOrigin(o)).toBe(want));

  test("baseUrlOfRedirectUri strips the callback path", () => {
    expect(baseUrlOfRedirectUri("http://localhost:3000/api/auth/callback/google")).toBe("http://localhost:3000");
  });

  test("originDiffers compares origins", () => {
    expect(originDiffers("http://localhost:3000", "http://127.0.0.1:3000")).toBe(true);
    expect(originDiffers("http://localhost:3000", "http://localhost:3000")).toBe(false);
  });

  test("a page on 127.0.0.1 is sent to the base origin, keeping path, query and hash", () => {
    const { loc, seen } = here("http://127.0.0.1:3000/login?redirect=%2Fdev#x");
    expect(redirectToBaseOrigin("http://localhost:3000", loc)).toBe(true);
    expect(seen).toEqual(["http://localhost:3000/login?redirect=%2Fdev#x"]);
  });

  test("the setup token survives the move", () => {
    const { loc, seen } = here("http://[::1]:3000/setup?token=ABCD-1234");
    expect(redirectToBaseOrigin("http://localhost:3000", loc)).toBe(true);
    expect(seen).toEqual(["http://localhost:3000/setup?token=ABCD-1234"]);
  });

  test("a public base URL is not loopback-equivalent: no redirect", () => {
    const { loc, seen } = here("http://127.0.0.1:3000/setup?token=T");
    expect(redirectToBaseOrigin("https://tts.example.com", loc)).toBe(false);
    expect(redirectToBaseOrigin("", loc)).toBe(false);
    expect(seen).toEqual([]);
  });

  test("no redirect when already on the base origin or on a non-loopback host", () => {
    const a = here("http://localhost:3000/login");
    expect(redirectToBaseOrigin("http://localhost:3000", a.loc)).toBe(false);
    const b = here("http://192.168.1.5:3000/login");
    expect(redirectToBaseOrigin("http://localhost:3000", b.loc)).toBe(false);
    expect([...a.seen, ...b.seen]).toEqual([]);
  });
});
