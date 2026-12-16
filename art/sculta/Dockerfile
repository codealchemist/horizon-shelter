# Sculta CLI, built from source at a pinned, reviewed commit (v0.4.7).
# Runs are isolated by art/sculta/sculta.sh: no network, no mounts, no capabilities;
# the script goes in on stdin and only the files we name are copied out.

FROM rust:1.83-alpine@sha256:0ac946ed7597a9f053a1be2ce38c09aa88b3d7079a91ea491493615294b1f699 AS builder
ARG SCULTA_REPO=https://github.com/wrong-nebula/sculta.git
ARG SCULTA_COMMIT=72f85d57e766fcaab7cf7d23e638c77cd653566a
RUN apk add --no-cache musl-dev git
WORKDIR /src
RUN git init -q . \
 && git -c protocol.file.allow=never fetch -q --depth 1 "$SCULTA_REPO" "$SCULTA_COMMIT" \
 && git checkout -q --detach FETCH_HEAD \
 && test "$(git rev-parse HEAD)" = "$SCULTA_COMMIT"
RUN cargo fetch --locked
# musl links statically by default, so the binary runs in an empty image
RUN cargo build --locked --offline --profile static-release -p sculta-cli \
 && mkdir -p /work

FROM scratch
COPY --from=builder /src/target/static-release/sculta /sculta
COPY --from=builder --chown=65534:65534 /work /work
USER 65534:65534
WORKDIR /work
ENTRYPOINT ["/sculta"]
