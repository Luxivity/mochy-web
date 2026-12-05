# build from the repo root:  docker build -f web/Dockerfile -t mochy-web .
FROM rust:1-bookworm AS build
WORKDIR /src
COPY core ./core
COPY web ./web
RUN cd web && cargo build --release

FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=build /src/web/target/release/mochy-web /app/mochy-web
COPY web/static /app/static
ENV PORT=8080 HOST=0.0.0.0 MOCHY_STATIC=/app/static
EXPOSE 8080
CMD ["/app/mochy-web"]
