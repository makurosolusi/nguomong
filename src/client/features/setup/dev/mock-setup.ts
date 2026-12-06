/**
 * Dev-only mock of `/api/setup/*` and `/api/session` (shapes from shared/setup.schema.ts), so the wizard can be
 * built, tested and QA'd before the real setup route exists. Never imported by the production entry points.
 */
import type { AssetsView } from "../../../../shared/ops.schema";
import type { ClaimMode, WizardDraft } from "../../../../shared/setup.schema";

const MB = 1_048_576;
const MODEL_BYTES = 401 * MB;
const MAX_TOKEN_FAILURES = 5;
const NO_CONTENT = 204;

export interface MockSetupOptions {
  mode?: ClaimMode;
  /** Google credentials come from the server environment (the wizard skips its Google step). */
  googleFromEnv?: boolean;
  /** Start with the claim cookie already held. */
  claimSession?: boolean;
  /** The token the mock accepts; any grouping is fine. */
  token?: string;
  tokenFile?: string;
  ownerHint?: string | null;
  /** Download speed in bytes per second; the model is 401 MB. */
  downloadBps?: number;
  /** The first POST /assets/pull answers 500 so the retry state can be seen. */
  failFirstPull?: boolean;
  now?: () => number;
}

export const MOCK_TOKEN = "K7QM-2VXD-9HTR-4WNB-6PLC-8ZFJ-3GYA-5SEU";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const apiError = (status: number, code: string, message: string) => json({ error: { message, type: "invalid_request_error", param: null, code } }, status);
const plain = (s: string) => s.replace(/[\s-]+/g, "");

/** A stateful stand-in for the setup API. `handle` returns null for URLs it does not own. */
export function createSetupMock(options: MockSetupOptions = {}) {
  const { mode = "token", googleFromEnv = false, token = MOCK_TOKEN, now = Date.now, downloadBps = 24 * MB } = options;
  const tokenFile = options.tokenFile ?? "/var/lib/nguomong/data/setup-token.txt";
  const ownerHint = options.ownerHint === undefined ? "o***@example.com" : options.ownerHint;
  let claimSession = options.claimSession ?? mode === "first_login";
  let claimed = false;
  let googleConfigured = googleFromEnv;
  let draft: WizardDraft | null = null;
  let tokenFailures = 0;
  let pullStartedAt: number | null = null;
  let failPull = options.failFirstPull ?? false;

  const assets = (): AssetsView => {
    if (pullStartedAt === null) return { ready: false, bytesDone: 0, bytesTotal: 0, bytesPerSec: 0, etaSec: null, state: "missing" };
    const done = Math.min(MODEL_BYTES, Math.round(((now() - pullStartedAt) / 1000) * downloadBps));
    if (done >= MODEL_BYTES) return { ready: true, bytesDone: MODEL_BYTES, bytesTotal: MODEL_BYTES, bytesPerSec: 0, etaSec: null, state: "ready" };
    return { ready: false, bytesDone: done, bytesTotal: MODEL_BYTES, bytesPerSec: downloadBps, etaSec: (MODEL_BYTES - done) / downloadBps, state: "downloading" };
  };

  const state = () => ({
    state: claimed ? "claimed" : "unclaimed",
    claimMode: mode,
    ownerHint: mode === "owner_email" ? ownerHint : null,
    tokenFile: mode === "token" ? tokenFile : null,
  });

  const events = (): Response => {
    let timer: ReturnType<typeof setInterval> | undefined;
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const send = () => {
          const a = assets();
          controller.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(a)}\n\n`));
          if (a.ready) {
            clearInterval(timer);
            controller.close();
          }
        };
        send();
        timer = setInterval(send, 400);
      },
      cancel() {
        clearInterval(timer);
      },
    });
    return new Response(body, { headers: { "content-type": "text/event-stream", "cache-control": "no-store" } });
  };

  async function handle(req: Request): Promise<Response | null> {
    const { pathname } = new URL(req.url);
    const route = `${req.method} ${pathname}`;
    if (route === "GET /api/session") return json({ instance: claimed ? "claimed" : "unclaimed", user: null, impersonatedBy: null });
    if (!pathname.startsWith("/api/setup/") && pathname !== "/api/auth/sign-in/social") return null;
    if (claimed && pathname.startsWith("/api/setup/")) return apiError(404, "not_found", "Not found");

    if (route === "GET /api/setup/state") {
      if (!claimSession && mode === "token") return json(state());
      return json({ ...state(), claimSession, google: { configured: googleConfigured, fromEnv: googleFromEnv, redirectUri: "http://localhost:3000/api/auth/callback/google" }, wizard: draft });
    }
    if (route === "POST /api/setup/token") {
      if (tokenFailures >= MAX_TOKEN_FAILURES) return apiError(429, "rate_limited", "Too many attempts");
      const body = (await req.json()) as { token?: string };
      if (plain(body.token ?? "") !== plain(token)) {
        tokenFailures++;
        return apiError(401, "invalid_token", "Invalid or expired token");
      }
      claimSession = true;
      return new Response(null, { status: NO_CONTENT });
    }
    if (route === "POST /api/auth/sign-in/social") {
      claimed = true;
      return json({ url: "/dev", redirect: true });
    }
    if (!claimSession) return apiError(401, "claim_required", "Claim session required");

    if (route === "PUT /api/setup/wizard") {
      draft = (await req.json()) as WizardDraft;
      return json(draft);
    }
    if (route === "PUT /api/setup/wizard/google") {
      googleConfigured = true;
      lastClientId = ((await req.json()) as { clientId: string }).clientId;
      return new Response(null, { status: NO_CONTENT });
    }
    if (route === "POST /api/setup/google/test") {
      return lastClientId.includes("bad")
        ? json({ ok: false, message: "invalid_client: the OAuth client was not found." })
        : json({ ok: true, message: "invalid_grant: Google recognised the client." });
    }
    if (route === "GET /api/setup/assets/events") return events();
    if (route === "POST /api/setup/assets/pull") {
      if (failPull) {
        failPull = false;
        return apiError(500, "pull_failed", "Could not reach the model host");
      }
      pullStartedAt ??= now();
      return new Response(null, { status: NO_CONTENT });
    }
    if (route === "POST /api/setup/claim/password") {
      claimed = true;
      return json({ redirect: "/dev" });
    }
    return apiError(404, "not_found", "Not found");
  }
  let lastClientId = "";

  return { handle, isClaimed: () => claimed, hasClaimSession: () => claimSession, draft: () => draft };
}

export type SetupMock = ReturnType<typeof createSetupMock>;

/** Routes `fetch` through the mock for the life of a test; returns a restore function. */
export function installSetupMock(mock: SetupMock): () => void {
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input), "http://localhost");
    const res = await mock.handle(new Request(url, input instanceof Request ? input : init));
    return res ?? original(input, init);
  }) as typeof fetch;
  return () => {
    globalThis.fetch = original;
  };
}
