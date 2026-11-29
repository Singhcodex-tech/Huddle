# Huddle – video calls with friends

Node server (WebSocket signaling + static page). Video/audio goes directly between browsers (WebRTC).

## Run locally
    npm install
    npm start        # http://localhost:3000  (camera works on localhost)

## Deploy free (needs a host that supports WebSockets)
**Render:** push this folder to GitHub → New → Web Service → pick repo.
Build: `npm install` · Start: `npm start` (or use the included render.yaml).
Also works on Railway, Koyeb, Fly.io, Glitch.

Netlify / Vercel / GitHub Pages can't run WebSocket servers, so they won't work for this.

## Optional: TURN server (for friends on strict networks)
Set env vars: TURN_URL (e.g. turn:host:3478), TURN_USER, TURN_PASS.
A free TURN account (e.g. Metered, ExpressTurn) is enough.

Notes: free Render services sleep after ~15 min idle; the first visit may take ~30s to wake.
Rooms hold up to 8 people (MAX_ROOM env var).
