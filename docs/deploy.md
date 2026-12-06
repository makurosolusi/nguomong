# Deploying nguomong

Two ways to run it: a single binary per OS, or a Docker image. Both keep everything (database, secrets, model, runtime lib) in one data directory, `DATA_DIR`, and download the model (about 430 MB, including the ONNX Runtime lib for your platform) on first start. Settings are in [configuration.md](configuration.md).

Before exposing the server, set `TTS_API_KEYS`. Without keys only same-machine requests are accepted.

## Claim the instance

A fresh install has no accounts. The first start prints a box with a one-time setup token and a claim link (`<BASE_URL>/setup?token=...`). Open the link, finish the wizard and create the first Developer account. The token expires after 24 hours and is also saved in `DATA_DIR/setup-token.txt`. Lost it? Run `nguomong setup-token` (add `--regenerate` for a new one).

Set `BASE_URL` first: claim links and the Google redirect URI use it. Other ways to claim:

- `OWNER_EMAIL=you@gmail.com`: the first Google sign-in with that address claims it (needs Google credentials).
- No browser: set `SETUP_ADMIN_EMAIL` and `SETUP_ADMIN_PASSWORD` (optionally `SETUP_ADMIN_NAME`, `SETUP_APP_NAME`) and the first start creates the account. Or run `nguomong claim --email you@example.com` on the server.
- `SETUP_TOKEN=<value>` presets the token for scripted deploys.

### Without shell access

Some hosts give you only a log viewer, and some viewers mask tokens (the banner shows `***`), so you cannot read the token or run `nguomong setup-token`. Pick one and restart:

- Headless claim: set `SETUP_ADMIN_EMAIL` and `SETUP_ADMIN_PASSWORD` (optional `SETUP_ADMIN_NAME`, `SETUP_APP_NAME`). The first start creates the account. Remove the password from the environment afterwards.
- Your own token: set `SETUP_TOKEN` to a long random value, then open `<BASE_URL>/setup?token=<value>`.
- Google: set `OWNER_EMAIL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `BASE_URL`, with the redirect URI `<BASE_URL>/api/auth/callback/google`. The first sign-in with that address claims it.

After the claim, the `/setup` routes answer 404. If you lose every Developer password, run `nguomong user reset-password <email>` on the server.

## Binary

Download `nguomong-<os>-<arch>` and `SHA256SUMS` from the release page, then check it:

```sh
sha256sum -c SHA256SUMS --ignore-missing     # macOS: shasum -a 256 -c SHA256SUMS --ignore-missing
chmod +x nguomong-linux-x64 && ./nguomong-linux-x64 serve
```

| Platform | File |
| --- | --- |
| Linux x64, arm64 (glibc) | `nguomong-linux-x64`, `nguomong-linux-arm64` |
| macOS Apple silicon | `nguomong-darwin-arm64` |
| Windows x64 | `nguomong-windows-x64.exe` |

macOS on Intel is not built: `onnxruntime-node` 1.31.1 ships no x64 macOS runtime.

**macOS.** A downloaded binary is quarantined and unsigned, so Gatekeeper refuses it or the kernel kills it (`Killed: 9`). Clear the quarantine flag and sign it ad hoc:

```sh
xattr -d com.apple.quarantine nguomong-darwin-arm64
codesign --force --sign - nguomong-darwin-arm64
```

**Windows.** SmartScreen may warn about an unsigned file ("More info", then "Run anyway"). Windows is built but has not been run on real hardware yet.

By default `DATA_DIR` is `./data` next to the executable; set it elsewhere for a service. `./nguomong doctor` checks the data directory, port, assets and that the ONNX Runtime loads. `./nguomong assets status` shows download state; `./nguomong assets import <dir>` installs the model from a folder for hosts without internet.

## Docker

```sh
docker build -t nguomong .
docker run -d --name nguomong -p 127.0.0.1:3000:3000 -v nguomong-data:/data -e TTS_API_KEYS=change-me nguomong
```

The image runs as a non-root user (uid 10001), keeps its state in the `/data` volume, and its healthcheck calls `/api/ready` (it reports unhealthy while the first-start download runs; the start period is 15 minutes). For hosts without internet, `docker build --target full -t nguomong:full .` bakes the model into the image (about 430 MB larger).

`deploy/docker-compose.yml` is the same setup as Compose: `TTS_API_KEYS=change-me docker compose -f deploy/docker-compose.yml up -d`.

The Dockerfile has not been built on the machine it was written on; build it once before relying on it.

## systemd

```sh
sudo install -m 0755 nguomong-linux-x64 /usr/local/bin/nguomong
sudo install -m 0644 deploy/nguomong.service /etc/systemd/system/
sudo install -m 0600 /dev/null /etc/nguomong.env      # add TTS_API_KEYS=..., TRUST_PROXY=true, BASE_URL=...
sudo systemctl daemon-reload && sudo systemctl enable --now nguomong
journalctl -u nguomong -f
```

The unit uses `DynamicUser` with state in `/var/lib/nguomong`, `ProtectSystem=strict` and the usual sandboxing options. It binds `127.0.0.1:3000`; put a proxy in front, or set `HOST=0.0.0.0` in `/etc/nguomong.env`.

## Reverse proxies

Responses are streamed while they are synthesized, so the proxy must not buffer them and must wait at least `HTTP_IDLE_TIMEOUT_SEC` (default 255 s) between bytes. Set `TRUST_PROXY=true` on the server so rate limits use the client address the proxy reports.

- nginx: `deploy/nginx.conf` (`proxy_buffering off`, 300 s timeouts).
- Caddy: `deploy/Caddyfile` (`flush_interval -1`, 300 s timeouts).

## Cloudflare Tunnel

Use a named tunnel, not a quick tunnel (which cuts streams and does not support SSE); see [cloudflare.md](cloudflare.md). `deploy/cloudflared.yml` is a starting point. On the server set `TRUST_PROXY=cloudflare`, `TTS_API_KEYS` and `BASE_URL=https://<your hostname>`. Use `cloudflare` only when every request passes through Cloudflare, because it trusts `CF-Connecting-IP`.

## Upgrade

1. Back up (below).
2. Replace the binary (or `docker pull`/rebuild the image) and restart. Database migrations run on start.
3. `nguomong doctor` and `curl http://127.0.0.1:3000/api/ready`.

The model and runtime lib are re-checked on every start and downloaded again only when the new version needs different files.

## Backup

Everything worth saving is in `DATA_DIR`, mainly `app.db` (users, keys, settings, usage) and the generated secrets next to it. The model is not: it is downloaded again.

```sh
nguomong db backup ./app-backup.db        # consistent copy, safe while the server runs
```

In Docker: `docker exec nguomong nguomong db backup /data/app-backup.db`, then `docker cp` it out. `nguomong db restore <file> --yes` restores a copy (stop the server first).

## Rollback

Migrations only move forward, so keep the backup taken before the upgrade. To roll back: stop the server, put the previous binary (or image tag) back, run `nguomong db restore <backup> --yes`, start it. Without restoring the backup an older binary may refuse or misread a newer database.

## For maintainers

- Release: bump `version` in `package.json` and `CHANGELOG.md`, tag `vX.Y.Z`, push the tag. `.github/workflows/release.yml` tests, builds all targets and publishes the binaries with `SHA256SUMS`. It never touches the `assets-supertonic3-v1` release.
- Build locally: `bun run build:binary -- --target <linux-x64|linux-arm64|darwin-arm64|windows-x64>` `bun run build:binary:linux-arm64` (shortcut for Linux ARM 64-bit), or `bun run build:all`; output is `dist/nguomong-<os>-<arch>[.exe]`. The commit and build date show in `/api/dev/info`.
- The runtime libs are mirrored in the assets release (the upstream onnxruntime GitHub release was not reachable when this was written). After `bun scripts/assets-stage.ts --out <dir>`, upload the four `runtime__*` files with `gh release upload assets-supertonic3-v1 <dir>/runtime__* --repo makurosolusi/nguomong`.
