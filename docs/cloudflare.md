# Running behind Cloudflare

nguomong streams audio while it is still being synthesized: a 4000-character request is one HTTP response that stays open for 60 to 120 s. That is what makes tunnels and proxies interesting.

## Quick tunnel or named tunnel

| | Quick tunnel (`cloudflared tunnel --url http://localhost:3000`) | Named tunnel (your domain, `cloudflared tunnel run`) |
| --- | --- | --- |
| Use for | Trying the server from another device, demos | Anything you rely on |
| SSE (`stream_format: "sse"`) | **Not supported by Cloudflare.** [Quick Tunnels docs](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/), "Limitations" | Works |
| Concurrency | 200 in-flight requests, then 429 (same page) | Normal zone limits |
| Stability | Free, best effort, no uptime promise | Production |

In our own runs (`docs/benchmarks.md`, `bench/tunnel.ts`, cloudflared 2025.4.2) the 4015-character WAV stream through a quick tunnel was cut short in 3 of 4 runs, and SSE answered 502 or hung in 3 of 4. A later series (11 WAV runs, 1 SSE run) completed every time, so the failures come and go with no change on our side. The origin never logged an error in either series. Treat any quick-tunnel failure as expected: if a problem only shows through a quick tunnel and not on `http://localhost:3000`, move to a named tunnel before debugging the server. Use plain WAV (`response_format: "wav"` or `"pcm"`) through a quick tunnel, not SSE.

## Timeouts that matter

From Cloudflare's [connection limits](https://developers.cloudflare.com/fundamentals/reference/connection-limits/) (page last updated Nov 13, 2026):

- Proxy Read Timeout, 125 s (524): Cloudflare waits this long for the origin to answer. nguomong writes the response headers as soon as the first chunk is synthesized (about 1 to 3 s, plus time in the queue), so this only bites if a request waits in the queue for more than 125 s.
- Proxy Write Timeout, 30 s (524): fixed, not configurable.
- Proxy Idle Timeout, 900 s: not reached while audio flows.

There is also a timer in the server itself. Bun closes a connection when no byte moves for `idleTimeout` seconds, and that includes the middle of a streamed body: the client then sees `200` with a body that just stops. Bun's default is 10 s and Elysia, which we use, sets 30 s. Reproduced on loopback with a fake engine: a 40 s gap between two chunks cut the body after 32 s, and a client that stopped reading for more than the limit was cut the same way. A gap between chunks of that size happens when other requests hold the single worker: chunks are queued one at a time, so with several long requests running, each one waits for the others' chunks.

`HTTP_IDLE_TIMEOUT_SEC` (flag `--idle-timeout`) sets it. The default is 255, Bun's maximum, which is longer than the per-chunk synthesis timeout (`TTS_REQUEST_TIMEOUT_MS`, 120 s); `0` disables the timer. Lower it only if you need to drop dead connections quickly.

## Server settings behind a tunnel

- `TTS_API_KEYS=...`: required behind a tunnel. With no keys, a request counts as local only if the socket peer is loopback and it carries none of `Forwarded`, `X-Forwarded-For`, `X-Forwarded-Host`, `CF-Connecting-IP`, `X-Real-IP` (`src/server/http/auth.ts`), so tunnelled requests get 401. The server logs a warning at startup when keys are empty and the host is not loopback, or `TRUST_PROXY` is on without keys.
- `TRUST_PROXY=cloudflare`: rate limits key on `CF-Connecting-IP` (clients can forge it unless Cloudflare overwrites it, so use this value only when all traffic comes through Cloudflare). `TRUST_PROXY=true` ignores that header and uses the rightmost `X-Forwarded-For` hop (the one our proxy appended), instead of the tunnel's loopback address. It never makes a request "local".
- `LOG_LEVEL=info` (the default) to see how each response ended.

## Telling who cut a stream

Every `/v1/audio/speech` request writes an access line when the headers go out, so a `200` there says nothing about the body. The body's outcome is a second line with the same `requestId`:

| line | meaning |
| --- | --- |
| `response complete` (`bytes`, `chunks`) | The server produced the whole body. If the client has fewer bytes, the cut happened after the server: proxy, tunnel or network. |
| `request cancelled` (`bytes`, `chunks`, `status: 499`) | The connection closed while the server was still producing: the client, a proxy or the idle timer (see above). `ms` close to `HTTP_IDLE_TIMEOUT_SEC` points at the timer. |
| `response stream failed` (level `error`, `error`) | Synthesis failed after the headers were sent. The client sees a truncated body; the status cannot change any more. |

Compare `bytes` with what the client received (a 4015-character Indonesian WAV is 27 378 578 bytes).
