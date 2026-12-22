# Pickleball Arena

A complete 3D arcade pickleball browser game built with **React + Vite + TypeScript + Three.js + Rapier Physics** on the frontend and **Node.js + Colyseus (WebSockets) + MongoDB (optional)** on the backend, ready for CrazyGames publishing.

## Project Structure

- `shared/` — Shared constants, court dimensions, TypeScript types, scoring rules, and fixed-timestep physics solver.
- `server/` — Authoritative Colyseus multiplayer backend (`PickleballRoom`, room codes, quick match, rematch, reconnection, optional MongoDB match history).
- `client/` — React UI, Three.js 3D arena & characters, Rapier3D physics integration, AI opponent (Easy/Medium/Hard/Practice), Web Audio SFX & music, Colyseus client, and CrazyGames SDK v3 wrapper.

## Quick Start

Install dependencies (already installed if built from workspace):
```bash
npm --prefix server install
npm --prefix client install
```

Run backend and frontend in separate terminals:
```bash
npm run dev:server
npm run dev:client
```

- Frontend: http://localhost:5173
- Backend: http://localhost:2567 (`/health`, Colyseus WebSocket)

## Build

```bash
npm run build
```

## Controls

| Key | Action |
|-----|--------|
| `W A S D` / Arrow Keys | Move |
| `Space` | Normal Shot / Serve |
| `Left Click` / `F` | Power Shot / Smash |
| `E` | Lob |
| `Q` / `Right Click` | Drop Shot |
| `Shift` | Dash |
| `ESC` | Pause |

## Local Multiplayer Testing

1. Start the backend: `npm run dev:server`
2. Start the frontend: `npm run dev:client`
3. Open **two** browser windows/tabs (or an incognito window) to `http://localhost:5173`.
4. Option A: Click **Multiplayer → Quick Match** in both tabs.
5. Option B: Click **Multiplayer → Create Private** in Tab 1, copy the 6-character code, then click **Multiplayer → Join With Code** in Tab 2.

## Environment Variables

Copy `.env.example` to `server/.env` and `client/.env.example` to `client/.env`:
- `PORT` (default `2567`)
- `CORS_ORIGIN` (default `*`)
- `MONGODB_URI` *(optional — match history persists when set; server runs in-memory otherwise)*
- `VITE_SERVER_URL` (default `ws://localhost:2567`)

## CrazyGames Integration

`client/index.html` loads `https://sdk.crazygames.com/crazygames-sdk-v3.js` asynchronously and `client/src/sdk/CrazyGamesSDK.ts` safely wraps:
- `SDK.init()`
- `game.loadingStart()` / `game.loadingStop()`
- `game.gameplayStart()` / `game.gameplayStop()`
- `game.happytime()`
- `game.inviteLink()` / `game.getInviteParam('roomCode')`
- `ad.requestAd('midgame', ...)` on rematch
- `user.getUser()` for player display name

When running locally without the CrazyGames portal, all SDK calls degrade cleanly to no-ops.
