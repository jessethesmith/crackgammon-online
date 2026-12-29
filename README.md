# Crackgammon — Online

The two-player online version of Crackgammon, plus an installable
home-screen app (PWA). One small Node server does everything: it
serves the game page and runs the match over a WebSocket. The
server is authoritative — it rolls the dice itself, validates every
move against the shipped rules engine, keeps Undo history, enforces
the Confirm lock, and runs the 60-second turn clock, so neither
player's phone can fudge a roll or a move.

## What's in the folder

| File | What it is |
| --- | --- |
| `server.js` | The server (HTTP + WebSocket on one port, `PORT` env, default 3000) |
| `crackgammon-online.html` | The game client (single-player vs the computer, Coach, and Online) |
| `engine.js` | The rules engine, extracted verbatim from the shipped game — do not hand-edit rules here |
| `manifest.json`, `sw.js`, `icon-*.png` | The PWA shell: install metadata, offline cache, home-screen icons |
| `make-icons.js` | Regenerates the icons (pure Node, no image libraries) |
| `test-online.js` | End-to-end test: two scripted clients play a full game through the server |
| `render.yaml`, `Procfile` | Deploy definitions (Render blueprint / Procfile hosts) |
| `test-output.log` | The passing end-to-end test run |

## How a game works

1. One player opens the page, taps **Online → Create room**, and gets a 5-letter room code. They play White.
2. The other player opens the same page, taps **Online → Join room**, types the code. They play Black, and the board turns to face them (their checkers sit at the near end).
3. Play as normal: Roll, move (provisional), Undo, Confirm — Confirm stays locked until every die is used or can't be played, and the 60-second clock auto-confirms a stalled turn.
4. If a connection drops, the seat is held for 10 minutes: reopen the page and use **Rejoin** in the Online tab.
5. After a game, either player can tap **Rematch**. The Coach is disabled in online games — it only analyzes White, and nobody gets a coach in a two-player game.

## Run it locally

```sh
npm install
npm start          # http://localhost:3000
npm test           # full end-to-end test (takes ~75 s; the clock check is real-time)
```

## Deploy on Render (free tier) — Jesse's steps

1. Create a free account at [render.com](https://render.com) (sign up with GitHub or email).
2. Put this folder in a GitHub repository (Render deploys from Git; a free GitHub account works), **or** use Render's "New → Web Service" and connect any Git provider you use. Everything Render needs is already in the folder — `render.yaml` describes the service.
   - Easiest path with the blueprint: in Render, **New → Blueprint**, pick the repository containing this folder, and Render reads `render.yaml` and proposes the `crackgammon-online` service. Click **Apply**.
   - Manual path: **New → Web Service**, pick the repo, then set: Runtime **Node**, Build Command `npm install`, Start Command `node server.js`, Instance Type **Free**.
3. Wait for the first deploy to go green, then open the service's URL (it looks like `https://crackgammon-online.onrender.com`). That URL is the game — share it with anyone you want to play.
4. Rooms are in memory on the server, so a redeploy or a restart clears any game in progress. Nothing else to configure: no database, no environment variables (Render sets `PORT` itself).

**Free-tier sleep:** a free Render service spins down after about 15 minutes with no traffic. The next visit then takes roughly 30–60 seconds to wake up before the page loads — that's normal, not a crash. Once awake it stays up while people are playing. If the wait ever bothers you, any paid tier (or another host that runs `node server.js` — the `Procfile` is included) removes the sleep.

## Install it as an app (Android)

On Android, open the deployed URL in Chrome, tap the ⋮ menu, and choose **"Install app"** / **"Add to Home screen"** — Crackgammon then lives on the home screen and opens fullscreen like a native app. Installed, it also opens offline for single-player games against the computer (online play still needs a connection, of course). Note: the itch.io version can't offer this — the game there is embedded inside itch's own page — so the installable app comes from this deployment.

## Rules integrity

No game rule was changed for online play. `engine.js` is the shipped engine extracted byte-for-byte, match scoring (`winPoints`) is copied verbatim from the game, and the server re-checks every action against the engine's own legal-move list for the dice actually remaining.
