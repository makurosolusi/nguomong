# Phase 3 — Shipping

Goal: anyone can download one binary (or a Docker image), run it, let it fetch its assets, and serve TTS.

| Id | Task | Notes | Wave |
|---|---|---|---|
| P3-01 | **Cross-compile** `build:binary:{linux-x64,linux-arm64,darwin-arm64,darwin-x64,windows-x64}` with version/commit/date injected | Each target's manifest entry points to the matching official onnxruntime release archive (extract the one lib file) | W1 |
| P3-02 | **Per-platform runtime check:** run each binary in a clean env (Docker for Linux, macOS runner, Windows runner); assets download, `doctor` passes, test synth OK | Verifies the P1-01 loader on every OS | W2 |
| P3-03 | **Dockerfile:** multi-stage, final image = binary + glibc/libstdc++ (debian-slim or distroless/cc; `scratch` is impossible because onnxruntime needs libc), non-root, `/data` volume (assets download there on first start), healthcheck on `/api/ready` | Optional tag `:full` with assets baked in for offline hosts (~430 MB) | W1 |
| P3-04 | `docker-compose.yml`, systemd unit, nginx + Caddy + **cloudflared Tunnel** examples with `TRUST_PROXY` | Cloudflare notes from SPEC §7 | W1 |
| P3-05 | **GitHub Actions:** test → typecheck → lint → build all targets → GitHub Release with binaries + `SHA256SUMS`, on tag push only | Asset release `assets-supertonic3-v1` is separate and untouched by CI | W2 |
| P3-06 | Release docs: install per OS (incl. macOS `codesign --force --sign -` note for Gatekeeper/`Killed: 9`), upgrade, backup, rollback | README + `docs/deploy.md` | W3 |

**Exit:** a first public release, only on owner order. Before tagging, the global Rule 6 pre-deploy checklist and the Rule 18 report are shown.
