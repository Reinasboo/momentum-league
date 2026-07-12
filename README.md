# Momentum League

Momentum League is a polished World Cup fan experience that turns live TxLINE match context into a complete MatchRoom OS. The app combines a React frontend with a lightweight Express backend to create Solana-gated rooms, live prediction loops, penalty games, pundit-style recaps, and leaderboard updates.

## What this project does

- Presents a premium, fan-friendly app shell with Live, Games, Rooms, Standings, and Setup views.
- Lets users connect a Solana wallet (via a wallet provider when available).
- Uses a product map to tie identity, live TxLINE data, room play, and recaps into one loop.
- Includes an AI pundit switcher so the recap layer feels more live and interactive.
- Offers live-style prediction challenges tied to match momentum.
- Adds a wallet-gated penalty mini-game for playful downtime between live match events.
- Supports room creation and leaderboard tracking through a simple backend.
- Adds a separate builder/admin preview path for the TxLINE devnet activation flow.
- Includes test coverage for the core game logic.

## Project structure

- `src/` – frontend React app
- `src/utils/gameLogic.js` – prediction scoring and display helpers
- `src/utils/gameLogic.test.js` – unit tests for the game logic
- `server.js` – Express backend for rooms and match endpoints
- `data/rooms.json` – persisted room state

## Tech stack

- React
- Vite
- Express
- Vitest

## Getting started

### 1. Install dependencies

```bash
npm install
```

### 2. Start the backend

```bash
node server.js
```

The backend runs on port `3001` by default.

### 3. Start the frontend

In a separate terminal:

```bash
npm run dev
```

Then open the local Vite URL shown in the terminal.

## Available scripts

```bash
npm run dev
npm run build
npm test
npm run txline:devnet:activate
```

## Notes

- The app does not silently fall back to demo match data. If TxLINE access is not active, the backend returns a live-access error.
- Wallet connection uses a browser wallet provider when present, and prediction actions require Solana message signing.
- The backend is intentionally lightweight so it can be used for hackathon previews and rapid iteration.
- The devnet activation script generates a local wallet, subscribes on devnet free tier, and writes the activated token to `.env.devnet.local`.
- The app exposes a builder/admin preview route that derives the devnet activation accounts before the local activation script is run.

## Demo focus

This project is aimed at the TxODDS World Cup hackathon brief: creating a compelling fan experience built around live sports data and real-time interaction.

The current product map is:

- Solana sign-in as the entry gate.
- TxLINE live match data as the engine.
- Prediction rooms as the main fan action.
- AI-style pundit recaps and live activity as the retention layer.
- A fun penalty game as a non-wagering logged-in fan side loop.
- Leaderboards and room history as the social proof layer.

## Hackathon submission checklist

The repo is set up to support the required submission items below:

- Demo video: add the final Loom or YouTube link before submitting.
- Deployed app or API endpoint: set `VITE_API_BASE_URL` to the live backend and expose the frontend publicly.
- Live TxLINE input: fund the generated devnet wallet, run `npm run txline:devnet:activate`, and deploy with the activated `TXLINE_GUEST_JWT` plus `TXLINE_API_TOKEN`.
- Solana sign-in: the app uses wallet message signing as the entry flow.
- Technical notes: see `HACKATHON_SUBMISSION.md` for the brief technical summary and endpoint list.

### Suggested environment variables

```bash
VITE_API_BASE_URL=https://your-backend.example.com
TXLINE_API_ORIGIN=https://txline-dev.txodds.com
TXLINE_API_BASE_URL=https://txline-dev.txodds.com/api
TXLINE_GUEST_JWT=your-activated-guest-jwt
TXLINE_API_TOKEN=your-activated-api-token
TXLINE_DEMO_MODE=false
TXLINE_DEVNET_KEYPAIR_PATH=txline-activation-wallet.json
```
