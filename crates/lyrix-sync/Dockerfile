# Lyrix sync server (Rust) — build from the repository root:
#   docker build -f crates/lyrix-sync/Dockerfile -t lyrix-sync .
#   docker run -p 8787:8787 -v lyrix-data:/data lyrix-sync
FROM rust:1-alpine AS build
RUN apk add --no-cache musl-dev
WORKDIR /src
# Build the server crate on its own (the desktop app isn't needed here).
COPY crates/lyrix-sync/Cargo.toml ./Cargo.toml
COPY crates/lyrix-sync/src ./src
RUN sed -i -e 's/^version.workspace = true/version = "1.0.0"/' \
           -e 's/^edition.workspace = true/edition = "2021"/' \
           -e 's/^license.workspace = true/license = "MIT"/' \
           -e '/^rust-version.workspace = true/d' Cargo.toml \
 && printf '\n[workspace]\n\n[profile.release]\nlto = true\nopt-level = 3\nstrip = true\n' >> Cargo.toml \
 && cargo build --release

FROM alpine:3
RUN adduser -D -H lyrix && mkdir -p /data && chown lyrix /data
COPY --from=build /src/target/release/lyrix-sync /usr/local/bin/lyrix-sync
ENV PORT=8787 LYRIX_DATA_DIR=/data
USER lyrix
VOLUME ["/data"]
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:8787/health || exit 1
CMD ["lyrix-sync"]
