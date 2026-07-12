# Momentum League

Momentum League is a World Cup MatchRoom OS powered by TxLINE and Solana sign-in. It turns live fixture, score, odds, and event context into a fan product with live rooms, quick predictions, Hi-Lo pressure reads, an animated penalty game, leaderboard progression, replay frames, and AI-style pundit recaps.

## Live deployment

- Frontend: https://fan-product-dun.vercel.app
- Backend API: https://momentum-league-api-production.up.railway.app
- Health check: https://momentum-league-api-production.up.railway.app/api/health
- Live match feed: https://momentum-league-api-production.up.railway.app/api/live

The production frontend is built with `VITE_API_BASE_URL=https://momentum-league-api-production.up.railway.app`.

## Current verification

- TxLINE devnet credentials are active in production.
- Demo mode is off.
- World Cup-scoped league IDs are configured as `72`.
- `/api/live` currently selects the next upcoming World Cup-scoped fixture rather than a past match.
- Last verified public live payload returned France vs Spain, fixture `18237038`, `timingStatus: upcoming`.
- Solana activation wallet: `HvCarSScyaWEBWmevCKTgc55L54GNotqhnZRt7us63TL`.
- Activation wallet balance verified on devnet: `4.99586664 SOL`.

## What this project does

- Presents a premium multi-view app shell: Live, Games, Penalty, Rooms, Standings, and Setup.
- Uses TxLINE fixtures, score snapshots, and odds snapshots as live inputs.
- Filters fixtures to the configured World Cup league and prefers active or upcoming matches.
- Lets users connect a Solana wallet through browser wallet `connect()` and `signMessage()`.
- Creates watch rooms and room invite links through the backend.
- Settles prediction and Hi-Lo rounds against normalized live TxLINE-derived event/momentum data.
- Includes a dedicated animated penalty page with keeper tells, power timing, ball flight, saves, misses, goals, and room points.
- Captures replay frames from live backend calls so the demo remains inspectable when there is limited live match activity.
- Provides a builder/admin route for previewing TxLINE devnet activation accounts.

## Project structure

- `src/` - React frontend.
- `src/utils/gameLogic.js` - prediction, Hi-Lo, momentum, and display helpers.
- `src/utils/gameLogic.test.js` - unit tests for game logic.
- `server.js` - Express backend for TxLINE normalization, rooms, scoring, and activation preview.
- `scripts/txline-devnet-activate.mjs` - local TxLINE devnet activation script.
- `railway.json` - Railway backend deployment config.
- `vercel.json` - Vercel frontend deployment config.
- `data/rooms.json` - local persisted room state.

## Tech stack

- React
- Vite
- Express
- Solana Web3.js
- TxLINE API
- Vitest
- Railway backend deployment
- Vercel frontend deployment

## Local development

### 1. Install dependencies

```bash
npm install
```

### 2. Configure local environment

Create `.env.devnet.local` or `.env.local` with activated TxLINE values:

```bash
TXLINE_API_ORIGIN=https://txline-dev.txodds.com
TXLINE_API_BASE_URL=https://txline-dev.txodds.com/api
TXLINE_GUEST_JWT=your-activated-guest-jwt
TXLINE_API_TOKEN=your-activated-api-token
TXLINE_DEMO_MODE=false
TXLINE_WORLD_CUP_LEAGUE_IDS=72
TXLINE_DEVNET_KEYPAIR_PATH=txline-activation-wallet.json
```

For frontend local development, optionally set:

```bash
VITE_API_BASE_URL=http://localhost:3001
```

### 3. Start the backend

```bash
npm run start
```

The backend runs on `http://localhost:3001` by default.

### 4. Start the frontend

```bash
npm run dev
```

Then open the local Vite URL shown in the terminal.

## Available scripts

```bash
npm run dev
npm run build
npm run start
npm test
npm run txline:devnet:activate
```

## API routes

- `GET /api/health`
- `GET /api/live`
- `GET /api/live/events`
- `GET /api/live/timeline`
- `GET /api/live/replay`
- `GET /api/match`
- `GET /api/rooms`
- `POST /api/rooms`
- `GET /api/rooms/:roomId`
- `GET /api/rooms/:roomId/invite`
- `POST /api/rooms/:roomId/predictions`
- `POST /api/rooms/:roomId/hi-lo`
- `GET /api/leaderboard?roomId=...`
- `POST /api/admin/txline/devnet/plan`

## TxLINE endpoints used

- `POST /auth/guest/start`
- `GET /api/fixtures/snapshot`
- `GET /api/scores/snapshot/:fixtureId?asOf=...`
- `GET /api/odds/snapshot/:fixtureId`
- `POST /api/token/activate`

## Deployment notes

Backend is deployed on Railway with:

- Start command: `npm run start`
- Health check: `/api/health`
- Node pinned to 22 via `package.json` and `NIXPACKS_NODE_VERSION=22`
- Runtime TxLINE variables set in Railway

Frontend is deployed on Vercel with:

- Framework: Vite
- Build command: `npm run build`
- Output directory: `dist`
- `VITE_API_BASE_URL` set to the Railway backend URL

## Submission docs

See [HACKATHON_SUBMISSION.md](./HACKATHON_SUBMISSION.md) for the hackathon-ready technical summary, endpoint list, TxLINE API feedback, deployment links, and requirement audit.
