# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [0.1.0] - 2026-12-06

First release: a self-hosted Supertonic 3 text-to-speech server with an OpenAI-compatible API.

### Added

- `POST /v1/audio/speech`, compatible with OpenAI SDKs: `wav`, `pcm` (24 kHz), `opus` and `mp3` output, `tts-1` and `tts-1-hd` model names, OpenAI voice names mapped to the ten native voices (`F1`-`F5`, `M1`-`M5`), and SSE streaming with the extra `nguomong.chunk` event (text, timing and `char_start`/`char_end` offsets into your input).
- `GET /v1/models`, `GET /v1/audio/voices`, `GET /api/health`, `GET /api/ready`, `GET /api/meta`, `GET /api/assets/events` and `POST /api/assets/pull`. See [docs/api.md](docs/api.md).
- Browser playground at `/playground`.
- Audio streams while it is still being synthesized, with a bounded queue (429 `server_busy` when full), a per-request timeout, and cancellation when the client disconnects.
- Text cleaning, number, date and currency normalization for Indonesian and English, and sentence chunking for low time to first audio.
- Model download on start with resume and checksum verification, mirror fallback, and offline import: `assets status|pull|import|verify`.
- Bearer-key authentication (`TTS_API_KEYS`), loopback-only access when no key is set, and rate limits per key and per IP.
- `tts say "<text>"` to write a WAV file without starting the server.
- Configuration by flag or environment variable, with `env list` and `env example`. See [docs/configuration.md](docs/configuration.md).
- `TRUST_PROXY` for use behind nginx, Caddy or Cloudflare, and a guide in [docs/cloudflare.md](docs/cloudflare.md).
- Benchmarks on an Apple M1 in [docs/benchmarks.md](docs/benchmarks.md).
- `bun run build:binary` and `bun run build:all` compile single executables for linux x64/arm64, macOS arm64 and Windows x64, with the commit and build date shown in `/api/dev/info`. The binary downloads the ONNX Runtime lib for its platform together with the model.
- A `Dockerfile` (non-root, `/data` volume, healthcheck on `/api/ready`), Compose, systemd, nginx, Caddy and cloudflared examples in `deploy/`, and the install, upgrade, backup and rollback guide in [docs/deploy.md](docs/deploy.md).

### Fixed

- Long streamed responses no longer stop mid-body when other requests hold the worker: `HTTP_IDLE_TIMEOUT_SEC` defaults to 255 s (Bun's default of 10 s cut the stream).
- A client that disconnects is logged as `request cancelled` (status 499) and its remaining synthesis is stopped. A stream that ends early is logged as `response complete` or `response stream failed`.
