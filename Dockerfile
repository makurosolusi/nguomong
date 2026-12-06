# syntax=docker/dockerfile:1
# UNVERIFIED: written without a Docker daemon on the author's machine; build it once before relying on it.
#   docker build -t nguomong .                # slim image, model downloads on first start
#   docker build --target full -t nguomong:full .   # model baked in (~430 MB larger), for offline hosts
ARG BUN_VERSION=1.4.2

FROM oven/bun:${BUN_VERSION} AS build
WORKDIR /src
COPY package.json bun.lock bunfig.toml ./
RUN bun install --frozen-lockfile
COPY . .
# TARGETARCH is amd64 or arm64 under buildx; the binary is compiled for the image's own architecture.
ARG TARGETARCH
RUN bun scripts/build.ts --target "linux-$([ "$TARGETARCH" = arm64 ] && echo arm64 || echo x64)" dist/nguomong

# onnxruntime needs glibc and libstdc++, so no scratch; bookworm-slim carries both.
FROM debian:bookworm-slim AS runtime
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl \
 && rm -rf /var/lib/apt/lists/* \
 && useradd --system --uid 10001 --home-dir /data --shell /usr/sbin/nologin nguomong \
 && mkdir /data && chown nguomong:nguomong /data
COPY --from=build /src/dist/nguomong /usr/local/bin/nguomong
ENV DATA_DIR=/data HOST=0.0.0.0 PORT=3000 LOG_FORMAT=json
USER nguomong
WORKDIR /data
VOLUME /data
EXPOSE 3000
# The first start downloads the model and runtime lib (~430 MB), during which /api/ready answers 503: hence the long start period.
HEALTHCHECK --interval=30s --timeout=5s --start-period=15m --retries=3 \
  CMD curl -fsS "http://127.0.0.1:${PORT}/api/ready" -o /dev/null || exit 1
ENTRYPOINT ["nguomong"]
CMD ["serve"]

# Offline variant: assets live outside the /data volume so they are not shadowed by a mounted volume.
FROM runtime AS full
USER root
RUN mkdir /opt/nguomong-assets && chown nguomong:nguomong /opt/nguomong-assets
USER nguomong
ENV ASSETS_DIR=/opt/nguomong-assets
RUN nguomong assets pull

# Default target: the slim image (a plain `docker build` builds the last stage, so it is re-declared here).
FROM runtime
