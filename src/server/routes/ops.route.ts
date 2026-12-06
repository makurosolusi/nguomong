import type { AnyElysia } from "elysia";
import { AUDIO_FORMATS, MAX_INPUT_CHARS, NATIVE_MODEL, SPEED_LIMITS, STEPS_LIMITS } from "../../shared/tts.schema";
import { APP_VERSION } from "../cli/help";
import { loopbackOpen } from "../auth/principal";
import { ApiError, jsonResponse } from "../http/errors";
import { LANGS, VOICES, type VoiceId } from "../tts/engine";
import type { AssetsView } from "../tts/service/state";
import { guard, type ApiContext } from "./context";

const SSE_HEARTBEAT_MS = 15_000;
/** Concurrent /api/assets/events streams; each holds a socket and a timer, and the endpoint is unauthenticated. */
export const MAX_SSE_SUBSCRIBERS = 32;
/** A stream is closed after this long; EventSource clients reconnect, abandoned ones do not pile up. */
export const SSE_MAX_LIFETIME_MS = 10 * 60_000;
const enc = new TextEncoder();
const GENDER = (id: string): "female" | "male" => (id.startsWith("F") ? "female" : "male");

/** SSE of the assets view: current value first, every change after, closes once ready. */
export function assetsEvents(ctx: ApiContext, signal: AbortSignal): Response {
  if (ctx.state.subscriberCount >= MAX_SSE_SUBSCRIBERS)
    throw new ApiError(503, "server_error", "too_many_streams", "Too many open event streams. Retry shortly.", null, { "Retry-After": "5" });
  let cleanup = () => {};
  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      const send = (a: AssetsView) => {
        c.enqueue(enc.encode(`data: ${JSON.stringify(a)}\n\n`));
        if (a.ready) {
          cleanup();
          c.close();
        }
      };
      const unsub = ctx.state.subscribe(send);
      const beat = setInterval(() => {
        try {
          c.enqueue(enc.encode(": keep-alive\n\n"));
        } catch {
          cleanup(); // the stream was already closed or errored: stop beating into it
        }
      }, SSE_HEARTBEAT_MS);
      const expire = setTimeout(() => {
        cleanup();
        c.close();
      }, SSE_MAX_LIFETIME_MS);
      cleanup = () => {
        unsub();
        clearInterval(beat);
        clearTimeout(expire);
      };
      signal.addEventListener("abort", cleanup, { once: true });
      send(ctx.state.assetsView());
    },
    cancel: () => cleanup(),
  });
  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no" },
  });
}

/** Health, readiness, playground metadata and the asset download controls. */
export function registerOps(app: AnyElysia, ctx: ApiContext): AnyElysia {
  const { config, state } = ctx;
  return app
    .get("/api/health", () => jsonResponse({ status: "ok" }))
    .get("/api/ready", () => {
      const ready = state.isReady();
      return jsonResponse({ ready, assets: state.assetsView(), engine: state.engineView() }, ready ? 200 : 503);
    })
    .get("/api/meta", ({ request }) => {
      const aliases: Record<string, VoiceId> = {};
      for (const [k, v] of Object.entries(config.ttsVoiceAliases)) {
        const id = VOICES.find((x) => x === v);
        if (id) aliases[k] = id;
      }
      return jsonResponse({
        version: APP_VERSION, engine: NATIVE_MODEL,
        voices: VOICES.map((id) => ({ id, gender: GENDER(id) })),
        langs: LANGS,
        defaults: { voice: VOICES[0], lang: config.defaultTtsLang, steps: config.ttsDefaultSteps, speed: 1, format: AUDIO_FORMATS[0] },
        limits: { maxInput: MAX_INPUT_CHARS, steps: [...STEPS_LIMITS], speed: [...SPEED_LIMITS] },
        aliases,
        auth: { required: !loopbackOpen(request, ctx), ...(ctx.authFlags?.(request) ?? { google: false, signupDisabled: false }) },
      });
    })
    .get("/api/assets/events", ({ request }) => assetsEvents(ctx, request.signal))
    .post("/api/assets/pull", async ({ request }) => {
      await guard(request, ctx);
      return jsonResponse({ started: state.startPull?.() ?? false }, 202);
    });
}
