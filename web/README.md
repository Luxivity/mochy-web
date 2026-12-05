# Mochy Web

The desktop app's backend (`../core`: YouTube Music, lyrics) behind a small web server, with a browser player on top.
Search, home feed, albums/artists/playlists, queue, radio/autoplay, synced lyrics, likes and playlists (stored in the browser), lock-screen controls, installable as a PWA.

## Run locally
    cd web && cargo run --release        # http://localhost:8080

## Put it on your domain (any VPS with Docker)
1. Point an A record for e.g. `music.example.com` at the server.
2. From the repo root:
       MOCHY_DOMAIN=music.example.com MOCHY_PASSWORD=choose-a-password docker compose -f web/docker-compose.yml up -d --build
   Caddy gets the HTTPS certificate automatically. Sign in with user `mochy` (or `MOCHY_USER`) and your password.

Without Docker: build with `cargo build --release`, run `web/target/release/mochy-web` from the `web` folder (it serves `./static`), and put nginx/Caddy in front of port 8080.

## Settings (environment variables)
`PORT` (8080), `HOST` (0.0.0.0), `MOCHY_PASSWORD` (empty = open to everyone), `MOCHY_USER` (mochy), `MOCHY_STATIC` (static folder).

## Notes
- It needs a real server, not static hosting (GitHub Pages, Netlify): the server fetches and relays the audio.
- Set a password if the site is public: it streams from YouTube through your server's IP.
- Some datacenter IPs get "not a bot" checks from YouTube; a home server or residential connection avoids that.
