import { describe, expect, test } from "bun:test";
import { SPA_PREFIXES, WEB_ROUTES } from "./web";

describe("WEB_ROUTES", () => {
  test("every SPA prefix is served exactly and with a wildcard", () => {
    const keys = Object.keys(WEB_ROUTES);
    for (const p of SPA_PREFIXES) expect(keys).toContain(p);
    for (const p of SPA_PREFIXES) expect(keys).toContain(`${p}/*`);
    expect(keys).toContain("/");
  });

  test("never shadows the API: no catch-all, no /api, /v1 or /_bun prefix", () => {
    for (const k of Object.keys(WEB_ROUTES)) {
      expect(k).not.toBe("/*");
      expect(k).not.toMatch(/^\/(api|v1|_bun)(\/|$)/);
    }
  });
});
