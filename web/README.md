# Mochy Web

The desktop app's backend (`../core`: YouTube Music, lyrics) behind a small web server, with a browser player on top.
Search, home feed, albums/artists/playlists, queue, radio/autoplay, synced lyrics, likes and playlists (stored in the browser), local audio files, browser EQ, settings, lock-screen controls, installable as a PWA.

## Run locally
    cd web && cargo run --release        # opens http://127.0.0.1:8080 in your browser

## Build a single Windows .exe
1. Install Rust from https://rustup.rs (accept the defaults) and the "Build Tools for Visual Studio" with **Desktop development with C++** ticked.
2. Double-click `web\build-windows.bat` (or run `cargo build --release` inside `web`).
3. You get `Mochy.exe`: one file with the player baked in. Double-click it and your browser opens the player; close the console window to quit.
   It only listens on your own computer unless you set `HOST=0.0.0.0`.

## Put it on your domain (any VPS with Docker)
1. Point an A record for e.g. `music.example.com` at the server.
2. From the repo root:
       MOCHY_DOMAIN=music.example.com MOCHY_PASSWORD=choose-a-password docker compose -f web/docker-compose.yml up -d --build
   Caddy gets the HTTPS certificate automatically. Sign in with user `mochy` (or `MOCHY_USER`) and your password.

Without Docker: build with `cargo build --release`, run `HOST=127.0.0.1 MOCHY_NO_BROWSER=1 web/target/release/mochy-web`, and put nginx/Caddy in front of port 8080 (the web files are baked into the binary).

## Browser settings

Open Settings from the navigation rail. Browser settings include playback, EQ, lyrics presentation, appearance, data saver, local audio file playback, lyrics-provider selection, and browser-library backups. Preferences and library data stay in that browser; export a JSON backup from **Settings → Storage** before changing browsers or clearing site data.

Device pairing, desktop profiles, local folder scanning, Discord Rich Presence, Last.fm/ListenBrainz scrobbling, remote modules, native animated artwork/video, and desktop update controls require native desktop services and are not available in a browser. Settings mark these limits rather than storing credentials or showing nonfunctional controls.

## Settings (environment variables)
`PORT` (8080), `HOST` (127.0.0.1; the Docker setup uses 0.0.0.0), `MOCHY_PASSWORD` (empty = open to everyone), `MOCHY_USER` (mochy), `MOCHY_NO_BROWSER` (set to skip opening the browser; it is also skipped automatically on Linux when no desktop GUI is detected, i.e. neither `DISPLAY` nor `WAYLAND_DISPLAY` is set), `MOCHY_STATIC` (serve files from a folder instead of the baked-in ones).

## Notes
- It needs a real server, not static hosting (GitHub Pages, Netlify): the server fetches and relays the audio.
- Set a password if the site is public: it streams from YouTube through your server's IP.
- Some datacenter IPs get "not a bot" checks from YouTube; a home server or residential connection avoids that.
