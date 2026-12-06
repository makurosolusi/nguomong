# nguomong

A self-hosted text-to-speech server built on [Supertonic 3](https://huggingface.co/Supertone/supertonic-3). It has an OpenAI-compatible API (`POST /v1/audio/speech`), a browser playground, and it is tuned for low-resource CPU machines and for running behind Cloudflare. It runs on Bun with `onnxruntime-node`, with no GPU and no sidecar process.

Playground: `http://127.0.0.1:3000/playground` once the server is running.

## Quick start (from source)

Requires [Bun](https://bun.sh).

```sh
bun install
bun run dev
```

The server listens on `http://127.0.0.1:3000`. On first start it downloads the model (about 383 MB) in the background; until that finishes, speech requests return `503 model_not_ready`. Check progress with `curl http://127.0.0.1:3000/api/ready`.

To install the model without network access, import a folder that holds the model files (`onnx/` and `voice_styles/`, or the flat release names), then start the server:

```sh
bun src/server/main.ts assets import /path/to/model
bun run start
```

Other asset commands: `assets status [--json]`, `assets pull`, `assets verify`. Turn off the automatic download with `--no-auto-download` or `ASSETS_AUTO_DOWNLOAD=false`.

Try it without the server:

```sh
bun src/server/main.ts tts say "Halo dunia" -o halo.wav --voice F1 --lang id
```

With no `TTS_API_KEYS` set, only requests from the same machine are accepted. To expose the server, set keys and a public bind address:

```sh
TTS_API_KEYS=change-me HOST=0.0.0.0 bun run start
```

## Compiled binary

```sh
bun run build:binary          # writes dist/nguomong
./dist/nguomong serve
```

The binary keeps its data in `./data` next to the executable (`DATA_DIR`) and downloads the model the same way. One limit today: the ONNX Runtime shared library cannot be loaded from inside the binary, and nothing downloads it yet (Phase 3 automates this). Before the first start, copy it into `<ASSETS_DIR>/runtime/`: `libonnxruntime.1.dylib` on macOS or `libonnxruntime.so.1` on Linux, taken from `node_modules/onnxruntime-node/bin/napi-v6/<platform>/<arch>/` or the matching official onnxruntime 1.31.1 release. Without it the engine fails to start and `/api/ready` reports `engine.state: "error"`. Windows is not covered yet.

## Use it with OpenAI SDKs

Set the base URL to `http://127.0.0.1:3000/v1`. The API key can be any non-empty string unless you set `TTS_API_KEYS`.

Python:

```python
from openai import OpenAI

client = OpenAI(base_url="http://127.0.0.1:3000/v1", api_key="unused")
with client.audio.speech.with_streaming_response.create(
    model="tts-1", voice="alloy", input="Halo dunia. Apa kabar?", response_format="wav",
    extra_body={"lang": "id"},
) as response:
    response.stream_to_file("out.wav")
```

JavaScript:

```js
import fs from "node:fs";
import OpenAI from "openai";

const client = new OpenAI({ baseURL: "http://127.0.0.1:3000/v1", apiKey: "unused" });
const res = await client.audio.speech.create({
  model: "tts-1", voice: "alloy", input: "Halo dunia. Apa kabar?", response_format: "wav",
});
fs.writeFileSync("out.wav", Buffer.from(await res.arrayBuffer()));
```

curl:

```sh
curl http://127.0.0.1:3000/v1/audio/speech \
  -H "Content-Type: application/json" \
  -d '{"model":"tts-1","voice":"alloy","input":"Halo dunia. Apa kabar?","lang":"id"}' \
  -o out.wav
```

Add `-H "Authorization: Bearer <key>"` when `TTS_API_KEYS` is set. The default language is Indonesian (`id`); send `"lang": "en"` for English. All endpoints, extension fields, SSE events and error codes are in [docs/api.md](docs/api.md).

## Voices

Native voices: `F1`-`F5` (female) and `M1`-`M5` (male). OpenAI names map to them through a table you can change with `TTS_VOICE_ALIASES`:

| OpenAI name | Voice | OpenAI name | Voice |
| --- | --- | --- | --- |
| `alloy` | `F1` | `ash` | `M4` |
| `echo` | `M1` | `coral` | `F4` |
| `fable` | `M2` | `sage` | `F5` |
| `onyx` | `M3` | `ballad` | `M5` |
| `nova` | `F2` | `verse` | `M1` |
| `shimmer` | `F3` | | |

## Formats

| `response_format` | Audio |
| --- | --- |
| `wav` (default) | 16-bit mono, 44.1 kHz, streamed |
| `pcm` | 16-bit little-endian mono, 24 kHz, like OpenAI |
| `opus` | Ogg Opus, mono, 24 kHz, 32 kbps |
| `mp3` | MP3, mono, 24 kHz, 64 kbps |

`aac` and `flac` are not supported (400 `unsupported_format`). Input is limited to 4096 characters.

## Performance

Measured on an Apple M1 (shared, so pessimistic) with 1 worker and 2 threads, 8 steps: first audio in about 1.5 s for a two-sentence input, real-time factor 0.33 to 0.38 (3 s of audio per second of compute), and about 0.55 GB of RAM per worker. Plan for 2 GB of RAM; 1 GB is untested. Details, caveats and the Cloudflare Tunnel results are in [docs/benchmarks.md](docs/benchmarks.md).

## Cloudflare

Audio streams, so a proxy or tunnel needs a few settings (`TRUST_PROXY`, API keys, no SSE on quick tunnels). See [docs/cloudflare.md](docs/cloudflare.md).

## Configuration

Every setting is an environment variable and a flag; flags win over env, env wins over defaults. The common ones are `PORT`, `HOST`, `DATA_DIR`, `TTS_API_KEYS`, `TTS_WORKERS`, `TTS_THREADS` and `TTS_QUEUE_MAX`. The full table is in [docs/configuration.md](docs/configuration.md). Print it from the code with `bun src/server/main.ts env list`, or generate a template with `bun src/server/main.ts env example > .env.example`.

## License

- Code: the repository has no `LICENSE` file yet, so no code license is granted. The owner has not chosen one.
- Model: Supertonic 3 is released under the OpenRAIL-M license, which includes use restrictions. Read [assets/LICENSE](assets/LICENSE) and [assets/USE_RESTRICTIONS.md](assets/USE_RESTRICTIONS.md). They apply to anyone who runs a service built on the model. Audio responses carry `X-AI-Generated: true`; disclose that the audio is AI-generated where the restrictions require it.
- MP3 output uses the LAME encoder (LGPL-2.1+) from `wasm-media-encoders`. It ships only as a separate `mp3.wasm` file that is loaded at run time and is never merged into the project's JavaScript, so you can replace it and rebuild with `bun run build:binary`.

## Project status

Phase 1 (TTS core, API, playground, config and CLI) is done. Phase 2 (accounts, per-user API keys, admin pages) and Phase 3 (cross-compiled binaries, Docker, systemd, CI releases) are planned. See [PLAN/](PLAN/README.md) and [SPEC.md](SPEC.md).
