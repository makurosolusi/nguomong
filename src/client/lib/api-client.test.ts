import { describe, expect, test } from "bun:test";
import { createApiClient, createQueryClient } from "./api-client";

describe("api client", () => {
  test("treaty builds /api paths against the given origin and forwards method and body", async () => {
    const calls: { url: string; method: string; body: string }[] = [];
    const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const req = new Request(input, init);
      calls.push({ url: req.url, method: req.method, body: await req.text() });
      return Response.json({ ok: true });
    }) as typeof fetch;
    // The server's Api type is AnyElysia (routes are mounted imperatively), so paths are untyped for now.
    const client = createApiClient("http://ngm.test", fetcher) as unknown as {
      api: { meta: { get(): Promise<{ data: unknown }> }; setup: { token: { post(b: object): Promise<{ data: unknown }> } } };
    };
    expect((await client.api.meta.get()).data).toEqual({ ok: true });
    await client.api.setup.token.post({ token: "x" });
    expect(calls[0]).toMatchObject({ url: "http://ngm.test/api/meta", method: "GET" });
    expect(calls[1]).toMatchObject({ url: "http://ngm.test/api/setup/token", method: "POST", body: '{"token":"x"}' });
  });

  test("query client does not retry", () => {
    expect(createQueryClient().getDefaultOptions().queries?.retry).toBe(false);
  });
});
