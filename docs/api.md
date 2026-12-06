# HTTP API

Base URL: `http://127.0.0.1:3000` (see [configuration](configuration.md) for `HOST` and `PORT`). The speech API follows OpenAI's `/v1/audio/speech`, so OpenAI SDKs work with `base_url=http://127.0.0.1:3000/v1`.

| Method and path | Auth | Purpose |
| --- | --- | --- |
| `POST /v1/audio/speech` | key | Synthesize speech |
| `GET /v1/models` | key | List models |
| `GET /v1/audio/voices` | key | List voices and aliases (extension) |
| `GET /api/health` | none | Liveness |
| `GET /api/ready` | none | Asset and engine readiness |
| `GET /api/meta` | none | Voices, languages, defaults and limits (used by the playground) |
| `GET /api/assets/events` | none | SSE stream of asset download progress |
| `POST /api/assets/pull` | key | Start the asset download |
| `GET /playground` | none | Browser playground (`/` redirects here) |

## Authentication and rate limits

- Send `Authorization: Bearer <key>`. Keys come from `TTS_API_KEYS` (comma-separated).
- With no key configured, only direct loopback callers are accepted: the socket peer must be loopback and the request must carry none of `Forwarded`, `X-Forwarded-For`, `X-Forwarded-Host`, `CF-Connecting-IP`, `X-Real-IP`. Everyone else gets 401, so behind a proxy or tunnel set `TTS_API_KEYS`. `TRUST_PROXY=true` only changes which address the rate limit uses.
- Rate limit on keyed endpoints: a token bucket of 30 requests, refilled at 1 per second, per key and per client IP. Exceeding it returns 429 `rate_limit_exceeded` with `Retry-After`. The bucket is in memory, per process.

## POST /v1/audio/speech

JSON body, at most 64 KiB.

| Field | Type | Default | Notes |
| --- | --- | --- | --- |
| `model` | string, required | none | `supertonic-3` (steps from `TTS_DEFAULT_STEPS`), `tts-1` (8 steps), `tts-1-hd` (12 steps). |
| `input` | string, required | none | 1-4096 characters. Must contain speakable text and split into at most 64 chunks (long digit runs split into many; otherwise 400 naming `input`). |
| `voice` | string, required | none | `F1`-`F5`, `M1`-`M5` (any case), or an alias such as `alloy`. |
| `response_format` | string | `wav` | `wav`, `pcm`, `opus`, `mp3`. Others return 400 `unsupported_format`. |
| `speed` | number | `1` | 0.5-2. |
| `stream_format` | string | `audio` | `audio` or `sse`. |
| `lang` | string | `DEFAULT_TTS_LANG` (`id`) | Extension. One of the language codes returned by `GET /api/meta`. |
| `steps` | integer | from `model` | Extension. 1-16. Overrides the model's default. |
| `seed` | integer | random | Extension. Reproducible output. |
| `normalize` | string | `full` | Extension. `none`, `basic` or `full`: how numbers, dates, currency and abbreviations are turned into words (Indonesian and English). |

Formats:

| `response_format` | Content-Type | Audio |
| --- | --- | --- |
| `wav` | `audio/wav` | 16-bit mono, 44.1 kHz. Streamed with a header whose sizes are `0xFFFFFFFF`. |
| `pcm` | `audio/pcm` | 16-bit little-endian mono, 24 kHz, no header (same as OpenAI). |
| `opus` | `audio/ogg` | Ogg Opus, mono, 24 kHz, 32 kbps. |
| `mp3` | `audio/mpeg` | MP3, mono, 24 kHz, 64 kbps CBR. |

### Example

```sh
curl http://127.0.0.1:3000/v1/audio/speech \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TTS_KEY" \
  -d '{"model":"tts-1","voice":"alloy","input":"Halo dunia. Apa kabar?","lang":"id"}' \
  -o out.wav
```

The body is streamed as each chunk is synthesized: text is cleaned, normalized and split into chunks (a short first chunk keeps time to first audio low), and the next chunk is synthesized while the previous one is sent. The response headers go out once the first chunk is ready. Use a streaming client to play audio before the download ends.

### Response headers

| Header | Value |
| --- | --- |
| `Content-Type` | See the format table, or `text/event-stream` for SSE. |
| `Cache-Control` | `no-store, no-transform` |
| `X-Accel-Buffering` | `no` |
| `X-AI-Generated` | `true` |
| `X-TTS-Engine` | `supertonic-3` |
| `X-Request-Id` | Echoes your `X-Request-Id` request header if it matches `[A-Za-z0-9_.-]{1,64}`, else a generated UUID. Set on every response. |
| `X-Queue-Ms` | Milliseconds the first chunk waited for a free worker. |
| `X-Audio-Sample-Rate` | Sample rate of the body: 44100 for `wav`, 24000 for `pcm`, `opus` and `mp3`. |

There is no `Content-Length`.

### SSE (`stream_format: "sse"`)

```sh
curl -N http://127.0.0.1:3000/v1/audio/speech \
  -H "Content-Type: application/json" \
  -d '{"model":"tts-1","voice":"alloy","input":"Halo dunia. Apa kabar?","stream_format":"sse"}'
```

Each message is one `data: <json>` line followed by a blank line. There is no `event:` field; read `type`.

| `type` | Fields | Notes |
| --- | --- | --- |
| `nguomong.chunk` | `index`, `text`, `start_ms`, `duration_ms`, `char_start`, `char_end` | Extension, sent before the chunk's audio. OpenAI clients ignore it. |
| `speech.audio.delta` | `audio` | Base64 audio in the requested format. For `wav`, the first delta starts with the streaming header. |
| `speech.audio.done` | `usage` | `{"input_tokens": <chars>, "output_tokens": 0, "total_tokens": <chars>}`. Last message. |

```text
data: {"type":"nguomong.chunk","index":0,"text":"Halo dunia.","start_ms":0,"duration_ms":1100,"char_start":0,"char_end":12}

data: {"type":"speech.audio.delta","audio":"UklGRv////9XQVZF..."}

data: {"type":"speech.audio.done","usage":{"input_tokens":22,"output_tokens":0,"total_tokens":22}}
```

(The values above are illustrative.)

`char_start` and `char_end` are offsets into your original `input`, in UTF-16 code units, end exclusive. Spans are contiguous: the first starts at 0, each starts where the previous ended, and the last ends at `input.length`. Edge whitespace belongs to a span, so trim it. Sentence edges are exact; a cut inside a sentence is interpolated and snapped to whitespace. `text` is the normalized text that was spoken, which can differ from the original.

Quick tunnels do not support SSE; see [cloudflare](cloudflare.md).

## GET /v1/models

```json
{"object":"list","data":[
  {"id":"supertonic-3","object":"model","created":1765000000,"owned_by":"nguomong"},
  {"id":"tts-1","object":"model","created":1765000000,"owned_by":"nguomong"},
  {"id":"tts-1-hd","object":"model","created":1765000000,"owned_by":"nguomong"}]}
```

## GET /v1/audio/voices

```json
{"object":"list",
 "data":[{"id":"F1","object":"voice","gender":"female","sample_url":null}, "..."],
 "aliases":{"alloy":"F1","echo":"M1","fable":"M2","onyx":"M3","nova":"F2","shimmer":"F3","ash":"M4","coral":"F4","sage":"F5","ballad":"M5","verse":"M1"}}
```

`data` holds `F1`-`F5` (female) and `M1`-`M5` (male). `aliases` is the `TTS_VOICE_ALIASES` table as configured.

## GET /api/health

`200 {"status":"ok"}`. Logged at `debug` level.

## GET /api/ready

`200` when assets are complete and the engine is warm, otherwise `503`. Same body either way:

```json
{"ready":false,
 "assets":{"ready":false,"bytesDone":0,"bytesTotal":383000000,"bytesPerSec":0,"etaSec":null,"state":"missing"},
 "engine":{"state":"idle","workers":0,"warm":0,"queued":0,"active":0}}
```

`assets.state` is `ready`, `downloading`, `missing` or `error` (with an `error` of the form `<code>: <message>`, for example `asset_download_failed: ...`; URLs and paths are only in the server log). `engine.state` is `idle`, `loading`, `ready` or `error`. `bytesTotal` above is illustrative.

## GET /api/meta

```json
{"version":"0.1.0","engine":"supertonic-3",
 "voices":[{"id":"F1","gender":"female"}, "..."],
 "langs":["en","ko","ja", "..."],
 "defaults":{"voice":"F1","lang":"id","steps":8,"speed":1,"format":"wav"},
 "limits":{"maxInput":4096,"steps":[1,16],"speed":[0.5,2]},
 "aliases":{"alloy":"F1", "...": "..."},
 "auth":{"required":false}}
```

`auth.required` is `false` only when no keys are configured and the caller is on a direct loopback connection.

## GET /api/assets/events

`text/event-stream`. Each message is `data: <the "assets" object from /api/ready>`. The current value is sent first, then every change; the stream closes once assets are ready. A `: keep-alive` comment is sent every 15 s.

## POST /api/assets/pull

Starts the asset download unless one is running or assets are already ready. Returns `202 {"started":true}` or `202 {"started":false}`.

## Errors

Every error uses the OpenAI shape. `param` is the offending field or `null`.

```json
{"error":{"message":"'input': input must not be empty","type":"invalid_request_error","param":"input","code":"invalid_request_error"}}
```

| Status | `code` | `type` | When |
| --- | --- | --- | --- |
| 400 | `invalid_request_error` | `invalid_request_error` | Invalid JSON, a field out of range, unknown `model`, `voice` or `lang`, or no speakable text. |
| 400 | `unsupported_format` | `invalid_request_error` | `response_format` is not `wav`, `pcm`, `opus` or `mp3`. |
| 401 | `invalid_api_key` | `invalid_request_error` | Missing or wrong key, or a non-loopback caller when no key is configured. |
| 404 | `not_found` | `invalid_request_error` | Unknown route. |
| 413 | `request_too_large` | `invalid_request_error` | Body over 64 KiB, by `Content-Length` or counted while streaming (chunked). Bun also hard-cuts bodies over 256 KiB. |
| 429 | `rate_limit_exceeded` | `rate_limit_error` | Rate limit hit. `Retry-After` is set. |
| 429 | `server_busy` | `server_error` | The synthesis queue is full (`TTS_QUEUE_MAX`). `Retry-After: 2`. |
| 500 | `internal_error` | `server_error` | Unexpected failure. |
| 503 | `model_not_ready` | `server_error` | Assets are missing, the engine is still loading, or no worker is running (crashed and not yet respawned). `/api/ready` then shows `engine.state: "error"`. `Retry-After: 5`. Check `/api/ready`. |
| 503 | `too_many_streams` | `server_error` | `GET /api/assets/events` already has 32 open streams. `Retry-After: 5`. Streams close after 10 minutes. |
| 504 | `timeout` | `server_error` | The first chunk was not ready within `TTS_REQUEST_TIMEOUT_MS`. |

Errors are only possible before the response headers go out. If synthesis fails later, the body stops early under a `200`; the server logs `response stream failed`. If the client disconnects, the server stops the remaining work and logs `request cancelled`.
