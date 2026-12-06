import { describe, expect, test } from "bun:test";
import { canonicalOrigin, effectiveBaseUrl, googleRedirectUri, localUrl } from "./base-url";

const req = (url: string, headers: Record<string, string> = {}) => new Request(url, { headers });
const off = { baseUrl: undefined, trustProxy: false } as const;

describe("effectiveBaseUrl", () => {
  test("BASE_URL beats the draft and the request, without a trailing slash", () => {
    expect(effectiveBaseUrl({ baseUrl: "https://tts.example.com/", trustProxy: false }, req("http://127.0.0.1:3000/x"), "http://localhost:3005")).toBe("https://tts.example.com");
  });

  test("the draft beats the request origin", () => {
    expect(effectiveBaseUrl(off, req("http://127.0.0.1:3000/x"), "http://localhost:3005")).toBe("http://localhost:3005");
  });

  test.each([
    ["http://127.0.0.1:3000/a", "http://localhost:3000"],
    ["http://[::1]:3001/a", "http://localhost:3001"],
    ["http://localhost:3002/a", "http://localhost:3002"],
    ["http://192.168.1.5:3000/a", "http://192.168.1.5:3000"],
  ])("request %s becomes %s", (url, want) => {
    expect(effectiveBaseUrl(off, req(url))).toBe(want);
  });

  test("X-Forwarded-Host/Proto count only with TRUST_PROXY", () => {
    const r = req("http://127.0.0.1:3000/a", { "x-forwarded-host": "tts.example.com", "x-forwarded-proto": "https" });
    expect(effectiveBaseUrl({ baseUrl: undefined, trustProxy: true }, r)).toBe("https://tts.example.com");
    expect(effectiveBaseUrl(off, r)).toBe("http://localhost:3000");
  });
});

test("googleRedirectUri appends the callback path once", () => {
  expect(googleRedirectUri("http://localhost:3000/")).toBe("http://localhost:3000/api/auth/callback/google");
});

test("canonicalOrigin leaves non-loopback origins alone", () => {
  expect(canonicalOrigin("https://a.example.com")).toBe("https://a.example.com");
});

describe("localUrl (banner and CLI)", () => {
  test.each([["127.0.0.1"], ["0.0.0.0"], ["::"], ["::1"], ["localhost"]])("%s prints localhost", (host) => {
    expect(localUrl(host, 3000)).toBe("http://localhost:3000");
  });
  test("a LAN address is kept", () => {
    expect(localUrl("192.168.1.5", 3000)).toBe("http://192.168.1.5:3000");
  });
});
